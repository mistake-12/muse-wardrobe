import { collectPages } from '../qoder/client.mjs';
import { randomUUID, createHash } from 'node:crypto';
import { atomic, first, rows, ownerLock } from './sql.mjs';

export const digest = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const profileDocument = (p) =>
  JSON.stringify(
    {
      ...p.data,
      revision: p.revision,
      updated_at: p.updated_at,
      source: 'user_confirmed_preferences',
    },
    null,
    2,
  );
export function classify(s, scope) {
  if (s.owner_id !== scope.owner || s.task_owner !== scope.owner)
    return 'crossOwner';
  if (s.revoked_at) return 'deleted';
  if (!s.qoder_session_id) return 'unindexed';
  if (['failed', 'cancelled'].includes(s.status)) return 'failed';
  if (s.status !== 'succeeded' || s.finished_late) return 'running';
  if (s.review_allowed !== true || s.no_memory) return 'unauthorized';
  if (
    s.memory_store_id !== scope.store ||
    s.store_generation !== scope.generation
  )
    return 'historicalStore';
  return 'eligible';
}
export async function freeze(db, owner, { from = null, cutoffAt = null } = {}) {
  const b = await first(
    db,
    `SELECT b.*,p.revision,p.data,p.updated_at,date_trunc('milliseconds',coalesce($2::timestamptz,now())) AS cutoff,
 ($2::timestamptz IS NULL OR $2::timestamptz<=now()) AS valid FROM memory_bindings b JOIN preferences p USING(owner_id)
 JOIN users u ON u.id=b.owner_id WHERE b.owner_id=$1 AND NOT u.deleting`,
    [owner, cutoffAt],
  );
  if (
    !b ||
    b.cleanup_pending ||
    !b.valid ||
    (from && !(Date.parse(from) <= +new Date(b.cutoff)))
  )
    throw Error('invalid_review_scope');
  const feedback = await first(
    db,
    `SELECT coalesce(max(seq),0)::text AS watermark,
 count(*) FILTER(WHERE consent_to_memory AND deleted_at IS NULL AND created_at>=coalesce($3::timestamptz,'-infinity'))::int AS facts
 FROM wear_feedback WHERE owner_id=$1 AND created_at<=$2`,
    [owner, b.cutoff, from],
  );
  const manifest = {
    owner,
    from,
    profileDigest: digest(profileDocument(b)),
    cutoffAt: new Date(b.cutoff).toISOString(),
    profileRev: b.revision,
    feedbackWatermark: feedback.watermark,
    deletionGeneration: b.deletion_generation,
    generation: b.generation,
    store: b.active_store_id,
    total: 0,
    skipped: {
      running: 0,
      deleted: 0,
      historicalStore: 0,
      unauthorized: 0,
      crossOwner: 0,
      unindexed: 0,
      failed: 0,
      duplicate: 0,
    },
    local: { authorizedFeedback: feedback.facts, profileRev: b.revision },
    cloud: { source: 'current_store_and_authorized_sessions', eligible: 0 },
  };
  const ids = new Set();
  let cursor = null;
  for (;;) {
    const page = await rows(
      db,
      `SELECT t.created_at::text AS stamp,t.id,t.owner_id AS task_owner,t.status,t.updated_at>$2 AS finished_late,
 coalesce(t.input_snapshot->>'ephemeralNoMemory','false')='true' AS no_memory,
 a.owner_id,a.qoder_session_id,a.review_allowed,a.revoked_at,a.store_generation,a.memory_store_id
 FROM tasks t LEFT JOIN agent_sessions a ON t.id=a.task_id
 WHERE t.owner_id=$1 AND (a.task_id IS NOT NULL OR t.type IN ('agent','styling')) AND t.created_at<=$2 AND t.created_at>=coalesce($3::timestamptz,'-infinity')
 AND ($4::timestamptz IS NULL OR (t.created_at,t.id)>($4::timestamptz,$5::uuid))
 ORDER BY t.created_at,t.id LIMIT 64`,
      [owner, b.cutoff, from, cursor?.stamp ?? null, cursor?.id ?? null],
    );
    for (const s of page) {
      manifest.total++;
      const reason = !s.qoder_session_id ? 'unindexed' : classify(s, manifest);
      if (reason !== 'eligible') manifest.skipped[reason]++;
      else if (ids.has(s.qoder_session_id)) manifest.skipped.duplicate++;
      else ids.add(s.qoder_session_id);
    }
    if (page.length < 64) break;
    cursor = page.at(-1);
  }
  manifest.cloud.eligible = ids.size;
  return { manifest, ids: [...ids] };
}

export async function prepareReview(pool, owner, range) {
  return atomic(
    pool,
    async (db) => {
      await ownerLock(db, owner);
      const { manifest: m, ids } = await freeze(db, owner, range);
      const id = randomUUID();
      await db.query(
        "INSERT INTO memory_reviews(id,owner_id,manifest,state) VALUES($1,$2,$3,'draft')",
        [id, owner, m],
      );
      for (let offset = 0; offset < ids.length; offset += 100) {
        const batch = ids.slice(offset, offset + 100);
        await db.query(
          `INSERT INTO dream_jobs(id,owner_id,review_id,batch_index,input_store_id,input_generation,feedback_watermark,session_ids,input_digest,status)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft')`,
          [
            randomUUID(),
            owner,
            id,
            1 + offset / 100,
            m.store,
            m.generation,
            m.feedbackWatermark,
            JSON.stringify(batch),
            digest([m.store, m.generation, batch]),
          ],
        );
      }
      const { store, owner: internal, profileDigest, ...scope } = m;
      return {
        kind: 'TaskCard',
        id,
        status: 'draft',
        scope,
        batches: Math.ceil(ids.length / 100),
      };
    },
    true,
  );
}
export async function activate(pool, owner, id) {
  return atomic(pool, async (db) => {
    await ownerLock(db, owner);
    await db.query(
      "SELECT pg_advisory_xact_lock(hashtext('muse-dream-workspace'))",
    );
    const r = await first(
      db,
      'SELECT * FROM memory_reviews WHERE owner_id=$1 AND id=$2 FOR UPDATE',
      [owner, id],
    );
    if (!r || r.state !== 'draft' || !r.manifest.cloud.eligible)
      throw Error('review_unavailable');
    if (
      await first(
        db,
        "SELECT id FROM dream_jobs WHERE status IN ('queued','dispatching','running','unconfirmed','reconciling') LIMIT 1",
      )
    )
      throw Error('workspace_busy');
    await db.query("UPDATE memory_reviews SET state='running' WHERE id=$1", [
      id,
    ]);
    await db.query(
      "UPDATE dream_jobs SET status='queued' WHERE review_id=$1 AND status='draft'",
      [id],
    );
  });
}
export async function validInputs(db, m, batches) {
  const b = await first(
    db,
    'SELECT b.* FROM memory_bindings b JOIN users u ON u.id=b.owner_id WHERE b.owner_id=$1 AND NOT u.deleting',
    [m.owner],
  );
  if (
    !b ||
    b.cleanup_pending ||
    b.generation !== m.generation ||
    b.deletion_generation !== m.deletionGeneration ||
    b.active_store_id !== m.store
  )
    return false;
  const ids = batches.flatMap((j) => j.session_ids);
  if (
    !ids.length ||
    new Set(ids).size !== ids.length ||
    batches.some(
      (j) =>
        j.owner_id !== m.owner ||
        j.input_store_id !== m.store ||
        j.input_generation !== m.generation ||
        j.input_digest !== digest([m.store, m.generation, j.session_ids]),
    )
  )
    return false;
  const matched = await first(
    db,
    `SELECT count(*)::int AS n FROM agent_sessions a JOIN tasks t ON t.id=a.task_id
 WHERE a.owner_id=$1 AND t.owner_id=$1 AND a.qoder_session_id=ANY($2::text[]) AND a.review_allowed AND a.revoked_at IS NULL
 AND a.memory_store_id=$3 AND a.store_generation=$4 AND t.status='succeeded' AND coalesce(t.input_snapshot->>'ephemeralNoMemory','false')<>'true'`,
    [m.owner, ids, m.store, m.generation],
  );
  return matched.n === ids.length;
}

// Both dedicated probe accounts must demonstrate positive and negative reads.
// Clients come from trusted server configuration, never the request.
export async function verifyIsolation(accounts, candidate) {
  if (
    !Array.isArray(accounts) ||
    accounts.length !== 2 ||
    !accounts.every((a) => a.owner && a.store && a.client) ||
    accounts[0].owner === accounts[1].owner ||
    accounts[0].store === accounts[1].store
  )
    throw Error('two_probes_required');
  const nonce = randomUUID(),
    path = 'isolation/' + nonce + '.md';
  const markers = accounts.map(() => randomUUID());
  const writes = [];
  try {
    for (const [i, a] of accounts.entries()) {
      const item = await a.client.createMemory(a.store, {
        path,
        content: markers[i],
      });
      writes.push([a, item.id]);
    }
    const proof = [];
    for (const [i, a] of accounts.entries()) {
      const docs = await readStore(a.client, a.store).catch(() => {
        throw Error('canary_leak');
      });
      // Check the other account's known document directly as well as list isolation.
      try {
        await a.client.getMemory(accounts[1 - i].store, writes[1 - i][1]);
        throw Error('canary_leak');
      } catch (error) {
        if (![403, 404].includes(error.status)) throw error;
      }
      if (
        docs.filter((d) => d.path === path).length !== 1 ||
        !docs.some((d) => d.path === path && d.content === markers[i]) ||
        JSON.stringify(docs).includes(markers[1 - i]) ||
        JSON.stringify(candidate).includes(markers[i])
      )
        throw Error('canary_leak');
      proof.push(digest([a.owner, a.store, markers[i]]));
    }
    return { proof, checkedAt: new Date().toISOString() };
  } finally {
    await Promise.all(
      writes.map(([a, id]) => a.client.deleteMemory(a.store, id)),
    );
  }
}

export async function listChecked(fetch) {
  return collectPages(async (page) => {
    const response = await fetch(page);
    if (!Array.isArray(response?.data ?? response?.items))
      throw Error('unverified_page');
    return response;
  });
}
export async function readStore(client, store) {
  const items = await listChecked((page) => client.listMemories(store, page));
  const docs = [];
  for (const item of items) {
    const content = (await client.getMemory(store, item.id))?.content;
    if (!item.path || typeof content !== 'string')
      throw Error('unverified_memory');
    docs.push({ path: item.path, content });
  }
  return docs;
}
