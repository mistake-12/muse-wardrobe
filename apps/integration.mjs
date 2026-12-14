import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { one, all, digest, emitEvent } from '../packages/db/index.mjs';
import { PROMPT_VERSION } from '../packages/seedream/index.mjs';
import { fail, validAsset, owned } from '../packages/domain/index.mjs';
import {
  sharedSources,
  dispatchSourceTool,
  integrationManifest as sourceManifest,
} from '../packages/products/integration-manifest.mjs';
import { createIntegration } from '../packages/tryon-ikawn/integration-manifest.mjs';
import {
  createIkawnClient,
  MockIkawnTransport,
} from '../packages/tryon-ikawn/transport.mjs';
import style from '../packages/memory-a/integration-manifest.mjs';
import { getLook, putSnapshot } from '../packages/looks/store.mjs';
import { routeTool } from '../packages/qoder/tool-registry.mjs';

const instances = new WeakMap();
export function present(value) {
  if (!value) fail(404, 'not_found', '记录不存在');
  return value;
}
export async function snapshot(db, owner, id) {
  return present(
    await one(db, 'SELECT data FROM a_snapshots WHERE owner_id=$1 AND id=$2', [
      owner,
      id,
    ]),
  ).data;
}
const vocabulary = {
  coat: '外套',
  top: '上衣',
  bottom: '长裤',
  shoes: '鞋',
  bag: '包',
};
const categoryOf = (title) =>
  Object.entries({
    coat: /外套|夹克|大衣|风衣|西装/,
    top: /上衣|衬衫|毛衣|针织衫/,
    bottom: /裤|裙/,
    shoes: /鞋|靴/,
    bag: /包/,
  }).find(([, re]) => re.test(title))?.[0];
export const wardrobe = (db, owner) =>
  all(
    db,
    `SELECT g.id,g.owner_id AS owner,g.category,g.name,g.color,g.revision,g.availability,
 s.data->>'itemId' AS "itemId",s.data->>'platform' AS platform
 FROM garments g LEFT JOIN a_ownership a ON a.owner_id=g.owner_id AND a.garment_id=g.id
 LEFT JOIN a_snapshots s ON s.owner_id=a.owner_id AND s.id=a.snapshot_id
 WHERE g.owner_id=$1 AND g.deleted_at IS NULL ORDER BY g.created_at,g.id`,
    [owner],
  );
export async function loadEvents(db, owner) {
  const events = await all(
    db,
    `SELECT f.id,f.created_at AS at,f.actually_worn,o.snapshot,o.worn_date::text AS "wornDate"
 FROM wear_feedback f JOIN outfit_versions o ON o.owner_id=f.owner_id AND o.id=f.outfit_version_id
 WHERE f.owner_id=$1 AND f.deleted_at IS NULL AND f.consent_to_memory`,
    [owner],
  );
  const saves = await all(
    db,
    'SELECT ref AS id,created_at AS at FROM discovery_saves WHERE owner_id=$1',
    [owner],
  );
  return {
    garments: await wardrobe(db, owner),
    events: [
      ...events.map((e) => ({
        ...e,
        owner,
        type: 'wear_feedback',
        garmentIds: Object.values(e.snapshot.slots ?? {})
          .map((s) => s.ref_id)
          .filter(Boolean),
      })),
      ...saves.map((e) => ({ ...e, owner, type: 'saved' })),
    ],
  };
}
export function integrationFor(pool, config = {}) {
  if (instances.has(pool)) return instances.get(pool);
  const sources = sharedSources(pool, config);
  // API and scheduler calls get a real lease too. Billing commits independently
  // of the UI transaction. A lost HTTP response must not erase a reservation.
  async function source(owner, fn, task) {
    if (task) return fn({ owner, task });
    const lease = await one(
      pool,
      `INSERT INTO tasks(id,owner_id,type,status,input_snapshot,lease_token,lease_until)
    SELECT $1,id,'source_inline','running','{}',$3,now()+interval '10 minutes' FROM users WHERE id=$2 AND NOT deleting RETURNING *`,
      [randomUUID(), owner, randomUUID()],
    );
    present(lease);
    let status = 'failed';
    try {
      const result = await fn({ owner, task: lease });
      status =
        result.status === 'ok'
          ? 'succeeded'
          : result.status === 'unknown'
            ? 'unconfirmed'
            : 'failed';
      return result;
    } finally {
      await pool.query(
        'UPDATE tasks SET status=$2,lease_until=NULL WHERE id=$1 AND lease_token=$3',
        [lease.id, status, lease.lease_token],
      );
    }
  }
  const searchProducts = async (owner, category, maxMinor) => {
    const page = await source(owner, (ctx) =>
      sources.searchProducts({ keyword: vocabulary[category], maxMinor }, ctx),
    );
    if (page.status !== 'ok') return [];
    return page.data.strictMatches
      .filter((p) => p.sourceRef && categoryOf(p.title) === category)
      .map((p) => ({
        ...p,
        owner,
        name: p.title,
        category,
        id: digest([p.itemId, p.fetchedAt, p.priceMinor]),
      }));
  };
  const context = new AsyncLocalStorage();
  const transport = new MockIkawnTransport({ clock: Date.now });
  // Consent was checked by T. Queue only frozen original assets for the existing
  // Seedream worker, which owns generation, recovery and private result storage.
  async function enqueuePhoto({ owner, binding, jobId }) {
    const { db } = context.getStore();
    const look = await getLook(db, owner, binding.lookVersionId);
    const person = await validAsset(db, binding.personRef, owner, 'person');
    const slots = {},
      garments = [];
    for (const ref of binding.itemRefs) {
      const [slot, item] = Object.entries(look.slots).find(
        ([, v]) => (v.garmentId ?? v.snapshotId) === ref.itemId,
      );
      const gid =
        item.garmentId ??
        (
          await one(
            db,
            'SELECT garment_id FROM a_ownership WHERE owner_id=$1 AND snapshot_id=$2',
            [owner, item.snapshotId],
          )
        )?.garment_id;
      if (!gid) fail(422, 'original_required', '请先提供已授权的衣物原图');
      const garment = await owned(db, 'garments', gid, owner);
      if (
        garment.deleted_at ||
        garment.availability !== 'available' ||
        (item.garmentId && garment.revision !== item.revision)
      )
        fail(409, 'stale_garment', '请重新选择衣物');
      const a = await validAsset(db, garment.image_asset_id, owner, 'garment');
      slots[slot] = {
        source: 'wardrobe',
        ref_id: gid,
        asset_id: a.id,
        locked: look.lockedSlots.includes(slot),
      };
      garments.push({
        slot,
        ref_id: gid,
        asset_id: a.id,
        sha256: a.sha256,
        mime: a.mime,
        name: garment.name,
      });
    }
    await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [
      'quota:' + owner,
    ]);
    const used = await one(
      db,
      "SELECT count(*)::int AS n FROM tasks t JOIN usage_ledger u ON u.task_id=t.id WHERE t.owner_id=$1 AND t.type='tryon' AND t.created_at>=date_trunc('day',now()) AND u.state!='released'",
      [owner],
    );
    if (used.n >= (config.dailyTaskLimit ?? 50))
      fail(429, 'quota_exceeded', '今日试穿额度已用完');
    const taskId = randomUUID();
    const input = {
      mode: binding.mode,
      draft_id: look.id,
      draft_revision: look.revision,
      draft: { slots },
      person_asset_id: person.id,
      person: { id: person.id, sha256: person.sha256 },
      garments,
      model: config.arkModel,
      prompt_version: PROMPT_VERSION,
      consent_at: new Date().toISOString(),
      taskRef: jobId,
    };
    if (binding.mode === 'single') input.target_slot = garments[0].slot;
    await db.query(
      "INSERT INTO tasks(id,owner_id,type,input_snapshot) VALUES($1,$2,'tryon',$3)",
      [taskId, owner, input],
    );
    await db.query(
      "INSERT INTO usage_ledger(operation_id,owner_id,task_id,provider,unit) VALUES($1,$2,$3,'ark','image')",
      [taskId, owner, taskId],
    );
    const ack = { task_id: taskId, status: 'queued' };
    await emitEvent(db, taskId, 'task.updated', ack);
    return ack;
  }
  const studio = createIntegration({
    runPhoto: config.tryonEnabled ? enqueuePhoto : undefined,
    ...config.studioPorts,
    client: createIkawnClient(transport),
    loadLook: (owner, id) => getLook(context.getStore()?.db ?? pool, owner, id),
    async getDescriptionImages(itemId) {
      const { owner, task } = context.getStore();
      const page = await source(
        owner,
        (ctx) =>
          sources.getDescriptionImages(
            { itemId },
            {
              ...ctx,
              sizeGrant: {
                owner,
                itemId,
                explicit: true,
                hasValidChart: false,
              },
            },
          ),
        task,
      );
      if (page.status !== 'ok') throw Error('source_unavailable');
      return page.data;
    },
    selectImage: config.studioPorts?.selectImage ?? ((images) => images[0]),
    recognize: config.studioPorts?.recognize ?? (() => null),
  });
  const ports = {
    wardrobe: (owner) => wardrobe(pool, owner),
    profile: (owner) => style.readContext(pool, owner),
    push: config.push,
    weather: config.weather ?? (() => ({ status: 'unavailable' })),
    calendar: config.calendar ?? (() => null),
    budget:
      config.budget ??
      (async (owner) => ({
        currency: 'CNY',
        budgetCapMinor:
          (
            await one(pool, 'SELECT data FROM preferences WHERE owner_id=$1', [
              owner,
            ])
          ).data.budgetCapMinor ?? Number.MAX_SAFE_INTEGER,
      })),
    searchProducts: ({ category }, owner) => searchProducts(owner, category),
    match: (_owner, products, garments) =>
      products.map((snapshot) => ({
        snapshot,
        category: snapshot.category,
        matchIds: ['top', 'bottom', 'shoes']
          .filter((c) => c !== snapshot.category)
          .map(
            (c) =>
              garments.find(
                (g) => g.availability === 'available' && g.category === c,
              )?.id,
          )
          .filter(Boolean),
      })),
    async price(owner, id) {
      const before = await snapshot(pool, owner, id);
      if (!before.skuId) return null;
      const r = await source(owner, (ctx) =>
        sources.get_product_detail(
          { itemId: before.itemId, skuId: before.skuId },
          ctx,
        ),
      );
      return r.snapshot;
    },
    lifecycle: async (owner, id) =>
      (
        await one(
          pool,
          `SELECT data FROM a_circulation WHERE owner_id=$1 AND (garment_id::text=$2 OR data->>'loanId'=$2)`,
          [owner, id],
        )
      )?.data,
  };
  const options = {
    vocabulary: Object.keys(vocabulary),
    clock: config.clock ?? Date,
  };
  const scheduler = new style.Scheduler(pool, ports, options);
  async function fitTarget(db, owner, id) {
    const p = await snapshot(db, owner, id);
    const target = {
      snapshotId: id,
      itemId: p.itemId,
      skuId: p.skuId,
      variant: p.skuId ?? 'standard',
      category: p.category,
      chartRev: 1,
      sourceRef: id,
    };
    studio.fit.select(owner, target);
    return target;
  }
  async function hydrate(db, owner) {
    const profile = (
      await one(db, 'SELECT data FROM a_fit_profiles WHERE owner_id=$1', [
        owner,
      ])
    )?.data;
    studio.fit.restoreProfile(owner, profile);
    return profile;
  }
  async function draft(db, owner, action, data, target = null) {
    if (data.status !== 'draft') return data;
    const confirmation = randomUUID();
    await db.query(
      "INSERT INTO style_artifacts(owner_id,id,kind,payload) VALUES($1,$2,'confirmation',$3)",
      [
        owner,
        confirmation,
        { action, target, data, expires: Date.now() + 600000 },
      ],
    );
    return { ...data, confirmation };
  }
  async function plan(db, owner, spec) {
    const { snapshotId, snapshot: ignored, ...clean } = spec;
    if (
      (clean.driver === 'forward' && !config.forwardEnabled) ||
      (clean.channel === 'push' && !ports.push)
    )
      fail(422, 'unavailable_delivery', '所选投递服务尚未配置');
    if (clean.kind === 'price')
      clean.snapshot = await snapshot(db, owner, snapshotId);
    for (const id of clean.anchorGarmentIds ?? [])
      present(
        await one(
          db,
          'SELECT id FROM garments WHERE owner_id=$1 AND id::text=$2 AND deleted_at IS NULL',
          [owner, id],
        ),
      );
    if (['return', 'laundry'].includes(clean.kind)) {
      const record = present(await ports.lifecycle(owner, clean.recordId));
      if (!record.dueDate || record.dueDate !== clean.onceDate)
        fail(422, 'invalid_lifecycle', '请核对提醒日期');
    }
    return scheduler.draft(clean);
  }
  const styleTools = {
    async get_style_profile({ db, owner, text, ephemeralNoMemory }) {
      const c = await style.readContext({ transactionClient: db }, owner, {
        text,
        ephemeralNoMemory,
      });
      return c.ephemeralNoMemory ? c : style.localSummary(owner, c);
    },
    async propose_preference({ db, owner }, p) {
      const profile = await one(
        db,
        'SELECT revision FROM preferences WHERE owner_id=$1',
        [owner],
      );
      return draft(
        db,
        owner,
        'preference',
        style.proposePreference(p.statement, { profileRev: profile.revision }),
      );
    },
    get_style_report: ({ db, owner, timezone }, { periodStart, periodEnd }) =>
      style.buildReport(
        { transactionClient: db },
        owner,
        { periodStart, periodEnd, timezone },
        loadEvents,
      ),
    get_weather: (ctx, p) =>
      ctx.weatherAuthorized
        ? ports.weather(ctx.owner, p.date)
        : { status: 'consent_required' },
    async get_calendar(ctx, p) {
      return ctx.calendarAuthorized
        ? { scene: (await ports.calendar(ctx.owner, p.date))?.scene }
        : { status: 'consent_required' };
    },
    propose_schedule: async ({ db, owner }, p) =>
      draft(db, owner, 'enable', await plan(db, owner, p.spec)),
    async manage_schedule({ db, owner }, p) {
      const s = present(
        await one(
          db,
          'SELECT revision FROM style_schedules WHERE owner_id=$1 AND id::text=$2',
          [owner, p.id],
        ),
      );
      if (s.revision !== p.revision) fail(409, 'stale_schedule', '订阅已变更');
      if (
        !p.patch ||
        Object.keys(p.patch).some(
          (k) =>
            !['paused', 'revoke'].includes(k) ||
            typeof p.patch[k] !== 'boolean',
        )
      )
        fail(422, 'invalid_patch', '请重新创建订阅');
      return draft(
        db,
        owner,
        'change',
        { status: 'draft', revision: s.revision, patch: p.patch },
        p.id,
      );
    },
  };
  async function execute(name, input, ctx) {
    const { owner, db = pool, task } = ctx;
    const route = routeTool(name);
    if (sourceManifest.agent.includes(name)) {
      const result = await source(
        owner,
        (c) => dispatchSourceTool(sources, name, input, c),
        task,
      );
      if (result.snapshot)
        await putSnapshot(db, owner, {
          ...result.snapshot,
          name: result.snapshot.title,
          category: categoryOf(result.snapshot.title),
        });
      return result;
    }
    if (
      route === 'style' &&
      ctx.ephemeralNoMemory &&
      ['get_style_report', 'propose_preference'].includes(name)
    )
      return { ephemeralNoMemory: true };
    if (route === 'style') return styleTools[name]({ ...ctx, db }, input);
    if (route !== 'studio') throw new TypeError('Unsupported integration');
    const trusted = { ...ctx };
    if (
      ['recommend_size', 'compare_fit'].includes(name) &&
      ctx.fitAuthorized !== true
    )
      fail(403, 'consent_required', '请先授权参考衣');
    if (['get_size_chart', 'recommend_size', 'compare_fit'].includes(name)) {
      trusted.target = await fitTarget(db, owner, input.snapshotId);
      await hydrate(db, owner);
    }
    if (name === 'get_tryon_result') {
      await getLook(db, owner, input.lookVersionId);
      const job = await one(
        db,
        "SELECT id,status,result FROM tasks WHERE owner_id=$1 AND type='tryon' AND input_snapshot->>'draft_id'=$2 AND input_snapshot ? 'taskRef' AND ($3::text IS NULL OR input_snapshot->>'taskRef'=$3) ORDER BY created_at DESC LIMIT 1",
        [owner, input.lookVersionId, input.taskRef ?? null],
      );
      if (job) {
        if (job.result?.result_asset)
          await validAsset(
            db,
            job.result.result_asset.id,
            owner,
            'tryon_result',
          );
        return {
          type: 'TryOnCard',
          lookVersionId: input.lookVersionId,
          taskId: job.id,
          status: job.status,
          resultRef: job.result?.result_asset?.id,
        };
      }
    }
    if (name === 'request_tryon' && input.personRef)
      await validAsset(db, input.personRef, owner, 'person');
    return context.run({ ...trusted, db }, () =>
      studio.tools[name](trusted, input),
    );
  }
  const result = {
    sources,
    source,
    studio,
    transport,
    ports,
    options,
    scheduler,
    styleTools,
    execute,
    fitTarget,
    hydrate,
    draft,
    run: (ctx, fn) => context.run(ctx, fn),
    phaseSearch: ({ owner, category, maxNewSpendMinor }) =>
      searchProducts(owner, category, maxNewSpendMinor),
    discover: (owner, channel) =>
      source(owner, (ctx) => sources.discover(channel, ctx)),
  };
  instances.set(pool, result);
  return result;
}
