import { randomUUID } from 'node:crypto';
import { fenced, one, transaction, emitEvent } from '../db/index.mjs';
import { AppError } from '../domain/index.mjs';

export const shanghaiDay = (ms) =>
  new Date(ms + 28800000).toISOString().slice(0, 10);
export function bucket(op) {
  if (
    [
      'search_products',
      'get_product_detail',
      'get_product_description_images',
    ].includes(op)
  )
    return 'productSearchLimit';
  return op === 'read_inspiration_note'
    ? 'inspirationNoteLimit'
    : 'inspirationSearchLimit';
}
const defaults = {
  productSearchLimit: 100,
  inspirationSearchLimit: 1000,
  inspirationNoteLimit: 200,
  inspirationDailyLimit: 20,
};
function decide(q, { cache, previous, gates, daily, monthly, taskCalls }) {
  const { now, intent: i, config, taskId } = q;
  const day = shanghaiDay(now);
  const old = cache?.data;
  if (previous?.state === 'done' && previous.taskId === taskId && taskId)
    return previous.result;
  if (['dispatching', 'unconfirmed'].includes(previous?.state))
    return {
      status:
        previous.state === 'dispatching' && now - previous.started < 150000
          ? 'pending'
          : 'unknown',
      reserved: true,
    };
  if (old && !q.refresh && Date.parse(cache.expires_at) > now)
    return { ...old, cached: true };
  const gate = gates.find((g) => g && (!g.untilDay || g.untilDay === day));
  const group = bucket(i.operation);
  if (
    gate ||
    taskCalls >= Math.min(3, q.callLimit) ||
    daily >= (config.inspirationDailyLimit ?? defaults.inspirationDailyLimit) ||
    monthly >= (config[group] ?? defaults[group])
  )
    return {
      status: 'blocked',
      reason: gate?.reason ?? 'local_limit',
      code: gate?.code ?? null,
      stale: old ?? null,
      lastUpdated: old?.fetchedAt ?? null,
    };
  const id = randomUUID();
  return {
    status: 'reserved',
    stale: old ?? null,
    entry: {
      operationId: id,
      provider: i.provider,
      operation: i.operation,
      adapterVersion: i.adapterVersion,
      unit: i.unit,
      unitPrice: null,
      currency: null,
      cacheKey: i.cache_key,
      group,
      day,
      started: now,
      attempt: q.attempt,
    },
  };
}
// Deterministic substitute for offline tests. Live traffic always uses postgresLedger.
export function memoryLedger() {
  const cache = new Map(),
    gates = new Map(),
    entries = [];
  return {
    cache,
    gates,
    entries,
    async reserve(q) {
      const day = shanghaiDay(q.now),
        i = q.intent;
      const used = entries.filter((e) => e.billing !== 'released');
      const decision = decide(q, {
        cache: cache.get(i.cache_key),
        previous: entries.findLast((e) => e.cacheKey === i.cache_key),
        gates: [gates.get('*'), gates.get(i.operation)],
        taskCalls: q.taskId
          ? entries.filter((e) => e.taskId === q.taskId).length
          : 0,
        daily: used.filter((e) => e.day === day && e.owner === q.owner).length,
        monthly: used.filter(
          (e) =>
            e.day.startsWith(day.slice(0, 7)) &&
            e.group === bucket(i.operation),
        ).length,
      });
      if (decision.entry)
        entries.push({
          ...decision.entry,
          taskId: q.taskId,
          owner: q.owner,
          state: 'dispatching',
          billing: 'reserved',
        });
      return decision;
    },
    async finish(q, entry, out) {
      Object.assign(
        entries.find((e) => e.operationId === entry.operationId),
        out,
      );
      if (out.gate) gates.set(out.gate.scope, out.gate);
      if (out.result.status === 'ok')
        cache.set(entry.cacheKey, {
          data: out.result,
          expires_at: out.result.expiresAt,
        });
    },
  };
}
async function put(db, key, value, expires) {
  await db.query(
    'INSERT INTO inspiration_cache(cache_key,data,expires_at) VALUES($1,$2,$3) ON CONFLICT(cache_key) DO UPDATE SET data=$2,expires_at=$3,updated_at=now()',
    [key, value, expires],
  );
}
const gateKey = (scope) => 'justoneapi:gate:' + scope;
// Administrative entry only. K must verify billing evidence before this call.
// Resolves the charge without replaying the external request or inventing a recovered payload.
export async function reconcileSourceCharge(
  pool,
  { operationId, charged, evidenceRef },
) {
  if (
    typeof charged !== 'boolean' ||
    typeof evidenceRef !== 'string' ||
    !/^bill:[a-zA-Z0-9_-]{1,80}$/.test(evidenceRef) ||
    (process.env.JUSTONEAPI_TOKEN &&
      evidenceRef.includes(process.env.JUSTONEAPI_TOKEN))
  )
    throw new AppError(400, 'invalid_evidence', '请提供已核对的账单引用');
  return transaction(pool, async (db) => {
    await lock(db);
    const op = await one(
      db,
      "SELECT p.* FROM provider_operations p JOIN tasks t ON t.id=p.task_id WHERE p.id=$1 AND p.provider='justoneapi' AND p.state IN ('unconfirmed','dispatching') AND (t.lease_until IS NULL OR t.lease_until<now()) AND p.created_at<now()-interval '150 seconds' FOR UPDATE OF p",
      [operationId],
    );
    if (!op)
      throw new AppError(
        409,
        'reconciliation_unavailable',
        '该请求仍在执行或已经核对',
      );
    await db.query(
      "UPDATE usage_ledger SET state=$2,settled=$3 WHERE operation_id=$1 AND state='reserved'",
      [operationId, charged ? 'settled' : 'released', charged ? 1 : 0],
    );
    await db.query(
      'UPDATE provider_operations SET state=$2,output=$3,updated_at=now() WHERE id=$1',
      [
        operationId,
        charged ? 'done' : 'rejected',
        { status: 'reconciled', charged, evidenceRef },
      ],
    );
    const finished = await one(
      db,
      "UPDATE tasks SET status='failed',error=$2 WHERE id=$1 AND type='inspiration' AND status='unconfirmed' RETURNING id",
      [
        op.task_id,
        {
          code: 'source_reconciled',
          message: '账单已核对，未获得来源内容，未自动重发。',
          retryable: false,
          request_id: operationId,
        },
      ],
    );
    if (finished)
      await emitEvent(db, finished.id, 'task.updated', {
        task_id: finished.id,
        status: 'failed',
      });
    return { operationId, charged };
  });
}
async function lock(db) {
  await db.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('justoneapi:budget',0))",
  );
}
// Short transactions only. A committed dispatching row survives a lost lease or process exit.
export function postgresLedger(pool) {
  return {
    async reserve(q) {
      const { task, owner, intent: i } = q;
      return fenced(pool, task, async (db, current) => {
        if (
          current.owner_id !== owner ||
          current.cancel_requested_at ||
          !(await one(db, 'SELECT 1 FROM users WHERE id=$1 AND NOT deleting', [
            owner,
          ])) ||
          (current.input_snapshot.parent_task_id &&
            !(await one(
              db,
              "SELECT 1 FROM tasks WHERE id=$1 AND owner_id=$2 AND cancel_requested_at IS NULL AND status!='cancelled'",
              [current.input_snapshot.parent_task_id, owner],
            )))
        )
          throw new AppError(409, 'cancelled', '任务已取消');
        await lock(db);
        const day = shanghaiDay(q.now);
        const { rows } = await db.query(
          'SELECT * FROM inspiration_cache WHERE cache_key=ANY($1::text[])',
          [[i.cache_key, gateKey('*'), gateKey(i.operation)]],
        );
        const previous = await one(
          db,
          "SELECT task_id AS \"taskId\",state,output AS result,(input->>'started')::bigint AS started FROM provider_operations WHERE provider='justoneapi' AND input->>'cacheKey'=$1 ORDER BY (state IN ('dispatching','unconfirmed')) DESC, (task_id=$2 AND state='done') DESC, updated_at DESC LIMIT 1",
          [i.cache_key, task.id],
        );
        const { n: taskCalls } = await one(
          db,
          "SELECT count(*)::int AS n FROM provider_operations WHERE provider='justoneapi' AND task_id=$1",
          [task.id],
        );
        const counts = await one(
          db,
          "SELECT count(*) FILTER(WHERE owner_id=$1 AND input->>'day'=$2)::int AS daily,count(*) FILTER(WHERE input->>'group'=$3)::int AS monthly FROM provider_operations WHERE provider='justoneapi' AND state!='rejected' AND left(input->>'day',7)=$4",
          [owner, day, bucket(i.operation), day.slice(0, 7)],
        );
        const decision = decide(q, {
          ...counts,
          taskCalls,
          previous,
          cache: rows.find((r) => r.cache_key === i.cache_key),
          gates: rows
            .filter((r) => r.cache_key !== i.cache_key)
            .map((r) => r.data),
        });
        const e = decision.entry;
        if (!e) return decision;
        await db.query(
          "INSERT INTO provider_operations(id,task_id,owner_id,provider,operation_key,kind,state,input) VALUES($1,$2,$3,'justoneapi',$4,'inspiration','dispatching',$5)",
          [
            e.operationId,
            task.id,
            owner,
            [
              'justoneapi',
              e.operation,
              e.adapterVersion,
              e.unit,
              e.operationId,
            ].join(':'),
            e,
          ],
        );
        await db.query(
          "INSERT INTO usage_ledger(operation_id,owner_id,task_id,provider,reserved,unit) VALUES($1,$2,$3,'justoneapi',1,'call')",
          [e.operationId, owner, task.id],
        );
        return decision;
      });
    },
    async finish(q, e, out) {
      await fenced(pool, q.task, async (db) => {
        await lock(db);
        await db.query(
          "UPDATE provider_operations SET state=$2,output=$3,error=$4,updated_at=now() WHERE id=$1 AND state='dispatching'",
          [
            e.operationId,
            out.state,
            out.result,
            out.result.status === 'ok'
              ? null
              : { code: out.code, parse: out.parse },
          ],
        );
        await db.query(
          'UPDATE usage_ledger SET state=$2,settled=$3 WHERE operation_id=$1',
          [
            e.operationId,
            out.billing,
            out.billing === 'reserved'
              ? null
              : out.billing === 'released'
                ? 0
                : 1,
          ],
        );
        if (out.gate) await put(db, gateKey(out.gate.scope), out.gate, null);
        if (out.result.status === 'ok')
          await put(db, e.cacheKey, out.result, out.result.expiresAt);
      });
    },
  };
}
