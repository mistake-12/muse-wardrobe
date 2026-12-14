import { randomUUID } from 'node:crypto';
import {
  first as one,
  rows as all,
  atomic,
  ownerLock,
} from '../memory-a/sql.mjs';
import {
  profileDocument,
  activate,
  validInputs,
  verifyIsolation,
  digest,
  listChecked,
  readStore,
} from '../memory-a/review.mjs';
import { collectPages } from './client.mjs';
import { isTransportError } from '../../skills/qoder-cloud-agent/scripts/qoder-client.mjs';

/** Shared lock serializes sync, deletion and Dream promotion for this owner. */
async function withOwner(pool, owner, fn) {
  const db = await pool.connect();
  try {
    await db.query('SELECT pg_advisory_lock(hashtextextended($1,0))', [
      'memory:' + owner,
    ]);
    return await fn(db);
  } finally {
    await db.query('SELECT pg_advisory_unlock(hashtextextended($1,0))', [
      'memory:' + owner,
    ]);
    db.release();
  }
}
function contentForFeedback(row) {
  return JSON.stringify(
    {
      feedback_id: row.id,
      actually_worn: row.actually_worn,
      fit_by_part: row.fit_by_part,
      comment: row.comment,
      confirmed_at: row.created_at,
      source: 'user_confirmed_feedback',
    },
    null,
    2,
  );
}
async function upsert(client, store, path, content, index) {
  let found = index
    ? index.get(path)
    : (await listChecked((page) => client.listMemories(store, page))).find(
        (x) => x.path === path,
      );
  if (!found) {
    try {
      return await client.createMemory(store, { path, content });
    } catch (error) {
      if (!error.uncertain) throw error;
      const items = await listChecked((page) =>
        client.listMemories(store, page),
      );
      found = items.find((x) => x.path === path);
      if (!found) throw error;
    }
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await client.getMemory(store, found.id);
    if (current.content === content) return current;
    try {
      return await client.updateMemory(
        store,
        found.id,
        content,
        current.content_sha256,
      );
    } catch (error) {
      if (error.status !== 409) throw error;
    }
  }
  throw new Error('memory_revision_conflict');
}
async function replayFacts(client, store, facts) {
  const items = await listChecked((page) => client.listMemories(store, page));
  const index = new Map(items.map((item) => [item.path, item]));
  for (const [path, content] of facts)
    await upsert(client, store, path, content, index);
  return readStore(client, store);
}
async function removePath(client, store, path) {
  const memories = await collectPages((page) =>
    client.listMemories(store, page),
  );
  for (const item of memories.filter((x) => x.path === path))
    await client.deleteMemory(store, item.id);
  const versions = await collectPages((page) =>
    client.listMemoryVersions(store, page),
  );
  for (const version of versions) {
    if (version.redacted) continue;
    if (version.path === path || version.memory_path === path)
      await client.redactMemoryVersion(store, version.id);
    else if (!version.path && !version.memory_path)
      throw new Error('memory_history_scope_unverified');
  }
}

async function approvedFacts(db, owner) {
  const p = await one(db, 'SELECT * FROM preferences WHERE owner_id=$1', [
    owner,
  ]);
  const facts = new Map([['preferences/profile.md', profileDocument(p)]]);
  for (const row of await all(
    db,
    'SELECT * FROM wear_feedback WHERE owner_id=$1 AND consent_to_memory AND deleted_at IS NULL ORDER BY seq',
    [owner],
  ))
    facts.set('wear-feedback/' + row.id + '.md', contentForFeedback(row));
  return facts;
}
export async function provisionMemory({ pool, client, owner }) {
  return withOwner(pool, owner, async (db) => {
    const old = await one(
      db,
      'SELECT * FROM memory_bindings WHERE owner_id=$1',
      [owner],
    );
    if (old) return old;
    const user = await one(db, 'SELECT id FROM users WHERE id=$1', [owner]);
    if (!user) throw new Error('Unknown owner');
    const key = `memory-store:${owner}`;
    const existing = await one(
      db,
      'SELECT * FROM provider_operations WHERE operation_key=$1',
      [key],
    );
    if (existing?.state === 'dispatching' || existing?.state === 'unconfirmed')
      throw new Error(
        'Memory Store creation is unconfirmed; bind the verified store explicitly',
      );
    let store = existing?.output;
    if (!store) {
      await db.query(
        "INSERT INTO provider_operations(id,owner_id,provider,operation_key,kind,state) VALUES($1,$2,'qoder',$3,'memory_store','dispatching')",
        [randomUUID(), owner, key],
      );
      try {
        store = await client.createMemoryStore(`muse-arch-a-user-${owner}`);
        await db.query(
          "UPDATE provider_operations SET state='done',output=$2 WHERE operation_key=$1",
          [key, store],
        );
      } catch (error) {
        await db.query(
          "UPDATE provider_operations SET state='unconfirmed' WHERE operation_key=$1",
          [key],
        );
        throw error;
      }
    }
    return one(
      db,
      'INSERT INTO memory_bindings(owner_id,active_store_id) VALUES($1,$2) RETURNING *',
      [owner, store.id],
    );
  });
}
export async function syncMemoryJobs({ pool, client, limit = 10 }) {
  const jobs = await all(
    pool,
    "SELECT * FROM memory_sync_jobs WHERE state IN ('queued','waiting_config','waiting_dream') ORDER BY created_at LIMIT $1",
    [limit],
  );
  let count = 0;
  for (const job of jobs)
    await withOwner(pool, job.owner_id, async (db) => {
      const binding = await one(
        db,
        'SELECT * FROM memory_bindings WHERE owner_id=$1',
        [job.owner_id],
      );
      if (!binding || binding.cleanup_pending) {
        await db.query(
          "UPDATE memory_sync_jobs SET state='waiting_config' WHERE id=$1",
          [job.id],
        );
        return;
      }
      try {
        if (job.resource_key === 'preferences') {
          const p = await one(
            db,
            'SELECT * FROM preferences WHERE owner_id=$1',
            [job.owner_id],
          );
          await upsert(
            client,
            binding.active_store_id,
            'preferences/profile.md',
            JSON.stringify(
              {
                ...p.data,
                revision: p.revision,
                updated_at: p.updated_at,
                source: 'user_confirmed_preferences',
              },
              null,
              2,
            ),
          );
        } else {
          const row = await one(
            db,
            'SELECT * FROM wear_feedback WHERE id=$1 AND owner_id=$2',
            [job.resource_key.slice('feedback:'.length), job.owner_id],
          );
          if (!row) throw new Error('feedback_missing');
          const path = `wear-feedback/${row.id}.md`;
          if (row.deleted_at) {
            const dreams = await all(
              db,
              "SELECT * FROM dream_jobs WHERE owner_id=$1 AND status IN ('dispatching','running','unconfirmed','reconciling')",
              [job.owner_id],
            );
            if (dreams.length) throw new Error('active_dream_deletion_pending');
            const stores = new Set([
              binding.active_store_id,
              ...(
                await all(
                  db,
                  'SELECT input_store_id,output_store_id FROM dream_jobs WHERE owner_id=$1',
                  [job.owner_id],
                )
              )
                .flatMap((x) => [x.input_store_id, x.output_store_id])
                .filter(Boolean),
            ]);
            for (const store of stores) await removePath(client, store, path);
          } else if (row.consent_to_memory)
            await upsert(
              client,
              binding.active_store_id,
              path,
              contentForFeedback(row),
            );
        }
        await db.query(
          "UPDATE memory_sync_jobs SET state='done',error=NULL WHERE id=$1",
          [job.id],
        );
        count++;
      } catch (error) {
        await db.query(
          'UPDATE memory_sync_jobs SET state=$3,error=$2 WHERE id=$1',
          [
            job.id,
            { code: error.code ?? error.message ?? 'memory_sync_failed' },
            error.message === 'active_dream_deletion_pending'
              ? 'waiting_dream'
              : 'failed',
          ],
        );
      }
    });
  return count;
}

export async function startDream({
  pool,
  client,
  owner,
  reviewId,
  accounts,
  lookupDream,
}) {
  await activate(pool, owner, reviewId);
  return reconcileDream({
    pool,
    client,
    jobId: reviewId,
    accounts,
    lookupDream,
  });
}

async function stopReview(db, id, reason) {
  if (
    [
      'invalid_output',
      'output_changed',
      'local_poll_error',
      'output_not_distinct',
      'probe_store_conflict',
    ].includes(reason)
  ) {
    await db.query(
      "UPDATE dream_jobs SET output_unverified=true WHERE review_id=$1 AND status IN ('running','reconciling')",
      [id],
    );
  }
  await db.query(
    "UPDATE dream_jobs SET error=$2 WHERE review_id=$1 AND status NOT IN ('checked','promoted')",
    [id, { code: reason }],
  );
  await db.query(
    "UPDATE dream_jobs SET status='failed' WHERE review_id=$1 AND status<>'promoted'",
    [id],
  );
  await db.query(
    "UPDATE memory_reviews SET state='failed' WHERE id=$1 AND state='running'",
    [id],
  );
  return { status: 'failed', reason };
}

async function inspectOutput(db, store, job) {
  if (
    !store ||
    store === job.input_store_id ||
    (await one(
      db,
      `SELECT active_store_id FROM memory_bindings WHERE active_store_id=$1
 UNION ALL SELECT input_store_id FROM dream_jobs WHERE input_store_id=$1
 UNION ALL SELECT output_store_id FROM dream_jobs WHERE output_store_id=$1 AND id<>$2
 UNION ALL SELECT memory_store_id FROM agent_sessions WHERE memory_store_id=$1`,
      [store, job.id],
    ))
  )
    throw Error('output_not_distinct');
}

// Qoder echoes instructions and inputs in GET /dreams. A digest distinguishes
// repeated reviews of identical sessions without sending local IDs or relying
// on an undocumented idempotency header.
function receiptTag(job) {
  return 'muse-a-' + digest([job.review_id, job.batch_index, job.input_digest]);
}
function isValidDreamId(id) {
  return typeof id === 'string' && /^drm_[a-zA-Z0-9_-]{1,200}$/.test(id);
}
function isTransientDreamPollError(error) {
  if (error?.status != null)
    return [408, 429, 500, 502, 503, 504].includes(error.status);
  return error?.code === 'connection_failed' || isTransportError(error);
}
function outputPinned(job) {
  return job.status === 'reconciling' || job.output_store_id != null;
}
export function createDreamLookup(client) {
  return async (job) => {
    if (!client.listDreams) return;
    const tag = receiptTag(job);
    const dreams = await listChecked((page) => client.listDreams(page));
    const matches = dreams.filter((d) => d.instructions?.endsWith(tag));
    if (matches.length !== 1) return;
    const [{ id, inputs }] = matches;
    if (!isValidDreamId(id) || !Array.isArray(inputs) || inputs.length !== 2)
      return;
    const store = inputs.find(
      (i) => i.type === 'memory_store',
    )?.memory_store_id;
    const sessions = inputs.find((i) => i.type === 'sessions')?.session_ids;
    if (
      store !== job.input_store_id ||
      !Array.isArray(sessions) ||
      digest([store, job.input_generation, sessions]) !== job.input_digest
    )
      return;
    return { id, reviewId: job.review_id, inputDigest: job.input_digest };
  };
}

// One advance per worker tick. A crash after dispatch cannot cause a second create.
// lookupDream must attest the exact frozen inputs, not merely the latest remote job.
export async function reconcileDream({
  pool,
  client,
  jobId,
  accounts,
  lookupDream = createDreamLookup(client),
  onDiagnostic,
}) {
  const r = await one(pool, 'SELECT * FROM memory_reviews WHERE id=$1', [
    jobId,
  ]);
  if (!r) throw Error('unknown_review');
  if (!['running', 'withdrawn'].includes(r.state)) return { status: r.state };
  const m = r.manifest;
  const job = await one(
    pool,
    "SELECT * FROM dream_jobs WHERE review_id=$1 AND status IN ('queued','dispatching','unconfirmed','running','reconciling') ORDER BY batch_index LIMIT 1",
    [jobId],
  );
  if (!job) return { status: r.state };
  const current = async (db) =>
    one(db, 'SELECT * FROM dream_jobs WHERE id=$1 FOR UPDATE', [job.id]);
  const tick = async (fn, lockOwner = true) =>
    atomic(pool, async (db) => {
      const live = await current(db);
      if (lockOwner) await ownerLock(db, r.owner_id);
      // Rebinding a pinned output can change the receipt without changing stage.
      if (live.status !== job.status || live.provider_id !== job.provider_id)
        return { status: live.status };
      return fn(db, live);
    });
  const unbind = async (db, live, reason) => {
    const status = outputPinned(live) ? 'reconciling' : 'unconfirmed';
    await db.query(
      'UPDATE dream_jobs SET provider_id=NULL,status=$3,error=$2 WHERE id=$1',
      [job.id, { code: reason }, status],
    );
    return { status, reason };
  };
  const conflict = (db, live) => unbind(db, live, 'provider_id_conflict');
  const invalidId = (db, live) => unbind(db, live, 'invalid_dream_id');
  const bindProvider = async (providerId, result) => {
    if (!isValidDreamId(providerId)) return tick(invalidId);
    try {
      return await tick(async (db, live) => {
        if (
          await one(
            db,
            'SELECT id FROM dream_jobs WHERE provider_id=$1 AND id<>$2',
            [providerId, job.id],
          )
        )
          return conflict(db, live);
        const status = outputPinned(live) ? 'reconciling' : 'running';
        await db.query(
          'UPDATE dream_jobs SET provider_id=$2,status=$3,error=NULL WHERE id=$1',
          [job.id, providerId, status],
        );
        return { ...result, status };
      });
    } catch (error) {
      if (
        error.code !== '23505' ||
        error.constraint !== 'single_provider_dream'
      )
        throw error;
      // The failed transaction has rolled back. Re-lock and check status again.
      return tick(conflict);
    }
  };
  if (job.provider_id != null && !isValidDreamId(job.provider_id))
    return tick(invalidId);
  if (job.status === 'queued') {
    const claim = await tick(async (db) => {
      if (!(await validInputs(db, m, [job])))
        return stopReview(db, r.id, 'scope_changed');
      await db.query("UPDATE dream_jobs SET status='dispatching' WHERE id=$1", [
        job.id,
      ]);
      return { claimed: true };
    });
    if (!claim.claimed) return claim;
    job.status = 'dispatching';
    let remote;
    try {
      remote = await client.createDream(
        job.input_store_id,
        job.session_ids,
        receiptTag(job),
      );
    } catch (error) {
      if (error?.preSend === true && error.uncertain === false) {
        const result = await tick((db) =>
          stopReview(db, r.id, 'local_create_error'),
        );
        if (result.reason === 'local_create_error')
          onDiagnostic?.(result.reason);
        return result;
      }
      if (error?.code === 'upstream_rejected' && error.uncertain === false)
        return tick((db) => stopReview(db, r.id, 'remote_rejected'));
      await pool.query(
        "UPDATE dream_jobs SET status='unconfirmed' WHERE id=$1 AND status='dispatching'",
        [job.id],
      );
      return { status: 'unconfirmed' };
    }
    return bindProvider(remote?.id, { batch: job.batch_index });
  }
  if (job.provider_id == null) {
    const pending = {
      status: outputPinned(job) ? 'reconciling' : 'unconfirmed',
    };
    let match;
    try {
      match = await lookupDream(job);
    } catch (error) {
      // A failed lookup cannot establish whether the original POST succeeded.
      if (isTransientDreamPollError(error)) return pending;
      const reason =
        error?.code === 'invalid_response'
          ? 'invalid_response'
          : error?.code === 'upstream_rejected'
            ? 'upstream_rejected'
            : 'local_lookup_error';
      onDiagnostic?.(reason, error?.status);
      return { ...pending, reason };
    }
    if (
      !match?.id ||
      match.inputDigest !== job.input_digest ||
      match.reviewId !== r.id
    )
      return pending;
    return bindProvider(match.id);
  }
  let remote;
  try {
    remote = await client.getDream(job.provider_id);
  } catch (error) {
    if (!isTransientDreamPollError(error)) {
      // Free the workspace but keep cleanup blocked for the unverified remote output.
      if (error instanceof TypeError)
        await tick((db) => stopReview(db, r.id, 'local_poll_error'));
      throw error;
    }
    // Keep the receipt and stage intact. Only retry GET on the next tick.
    return { status: job.status, reason: 'poll_unavailable' };
  }
  if (['failed', 'cancelled', 'canceled', 'terminated'].includes(remote.status))
    return tick((db) => stopReview(db, r.id, 'remote_failed'));
  if (!['succeeded', 'completed', 'success'].includes(remote.status))
    return { status: 'running' };
  const outputs = (remote.outputs ?? []).filter(
    (o) => o.type === 'memory_store',
  );
  const store = outputs[0]?.memory_store_id ?? outputs[0]?.id;
  if (
    outputs.length !== 1 ||
    !store ||
    (remote.id && remote.id !== job.provider_id)
  )
    return tick((db) => stopReview(db, r.id, 'invalid_output'));
  if (outputPinned(job) && job.output_store_id !== store)
    return tick((db) => stopReview(db, r.id, 'output_changed'));
  if (accounts?.some?.((a) => a.store === store || a.store === m.store))
    return tick((db) => stopReview(db, r.id, 'probe_store_conflict'));
  if (job.status !== 'reconciling') {
    const begin = await tick(async (db, live) => {
      if (outputPinned(live) && live.output_store_id !== store)
        return stopReview(db, r.id, 'output_changed');
      try {
        await inspectOutput(db, store, job);
      } catch {
        return stopReview(db, r.id, 'output_not_distinct');
      }
      await db.query(
        "UPDATE dream_jobs SET output_store_id=COALESCE(output_store_id,$2),status='reconciling' WHERE id=$1",
        [job.id, store],
      );
      if (!(await validInputs(db, m, [job])))
        return stopReview(db, r.id, 'withdrawn');
      return { ready: true };
    });
    if (!begin.ready) return begin;
    job.status = 'reconciling';
  }
  // Local confirmed facts are authoritative. No unsupported Dream prose is mounted.
  const docs = await readStore(client, store);
  let proof;
  try {
    proof = await verifyIsolation(accounts, docs);
  } catch (error) {
    if (['canary_leak', 'two_probes_required'].includes(error.message))
      return tick((db) => stopReview(db, r.id, error.message));
    throw error;
  }
  return tick(async (db, live) => {
    if (live.output_store_id !== store)
      return stopReview(db, r.id, 'output_changed');
    const jobs = await all(
      db,
      'SELECT * FROM dream_jobs WHERE review_id=$1 ORDER BY batch_index',
      [r.id],
    );
    if (
      !(await validInputs(db, m, jobs)) ||
      jobs.flatMap((j) => j.session_ids).length !== m.cloud.eligible
    )
      return stopReview(db, r.id, 'scope_changed');
    const facts = await approvedFacts(db, r.owner_id);
    if (
      new Set(docs.map((d) => d.path)).size !== docs.length ||
      docs.some(
        (d) =>
          facts.get(d.path) !== d.content &&
          !(
            d.path === 'preferences/profile.md' &&
            digest(d.content) === m.profileDigest
          ),
      )
    )
      return stopReview(db, r.id, 'unsupported_evidence');
    await db.query(
      "UPDATE dream_jobs SET status='checked',proof=$2 WHERE id=$1",
      [
        job.id,
        { ...proof, outputDigest: digest(docs), verifiedFacts: docs.length },
      ],
    );
    if (jobs.some((j) => j.id !== job.id && j.status !== 'checked'))
      return { status: 'queued', checked: job.batch_index };
    // Only the job row is locked during replay, so an owner can still revoke.
    const final = await replayFacts(client, store, facts);
    await ownerLock(db, r.owner_id);
    if (!(await validInputs(db, m, jobs)))
      return stopReview(db, r.id, 'withdrawn');
    if (
      digest([...facts]) !== digest([...(await approvedFacts(db, r.owner_id))])
    )
      throw Error('replay_snapshot_changed');
    if (
      final.length !== facts.size ||
      new Set(final.map((d) => d.path)).size !== facts.size ||
      final.some((d) => facts.get(d.path) !== d.content)
    )
      return stopReview(db, r.id, 'replay_mismatch');
    const changed = await one(
      db,
      `UPDATE memory_bindings SET active_store_id=$2,generation=generation+1 WHERE owner_id=$1 AND generation=$3 AND deletion_generation=$4 AND active_store_id=$5 AND NOT cleanup_pending RETURNING generation`,
      [r.owner_id, store, m.generation, m.deletionGeneration, m.store],
    );
    if (!changed) return stopReview(db, r.id, 'generation_changed');
    const coverage = {
      nativeSessions: m.cloud.eligible,
      localFeedback: facts.size - 1,
      profileRev: JSON.parse(facts.get('preferences/profile.md')).revision,
    };
    await db.query(
      "UPDATE memory_reviews SET state='promoted',proof=$2 WHERE id=$1",
      [r.id, coverage],
    );
    await db.query("UPDATE dream_jobs SET status='promoted' WHERE id=$1", [
      job.id,
    ]);
    return { status: 'promoted', generation: changed.generation, coverage };
  }, false);
}

// Only dedicated owner stores. Purge derived paths and all versions, then replay
// surviving facts. Never clear the read barrier on an ambiguous remote receipt.
export async function cleanWithdrawn({ pool, client, owner }) {
  return withOwner(pool, owner, async (db) => {
    const b = await one(
      db,
      'SELECT * FROM memory_bindings WHERE owner_id=$1 AND cleanup_pending',
      [owner],
    );
    if (!b) return { status: 'ready' };
    const pending = { status: 'cleanup_pending_verification' };
    if (
      await one(
        db,
        "SELECT id FROM dream_jobs WHERE owner_id=$1 AND (output_unverified OR status IN ('dispatching','running','unconfirmed','reconciling'))",
        [owner],
      )
    )
      return pending;
    const jobs = await all(
      db,
      'SELECT input_store_id,output_store_id FROM dream_jobs WHERE owner_id=$1',
      [owner],
    );
    const stores = new Set([
      b.active_store_id,
      ...jobs
        .flatMap((j) => [j.input_store_id, j.output_store_id])
        .filter(Boolean),
    ]);
    try {
      for (const store of stores) {
        if (
          await one(
            db,
            `SELECT owner_id FROM memory_bindings WHERE owner_id<>$1 AND active_store_id=$2 UNION ALL
 SELECT owner_id FROM dream_jobs WHERE owner_id<>$1 AND $2 IN (input_store_id,output_store_id) UNION ALL
 SELECT owner_id FROM agent_sessions WHERE owner_id<>$1 AND memory_store_id=$2`,
            [owner, store],
          )
        )
          return pending;
        const paths = () => listChecked((p) => client.listMemories(store, p));
        const versions = () =>
          listChecked((p) => client.listMemoryVersions(store, p));
        for (const item of await paths())
          await client.deleteMemory(store, item.id);
        for (const version of await versions())
          if (!version.redacted)
            await client.redactMemoryVersion(store, version.id);
        if (
          (await paths()).length ||
          (await versions()).some((v) => !v.redacted)
        )
          return pending;
      }
      const replay = await approvedFacts(db, owner);
      const rebuilt = await replayFacts(client, b.active_store_id, replay);
      if (
        rebuilt.length !== replay.size ||
        new Set(rebuilt.map((d) => d.path)).size !== replay.size ||
        rebuilt.some((d) => replay.get(d.path) !== d.content)
      )
        return pending;
    } catch {
      return pending;
    }
    return (await one(
      db,
      'UPDATE memory_bindings SET cleanup_pending=false WHERE owner_id=$1 AND generation=$2 RETURNING owner_id',
      [owner, b.generation],
    ))
      ? { status: 'ready' }
      : pending;
  });
}
