import { randomUUID } from 'node:crypto';
import { scheduledTasks } from '../../packages/domain/muse2.mjs';
import Ajv from 'ajv';
import { one, all } from '../../packages/db/index.mjs';
import { markFitExclusions } from '../../packages/db/wardrobe.mjs';
import {
  AppError,
  fail,
  requireUUID,
  validAsset,
  publicGarmentV2,
  isGarmentWearable,
  validateMemoryEntry,
  canMemoryOverride,
  validateStyleProfile,
  validateFitProfile,
  validateOutfit,
} from '../../packages/domain/index.mjs';
import {
  MUSE2_TOOL_NAMES,
  muse2Tools,
} from '../../packages/qoder/muse2-tools.mjs';
import { personalBudget } from '../../packages/domain/personal-style.mjs';
import {
  generateThreeTierOutfits,
  reviseOutfitLook,
  runDeepResearchWorkflow,
} from '../../packages/qoder/lumi-engine.mjs';
import {
  buildSeasonalReport,
  buildThreeMonthGrowthPlan,
  mergeMemoryEntries,
  runDreamConsolidation,
} from '../../packages/qoder/memory-v2.mjs';
import {
  buildInspirationCard,
  buildOutfitCard,
  buildProductCard,
  buildReportCard,
  buildTaskCard,
  buildTryOnCard,
  FIT_NOTICE,
} from '../../packages/qoder/cards.mjs';
import {
  planMixedPhotoTryon,
  compareTryonLooks,
  RealtimeFittingSessionManager,
} from '../../packages/seedream/index.mjs';
import {
  createJustOneInspirationProvider,
  normalizeTaobaoSearch,
  normalizeTaobaoItemDetail,
} from '../../packages/justoneapi/index.mjs';
import { inspirationInput } from '../../packages/inspiration/domain.mjs';
import {
  agentInspirationResult,
  prepareInspirationTool,
} from '../../packages/inspiration/tools.mjs';
import { aggregateTrends } from '../../packages/inspiration/discover.mjs';
import { garmentSignals } from '../../packages/products/garment-signals.mjs';
import {
  calculateWardrobeGain,
  extractProductSizeInfo,
} from '../../packages/products/wardrobe-gain.mjs';
import {
  parseSizeChart,
  recommendSize,
  toSizeCardBlock,
  compareSizesAgainstReference,
} from '../../packages/size/index.mjs';
import {
  diagnoseWardrobe,
  validateScheduleConfig,
  computeNextRunAt,
} from '../../packages/scheduler/index.mjs';

export { MUSE2_TOOL_NAMES };
const ajv = new Ajv({ ownProperties: true });
const validators = new Map(
  muse2Tools.map((t) => [t.name, ajv.compile(t.input_schema)]),
);
const missing = () => fail(404, 'not_found', '记录不存在或不可用');
const badInput = () => fail(400, 'invalid_tool_input', '工具参数无效');
const present = (value) => typeof value === 'string' && value.trim() !== '';
function validStrings(value) {
  if (typeof value === 'string') return present(value) && !value.includes('\0');
  return (
    !value ||
    typeof value !== 'object' ||
    Object.values(value).every(validStrings)
  );
}

export async function wardrobeFor(db, ownerId) {
  const rows = await all(
    db,
    'SELECT * FROM garments WHERE owner_id=$1 AND deleted_at IS NULL ORDER BY id',
    [ownerId],
  );
  const garments = rows
    .filter(
      (g) =>
        !g.deleted_at &&
        g.owned !== false &&
        !['wishlist', 'candidate_product'].includes(g.source),
    )
    .map(publicGarmentV2);
  return markFitExclusions(db, ownerId, garments);
}

export async function feedbackFor(db, ownerId) {
  const rows = await all(
    db,
    `SELECT f.*, v.snapshot FROM wear_feedback f
    LEFT JOIN outfit_versions v ON v.id=f.outfit_version_id AND v.owner_id=f.owner_id
    WHERE f.owner_id=$1 AND f.deleted_at IS NULL ORDER BY f.seq`,
    [ownerId],
  );
  return rows.map(({ snapshot, ...row }) => ({
    ...row,
    garment_ids:
      snapshot?.garment_ids ??
      Object.values(snapshot?.slots ?? {})
        .filter((s) => ['owned', 'wardrobe'].includes(s.source))
        .map((s) => s.ref_id),
  }));
}

function gateway(services) {
  return (
    services.justoneapi ??
    fail(503, 'justoneapi_unconfigured', '商品及趋势服务未配置')
  );
}
const scope = (ownerId) => ({ ownerId, scope: ownerId });

async function optionalSource(label, limitations, query) {
  try {
    return await query();
  } catch (error) {
    if (!(error instanceof AppError) ||
        !/^(justoneapi_|source_|search_task_limit|invalid_source_result)/.test(error.code)) throw error;
    limitations.push(label + '查询未完成：' + error.message + '。请勿自动重试。');
    return null;
  }
}
function categoryOf(product) {
  return {
    ...product,
    category: product.category ?? garmentSignals(product).slot,
  };
}
async function productDetail(
  db,
  services,
  ownerId,
  id,
  { preferSnapshot = false } = {},
) {
  const snapshot = await one(
    db,
    `SELECT data FROM product_snapshots WHERE owner_id=$1 AND
    (id=$2 OR (platform='taobao' AND external_id=$3)) ORDER BY queried_at DESC LIMIT 1`,
    [ownerId, id, id.replace(/^taobao:/, '')],
  );
  if (
    snapshot &&
    (preferSnapshot ||
      snapshot.data.size_chart ||
      snapshot.data.size_info ||
      !services.justoneapi)
  ) {
    const product = categoryOf(snapshot.data);
    return {
      product,
      size_info: product.size_info ?? extractProductSizeInfo(product),
      cached: true,
      card: buildProductCard(product),
    };
  }
  id = snapshot?.data.external_id ?? id;
  const itemId = id.replace(/^taobao:/, '');
  if (!/^\d{1,20}$/.test(itemId)) badInput();
  const raw = await gateway(services).getTaobaoItemDetail(
    { itemId },
    scope(ownerId),
  );
  const product = categoryOf(normalizeTaobaoItemDetail(raw));
  if (product.external_id !== itemId) missing();
  const size_info = extractProductSizeInfo(raw);
  return { product, size_info, cached: raw.cached, card: buildProductCard(product) };
}
async function productSearch(services, ownerId, args, wardrobe, db = null) {
  const {
    min_price_fen: min,
    max_price_fen: max,
    keyword,
    category,
    tmall_only,
  } = args;
  if (min > max) badInput();
  const raw = await gateway(services).searchTaobaoProducts(
    { keyword, min_price_fen: min, max_price_fen: max, tmall_only },
    scope(ownerId),
  );
  const data = normalizeTaobaoSearch(raw, { tmallOnly: tmall_only === true })
    .map(categoryOf)
    .filter(
      (p) =>
        (!category || category === p.category) &&
        (!tmall_only || p.shop.is_tmall) &&
        (min === undefined || (p.price_fen != null && p.price_fen >= min)) &&
        (max === undefined || (p.price_fen != null && p.price_fen <= max)),
    )
    .slice(0, 5)
    .map((p) => ({ ...p, wardrobe_gain: calculateWardrobeGain(p, wardrobe) }));
  if (db) {
    for (const p of data) {
      await db.query(
        `INSERT INTO product_snapshots(owner_id,id,platform,external_id,data,queried_at) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT(id) DO UPDATE SET data=excluded.data,queried_at=excluded.queried_at,updated_at=now() WHERE product_snapshots.owner_id=excluded.owner_id`,
        [ownerId, ownerId + ':' + p.id, p.platform, p.external_id, p, p.queried_at],
      );
    }
  }
  return {
    kind: 'product_search_result',
    data,
    cached: raw.cached,
    fetched_at: raw.fetched_at,
    blocks: data.map((p) => buildProductCard(p)),
  };
}
async function notes(services, ownerId, input) {
  const { action, params } = inspirationInput(input, ownerId);
  const provider = createJustOneInspirationProvider(gateway(services));
  const { result } = await provider.submit(
    action,
    params,
    'xiaohongshu',
    scope(ownerId),
  );
  const out = agentInspirationResult(result);
  return {
    ...out,
    blocks: (out.data ?? []).slice(0, 5).map((n) => buildInspirationCard(n)),
  };
}

async function resolveItem(db, services, ownerId, wardrobe, item) {
  const { ref_id, slot, source } = item;
  if (source === 'owned') {
    const g = wardrobe.find(
      (g) => g.id === ref_id && g.category === slot && isGarmentWearable(g),
    );
    if (!g) missing();
    await validAsset(db, g.image_asset_id, ownerId, 'garment');
    return { ...g, ...item, asset_id: g.image_asset_id };
  }
  let productId = ref_id;
  if (source === 'wishlist') {
    const saved = await one(
      db,
      'SELECT * FROM saved_items WHERE owner_id=$1 AND id=$2',
      [ownerId, requireUUID(ref_id)],
    );
    if (!saved) missing();
    productId = saved.ref_id;
    if (!present(productId)) missing();
  }
  const { product } = await productDetail(db, services, ownerId, productId, {
    preferSnapshot: true,
  });
  if (product.category && product.category !== slot) badInput();
  return { ...product, ...item };
}

// Generated proposals remain private to this turn until the user saves one.
async function lookupLook(db, context, id, wardrobe) {
  const { ownerId, taskId } = context;
  const proposal = await one(
    db,
    `SELECT look FROM tool_calls c JOIN agent_sessions s
      ON s.qoder_session_id=c.session_id AND s.owner_id=c.owner_id
      CROSS JOIN LATERAL jsonb_array_elements(COALESCE(c.result->'outfits',jsonb_build_array(c.result->'outfit'))) look
      WHERE c.owner_id=$1 AND s.task_id=$2 AND NOT c.is_error
        AND c.name IN ('create_outfit','revise_outfit') AND look->>'id'=$3
      ORDER BY (look->>'revision')::int DESC LIMIT 1`,
    [ownerId, taskId, id],
  );
  const saved = proposal
    ? null
    : await one(db, 'SELECT * FROM looks WHERE owner_id=$1 AND id=$2', [
        ownerId,
        requireUUID(id),
      ]);
  if (!proposal && !saved) missing();
  const look = proposal?.look ?? {
    ...saved.data,
    id,
    revision: saved.current_revision,
  };
  const validated = validateOutfit(look, {
    ownedGarmentIds: wardrobe.filter(isGarmentWearable).map((g) => g.id),
  });
  for (const item of validated.items) {
    if (
      item.source === 'owned' &&
      !wardrobe.some((g) => g.id === item.ref_id && g.category === item.slot)
    )
      missing();
  }
  return validated;
}
function draftLocks(context, args) {
  const locks = { ...args.locked_slots };
  for (const [slot, ref] of Object.entries(
    context.task?.input_snapshot?.draft?.slots ?? {},
  )) {
    if (!ref.locked) continue;
    if (locks[slot] && locks[slot] !== ref.ref_id)
      fail(409, 'locked_slot_changed', '不可修改锁定衣物');
    locks[slot] = ref.ref_id;
  }
  return locks;
}

function chartFrom(input, category) {
  if (input?.available !== undefined && Array.isArray(input.rows)) return input;
  const rows = input?.size_chart_tables ?? input?.rows ?? input;
  const parsed = parseSizeChart(rows, { category });
  return !parsed.available && input?.size_chart_text
    ? parseSizeChart(input.size_chart_text, { category })
    : parsed;
}
export async function sizeResult(
  db,
  ownerId,
  args,
  services,
  mode = 'recommend_size',
) {
  const { product_id: id, reference_garment_id: refId } = args;
  let product = args.product ?? { id, category: args.category };
  let chart = args.size_chart ?? args.custom_chart ?? product.size_chart;
  if (chart == null && id) {
    const detail = await productDetail(db, services, ownerId, id);
    product = detail.product;
    chart = detail.size_info;
  }
  const sizeChart = chartFrom(chart, product.category);
  if (mode === 'get_size_chart')
    return { product_id: id, size_chart: sizeChart };
  const row = await one(db, 'SELECT * FROM fit_profiles WHERE owner_id=$1', [
    ownerId,
  ]);
  const fitProfile = validateFitProfile({ ...row, owner_id: ownerId });
  let ref;
  if (refId) {
    ref =
      fitProfile.reference_garments.find(
        (g) => g.id === refId || g.garment_id === refId,
      ) ?? (await wardrobeFor(db, ownerId)).find((g) => g.id === refId);
    if (!ref || (product.category && ref.category !== product.category))
      missing();
    fitProfile.reference_garments = [ref];
  }
  if (mode === 'compare_fit') {
    const comparisons = compareSizesAgainstReference({
      referenceGarment: ref,
      sizeChart,
      fitPreference: fitProfile.fit_preference,
    }).filter((c) => args.size_labels.includes(c.size));
    return { product_id: id, reference_garment_id: refId, comparisons };
  }
  const recommendation = recommendSize({
    fitProfile,
    sizeChart,
    product,
    referenceGarmentId: refId,
    fitPreference: args.fit_preference,
  });
  const card = toSizeCardBlock(recommendation);
  return { recommendation, card, blocks: [card] };
}

export async function styleFor(db, ownerId, taskId) {
  const profile = await one(
    db,
    'SELECT * FROM style_profiles WHERE owner_id=$1',
    [ownerId],
  );
  const entries = await all(
    db,
    `SELECT * FROM memory_entries WHERE owner_id=$1
    AND (scope<>'session_only' OR evidence_refs ? $2) ORDER BY observed_at`,
    [ownerId, 'task:' + taskId],
  );
  const memories = mergeMemoryEntries(
    entries.map((e) => ({
      ...e,
      confidence: e.confidence == null ? null : Number(e.confidence),
    })),
  );
  return validateStyleProfile({ ...profile, owner_id: ownerId, memories });
}
async function preference(db, context, args) {
  const { ownerId, taskId } = context;
  const { operation, memory_id } = args;
  if (operation !== 'save' && !memory_id) badInput();
  await db.query(
    'INSERT INTO style_profiles(owner_id,id) VALUES($1,$2) ON CONFLICT(owner_id) DO NOTHING',
    [ownerId, randomUUID()],
  );
  await db.query('SELECT id FROM style_profiles WHERE owner_id=$1 FOR UPDATE', [
    ownerId,
  ]);
  const previous = memory_id
    ? await one(
        db,
        `SELECT * FROM memory_entries WHERE owner_id=$1 AND id=$2
      AND (scope<>'session_only' OR evidence_refs ? $3) FOR UPDATE`,
        [ownerId, requireUUID(memory_id), 'task:' + taskId],
      )
    : null;
  if (memory_id && !previous) missing();
  if (
    previous &&
    (!canMemoryOverride(args, previous) ||
      (args.kind === 'inferred' && previous.status === 'revoked'))
  )
    fail(409, 'explicit_preference_protected', '推断不可覆盖用户的明确决定');
  if (operation !== 'save' && args.kind !== 'explicit') badInput();
  if (
    operation === 'confirm' &&
    (previous.status !== 'pending_confirmation' ||
      args.statement.trim() !== previous.statement)
  )
    badInput();
  const refs = (args.evidence_refs ?? previous?.evidence_refs ?? []).filter(
    (r) => !r.startsWith('task:'),
  );
  const entry = validateMemoryEntry({
    ...args,
    id: previous?.id ?? randomUUID(),
    statement: operation === 'revoke' ? previous.statement : args.statement,
    evidence_refs: refs,
    status: operation === 'revoke' ? 'revoked' : undefined,
  });
  if (entry.scope === 'session_only')
    entry.evidence_refs.push('task:' + taskId);
  const [memory] = mergeMemoryEntries([entry]);
  const values = [
    ownerId,
    memory.id,
    memory.layer,
    memory.kind,
    memory.scope,
    memory.status,
    memory.statement,
    JSON.stringify(memory.evidence_refs),
    memory.confidence,
    memory.observed_at,
    memory.expires_at,
    memory.revoked_at,
  ];
  if (previous)
    await db.query(
      `UPDATE memory_entries SET layer=$3,kind=$4,scope=$5,status=$6,statement=$7,
    evidence_refs=$8,confidence=$9,observed_at=$10,expires_at=$11,revoked_at=$12,updated_at=now()
    WHERE owner_id=$1 AND id=$2`,
      values,
    );
  else
    await db.query(
      `INSERT INTO memory_entries(owner_id,id,layer,kind,scope,status,statement,evidence_refs,confidence,observed_at,expires_at,revoked_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      values,
    );
  await db.query(
    `UPDATE style_profiles SET revision=revision+1,updated_at=now()
    ${operation === 'revoke' ? ",style_dna='[]',common_formulas='[]',signature_garments='[]',representative_palette='[]',last_dream_at=NULL" : ''}
    WHERE owner_id=$1`,
    [ownerId],
  );
  return { operation, memory };
}

function rule(frequency, localTime) {
  if (frequency === 'daily') return localTime;
  if (frequency === 'weekly') return 'MON ' + localTime;
  if (/^every_[1-9]\d{0,3}h$/.test(frequency)) return frequency;
  if (/^(MON|TUE|WED|THU|FRI|SAT|SUN)$/.test(frequency))
    return frequency + ' ' + localTime;
  badInput();
}
export function scheduleConfig(row) {
  const end = row.cadence_label?.split(' · 至 ')[1];
  return validateScheduleConfig({
    ...row,
    enabled: !row.paused,
    cron_or_time: row.cron_or_time ?? row.cron_or_rule,
    conditions:
      row.conditions ??
      (Array.isArray(row.constraints)
        ? { keywords: row.constraints, ends_at: end }
        : (row.constraints ?? {})),
  });
}
export function nextRun(config) {
  const next = computeNextRunAt(config);
  const end = config.conditions.ends_at;
  return end && Date.parse(next) > Date.parse(end) ? null : next;
}
async function scheduleTool(db, ownerId, args, runtime) {
  const id = args.schedule_id ? requireUUID(args.schedule_id) : randomUUID();
  const existing = args.schedule_id
    ? await one(
        db,
        'SELECT * FROM schedules WHERE owner_id=$1 AND id=$2 FOR UPDATE',
        [ownerId, id],
      )
    : null;
  if (args.schedule_id && !existing) missing();
  if (
    args.action === 'edit'
      ? !Object.keys(args.changes ?? {}).length
      : args.changes !== undefined
  )
    badInput();
  if (args.action === 'cancel') {
    await db.query('DELETE FROM schedules WHERE owner_id=$1 AND id=$2', [
      ownerId,
      id,
    ]);
    return { schedule_id: id, status: 'cancelled' };
  }
  if (args.action === 'run_now' && existing.paused)
    fail(409, 'schedule_paused', '请先恢复计划');
  if (args.action === 'run_now' && runtime.qoderMode === 'forward' && scheduledTasks[existing.kind]) {
    if (!runtime.schedulerEnabled) fail(409, 'schedule_paused', '请先启用计划');
    const taskId = randomUUID();
    await db.query(
      'INSERT INTO tasks(owner_id,id,type,schedule_id,input_snapshot) VALUES($1,$2,$3,$4,$5)',
      [ownerId, taskId, scheduledTasks[existing.kind], id, {
        schedule_id: id, schedule_revision: existing.revision, forward_manual: true,
      }],
    );
    return { schedule: existing, task_id: taskId, card: buildTaskCard(existing) };
  }
  const edits = existing ? (args.changes ?? {}) : args;
  const [cadence, end] = existing?.cadence_label?.split(' · 至 ') ?? [];
  const frequency = edits.frequency ?? cadence ?? 'daily';
  const time = edits.local_time ?? existing?.cron_or_rule.slice(-5);
  const cron_or_rule =
    edits.frequency || edits.local_time
      ? rule(frequency, time)
      : existing.cron_or_rule;
  const budget = edits.max_added_budget_fen ?? existing?.budget_cap_fen ?? null;
  if (budget > 2147483647) badInput();
  const paused =
    args.action === 'pause' || (args.action === 'edit' && existing.paused);
  const conditions = { keywords: existing?.constraints ?? [], ends_at: end };
  if (edits.ends_at) {
    if (
      !Number.isFinite(Date.parse(edits.ends_at)) ||
      Date.parse(edits.ends_at) <= Date.now()
    )
      badInput();
    conditions.ends_at = new Date(edits.ends_at).toISOString();
  }
  const kind = existing?.kind ?? args.kind;
  const goal = edits.instructions ?? existing?.goal ?? kind;
  const timezone = edits.timezone ?? existing?.timezone;
  const config = scheduleConfig({
    kind,
    timezone,
    cron_or_rule,
    conditions,
    paused,
  });
  const next = nextRun(config);
  if (!paused && !next) badInput();
  // Keep the API's constraints array reserved for delegation keywords.
  const label = conditions.ends_at
    ? frequency + ' · 至 ' + conditions.ends_at
    : frequency;
  const values = [
    ownerId,
    id,
    kind,
    existing?.title ?? goal.slice(0, 120),
    goal,
    label,
    cron_or_rule,
    timezone,
    budget,
    JSON.stringify(conditions.keywords),
    paused,
    next,
  ];
  const schedule = await one(
    db,
    existing
      ? `UPDATE schedules SET kind=$3,title=$4,goal=$5,cadence_label=$6,cron_or_rule=$7,timezone=$8,budget_cap_fen=$9,
      constraints=$10,paused=$11,next_run_at=$12,revision=revision+1,updated_at=now() WHERE owner_id=$1 AND id=$2 RETURNING *`
      : `INSERT INTO schedules(owner_id,id,kind,title,goal,cadence_label,cron_or_rule,timezone,budget_cap_fen,constraints,paused,next_run_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    values,
  );
  let task_id;
  if (args.action === 'run_now') {
    const type = {
      daily_outfit: 'proactive_daily',
      weekly_buyer: 'proactive_buyer',
      long_term_delegation: 'long_term_delegation',
      price_drop: 'long_term_delegation',
      travel_packing: 'travel_packing',
      weather_alert: 'proactive_daily',
      idle_activation: 'wardrobe_diagnosis',
      monthly_review: 'dream_review',
      growth_plan_checkin: 'wardrobe_diagnosis',
      care_reminder: 'wardrobe_diagnosis',
    }[kind];
    task_id = randomUUID();
    await db.query(
      'INSERT INTO tasks(owner_id,id,type,schedule_id,input_snapshot) VALUES($1,$2,$3,$4,$5)',
      [ownerId, task_id, type, id, { schedule_id: id, run_now: true }],
    );
  }
  return { schedule, task_id, card: buildTaskCard(schedule) };
}

export async function executeMuse2Tool({
  call,
  context,
  db,
  config = {},
  services = {},
}) {
  const { ownerId, taskId, task } = context ?? {};
  if (
    !present(ownerId) ||
    !present(taskId) ||
    (task && (task.id !== taskId || task.owner_id !== ownerId)) ||
    (context.session?.owner_id && context.session.owner_id !== ownerId) ||
    (context.session?.task_id && context.session.task_id !== taskId)
  )
    badInput();
  const { name, input: a } = call ?? {};
  if (
    ['create_tryon', 'create_schedule', 'manage_schedule'].includes(name) &&
    a?.confirmed !== true
  )
    fail(422, 'confirmation_required', '请先确认操作');
  if (!validators.get(name)?.(a) || !validStrings(a)) badInput();
  const wardrobe = () => wardrobeFor(db, ownerId);
  const profile = () => styleFor(db, ownerId, taskId);
  switch (name) {
    case 'get_wardrobe': {
      const garments = (await wardrobe()).filter(
        (g) =>
          (!a.wearable_only || isGarmentWearable(g)) &&
          (!a.category || g.category === a.category) &&
          (!a.garment_ids || a.garment_ids.includes(g.id)),
      );
      return { garments };
    }
    case 'create_outfit': {
      const owned = await wardrobe();
      const lockedSlots = draftLocks(context, a);
      for (const [slot, id] of Object.entries(lockedSlots))
        if (
          !owned.some(
            (g) => g.id === id && g.category === slot && isGarmentWearable(g),
          )
        )
          missing();
      const candidateProducts = [];
      for (const id of a.candidate_product_ids ?? [])
        candidateProducts.push(
          (
            await productDetail(db, services, ownerId, id, {
              preferSnapshot: true,
            })
          ).product,
        );
      return generateThreeTierOutfits({
        wardrobe: owned,
        scene: a.scene,
        occasion: a.occasion,
        lockedSlots,
        candidateProducts,
        maxAddedBudgetFen: a.max_added_budget_fen,
        styleProfile: await profile(),
      });
    }
    case 'revise_outfit': {
      const owned = await wardrobe();
      const outfit = await lookupLook(db, context, a.outfit_id, owned);
      if (outfit.revision !== a.revision)
        fail(409, 'revision_conflict', '搭配版本已更新');
      const lockedSlots = draftLocks(context, a);
      if (
        outfit.locked_slots.includes(a.replacement.slot) ||
        lockedSlots[a.replacement.slot]
      )
        fail(409, 'locked_slot_changed', '不可替换锁定衣物');
      const replacementItem = await resolveItem(
        db,
        services,
        ownerId,
        owned,
        a.replacement,
      );
      const revised = reviseOutfitLook({
        outfit,
        wardrobe: owned,
        swapSlot: a.replacement.slot,
        replacementItem,
        lockedSlots,
        maxAddedBudgetFen: personalBudget(await profile(), a.max_added_budget_fen),
      });
      return { outfit: revised, card: buildOutfitCard(revised) };
    }
    case 'analyze_wardrobe':
      return diagnoseWardrobe({
        wardrobe: await wardrobe(),
        wearFeedback: await feedbackFor(db, ownerId),
        budgetFen: personalBudget(await profile(), a.max_added_budget_fen),
      });
    case 'compare_outfits': {
      const owned = await wardrobe(),
        looks = [];
      for (const id of a.outfit_ids)
        looks.push(await lookupLook(db, context, id, owned));
      return compareTryonLooks({ looks, occasion: a.occasion });
    }
    case 'create_tryon':
    case 'open_realtime_tryon': {
      const photo = name === 'create_tryon';
      if (photo) await validAsset(db, a.person_asset_id, ownerId, 'person');
      const owned = await wardrobe(),
        items = [];
      for (const item of a.items ?? [])
        items.push(await resolveItem(db, services, ownerId, owned, item));
      if (photo)
        return planMixedPhotoTryon({
          person: { kind: 'person', asset_id: a.person_asset_id },
          items,
        });
      // Camera permission and the live connection stay in the authenticated fitting room.
      const manager = new RealtimeFittingSessionManager({
        ikawnClient: services.ikawn,
      });
      const { session } = await manager.createSession({
        items,
        liveInferenceConfirmed: false,
      });
      const configured =
        config.ikawnEnabled === true &&
        config.realtimeTryonEnabled === true &&
        (!config.realtimeTryonProvider ||
          config.realtimeTryonProvider === 'ikawn');
      const live_requested = a.live_inference_confirmed === true && configured;
      return {
        ...session,
        configured,
        live_requested,
        truthful_fit_notice: FIT_NOTICE,
        instructions:
          '请在试衣间授权摄像头并确认额度后开启实时试穿，退出时结束会话。',
        card: buildTryOnCard(session),
      };
    }
    case 'get_tryon_result': {
      const row = await one(
        db,
        "SELECT id,status,result,error FROM tasks WHERE owner_id=$1 AND id=$2 AND type='tryon'",
        [ownerId, requireUUID(a.task_id)],
      );
      return row ?? missing();
    }
    case 'search_inspirations':
    case 'read_inspiration': {
      if (!services.justoneapi && context.session && task) {
        const prepared = await prepareInspirationTool(
          db,
          task,
          context.session,
          {
            ...call,
            name: name === 'read_inspiration' ? 'read_inspiration_note' : name,
          },
          config,
          context.prior,
        );
        return prepared.result ?? prepared;
      }
      return notes(services, ownerId, {
        ...a,
        action: name === 'read_inspiration' ? 'note' : 'search',
      });
    }
    case 'search_products': {
      const max = personalBudget(await profile(), a.max_price_fen);
      if (max === 0 || (max != null && a.min_price_fen > max))
        return { kind: 'product_search_result', data: [], blocks: [], reason: '超出添购预算' };
      return productSearch(services, ownerId, { ...a, max_price_fen: max }, await wardrobe(), db);
    }
    case 'get_product_detail':
      return productDetail(db, services, ownerId, a.product_id);
    case 'get_trends': {
      const result = await notes(services, ownerId, {
        action: 'search',
        keyword: a.topic,
      });
      const limitations = [];
      const hot = await optionalSource('热搜', limitations, () =>
        services.justoneapi.getHotSearch({ searchWord: a.topic }, scope(ownerId)));
      const hotSearches = hot?.data?.items ?? hot?.data;
      return {
        ...aggregateTrends({
          notes: result.data,
          hotSearches: Array.isArray(hotSearches) ? hotSearches : [],
        }),
        topic: a.topic,
        ...(limitations.length ? { limitations } : {}),
        sources: result.data.map(({ id, author, url }) => ({
          id,
          author,
          url,
        })),
        requested_timeframe: a.timeframe,
        requested_region: a.region,
      };
    }
    case 'get_size_chart':
    case 'recommend_size':
    case 'compare_fit':
      return sizeResult(db, ownerId, a, services, name);
    case 'get_style_profile': {
      const style_profile = await profile();
      const entries = style_profile.memories.filter(
        (e) =>
          ['active', 'pending_confirmation'].includes(e.status) &&
          (!a.layers || a.layers.includes(e.layer)),
      );
      style_profile.memories = entries;
      return {
        style_profile,
        explicit: entries.filter((e) => e.kind === 'explicit'),
        inferred: entries.filter((e) => e.kind === 'inferred'),
      };
    }
    case 'save_preference':
      return preference(db, context, a);
    case 'get_style_report': {
      const styleProfile = await profile(),
        owned = await wardrobe();
      if (a.kind === 'deep_research') {
        const limitations = [];
        const topic = a.topic?.trim() || '个人风格';
        let community, products;
        if (services.justoneapi && a.topic?.trim()) {
          const keyword = topic.slice(0, 100);
          community = await optionalSource('小红书', limitations, () =>
            notes(services, ownerId, { action: 'search', keyword }));
          products = await optionalSource('淘宝', limitations, () =>
            productSearch(services, ownerId, { keyword }, owned, db));
        }
        return runDeepResearchWorkflow({
          topic,
          limitations,
          inspirations: community?.data,
          candidateProducts: products?.data,
          wardrobe: owned,
          styleProfile,
        });
      }
      if (a.kind === 'seasonal_report')
        return buildSeasonalReport({
          ownerId,
          season: a.season,
          wardrobe: owned,
          wearFeedback: await feedbackFor(db, ownerId),
        });
      const report =
        a.kind === 'growth_plan'
          ? buildThreeMonthGrowthPlan({ styleProfile, wardrobe: owned })
          : {
              title: '风格复盘',
              report_kind: 'dream',
              profile: runDreamConsolidation({
                ownerId,
                existingProfile: styleProfile,
                wardrobe: owned,
                wearFeedback: await feedbackFor(db, ownerId),
              }),
            };
      if (report.profile)
        report.profile.memories = report.profile.memories.filter((e) =>
          ['active', 'pending_confirmation'].includes(e.status),
        );
      return { report, card: buildReportCard(report) };
    }
    case 'create_schedule':
    case 'manage_schedule':
      return scheduleTool(db, ownerId, a, config);
    default:
      badInput();
  }
}
