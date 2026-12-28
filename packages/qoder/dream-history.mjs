import { advanceReportSession } from './report-session.mjs';
import { all, one } from '../db/index.mjs';
import { collectPages } from './client.mjs';
import {
  provisionMemory,
  reconcileDream,
  removeMemoryPath,
  startDream,
  upsertMemoryPath,
} from './memory.mjs';

const terminalDreamStates = ['promoted', 'failed'];
const memoryPrefix = (id) => 'history/' + id + '/';

async function removeSessionEvidence(client, store, sessionId) {
  const versions = await collectPages((page) =>
    client.listMemoryVersions(store, page),
  );
  const live = await collectPages((page) => client.listMemories(store, page));
  const paths = new Set(
    [...live, ...versions]
      .map((row) => row.path ?? row.memory_path)
      .filter((path) => path?.startsWith(memoryPrefix(sessionId))),
  );
  for (const path of paths) await removeMemoryPath(client, store, path);
}

export async function inspectSession(client, session, cutoff) {
  if (session.consent === 'false' || session.consent === false)
    return { status: 'unauthorized' };
  if (session.cancel_requested_at || session.status === 'cancelled')
    return { status: 'deleted' };
  if (
    [
      'queued',
      'running',
      'waiting_tools',
      'awaiting_input',
      'recovering',
    ].includes(session.status)
  )
    return { status: 'in_progress' };
  if (session.status !== 'succeeded') return { status: 'unreadable' };
  const id = session.session_id;
  let events;
  try {
    events = await collectPages((page) =>
      client.listEvents(
        id,
        typeof page === 'string'
          ? { page }
          : { afterId: page?.afterId ?? session.event_watermark ?? undefined },
      ),
    );
  } catch (error) {
    if (error.status === 404) return { status: 'deleted' };
    if (error.status === 401 || error.status === 403)
      return { status: 'unreadable' };
    throw error;
  }
  const eligible = [];
  const seen = new Set([session.event_watermark]);
  for (const event of events) {
    const time = event.processed_at ?? event.created_at;
    if (
      !/^evt_[a-zA-Z0-9_-]+$/.test(event.id) ||
      !Number.isFinite(Date.parse(time)) ||
      (event.session_id && event.session_id !== id)
    )
      return { status: 'unreadable' };
    if (+new Date(time) > +cutoff) break;
    if (seen.has(event.id)) continue;
    seen.add(event.id);
    eligible.push(event);
  }
  if (!eligible.length && !session.event_watermark)
    return { status: events.length ? 'after_cutoff' : 'empty' };
  return {
    status: 'covered',
    event_watermark: eligible.at(-1)?.id ?? session.event_watermark ?? null,
    events: eligible,
  };
}

async function saveEvidence(client, store, sessionId, events) {
  for (let offset = 0; offset < events.length; offset += 25) {
    const batch = events.slice(offset, offset + 25);
    const index = batch.map((event) => ({
      id: event.id,
      type: event.type,
      at: event.processed_at ?? event.created_at,
      ...(event.type === 'user.message'
        ? {
            excerpt: (Array.isArray(event.content) ? event.content : [])
              .filter(
                (block) =>
                  block.type === 'text' && typeof block.text === 'string',
              )
              .map((block) => block.text)
              .join(' ')
              .replace(/\s+/g, ' ')
              .slice(0, 360),
          }
        : {}),
    }));
    if (!/^evt_[a-zA-Z0-9_-]+$/.test(batch[0].id))
      throw new Error('Invalid event identifier');
    const summary = index
      .flatMap((event) => (event.excerpt ? [event.excerpt] : []))
      .slice(0, 3);
    await upsertMemoryPath(
      client,
      store,
      memoryPrefix(sessionId) + batch[0].id + '.md',
      JSON.stringify({
        session_id: sessionId,
        source: 'authorized_history',
        summary,
        events: index,
      }),
    );
  }
}

async function checkpoint(db, review, state, entries) {
  // A checkpoint is idempotent if the process exits between these writes.
  for (const entry of entries) {
    const values = [
      entry.session_id,
      entry.status,
      entry.event_watermark ?? null,
    ];
    await db.query(
      `
      INSERT INTO dream_review_sessions(review_id,session_id,status,event_watermark)
      VALUES($1,$2,$3,$4) ON CONFLICT(review_id,session_id) DO UPDATE
      SET status=EXCLUDED.status,event_watermark=EXCLUDED.event_watermark`,
      [review.id, ...values],
    );
    await db.query(
      `
      INSERT INTO dream_history_coverage(owner_id,session_id,status,event_watermark)
      VALUES($1,$2,$3,$4) ON CONFLICT(owner_id,session_id) DO UPDATE
      SET status=EXCLUDED.status,event_watermark=EXCLUDED.event_watermark,updated_at=now()`,
      [review.owner_id, ...values],
    );
  }
  await db.query(
    'UPDATE dream_reviews SET history_state=$2,updated_at=now() WHERE id=$1',
    [review.id, state],
  );
}

export async function dreamCoverage(db, review) {
  return all(
    db,
    `
    SELECT status,count(*)::integer AS count FROM dream_review_sessions
    WHERE review_id=$1 GROUP BY status ORDER BY status`,
    [review.id],
  );
}

async function promoteBatch(pool, db, client, review, state, job) {
  if (job.status === 'unconfirmed' || !job.provider_id)
    return { status: 'unconfirmed', reason: 'dream_dispatch_unconfirmed' };
  const result = await reconcileDream({
    pool,
    client,
    jobId: job.id,
    verifyIsolation: true,
    beforePromotion: async (ownerDb, current, store) => {
      const currentSources = await all(
        ownerDb,
        `
        SELECT a.qoder_session_id FROM agent_sessions a JOIN tasks t ON t.id=a.task_id
        WHERE a.owner_id=$1 AND t.owner_id=$1 AND a.qoder_session_id=ANY($2::text[])
        AND t.status='succeeded' AND t.cancel_requested_at IS NULL
        AND (t.input_snapshot->>'consent_to_memory') IS DISTINCT FROM 'false'`,
        [review.owner_id, current.session_ids],
      );
      if (currentSources.length !== current.session_ids.length)
        throw new Error('Dream evidence authorization changed');
      const other = await one(
        ownerDb,
        'SELECT owner_id FROM memory_bindings WHERE active_store_id=$1',
        [store],
      );
      if (other) throw new Error('Dream output store is already bound');
      const reused = await one(
        ownerDb,
        'SELECT id FROM dream_jobs WHERE owner_id<>$1 AND (input_store_id=$2 OR output_store_id=$2) LIMIT 1',
        [review.owner_id, store],
      );
      if (reused) throw new Error('Dream output belongs to another owner');
    },
  });
  if (!terminalDreamStates.includes(result.status))
    return { status: 'running' };
  if (result.status === 'failed')
    return { status: 'failed', reason: 'dream_failed' };
  await checkpoint(db, review, { cursor: state.nextCursor }, state.entries);
  return { status: 'running' };
}

export async function advanceDreamHistory({
  pool,
  client,
  owner,
  taskId,
  config,
}) {
  if (
    !config.memoryEnabled ||
    !config.dreamEnabled ||
    !config.dreamHistoryIsolationVerified
  )
    return { status: 'awaiting_isolation' };
  const db = await pool.connect();
  const lock = 'dream-history:' + owner;
  try {
    await db.query('SELECT pg_advisory_lock(hashtextextended($1,0))', [lock]);
    const review = await one(
      db,
      'SELECT r.* FROM dream_reviews r JOIN tasks t ON t.id=r.task_id AND t.owner_id=r.owner_id JOIN users u ON u.id=t.owner_id WHERE r.task_id=$1 AND r.owner_id=$2 AND t.confirmed_at IS NOT NULL AND t.cancel_requested_at IS NULL AND NOT u.deleting',
      [taskId, owner],
    );
    if (!review) throw new Error('Dream review is missing');
    const state = review.history_state ?? {};
    if (state.done) {
      const report = await advanceReportSession({
        db,
        client,
        review,
        state,
        config,
      });
      return report.status === 'running'
        ? { status: 'running' }
        : {
            status: 'completed',
            coverage: await dreamCoverage(db, review),
            report_status: report.status,
          };
    }
    if (state.entries) {
      const job = await one(
        db,
        `
        SELECT * FROM dream_jobs WHERE review_id=$1 AND ($2::uuid IS NULL OR id=$2)
        ORDER BY created_at DESC LIMIT 1`,
        [review.id, state.jobId ?? null],
      );
      // A dispatch can fail before the provider operation is recorded.
      if (job && (state.jobId || !terminalDreamStates.includes(job.status))) {
        if (!state.jobId)
          await db.query(
            'UPDATE dream_reviews SET history_state=$2 WHERE id=$1',
            [review.id, { ...state, jobId: job.id }],
          );
        return await promoteBatch(pool, db, client, review, state, job);
      }
      await checkpoint(db, review, { cursor: state.cursor }, []);
    }

    const binding = await provisionMemory({ pool, client, owner });
    const cutoff = new Date(review.created_at);
    const rows = await all(
      db,
      `
      SELECT a.qoder_session_id AS session_id,t.status,t.cancel_requested_at,
        t.input_snapshot->>'consent_to_memory' AS consent,t.created_at::text AS created_at,t.id,
        c.event_watermark
      FROM agent_sessions a JOIN tasks t ON t.id=a.task_id AND t.owner_id=a.owner_id
      LEFT JOIN dream_history_coverage c ON c.owner_id=a.owner_id AND c.session_id=a.qoder_session_id
      WHERE a.owner_id=$1 AND t.created_at<=$2
        AND ($3::timestamptz IS NULL OR (t.created_at,t.id)>($3,$4::uuid))
      ORDER BY t.created_at,t.id LIMIT 100`,
      [owner, cutoff, state.cursor?.at ?? null, state.cursor?.id ?? null],
    );
    if (!rows.length) {
      await checkpoint(db, review, { done: true }, []);
      return { status: 'running' };
    }

    const entries = [];
    const changed = [];
    const purge = [];
    for (const row of rows) {
      const evidence = await inspectSession(client, row, cutoff);
      entries.push({
        session_id: row.session_id,
        status: evidence.status,
        event_watermark:
          evidence.event_watermark ??
          (evidence.status === 'in_progress' ? row.event_watermark : null),
      });
      if (evidence.events?.length)
        changed.push({ id: row.session_id, events: evidence.events });
      if (
        row.event_watermark &&
        ['deleted', 'unauthorized', 'unreadable'].includes(evidence.status)
      )
        purge.push(row.session_id);
    }
    const last = rows.at(-1);
    const nextCursor = { at: last.created_at, id: last.id };
    if (!changed.length) {
      for (const id of purge)
        await removeSessionEvidence(client, binding.active_store_id, id);
      await checkpoint(db, review, { cursor: nextCursor }, entries);
      return { status: 'running' };
    }

    // Persist the intended checkpoint before dispatch so an accepted provider call
    // can be recovered without starting the same batch again.
    const pending = { cursor: state.cursor, nextCursor, entries };
    await db.query('UPDATE dream_reviews SET history_state=$2 WHERE id=$1', [
      review.id,
      pending,
    ]);
    const job = await startDream({
      pool,
      client,
      owner,
      reviewId: review.id,
      sessionIds: changed.map(({ id }) => id),
      prepare: async (_db, current) => {
        for (const id of purge)
          await removeSessionEvidence(client, current.active_store_id, id);
        for (const { id, events } of changed)
          await saveEvidence(client, current.active_store_id, id, events);
      },
    });
    if (job)
      await db.query('UPDATE dream_reviews SET history_state=$2 WHERE id=$1', [
        review.id,
        { ...pending, jobId: job.id },
      ]);
    return { status: 'running' };
  } finally {
    try {
      await db.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', [
        lock,
      ]);
    } finally {
      db.release();
    }
  }
}
