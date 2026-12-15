import { randomUUID, createHash } from 'node:crypto';
import {
  validateMemoryEntry,
  canMemoryOverride,
  validateStyleProfile,
  QUIZ_REACTIONS,
  normalizeMoneyFen,
  isGarmentWearable,
} from '../domain/muse2.mjs';
import { buildMemoryCard, buildReportCard } from './cards.mjs';

const key = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 20);
function normalizeEntry(raw, now) {
  const entry = validateMemoryEntry(raw);
  entry.id ||= key([entry.layer, entry.statement]);
  const observed = Date.parse(entry.observed_at);
  if (!Number.isFinite(observed)) throw new Error('Invalid memory timestamp');
  if (!entry.expires_at && entry.scope !== 'persistent') {
    const duration = entry.scope === 'session_only' ? 3600000 : 90 * 86400000;
    entry.expires_at = new Date(observed + duration).toISOString();
  }
  if (entry.expires_at && !Number.isFinite(Date.parse(entry.expires_at)))
    throw new Error('Invalid memory expiry');
  if (entry.status === 'revoked') entry.revoked_at ??= now.toISOString();
  else if (entry.expires_at && Date.parse(entry.expires_at) <= now.getTime())
    entry.status = 'superseded';
  return entry;
}
// Session entries can be expired earlier at the actual session boundary.
export function mergeMemoryEntries(
  existingEntries = [],
  incomingEntries = [],
  { now = new Date(), endSession = false } = {},
) {
  const byId = new Map();
  for (const [index, input] of [
    ...existingEntries,
    ...incomingEntries,
  ].entries()) {
    const current = byId.get(input?.id);
    const decision =
      index >= existingEntries.length &&
      current &&
      input.kind === 'explicit' &&
      ['active', 'revoked'].includes(input.status);
    // A confirmation may carry just the decision. Do not inherit a seasonal
    // inference's expiry when promoting it to an explicit long-term fact.
    const entry = normalizeEntry(
      decision
        ? {
            layer: current.layer,
            statement: current.statement,
            evidence_refs: current.evidence_refs,
            ...input,
          }
        : input,
      now,
    );
    const previous = byId.get(entry.id);
    if (!canMemoryOverride(entry, previous)) continue;
    if (previous?.status === 'revoked' && entry.kind === 'inferred') continue;
    if (
      previous?.status === 'pending_confirmation' &&
      entry.kind === 'explicit' &&
      entry.status === 'active'
    )
      entry.evidence_refs = [
        ...new Set([...previous.evidence_refs, ...entry.evidence_refs]),
      ];
    if (
      endSession &&
      entry.scope === 'session_only' &&
      entry.status !== 'revoked'
    )
      entry.status = 'superseded';
    byId.set(entry.id, entry);
  }
  return [...byId.values()];
}
const axes = [
  ['minimal', '极简通勤', /极简|通勤|简约|衬衫|西装|minimal/i],
  ['casual', '日系休闲', /日系|休闲|宽松|casual/i],
  ['tech', '都市机能', /机能|都市|工装|tech/i],
  ['retro', '复古', /复古|学院|丹宁|retro|vintage/i],
  ['outdoor', '山系', /户外|山系|冲锋衣|outdoor/i],
];
const reactions = {
  like: ['喜欢', 30],
  dislike: ['不喜欢', -40],
  pretty_not_me: ['好看但不适合我', -25],
  want_to_try: ['想尝试', 8],
  own_similar: ['自述有类似款', 0],
};
function quizData(rows) {
  const entries = [],
    signals = [];
  const responses = new Map(
    rows.map((row) => [row.card_id ?? row.id ?? key(row), row]),
  );
  for (const raw of responses.values()) {
    const reaction = raw.reaction;
    if (!QUIZ_REACTIONS.includes(reaction)) throw new Error('无效风格测验反应');
    const label =
      raw.style_tag ??
      raw.styleTag ??
      raw.style ??
      raw.label ??
      raw.card_id ??
      raw.id;
    if (!label) throw new Error('测验缺少风格或卡片标识');
    const [action, weight] = reactions[reaction];
    const id = raw.card_id ?? raw.id ?? key(label);
    entries.push({
      id: 'quiz:' + id,
      layer: 'explicit_preference',
      kind: 'explicit',
      statement: action + ' · ' + label,
      evidence_refs: ['quiz:' + id],
    });
    signals.push([label, weight]);
  }
  return { entries, signals };
}
function dna(signals, prior = []) {
  return axes.map(([id, label, pattern]) => {
    const hits = signals.filter(([s]) => pattern.test(s));
    const baseline =
      prior.find((a) => a.id === id || a.label === label)?.score ?? 50;
    const score = hits.length
      ? 50 + hits.reduce((sum, [, weight]) => sum + weight, 0)
      : baseline;
    return { id, label, score: Math.min(100, Math.max(0, score)) };
  });
}
export function scoreStylePersonalityQuiz(reactions = []) {
  const { entries, signals } = quizData(reactions);
  const profile = validateStyleProfile({
    revision: 1,
    memories: mergeMemoryEntries([], entries),
    style_dna: dna(signals),
  });
  return {
    profile,
    card: buildMemoryCard(profile, {
      evidence_refs: profile.memories.flatMap((m) => m.evidence_refs),
    }),
  };
}
const swatches = {
  燕麦: '#E6DECC',
  海军蓝: '#1F3147',
  酒红: '#8E2937',
  薄荷: '#A7D7C5',
  灰褐: '#8C7B70',
  黑: '#161616',
  白: '#FFFFFF',
  灰: '#8E8E93',
  藏蓝: '#172839',
  蓝: '#3669AC',
  红: '#B93339',
  粉: '#EFABBB',
  绿: '#537962',
  棕: '#865B42',
  米: '#E6DECC',
  黄: '#EABB48',
  紫: '#926FA6',
  橙: '#EE812D',
  black: '#161616',
  white: '#FFFFFF',
  blue: '#3669AC',
  red: '#B93339',
  green: '#537962',
};
function palette(items) {
  const colors = new Map();
  for (const g of items) {
    const name = String(g.color ?? g.hex ?? g.color_hex ?? '');
    const raw = g.color_hex ?? g.hex ?? name;
    const hex = /^#[0-9a-f]{6}$/i.test(raw)
      ? raw.toUpperCase()
      : swatches[
          Object.keys(swatches).find((k) => name.toLowerCase().includes(k))
        ];
    if (hex)
      colors.set(hex, { name, hex, count: (colors.get(hex)?.count ?? 0) + 1 });
  }
  return [...colors.values()].sort((a, b) => b.count - a.count).slice(0, 5);
}
function idsOf(row) {
  const ids = row.garment_ids ?? (row.garment_id ? [row.garment_id] : []);
  const items =
    row.items ?? row.outfit?.items ?? Object.values(row.snapshot?.slots ?? {});
  return [
    ...new Set([
      ...ids,
      ...items
        .filter(
          (i) => i && (!i.source || ['owned', 'wardrobe'].includes(i.source)),
        )
        .map((i) => i.ref_id ?? i.id),
    ]),
  ].filter(Boolean);
}
const scope = (rows, owner) =>
  rows.filter((r) => !r.deleted_at && (!r.owner_id || r.owner_id === owner));
const worn = (row) => row.actually_worn !== false && row.worn !== false;
const describe = (g) =>
  [g.name, g.color, g.material, g.fit_notes, g.style, g.style_tag, ...(g.tags ?? [])].join(' ');
export function runDreamConsolidation({
  ownerId,
  existingProfile,
  conversations = [],
  wearFeedback = [],
  wardrobe = [],
  quizReactions = [],
}) {
  const previous = validateStyleProfile(existingProfile ?? {});
  const owner = ownerId ?? previous.owner_id;
  if (previous.owner_id && previous.owner_id !== owner)
    throw new Error('风格档案归属不匹配');
  const owned = scope(wardrobe, owner).filter(
    (g) =>
      isGarmentWearable(g) &&
      g.owned !== false &&
      !['wishlist', 'candidate_product'].includes(g.source),
  );
  const byId = new Map(owned.map((g) => [g.id, g]));
  const signals = [];
  const { entries } = quizData(
    scope(quizReactions, owner).filter((r) => r.consent_to_memory !== false),
  );
  const feedback = scope(wearFeedback, owner).filter(
    (r) => r.consent_to_memory !== false,
  );
  const wornItems = [],
    formulas = new Map(),
    counts = new Map();
  const now = new Date().toISOString();
  for (const row of scope(conversations, owner)) {
    if (
      row.consent_to_memory === false ||
      row.scope === 'session_only' ||
      (row.role && row.role !== 'user')
    )
      continue;
    const statement = row.statement ?? row.text ?? row.content;
    if (typeof statement !== 'string' || !statement.trim()) continue;
    const id = 'conversation:' + (row.id ?? key(statement));
    const explicit = row.kind === 'explicit' || row.explicit === true;
    entries.push({
      id: row.memory_id ?? id,
      kind: explicit ? 'explicit' : 'inferred',
      statement: statement.slice(0, 500),
      layer: explicit
        ? (row.layer ?? 'explicit_preference')
        : 'behavioral_memory',
      scope: row.scope,
      evidence_refs: [id],
      confidence: 0.55,
      observed_at: row.observed_at ?? row.created_at,
    });
  }
  for (const row of feedback) {
    const ids = idsOf(row).filter((id) => byId.has(id));
    const id = 'wear:' + (row.id ?? key(row));
    const statement =
      row.comment ??
      row.feedback ??
      row.notes ??
      (worn(row)
        ? '穿过 ' + ids.map((i) => byId.get(i).name).join('、')
        : '未实际穿着');
    if (
      statement.trim() &&
      (ids.length || row.comment || row.feedback || row.notes)
    )
      entries.push({
        id,
        layer: 'wear_feedback',
        kind: 'explicit',
        statement: statement.slice(0, 500),
        evidence_refs: [id],
        observed_at: row.created_at,
      });
    if (!worn(row)) continue;
    const garments = ids.map((i) => byId.get(i));
    for (const g of garments) {
      counts.set(g.id, (counts.get(g.id) ?? 0) + 1);
      signals.push([describe(g), 5]);
      wornItems.push(g);
    }
    if (garments.length > 1) {
      const formula = garments
        .map((g) => g.garment_kind ?? g.category)
        .sort()
        .join(' + ');
      formulas.set(formula, (formulas.get(formula) ?? 0) + 1);
    }
  }
  if (owned.length) {
    const refs = owned.slice(0, 10).map((i) => 'garment:' + i.id);
    entries.push({
      id: 'closet:inventory',
      layer: 'base_profile',
      kind: 'inferred',
      statement: '当前可穿衣橱记录共 ' + owned.length + ' 件',
      confidence: 0.95,
      evidence_refs: refs,
    });
    for (const g of owned) signals.push([describe(g), 2]);
  }
  const ranked = owned
    .slice()
    .sort(
      (a, b) =>
        (counts.get(b.id) ?? b.wear_count ?? 0) -
        (counts.get(a.id) ?? a.wear_count ?? 0),
    );
  const favorite = ranked[0];
  if (favorite && (counts.get(favorite.id) || favorite.wear_count))
    entries.push({
      id: 'closet:frequency',
      layer: 'behavioral_memory',
      kind: 'inferred',
      confidence: 0.8,
      statement: '近期常穿 ' + favorite.name,
      evidence_refs: ['garment:' + favorite.id],
    });
  const colors = palette([...owned, ...wornItems]);
  if (colors.length) {
    const topColors = colors
      .slice(0, 3)
      .map((c) => c.name)
      .filter(Boolean);
    entries.push({
      id: 'closet:palette',
      layer: 'inferred_cognition',
      kind: 'inferred',
      confidence: 0.78,
      statement:
        topColors.length > 1
          ? `近期衣橱主色系集中在 ${topColors.join('、')}，整体偏爱低饱和质感配色`
          : `可能偏好色系 ${colors[0].name}`,
      evidence_refs: owned
        .filter((g) => palette([g])[0]?.hex === colors[0].hex)
        .map((g) => 'garment:' + g.id),
    });
  }
  const matCounts = new Map();
  const tagCounts = new Map();
  const catCounts = new Map();
  for (const g of owned) {
    catCounts.set(g.category, (catCounts.get(g.category) ?? 0) + 1);
    if (g.material) {
      const mKey = /羊毛|羊绒/.test(g.material)
        ? '羊毛/羊绒'
        : /牛皮|植鞣|皮革/.test(g.material)
          ? '植鞣小牛皮'
          : /纯棉|丹宁|棉/.test(g.material)
            ? '纯棉/丹宁'
            : String(g.material).slice(0, 12);
      matCounts.set(mKey, (matCounts.get(mKey) ?? 0) + 1);
    }
    for (const t of Array.isArray(g.tags) ? g.tags : []) {
      const cleanTag = String(t || '').trim();
      if (cleanTag && !/^(四季|春夏|春秋|秋冬)$/.test(cleanTag)) {
        tagCounts.set(cleanTag, (tagCounts.get(cleanTag) ?? 0) + 1);
      }
    }
  }
  const topMats = [...matCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([m]) => m);
  if (topMats.length >= 2) {
    entries.push({
      id: 'closet:materials',
      layer: 'inferred_cognition',
      kind: 'inferred',
      confidence: 0.76,
      statement: `衣橱高频材质集中在 ${topMats.join('、')}，偏爱亲肤挺括的自然质感`,
      evidence_refs: owned
        .filter((g) => g.material)
        .slice(0, 6)
        .map((g) => 'garment:' + g.id),
    });
  }
  const topTags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([t]) => t);
  if (topTags.length >= 2) {
    entries.push({
      id: 'closet:style_tags',
      layer: 'behavioral_memory',
      kind: 'inferred',
      confidence: 0.82,
      statement: `近期衣橱标签高频聚焦「${topTags.join('」「')}」，适合围绕该风格做一衣多穿`,
      evidence_refs: owned
        .filter((g) => Array.isArray(g.tags) && g.tags.length > 0)
        .slice(0, 6)
        .map((g) => 'garment:' + g.id),
    });
  }
  if (owned.length >= 6 && (catCounts.get('top') ?? 0) <= 2 && (catCounts.get('coat') ?? 0) >= 3) {
    entries.push({
      id: 'closet:gaps',
      layer: 'inferred_cognition',
      kind: 'inferred',
      confidence: 0.74,
      statement: `当前外套 ${catCounts.get('coat')} 件但内搭上装仅 ${catCounts.get('top') ?? 0} 件，补充 1–2 件百搭衬衫或针织内搭可明显放大复用率`,
      evidence_refs: owned
        .filter((g) => g.category === 'coat' || g.category === 'top')
        .map((g) => 'garment:' + g.id),
    });
  }
  const prior = previous.memories.filter((e) => e.scope !== 'session_only');
  const revoked = new Set(
    prior.filter((e) => e.status === 'revoked').map((e) => e.id),
  );
  const incoming = entries.filter((e) => !revoked.has(e.id));
  const memories = mergeMemoryEntries(prior, incoming);
  // Rebuild from confirmed responses once per card, even when a later batch
  // contains only wardrobe observations and no new swipes.
  for (const entry of memories) {
    if (
      entry.layer !== 'explicit_preference' ||
      entry.status !== 'active' ||
      entry.kind !== 'explicit'
    )
      continue;
    const reaction = Object.values(reactions).find(([prefix]) =>
      entry.statement.startsWith(prefix),
    );
    if (reaction) signals.push([entry.statement, reaction[1]]);
  }
  return validateStyleProfile({
    ...previous,
    owner_id: owner,
    revision: previous.revision + 1,
    memories,
    style_dna: dna(signals, previous.style_dna),
    representative_palette: colors.length
      ? colors
      : previous.representative_palette,
    signature_garments: ranked.slice(0, 5).map((g) => g.id),
    common_formulas: formulas.size
      ? [...formulas]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([name]) => name)
      : previous.common_formulas,
    last_dream_at: now,
    updated_at: now,
  });
}

const seasons = ['winter', 'spring', 'summer', 'autumn'];
function matchesSeason(row, season) {
  if (row.season) return row.season === season;
  const date = row.worn_date ?? row.worn_at ?? row.created_at;
  if (!date) return true; // undated input is a caller-scoped batch
  return (
    seasons[Math.floor(((new Date(date).getUTCMonth() + 1) % 12) / 3)] ===
    season
  );
}
export function buildSeasonalReport({
  ownerId,
  season = 'autumn',
  wardrobe = [],
  wearFeedback = [],
  outfits = [],
}) {
  const owned = scope(wardrobe, ownerId).filter(
    (g) =>
      g.owned !== false &&
      !['wishlist', 'candidate_product'].includes(g.source),
  );
  const looks = scope(outfits, ownerId);
  const lookup = new Map(looks.filter((o) => o.id).map((o) => [o.id, o]));
  const logs = new Map();
  for (const row of looks) {
    if (
      worn(row) &&
      (row.worn_date || row.worn_at || row.actually_worn || row.worn) &&
      matchesSeason(row, season)
    )
      logs.set(row.id ?? key(row), idsOf(row));
  }
  for (const row of scope(wearFeedback, ownerId)) {
    const linked = lookup.get(row.outfit_id ?? row.outfit_version_id);
    if (!matchesSeason({ ...linked, ...row }, season)) continue;
    if (!worn(row)) {
      if (linked) logs.delete(linked.id);
      continue;
    }
    const ids = idsOf(row);
    logs.set(
      linked?.id ?? row.id ?? key(row),
      ids.length ? ids : idsOf(linked ?? {}),
    );
  }
  const counts = new Map();
  for (const ids of logs.values())
    for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
  const rows = owned.map((g) => {
    const wears =
      counts.get(g.id) ??
      (!wearFeedback.length &&
      !outfits.length &&
      matchesSeason({ season: g.season }, season)
        ? (g.wear_count ?? 0)
        : 0);
    const price = normalizeMoneyFen(g.purchase_price_fen);
    return {
      garment_id: g.id,
      name: g.name,
      wear_count: wears,
      purchase_price_fen: price,
      cost_per_wear_fen:
        wears > 0 && price !== null ? Math.round(price / wears) : null,
    };
  });
  const used = rows
    .filter((g) => g.wear_count > 0)
    .sort((a, b) => b.wear_count - a.wear_count);
  const best =
    used
      .filter((g) => g.cost_per_wear_fen !== null)
      .sort((a, b) => a.cost_per_wear_fen - b.cost_per_wear_fen)[0] ?? null;
  const next = seasons[(seasons.indexOf(season) + 1) % 4];
  const report = {
    id: randomUUID(),
    report_kind: 'seasonal_report',
    season,
    owner_id: ownerId,
    timeframe_label: season,
    sample_count: logs.size,
    summary:
      '有穿着记录的单品共 ' +
      used.length +
      ' 件，衣橱共 ' +
      owned.length +
      ' 件。',
    outfits_worn_count: logs.size,
    wardrobe_utilization_rate: owned.length ? used.length / owned.length : 0,
    top_garments: used.slice(0, 5),
    unworn_purchases: rows.filter(
      (g, index) =>
        !g.wear_count &&
        g.purchase_price_fen !== null &&
        matchesSeason({ created_at: owned[index].purchased_at }, season),
    ),
    best_cost_per_wear: best,
    next_season: next,
    next_season_keep_ids: used.slice(0, 3).map((g) => g.garment_id),
    next_steps: [
      used.length
        ? '以' + used[0].name + '为核心练习两套过渡搭配。'
        : '从已有基础款开始记录实际穿着。',
      ['winter', 'autumn'].includes(next)
        ? '先试叠穿内搭和外套，确认保暖缺口后再买。'
        : '尝试轻薄内搭和可脱外层，先复用少穿的单品。',
    ],
    limitations: logs.size
      ? ['单次成本按本季记录估算。']
      : ['缺少逐次记录，累计穿着次数仅供参考。'],
  };
  return {
    report,
    card: buildReportCard(report, {
      evidence_refs: used.map((g) => g.garment_id),
    }),
  };
}
export function buildThreeMonthGrowthPlan({ styleProfile, wardrobe = [] }) {
  const axes = validateStyleProfile(styleProfile ?? {}).style_dna.sort(
    (a, b) => b.score - a.score,
  );
  const from = axes[0]?.label ?? '日常基础',
    target = axes[1]?.label ?? '色彩对比';
  const base =
    wardrobe.find((g) => g.id === styleProfile?.signature_garments?.[0]) ??
    wardrobe.find(isGarmentWearable);
  const steps = [
    [
      'Week 1',
      '围绕' + (base?.name ?? '常穿上衣') + '换两条下装，记录松紧和活动感。',
      '只用已有衣物，列出缺口。',
    ],
    [
      'Month 1',
      '复穿三次最舒服的' + from + '组合，比较两种腰线。',
      '先检查同类闲置款。',
    ],
    [
      'Month 2',
      '在熟悉搭配中加入一个' + target + '元素，拍照比较两次。',
      '候选须能解锁至少两套组合并核对尺码。',
    ],
    [
      'Month 3',
      '为通勤与周末各固定两套公式，回顾实际穿着。',
      '复核预算和单次成本，最多补一件仍有缺口的单品。',
    ],
  ];
  return {
    id: randomUUID(),
    title: '三个月风格成长计划',
    from_style: from,
    target_style: target,
    duration_months: 3,
    milestones: steps.map(([phase, practice, smart_buy_checkpoint]) => ({
      phase,
      practice,
      smart_buy_checkpoint,
    })),
  };
}
