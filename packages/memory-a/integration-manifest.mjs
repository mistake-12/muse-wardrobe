import { randomUUID } from 'node:crypto';
import { atomic, first, rows, ownerLock } from './sql.mjs';
import { prepareReview, activate } from './review.mjs';
import {
  confirmPreference,
  forget,
  readContext,
  proposePreference,
} from './profile.mjs';
import { styleReport, convertReport, growthPlan } from '../reports/index.mjs';
import {
  Scheduler,
  tomorrow,
  planWeek,
  changeDay,
} from '../schedules/index.mjs';
import { reconcileDream, cleanWithdrawn } from '../qoder/memory.mjs';

export const integrationManifest = {
  id: 'WO-07-R-MEMORY-DREAM-SCHEDULE',
  migration: new URL('schema.sql', import.meta.url),
  tools: [
    'get_style_profile',
    'propose_preference',
    'get_style_report',
    'get_weather',
    'get_calendar',
    'propose_schedule',
    'manage_schedule',
  ],
  cards: [
    'MemoryCard',
    'ReportCard',
    'WeatherCard',
    'CalendarCard',
    'TaskCard',
    'OutfitCard',
    'ProductCard',
  ],
  register: registerStyleRoutes,
  cardReply,
  localSummary,
  readContext,
  prepareReview,
  proposePreference,
  buildReport,
  convertReport,
  growthPlan,
  tomorrow,
  planWeek,
  changeDay,
  Scheduler,
  reconcileDream,
  cleanWithdrawn,
};
export default integrationManifest;

export function cardReply(turnId, entities) {
  const reply = {
    schemaVersion: 1,
    turnId,
    replyId: randomUUID(),
    state: 'complete',
    blocks: [],
    entities: {},
  };
  for (const entity of entities.filter(Boolean)) {
    const id = randomUUID();
    const { owner, memoryStoreId, ...visible } = entity;
    reply.entities[id] = visible;
    reply.blocks.push({
      kind: 'card',
      id,
      type: entity.kind,
      rev: Math.max(1, entity.revision ?? 1),
      entityRef: id,
      status: 'ready',
      evidenceRefs: [...new Set(entity.evidenceRefs ?? [])]
        .filter((x) => typeof x === 'string' && x.length && x.length <= 128)
        .slice(0, 100),
    });
  }
  return reply;
}

// K passes a trusted event loader. It must use this transaction and the
// current period's available inventory, not a client-supplied snapshot.
export async function buildReport(pool, owner, period, loadEvents) {
  return atomic(
    pool,
    async (db) => {
      await ownerLock(db, owner);
      const p = await first(
        db,
        'SELECT revision FROM preferences WHERE owner_id=$1',
        [owner],
      );
      const input = await loadEvents(db, owner, period);
      const report = styleReport({
        ...period,
        ...input,
        owner,
        profileRev: p.revision,
      });
      const id = randomUUID();
      await db.query(
        "INSERT INTO style_artifacts(owner_id,id,kind,payload) VALUES($1,$2,'report',$3)",
        [owner, id, report],
      );
      return { ...report, id };
    },
    false,
  );
}
export function localSummary(owner, context) {
  const evidence = context.feedback.filter((row) => row.actually_worn === true);
  return {
    owner,
    profileRev: context.profileRev,
    explicit: context.rules,
    preferences: context.preferences,
    evidenceRefs: [...new Set(evidence.map((e) => 'wear_feedback/' + e.id))],
    excludes: context.excludes,
  };
}

// Server-issued, owner-scoped confirmation resolver returns a verified draft
// or patch. No owner, store, session list, price or rule is trusted from HTTP.
export function registerStyleRoutes({
  route,
  pool,
  idempotent,
  resolveConfirmation,
  issueConfirmation,
  ports,
  config,
  fail,
  options,
}) {
  const scheduler = new Scheduler(pool, ports, options);
  const confirm = (db, req, action) =>
    resolveConfirmation(
      db,
      req.user.id,
      action,
      req.body?.confirmation,
      req.params?.id,
    );
  const write = (method, path, action, fn, status) =>
    route(method, path, (req, reply) =>
      idempotent(
        req,
        reply,
        async (db) => {
          const draft = await confirm(db, req, action);
          if (!draft)
            return fail(403, 'confirmation_required', '请先确认本次操作');
          const tx = { transactionClient: db, query: db.query.bind(db) };
          return fn(tx, req.user.id, draft, req.params?.id);
        },
        status,
      ),
    );
  route('GET', '/profile', async (req) => {
    const owner = req.user.id;
    const ctx = await readContext(pool, owner, {
      ephemeralNoMemory: req.query?.mode === 'ephemeral',
    });
    if (ctx.ephemeralNoMemory) return ctx;
    const { memoryStoreId, storeGeneration, ...profile } = ctx;
    return { ...profile, summary: localSummary(owner, ctx) };
  });
  write('POST', '/profile/preferences', 'preference', confirmPreference);
  write('DELETE', '/evidence/:id', 'forget', (tx, owner, _, id) =>
    forget(tx, owner, id),
  );
  route('POST', '/memory-reviews/preview', async (req, reply) => {
    if (!config.memoryEnabled || !config.dreamEnabled)
      return fail(503, 'dream_disabled', '云端整理未开启');
    const { from, cutoffAt } = req.body ?? {};
    return idempotent(req, reply, async (db) =>
      issueConfirmation(
        db,
        req.user.id,
        'review',
        await prepareReview({ transactionClient: db }, req.user.id, {
          from,
          cutoffAt,
        }),
      ),
    );
  });
  write(
    'POST',
    '/memory-reviews',
    'review',
    async (tx, owner, draft) => {
      if (!config.memoryEnabled || !config.dreamEnabled)
        return fail(503, 'dream_disabled', '云端整理未开启');
      await activate(tx, owner, draft.id);
      return { id: draft.id, status: 'running' };
    },
    202,
  );
  route('GET', '/memory-reviews/:id', async (req) => {
    const r = await first(
      pool,
      `SELECT id,state,manifest-'owner'-'store'-'profileDigest' AS scope,proof AS coverage FROM memory_reviews WHERE owner_id=$1 AND id=$2`,
      [req.user.id, req.params.id],
    );
    if (!r) return fail(404, 'not_found', '记录不存在');
    const batches = await rows(
      pool,
      'SELECT batch_index,status,jsonb_array_length(session_ids) AS count FROM dream_jobs WHERE owner_id=$1 AND review_id=$2 ORDER BY batch_index',
      [req.user.id, r.id],
    );
    return { ...r, batches };
  });
  route('GET', '/reports/:id', async (req) => {
    const r = await first(
      pool,
      "SELECT payload FROM style_artifacts WHERE owner_id=$1 AND id=$2 AND kind='report'",
      [req.user.id, req.params.id],
    );
    if (!r) return fail(404, 'not_found', '报告不存在或已失效');
    return r.payload;
  });
  write('POST', '/schedules', 'enable', (tx, owner, draft) =>
    new Scheduler(tx, ports, options).enable(owner, draft),
  );
  write('PATCH', '/schedules/:id', 'change', (tx, owner, draft, id) =>
    new Scheduler(tx, ports, options).change(
      owner,
      id,
      draft.revision,
      draft.patch,
    ),
  );
  route('GET', '/schedules/:id/runs', async (req) => {
    if (
      !(await first(
        pool,
        'SELECT id FROM style_schedules WHERE owner_id=$1 AND id::text=$2',
        [req.user.id, req.params.id],
      ))
    )
      return fail(404, 'not_found', '订阅不存在');
    return scheduler.inbox(req.user.id, req.params.id);
  });
  route('GET', '/inbox', (req) => scheduler.inbox(req.user.id));
  return scheduler;
}
