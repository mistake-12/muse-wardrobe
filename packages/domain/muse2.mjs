import { AppError, fail, iso, uuid } from './primitives.mjs';

export const DRAFT_SCENES = ['daily', 'weekend', 'meeting'];
export const EXTENDED_SCENES = [
  'daily',
  'weekend',
  'meeting',
  'commute',
  'date',
  'travel',
  'formal',
  'casual',
];
export const GARMENT_CATEGORIES = ['coat', 'top', 'bottom', 'shoes', 'bag'];
export const GARMENT_LIFECYCLE_STATES = ['active', 'care', 'idle', 'archived'];
export const GARMENT_SOURCES = ['manual', 'upload', 'product', 'batch_scan'];
export const MEDIA_KINDS = [
  'garment',
  'person',
  'tryon_result',
  'selfie',
  'screenshot',
  'size_chart',
  'schedule',
];

export const PRODUCT_PLATFORMS = ['taobao'];
export const PRICE_BASIS_VALUES = [
  'page',
  'list',
  'promotion',
  'sku',
  'unknown',
];

export const OUTFIT_ITEM_SOURCES = ['owned', 'wishlist', 'candidate_product'];
export const OUTFIT_TIERS = ['safe', 'breakthrough', 'advanced'];

export const MEMORY_LAYERS = [
  'base_profile',
  'explicit_preference',
  'behavioral_memory',
  'wear_feedback',
  'inferred_cognition',
];
export const MEMORY_ASSERTION_KINDS = ['explicit', 'inferred'];
export const MEMORY_SCOPES = ['session_only', 'seasonal', 'persistent'];
export const MEMORY_STATUSES = [
  'active',
  'pending_confirmation',
  'superseded',
  'revoked',
];
export const QUIZ_REACTIONS = [
  'like',
  'dislike',
  'pretty_not_me',
  'want_to_try',
  'own_similar',
];

export const FIT_PREFERENCES = [
  'slim',
  'fitted',
  'regular',
  'relaxed',
  'oversized',
  'unspecified',
];
export const FIT_CONFIDENCE_LEVELS = [
  'high',
  'medium',
  'low',
  'insufficient_data',
];
export const FIT_FEEDBACK_TAGS = [
  'just_right',
  'too_tight',
  'too_loose',
  'sleeve_long',
  'sleeve_short',
  'shoulder_tight',
  'shoulder_wide',
  'length_long',
  'length_short',
  'waist_tight',
  'waist_loose',
  'hip_tight',
  'hip_loose',
];
export const MEASUREMENT_TYPES = [
  'body_circumference',
  'garment_half_width',
  'garment_circumference',
  'length',
];

export const TASK_TYPES_V2 = [
  'styling',
  'tryon',
  'garment_extract',
  'account_deletion',
  'inspiration',
  'product_search',
  'deep_research',
  'realtime_tryon',
  'dream_review',
  'wardrobe_diagnosis',
  'size_recommendation',
  'travel_packing',
  'proactive_daily',
  'proactive_buyer',
  'long_term_delegation',
];
export const TASK_STATUSES_V2 = [
  'queued',
  'running',
  'waiting_tools',
  'needs_input',
  'awaiting_confirmation',
  'succeeded',
  'failed',
  'cancelled',
  'unconfirmed',
];
export const SCHEDULE_KINDS = [
  'daily_outfit',
  'weekly_buyer',
  'long_term_delegation',
  'weather_alert',
  'price_drop',
  'idle_activation',
  'travel_packing',
  'care_reminder',
  'monthly_review',
  'growth_plan_checkin',
];

export const DISCOVER_SUB_TABS = [
  'for_you',
  'seasonal',
  'styles',
  'shop',
  'saved',
];

export const DISCOVER_BASE_WEIGHTS = Object.freeze({
  style_match: 0.25,
  wardrobe_compatibility: 0.25,
  season_weather: 0.15,
  behavior_history: 0.15,
  community_heat: 0.1,
  exploration: 0.1,
});

export const GENERATIVE_CARD_TYPES = [
  'OutfitCard',
  'ProductCard',
  'InspirationCard',
  'ComparisonCard',
  'TryOnCard',
  'SizeCard',
  'WeatherCard',
  'CalendarCard',
  'ReportCard',
  'MemoryCard',
  'TaskCard',
];

export const CARD_STATUSES = [
  'loading',
  'partial',
  'ready',
  'empty',
  'stale',
  'error',
  'cancelled',
  'unauthorized',
];

export const ALLOWED_CARD_ACTIONS = [
  'try_on',
  'after_buying',
  'swap_item',
  'replicate_wardrobe',
  'add_to_fitting_room',
  'confirm_memory',
  'dismiss_memory',
  'correct_memory',
  'wear_outfit',
  'adopt_draft',
  'open_product',
  'check_size',
  'compare_items',
  'open_source',
  'ask_lumi',
  'toggle_schedule',
  'run_schedule_now',
  'edit_schedule',
  'start_dream',
  'submit_fit_feedback',
  'save_look',
  'start_deep_research',
  'toggle_lock_slot',
  'select_calendar_day',
  'open_diagnosis_plan',
];

export const MULTIMODAL_INTENTS = [
  'selfie_critique',
  'outfit_screenshot_replicate',
  'product_image_evaluate',
  'xhs_link_extract',
  'taobao_link_size_tryon',
  'closet_photo_batch_intake',
  'schedule_screenshot_plan',
  'voice_input',
];

export const REALTIME_TRYON_PROVIDERS = ['ikawn', 'safe_preview', 'decart'];
export const REALTIME_TRYON_EXECUTION_MODES = ['safe_preview', 'live_inference'];
export const IKAWN_CAPABILITIES = ['tryon', 'video_edit'];
export const REALTIME_TRYON_STATUSES = [
  'idle',
  'consent_required',
  'queued',
  'connecting',
  'live',
  'safe_preview',
  'ended',
];

// ---------------------------------------------------------------------------
// Money helpers (integer cents / 整数分 only — never float addition)
// ---------------------------------------------------------------------------

export function normalizeMoneyFen(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0)
    fail(400, 'invalid_money_fen', '金额必须为非负整数分');
  return value;
}

export function yuanToFen(value) {
  if (value === null || value === undefined || value === '') return null;
  const raw =
    typeof value === 'number'
      ? Number.isFinite(value)
        ? value.toFixed(2)
        : null
      : typeof value === 'string'
        ? value.trim()
        : null;
  if (raw === null || !/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(raw)) return null;
  const [whole, frac = ''] = raw.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return Number.isSafeInteger(cents) ? cents : null;
}

export function formatFenYuan(fen) {
  if (fen === null || fen === undefined) return '价格待确认';
  if (!Number.isInteger(fen) || fen < 0)
    throw new AppError(400, 'invalid_money_fen', '金额必须为非负整数分');
  const whole = Math.floor(fen / 100);
  const rem = fen % 100;
  return rem === 0 ? `¥${whole}` : `¥${whole}.${String(rem).padStart(2, '0')}`;
}

export function sumKnownFen(items) {
  if (!Array.isArray(items))
    fail(400, 'invalid_items', '待计算商品列表无效');
  const seen = new Set();
  let knownSubtotal = 0;
  const unknownIds = [];
  let counted = 0;

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!item || typeof item !== 'object') continue;
    const dedupKey =
      item.external_id ?? item.product_id ?? item.ref_id ?? item.id ?? `idx:${i}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    counted += 1;

    if (item.price_fen === null || item.price_fen === undefined) {
      unknownIds.push(String(dedupKey));
      continue;
    }
    const fen = normalizeMoneyFen(item.price_fen);
    knownSubtotal += fen;
  }

  const costComplete = unknownIds.length === 0;
  return {
    total_fen: costComplete ? knownSubtotal : null,
    known_subtotal_fen: knownSubtotal,
    cost_complete: costComplete,
    unknown_ids: unknownIds,
    unique_item_count: counted,
    currency: 'CNY',
  };
}

// ---------------------------------------------------------------------------
// 1. Garment (v2 extension preserving v1.1 fields)
// ---------------------------------------------------------------------------

export function validateGarmentLifecycleState(state) {
  if (!GARMENT_LIFECYCLE_STATES.includes(state))
    fail(400, 'invalid_lifecycle_state', '衣物状态必须为 active/care/idle/archived');
  return state;
}

export function isGarmentWearable(garment) {
  if (!garment || garment.deleted_at) return false;
  const state = garment.lifecycle_state ?? 'active';
  return state === 'active' || state === 'idle';
}

export function publicGarmentV2(g) {
  const base = {
    id: g.id,
    name: g.name,
    category: g.category,
    ...(g.color ? { color: g.color } : {}),
    ...(g.material ? { material: g.material } : {}),
    ...(g.garment_kind ? { garment_kind: g.garment_kind } : {}),
    image_asset_id: g.image_asset_id,
    measurements: g.measurements ?? {},
    source: g.source,
    revision: g.revision,
    created_at: iso(g.created_at),
    updated_at: iso(g.updated_at),
  };
  if (g.lifecycle_state !== undefined) base.lifecycle_state = g.lifecycle_state;
  if (g.wear_count !== undefined) base.wear_count = g.wear_count;
  if (g.last_worn_at !== undefined && g.last_worn_at !== null)
    base.last_worn_at = iso(g.last_worn_at);
  if (g.brand) base.brand = g.brand;
  if (g.style_code) base.style_code = g.style_code;
  if (g.label_size) base.label_size = g.label_size;
  if (g.fit_notes) base.fit_notes = g.fit_notes;
  if (g.wash_notes) base.wash_notes = g.wash_notes;
  if (g.purchase_price_fen !== undefined && g.purchase_price_fen !== null)
    base.purchase_price_fen = g.purchase_price_fen;
  if (g.currency) base.currency = g.currency;
  if (g.care_alert) base.care_alert = g.care_alert;
  if (Array.isArray(g.tags)) base.tags = g.tags;
  if (typeof g.is_reference_garment === 'boolean')
    base.is_reference_garment = g.is_reference_garment;
  return base;
}

// ---------------------------------------------------------------------------
// 2. Product (Taobao / JustOneAPI normalized snapshot, integer cents)
// ---------------------------------------------------------------------------

const ALLOWED_PRODUCT_HOSTS = [
  'taobao.com',
  'tmall.com',
  'tmall.hk',
];
const ALLOWED_PRODUCT_IMAGE_HOSTS = [
  'alicdn.com',
  'taobaocdn.com',
  'tbcdn.cn',
];

function hostMatches(hostname, allowlist) {
  const lower = hostname.toLowerCase();
  return allowlist.some((d) => lower === d || lower.endsWith('.' + d));
}

export function safeProductUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048)
    return null;
  try {
    const u = new URL(value.trim());
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      !hostMatches(u.hostname, ALLOWED_PRODUCT_HOSTS)
    )
      return null;
    return u.href;
  } catch {
    return null;
  }
}

export function safeProductImageUrl(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048)
    return null;
  try {
    const raw = value.trim().startsWith('//') ? `https:${value.trim()}` : value.trim();
    const u = new URL(raw);
    if (
      !['https:', 'http:'].includes(u.protocol) ||
      u.username ||
      u.password ||
      u.port ||
      !hostMatches(u.hostname, ALLOWED_PRODUCT_IMAGE_HOSTS)
    )
      return null;
    u.protocol = 'https:';
    return u.href;
  } catch {
    return null;
  }
}

export function summarizeWardrobeGain({
  matched_garment_ids = [],
  combinations = [],
  duplicate_garment_ids = [],
  missing_categories = [],
} = {}) {
  const matched = [...new Set(matched_garment_ids.filter((id) => typeof id === 'string' && id))];
  const duplicates = [...new Set(duplicate_garment_ids.filter((id) => typeof id === 'string' && id))];
  const seenCombo = new Set();
  const dedupedCombos = [];
  for (const combo of Array.isArray(combinations) ? combinations : []) {
    if (!combo || typeof combo !== 'object') continue;
    const gIds = Array.isArray(combo.garment_ids)
      ? [...new Set(combo.garment_ids.filter((x) => typeof x === 'string'))].sort()
      : [];
    const key = combo.combination_id || gIds.join('|');
    if (!key || seenCombo.has(key)) continue;
    seenCombo.add(key);
    dedupedCombos.push({
      combination_id: combo.combination_id ?? key,
      title: String(combo.title ?? '新搭配组合'),
      scene: combo.scene ?? 'daily',
      garment_ids: gIds,
      rationale: String(combo.rationale ?? ''),
    });
  }
  return {
    matched_garment_ids: matched,
    matched_garment_count: matched.length,
    unlocked_outfit_count: dedupedCombos.length,
    combinations: dedupedCombos,
    duplicate_warning: duplicates.length > 0,
    duplicate_garment_ids: duplicates,
    missing_categories: [...new Set(missing_categories.filter((c) => GARMENT_CATEGORIES.includes(c)))],
  };
}

export function validateProduct(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    fail(400, 'invalid_product', '商品对象无效');
  const platform = input.platform ?? 'taobao';
  if (!PRODUCT_PLATFORMS.includes(platform))
    fail(400, 'unsupported_platform', '当前仅支持 taobao 商品来源');
  const externalId = String(input.external_id ?? '').trim();
  if (!externalId || externalId.length > 64)
    fail(400, 'invalid_external_id', '商品外部标识无效');
  const title = String(input.title ?? '').trim();
  if (!title) fail(400, 'invalid_product_title', '商品标题不能为空');
  const priceFen = normalizeMoneyFen(input.price_fen ?? null);
  const priceBasis = input.price_basis ?? (priceFen === null ? 'unknown' : 'page');
  if (!PRICE_BASIS_VALUES.includes(priceBasis))
    fail(400, 'invalid_price_basis', '商品价格口径无效');
  const currency = input.currency ?? 'CNY';
  if (currency !== 'CNY')
    fail(400, 'unsupported_currency', '当前仅支持 CNY 币种');
  const url = safeProductUrl(input.url);
  if (!url) fail(400, 'invalid_product_url', '商品来源链接不在允许域名内');
  const imageUrls = Array.isArray(input.image_urls)
    ? input.image_urls.map(safeProductImageUrl).filter(Boolean).slice(0, 8)
    : [];
  const queriedAt = input.queried_at ? iso(input.queried_at) : new Date().toISOString();

  return {
    id: input.id ?? `taobao:${externalId}`,
    platform,
    external_id: externalId,
    title: title.slice(0, 180),
    sku_summary: input.sku_summary ?? null,
    price_fen: priceFen,
    currency,
    price_basis: priceBasis,
    image_urls: imageUrls,
    url,
    shop:
      input.shop && typeof input.shop === 'object'
        ? {
            name: input.shop.name ? String(input.shop.name).slice(0, 100) : null,
            is_tmall:
              typeof input.shop.is_tmall === 'boolean' ? input.shop.is_tmall : null,
            sales_text: input.shop.sales_text
              ? String(input.shop.sales_text).slice(0, 60)
              : null,
          }
        : { name: null, is_tmall: null, sales_text: null },
    sponsored: typeof input.sponsored === 'boolean' ? input.sponsored : null,
    wardrobe_gain: summarizeWardrobeGain(input.wardrobe_gain),
    queried_at: queriedAt,
    owned: false,
  };
}

export function publicProduct(row) {
  return validateProduct(row);
}

// ---------------------------------------------------------------------------
// 3. Outfit (Mixed Wardrobe LookVersion + 3-tier + 买它之后)
// ---------------------------------------------------------------------------

export function normalizeOutfitItemSource(source) {
  if (source === 'wardrobe') return 'owned';
  if (source === 'product') return 'candidate_product';
  if (OUTFIT_ITEM_SOURCES.includes(source)) return source;
  fail(400, 'invalid_item_source', '搭配单品来源必须为 owned/wishlist/candidate_product');
}

export function validateOutfit(outfit, options = {}) {
  if (!outfit || typeof outfit !== 'object' || Array.isArray(outfit))
    fail(400, 'invalid_outfit', '搭配对象无效');
  const id = String(outfit.id ?? '').trim();
  if (!id) fail(400, 'invalid_outfit_id', '搭配标识不能为空');
  const revision = outfit.revision ?? 0;
  if (!Number.isInteger(revision) || revision < 0)
    fail(400, 'invalid_revision', '搭配版本必须为非负整数');
  const scene = outfit.scene ?? 'daily';
  if (!EXTENDED_SCENES.includes(scene))
    fail(400, 'invalid_scene', '搭配场景无效');
  const tier = outfit.tier ?? 'safe';
  if (!OUTFIT_TIERS.includes(tier))
    fail(400, 'invalid_tier', '方案层级必须为 safe/breakthrough/advanced');
  if (!Array.isArray(outfit.items) || outfit.items.length === 0)
    fail(400, 'empty_outfit_items', '搭配至少需要一件单品');

  const seenSlots = new Set();
  const ownedSet = options.ownedGarmentIds ? new Set(options.ownedGarmentIds) : null;
  const lockedSlots = new Set(Array.isArray(outfit.locked_slots) ? outfit.locked_slots : []);
  const normalizedItems = [];
  const candidateItemsForBudget = [];

  for (const rawItem of outfit.items) {
    if (!rawItem || typeof rawItem !== 'object')
      fail(400, 'invalid_outfit_item', '搭配单品格式无效');
    const slot = rawItem.slot;
    if (!GARMENT_CATEGORIES.includes(slot))
      fail(400, 'invalid_slot', `无效搭配槽位: ${String(slot)}`);
    if (seenSlots.has(slot))
      fail(422, 'duplicate_slot', `槽位 ${slot} 不能同时包含多件互斥单品`);
    seenSlots.add(slot);

    const source = normalizeOutfitItemSource(rawItem.source);
    const refId = String(rawItem.ref_id ?? '').trim();
    if (!refId) fail(400, 'invalid_ref_id', '搭配单品缺少引用标识');
    if (source === 'owned' && ownedSet && !ownedSet.has(refId))
      fail(422, 'unowned_garment', '标为已拥有的单品不在用户衣橱中');

    const priceFen =
      source === 'owned' ? 0 : normalizeMoneyFen(rawItem.price_fen ?? null);
    const normalized = {
      slot,
      source,
      ref_id: refId,
      name: String(rawItem.name ?? '').slice(0, 140),
      image_url: rawItem.image_url ?? null,
      asset_id: rawItem.asset_id ?? null,
      locked: Boolean(rawItem.locked || lockedSlots.has(slot)),
      price_fen: priceFen,
      currency: 'CNY',
    };
    normalizedItems.push(normalized);
    if (source !== 'owned') candidateItemsForBudget.push(normalized);
  }

  if (options.requiredLockedSlots) {
    for (const [slot, requiredRefId] of Object.entries(options.requiredLockedSlots)) {
      const match = normalizedItems.find((item) => item.slot === slot);
      if (!match || match.ref_id !== requiredRefId)
        fail(422, 'locked_slot_changed', `已锁定的槽位 ${slot} 不可被替换`);
    }
  }

  const budget = sumKnownFen(candidateItemsForBudget);
  if (
    options.maxAddedBudgetFen !== undefined &&
    options.maxAddedBudgetFen !== null
  ) {
    const cap = normalizeMoneyFen(options.maxAddedBudgetFen);
    if (budget.known_subtotal_fen > cap)
      fail(422, 'budget_exceeded', '新增商品预算超出用户设定上限');
  }

  const evidence = Array.isArray(outfit.unlocked_evidence)
    ? outfit.unlocked_evidence.map((e, idx) => ({
        combination_id: String(e.combination_id ?? `combo-${idx + 1}`),
        title: String(e.title ?? '新组合'),
        scene: e.scene ?? scene,
        garment_ids: Array.isArray(e.garment_ids) ? e.garment_ids.map(String) : [],
        rationale: String(e.rationale ?? ''),
      }))
    : [];

  return {
    id,
    revision,
    parent_revision:
      Number.isInteger(outfit.parent_revision) ? outfit.parent_revision : null,
    scene,
    tier,
    title: String(outfit.title ?? '').slice(0, 120),
    items: normalizedItems,
    locked_slots: normalizedItems.filter((i) => i.locked).map((i) => i.slot),
    owned_count: normalizedItems.filter((i) => i.source === 'owned').length,
    candidate_count: candidateItemsForBudget.length,
    added_budget_fen: budget.total_fen,
    known_subtotal_fen: budget.known_subtotal_fen,
    cost_complete: budget.cost_complete,
    currency: 'CNY',
    unlocked_combinations_count:
      Number.isInteger(outfit.unlocked_combinations_count)
        ? Math.max(outfit.unlocked_combinations_count, evidence.length)
        : evidence.length,
    unlocked_evidence: evidence,
    rationale: String(outfit.rationale ?? ''),
    tradeoff: outfit.tradeoff ? String(outfit.tradeoff) : null,
    styling_tip: outfit.styling_tip ? String(outfit.styling_tip) : null,
    created_at: outfit.created_at ? iso(outfit.created_at) : new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 4. StyleProfile (5-layer memory, explicit vs inferred, Style DNA, growth plan)
// ---------------------------------------------------------------------------

export function validateMemoryEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry))
    fail(400, 'invalid_memory_entry', '记忆条目无效');
  if (!MEMORY_LAYERS.includes(entry.layer))
    fail(400, 'invalid_memory_layer', '记忆层级无效');
  if (!MEMORY_ASSERTION_KINDS.includes(entry.kind))
    fail(400, 'invalid_memory_kind', '记忆必须区分 explicit 或 inferred');
  const scope = entry.scope ?? (entry.kind === 'explicit' ? 'persistent' : 'seasonal');
  if (!MEMORY_SCOPES.includes(scope))
    fail(400, 'invalid_memory_scope', '记忆适用范围无效');
  const status =
    entry.status ?? (entry.kind === 'explicit' ? 'active' : 'pending_confirmation');
  if (!MEMORY_STATUSES.includes(status))
    fail(400, 'invalid_memory_status', '记忆状态无效');
  const statement = String(entry.statement ?? '').trim();
  if (!statement || statement.length > 500)
    fail(400, 'invalid_memory_statement', '记忆内容须为 1–500 字');
  const evidenceRefs = Array.isArray(entry.evidence_refs)
    ? entry.evidence_refs.filter((r) => typeof r === 'string' && r.trim())
    : [];
  const confidence =
    entry.kind === 'explicit'
      ? 1
      : typeof entry.confidence === 'number' &&
          entry.confidence >= 0 &&
          entry.confidence <= 1
        ? Number(entry.confidence.toFixed(3))
        : null;
  if (entry.kind === 'inferred') {
    if (confidence === null)
      fail(400, 'missing_inference_confidence', 'AI 推测必须提供 0–1 置信度');
    if (evidenceRefs.length === 0)
      fail(400, 'missing_inference_evidence', 'AI 推测必须附带至少一条证据引用');
  }
  return {
    id: String(entry.id ?? ''),
    layer: entry.layer,
    kind: entry.kind,
    scope,
    status,
    statement,
    evidence_refs: evidenceRefs,
    confidence,
    observed_at: entry.observed_at ? iso(entry.observed_at) : new Date().toISOString(),
    expires_at: entry.expires_at ? iso(entry.expires_at) : null,
    revoked_at: entry.revoked_at ? iso(entry.revoked_at) : null,
  };
}

export function canMemoryOverride(candidate, existing) {
  if (!existing || existing.status === 'revoked') return true;
  if (existing.kind === 'explicit' && candidate.kind === 'inferred') return false;
  return true;
}

export function validateStyleProfile(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile))
    fail(400, 'invalid_style_profile', '风格档案无效');
  const revision = profile.revision ?? 0;
  if (!Number.isInteger(revision) || revision < 0)
    fail(400, 'invalid_revision', '风格档案版本号无效');

  const memories = Array.isArray(profile.memories)
    ? profile.memories.map(validateMemoryEntry)
    : [];

  const styleDna = Array.isArray(profile.style_dna)
    ? profile.style_dna.map((axis) => {
        const score = Number(axis.score);
        if (!axis.label || !Number.isFinite(score) || score < 0 || score > 100)
          fail(400, 'invalid_style_dna', 'Style DNA 分数须为 0–100');
        return {
          id: String(axis.id ?? axis.label),
          label: String(axis.label),
          score: Math.round(score),
        };
      })
    : [];

  const palette = Array.isArray(profile.representative_palette)
    ? profile.representative_palette.map((c) => ({
        name: String(c.name ?? ''),
        hex: /^#[0-9a-fA-F]{6}$/.test(String(c.hex ?? '')) ? c.hex : '#242224',
      }))
    : [];

  return {
    owner_id: profile.owner_id ?? null,
    revision,
    base_profile: profile.base_profile ?? {},
    memories,
    style_dna: styleDna,
    representative_palette: palette,
    signature_garments: Array.isArray(profile.signature_garments)
      ? profile.signature_garments.map(String)
      : [],
    common_formulas: Array.isArray(profile.common_formulas)
      ? profile.common_formulas.map(String)
      : [],
    growth_plan: profile.growth_plan ?? null,
    last_dream_at: profile.last_dream_at ? iso(profile.last_dream_at) : null,
    updated_at: profile.updated_at ? iso(profile.updated_at) : new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 5. FitProfile (3-Archive Size Consultant & deterministic cm delta)
// ---------------------------------------------------------------------------

export function toCentimeters(value, unit = 'cm') {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)
    fail(400, 'invalid_measurement', '尺寸数值必须为正数');
  if (unit === 'cm') return Math.round(value * 10) / 10;
  if (unit === 'inch') return Math.round(value * 2.54 * 10) / 10;
  fail(400, 'invalid_measurement_unit', '尺寸单位仅支持 cm 或 inch');
}

export function normalizeGarmentMeasurement(m) {
  if (!m || typeof m !== 'object')
    fail(400, 'invalid_measurement', '测量记录无效');
  if (!MEASUREMENT_TYPES.includes(m.measurement_type))
    fail(400, 'invalid_measurement_type', '测量类型必须区分人体围度与成衣平铺/整围');
  const cm = m.value === null ? null : toCentimeters(m.value, m.unit ?? 'cm');
  return {
    value_cm: cm,
    raw_value: m.value,
    unit: m.unit ?? 'cm',
    measurement_type: m.measurement_type,
    source: String(m.source ?? 'user'),
  };
}

export function compareGarmentToSizeRow(
  referenceMeasurements = {},
  candidateMeasurements = {},
  dimensions = ['chest', 'length', 'shoulder', 'sleeve'],
) {
  const deltas = [];
  const missingFields = [];

  for (const key of dimensions) {
    const refRaw = referenceMeasurements[key];
    const candRaw = candidateMeasurements[key];

    const refObj =
      refRaw && typeof refRaw === 'object'
        ? normalizeGarmentMeasurement(refRaw)
        : typeof refRaw === 'number'
          ? { value_cm: toCentimeters(refRaw, 'cm'), measurement_type: 'garment_circumference' }
          : null;
    const candObj =
      candRaw && typeof candRaw === 'object'
        ? normalizeGarmentMeasurement(candRaw)
        : typeof candRaw === 'number'
          ? { value_cm: toCentimeters(candRaw, 'cm'), measurement_type: 'garment_circumference' }
          : null;

    if (!refObj || refObj.value_cm === null || !candObj || candObj.value_cm === null) {
      missingFields.push(key);
      deltas.push({
        key,
        reference_cm: refObj?.value_cm ?? null,
        candidate_cm: candObj?.value_cm ?? null,
        delta_cm: null,
        label: '未知',
      });
      continue;
    }

    if (
      refObj.measurement_type === 'body_circumference' ||
      candObj.measurement_type === 'body_circumference'
    ) {
      fail(
        422,
        'incompatible_measurement_type',
        `字段 ${key} 不能将人体净围度与成衣尺寸直接相减`,
      );
    }

    const refCm =
      refObj.measurement_type === 'garment_half_width' &&
      candObj.measurement_type === 'garment_circumference'
        ? Math.round(refObj.value_cm * 2 * 10) / 10
        : refObj.value_cm;
    const candCm =
      candObj.measurement_type === 'garment_half_width' &&
      refObj.measurement_type === 'garment_circumference'
        ? Math.round(candObj.value_cm * 2 * 10) / 10
        : candObj.value_cm;

    const delta = Math.round((candCm - refCm) * 10) / 10;
    const label =
      delta === 0 ? '相同' : delta > 0 ? `+${delta}cm` : `${delta}cm`;
    deltas.push({
      key,
      reference_cm: refCm,
      candidate_cm: candCm,
      delta_cm: delta,
      label,
    });
  }

  return { deltas, missing_fields: missingFields };
}

const feedbackMeasurementKeys = ['chestCm', 'waistCm', 'hipCm', 'shoulderCm', 'lengthCm', 'sleeveCm', 'footLengthCm'];

function feedbackMeasurements(values) {
  if (!values || typeof values !== 'object') return undefined;
  const result = {};
  for (const key of feedbackMeasurementKeys) {
    const value = values[key];
    if (value == null) continue;
    if (!Number.isFinite(value) || value <= 0 || value > 300) fail(400, 'invalid_measurement', '反馈尺寸须为有效厘米数');
    result[key] = value;
  }
  return result;
}

export function validateFitProfile(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile))
    fail(400, 'invalid_fit_profile', '合身档案无效');
  const fitPreference = profile.fit_preference ?? 'unspecified';
  if (!FIT_PREFERENCES.includes(fitPreference))
    fail(400, 'invalid_fit_preference', '松紧偏好无效');
  const revision = profile.revision ?? 0;
  if (!Number.isInteger(revision) || revision < 0)
    fail(400, 'invalid_revision', '合身档案版本号无效');

  const feedbackHistory = Array.isArray(profile.fit_feedback)
    ? profile.fit_feedback.map((item) => {
        const tags = Array.isArray(item.tags) ? item.tags : [];
        for (const t of tags)
          if (!FIT_FEEDBACK_TAGS.includes(t))
            fail(400, 'invalid_fit_feedback_tag', `无效尺码反馈标签: ${String(t)}`);
        return {
          id: String(item.id ?? ''),
          garment_or_product_id: String(item.garment_or_product_id ?? ''),
          ...(item.item_name ? { item_name: String(item.item_name).slice(0,160) } : {}),
          ...(GARMENT_CATEGORIES.includes(item.category) ? { category: item.category } : {}),
          ...(FIT_PREFERENCES.includes(item.fit_preference) ? { fit_preference: item.fit_preference } : {}),
          ...(item.purchased_measurements_cm ? { purchased_measurements_cm: feedbackMeasurements(item.purchased_measurements_cm) } : {}),
          ...(item.base_target_cm ? { base_target_cm: feedbackMeasurements(item.base_target_cm) } : {}),
          ...(item.chart_revision ? { chart_revision: String(item.chart_revision).slice(0,128) } : {}),
          ...(item.shoe_length_basis === 'inner_length' || item.shoe_length_basis === 'recommended_foot' ? { shoe_length_basis: item.shoe_length_basis } : {}),
          ...(item.status ? { status: item.status === 'revoked' ? 'revoked' : 'active' } : {}),
          ...(item.updated_at ? { updated_at: iso(item.updated_at) } : {}),
          size_label: item.size_label ? String(item.size_label) : null,
          tags,
          notes: item.notes ? String(item.notes).slice(0, 500) : '',
          recorded_at: item.recorded_at
            ? iso(item.recorded_at)
            : new Date().toISOString(),
        };
      })
    : [];

  return {
    owner_id: profile.owner_id ?? null,
    revision,
    body_measurements: profile.body_measurements ?? {},
    fit_preference: fitPreference,
    reference_garments: Array.isArray(profile.reference_garments)
      ? profile.reference_garments
      : [],
    fit_feedback: feedbackHistory,
    updated_at: profile.updated_at ? iso(profile.updated_at) : new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 6. AgentTask, Discover 6-Factor Weights & 11 Generative UI Cards
// ---------------------------------------------------------------------------

export function computeDiscoverWeights(explorationRatio = 0.5) {
  const ratio = Number(explorationRatio);
  if (!Number.isFinite(ratio) || ratio < 0 || ratio > 1)
    fail(400, 'invalid_exploration_ratio', '探索比例必须在 0 到 1 之间');

  // Anchor at 0.5 -> exact baseline 25/25/15/15/10/10.
  // Moving towards 0 increases familiarity (style + behavior), moving towards 1 increases exploration + heat.
  const delta = ratio - 0.5; // -0.5 .. +0.5
  const exploration = Number((0.1 + delta * 0.16).toFixed(4)); // 0.02 .. 0.18
  const communityHeat = Number((0.1 + delta * 0.04).toFixed(4)); // 0.08 .. 0.12
  const styleMatch = Number((0.25 - delta * 0.12).toFixed(4)); // 0.31 .. 0.19
  const behaviorHistory = Number((0.15 - delta * 0.08).toFixed(4)); // 0.19 .. 0.11
  const wardrobeCompatibility = 0.25;
  const seasonWeather = Number(
    (
      1 -
      (styleMatch +
        wardrobeCompatibility +
        behaviorHistory +
        communityHeat +
        exploration)
    ).toFixed(4),
  );

  return {
    style_match: styleMatch,
    wardrobe_compatibility: wardrobeCompatibility,
    season_weather: seasonWeather,
    behavior_history: behaviorHistory,
    community_heat: communityHeat,
    exploration,
  };
}

export function validateGenerativeBlock(block) {
  if (!block || typeof block !== 'object' || Array.isArray(block))
    fail(400, 'invalid_reply_block', '回复块格式无效');
  if (block.kind === 'text') {
    if (typeof block.text !== 'string')
      fail(400, 'invalid_text_block', '文本回复块缺少正文');
    return { kind: 'text', text: block.text };
  }
  if (block.kind === 'card') {
    if (!GENERATIVE_CARD_TYPES.includes(block.type))
      fail(400, 'unsupported_card_type', `不支持的卡片类型: ${String(block.type)}`);
    if (typeof block.id !== 'string' || !block.id.trim())
      fail(400, 'invalid_card_id', '卡片缺少唯一标识');
    const status = block.status ?? 'ready';
    if (!CARD_STATUSES.includes(status))
      fail(400, 'invalid_card_status', '卡片状态无效');
    const actions = Array.isArray(block.actions) ? block.actions : [];
    for (const action of actions) {
      if (!action || !ALLOWED_CARD_ACTIONS.includes(action.id))
        fail(400, 'unsupported_card_action', `不支持的卡片动作: ${String(action?.id)}`);
    }
    return {
      kind: 'card',
      id: block.id,
      type: block.type,
      rev: Number.isInteger(block.rev) ? block.rev : 1,
      status,
      title: String(block.title ?? ''),
      entity_ref: block.entity_ref ?? null,
      evidence_refs: Array.isArray(block.evidence_refs) ? block.evidence_refs : [],
      actions,
      data: block.data ?? {},
      updated_at: block.updated_at ? iso(block.updated_at) : new Date().toISOString(),
    };
  }
  fail(400, 'invalid_block_kind', '回复块类型必须为 text 或 card');
}

export function validateLumiReplyEnvelope(envelope) {
  if (!envelope || typeof envelope !== 'object')
    fail(400, 'invalid_reply_envelope', 'Lumi 回复信封无效');
  if (!Array.isArray(envelope.blocks))
    fail(400, 'invalid_reply_blocks', 'Lumi 回复必须包含 blocks 数组');
  return {
    schema_version: 1,
    reply_id: String(envelope.reply_id ?? ''),
    turn_id: String(envelope.turn_id ?? ''),
    state: envelope.state ?? 'complete',
    blocks: envelope.blocks.map(validateGenerativeBlock),
  };
}

export function validateAgentTask(task) {
  if (!task || typeof task !== 'object' || Array.isArray(task))
    fail(400, 'invalid_task', '任务对象无效');
  if (!TASK_TYPES_V2.includes(task.type))
    fail(400, 'invalid_task_type', `不支持的任务类型: ${String(task.type)}`);
  const status = task.status ?? 'queued';
  if (!TASK_STATUSES_V2.includes(status))
    fail(400, 'invalid_task_status', `不支持的任务状态: ${String(status)}`);
  if (task.id !== undefined && !uuid(task.id))
    fail(400, 'invalid_task_id', '任务标识必须为 UUID');
  return {
    id: task.id ?? null,
    type: task.type,
    status,
    stage: task.stage ?? null,
    progress:
      task.progress === null || task.progress === undefined
        ? null
        : Math.min(100, Math.max(0, Math.round(Number(task.progress)))),
    last_event_seq: Number.isInteger(task.last_event_seq) ? task.last_event_seq : 0,
    confirmation_required: Boolean(task.confirmation_required),
    confirmed_at: task.confirmed_at ? iso(task.confirmed_at) : null,
    schedule_id: task.schedule_id ?? null,
    cost_ledger: task.cost_ledger ?? null,
    reply_envelope: task.reply_envelope
      ? validateLumiReplyEnvelope(task.reply_envelope)
      : null,
    result: task.result ?? null,
    error: task.error ?? null,
    question: task.question ?? null,
    cancel_requested_at: task.cancel_requested_at
      ? iso(task.cancel_requested_at)
      : null,
    created_at: task.created_at ? iso(task.created_at) : new Date().toISOString(),
    updated_at: task.updated_at ? iso(task.updated_at) : new Date().toISOString(),
  };
}

export function publicAgentTask(t) {
  const base = {
    id: t.id,
    type: t.type,
    status: t.status,
    stage: t.stage ?? null,
    progress: t.progress ?? null,
    last_event_seq: t.last_event_seq ?? 0,
    cancel_requested_at: iso(t.cancel_requested_at) ?? null,
    result: t.result ?? null,
    error: t.error ?? null,
    question: t.question ?? null,
    created_at: iso(t.created_at),
    updated_at: iso(t.updated_at),
  };
  if (t.confirmation_required !== undefined)
    base.confirmation_required = Boolean(t.confirmation_required);
  if (t.confirmed_at) base.confirmed_at = iso(t.confirmed_at);
  if (t.schedule_id) base.schedule_id = t.schedule_id;
  if (t.cost_ledger) base.cost_ledger = t.cost_ledger;
  if (t.reply_envelope) base.reply_envelope = t.reply_envelope;
  return base;
}

// ---------------------------------------------------------------------------
// 7. Realtime Virtual Try-On Session (iKawn Mirror + Safe Preview Guard)
// ---------------------------------------------------------------------------

export function validateRealtimeTryonSession(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    fail(400, 'invalid_realtime_session', '实时试衣会话参数无效');
  const provider = input.provider ?? 'ikawn';
  if (!REALTIME_TRYON_PROVIDERS.includes(provider))
    fail(400, 'unsupported_tryon_provider', '实时试衣供应商必须为 ikawn/safe_preview/decart');
  const capability = input.capability ?? 'tryon';
  if (!IKAWN_CAPABILITIES.includes(capability))
    fail(400, 'invalid_ikawn_capability', 'iKawn 能力必须为 tryon 或 video_edit');
  const executionMode = input.execution_mode ?? 'safe_preview';
  if (!REALTIME_TRYON_EXECUTION_MODES.includes(executionMode))
    fail(400, 'invalid_execution_mode', '实时试衣模式必须为 safe_preview 或 live_inference');

  const liveQuotaConfirmed = Boolean(input.live_quota_confirmed);
  const cameraConsent = Boolean(input.camera_consent);
  if (executionMode === 'live_inference') {
    if (!liveQuotaConfirmed)
      fail(
        422,
        'live_quota_confirmation_required',
        '开启真实 iKawn 实时推理前须经用户二次确认额度消耗',
      );
    if (!cameraConsent)
      fail(422, 'camera_consent_required', '开启实时试衣须先确认摄像头授权');
  }

  const prompt =
    input.prompt === undefined || input.prompt === null
      ? null
      : String(input.prompt).trim().slice(0, 300) || null;

  return {
    provider,
    capability,
    execution_mode: executionMode,
    live_quota_confirmed: liveQuotaConfirmed,
    camera_consent: cameraConsent,
    model: input.model ? String(input.model).slice(0, 64) : null,
    queue: input.queue !== false,
    look_id: input.look_id ? String(input.look_id).slice(0, 128) : null,
    initial_slot: input.initial_slot ? String(input.initial_slot).slice(0, 32) : 'full_outfit',
    initial_item_id: input.initial_item_id ? String(input.initial_item_id).slice(0, 128) : null,
    reference_image_url: input.reference_image_url ? String(input.reference_image_url).slice(0, 2048) : null,
    reference_asset_id: input.reference_asset_id ?? null,
    prompt,
  };
}

export function validateRealtimeTryonSwitch(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    fail(400, 'invalid_realtime_switch', '换装指令无效');
  const slot = input.slot ? String(input.slot).slice(0, 32) : null;
  const itemId = input.item_id ? String(input.item_id).slice(0, 128) : null;
  const referenceImageUrl = input.reference_image_url
    ? String(input.reference_image_url).slice(0, 2048)
    : null;
  const referenceAssetId = input.reference_asset_id ?? null;
  const prompt =
    input.prompt ?? input.voice_prompt
      ? String(input.prompt ?? input.voice_prompt).trim().slice(0, 300)
      : null;

  if (!itemId && !referenceImageUrl && !referenceAssetId && !prompt)
    fail(400, 'empty_realtime_switch', '请提供参考衣物或微调指令');

  return {
    slot,
    item_id: itemId,
    reference_image_url: referenceImageUrl,
    reference_asset_id: referenceAssetId,
    prompt,
  };
}
