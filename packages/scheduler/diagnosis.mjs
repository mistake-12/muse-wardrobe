import {
  fail,
  formatFenYuan,
  isGarmentWearable,
  validateGarmentLifecycleState,
} from '../domain/index.mjs';
import {
  asDate,
  card,
  color,
  compatible,
  neutral,
  ownedOutfit,
  rankProducts,
  slots,
  wearable,
} from './shared.mjs';

function idle(g, now) {
  return (
    g.lifecycle_state === 'idle' ||
    g.wear_count === 0 ||
    (g.last_worn_at != null && now - new Date(g.last_worn_at) > 90 * 86400000)
  );
}

export function transitionGarmentLifecycle(
  garment,
  { nextState, wornAt, careNote } = {},
) {
  const prior = validateGarmentLifecycleState(
    garment.lifecycle_state ?? 'active',
  );
  const state = validateGarmentLifecycleState(
    nextState === undefined
      ? wornAt != null && prior === 'idle'
        ? 'active'
        : prior
      : nextState,
  );
  const updated = { ...garment, lifecycle_state: state };
  if (wornAt != null) {
    if (!isGarmentWearable(garment) || state === 'idle')
      fail(422, 'garment_unwearable', '该状态不允许记录穿着');
    const count = garment.wear_count ?? 0;
    if (!Number.isSafeInteger(count + 1) || count < 0)
      fail(400, 'invalid_wear_count', '穿着次数无效');
    updated.wear_count = count + 1;
    updated.last_worn_at = asDate(wornAt).toISOString();
  }
  updated.care_alert =
    state === 'care'
      ? String(careNote ?? garment.care_alert ?? '').trim() ||
        '请按洗护标签处理后再穿着。'
      : null;
  return updated;
}

export function buildIdleActivationPlan({
  wardrobe = [],
  limit = 3,
  now = new Date(),
} = {}) {
  if (!Number.isSafeInteger(limit) || limit < 0)
    fail(400, 'invalid_limit', '激活件数无效');
  const stamp = asDate(now);
  const owned = wearable(wardrobe);
  const favorites = owned
    .filter((g) => !idle(g, stamp))
    .sort((a, b) => (b.wear_count ?? 0) - (a.wear_count ?? 0));
  return owned
    .filter((g) => idle(g, stamp))
    .slice(0, limit)
    .map((g) => {
      const pieces = [g];
      for (const slot of slots) {
        const match = favorites.find(
          (item) =>
            item.category === slot && pieces.every((p) => compatible(item, p)),
        );
        if (match) pieces.push(match);
      }
      const ids = pieces.slice(1).map((item) => item.id);
      const rationale = ids.length
        ? '用常穿单品搭配闲置的' + (g.name ?? g.id) + '。'
        : '暂无合适的常穿单品。';
      return {
        garment_id: g.id,
        favorite_garment_ids: ids,
        rationale,
        outfit: ids.length
          ? ownedOutfit(
              'revive-' + g.id,
              'daily',
              pieces,
              owned,
              rationale,
              stamp,
            )
          : null,
      };
    });
}

// A complete outfit needs a top, bottom and shoes. Coat and bag are optional.
// Under the shared color rule, each look has at most one distinct accent color.
// Count all-neutral looks once, then add each accent's incremental combinations.
function combinationCount(items) {
  const base = { top: 0, bottom: 0, shoes: 0, coat: 1, bag: 1 };
  const accents = new Map();
  for (const item of items) {
    const tone = color(item);
    if (!tone || neutral(item)) base[item.category]++;
    else {
      if (!accents.has(tone)) accents.set(tone, {});
      const counts = accents.get(tone);
      counts[item.category] = (counts[item.category] ?? 0) + 1;
    }
  }
  const count = (extra) =>
    slots.reduce((n, slot) => n * (base[slot] + (extra[slot] ?? 0)), 1);
  const plain = count({});
  let total = plain;
  for (const extra of accents.values()) total += count(extra) - plain;
  return total;
}

function purchasePlan(owned, ranked, budgetFen) {
  // Multiple-choice knapsack: retain the cheapest plan for each score after
  // each category. State size depends on the scores, not the budget in fen.
  let plans = new Map([[0, { cost: 0, items: [] }]]);
  for (const slot of slots) {
    const next = new Map(plans);
    for (const p of ranked.filter((p) => p.category === slot)) {
      // Filling a missing core slot takes precedence over optional layers
      // and color upgrades that cannot complete an outfit on their own.
      const core =
        p.gap === 'missing_category' &&
        ['top', 'bottom', 'shoes'].includes(slot);
      const priority = p.score + (core ? 100 : 0);
      for (const [score, plan] of plans) {
        if (p.price_fen > budgetFen - plan.cost) continue;
        const cost = plan.cost + p.price_fen;
        if (cost < (next.get(score + priority)?.cost ?? Infinity))
          next.set(score + priority, { cost, items: [...plan.items, p] });
      }
    }
    plans = next;
  }
  const best = plans.get(Math.max(...plans.keys()));
  const items = best.items.sort(
    (a, b) => b.score - a.score || a.price_fen - b.price_fen,
  );
  const before = combinationCount(owned);
  return {
    budget_fen: budgetFen,
    known_subtotal_fen: best.cost,
    currency: 'CNY',
    recommendations: items,
    estimated_new_outfit_count: combinationCount([...owned, ...items]) - before,
  };
}

export function diagnoseWardrobe({
  wardrobe = [],
  wearFeedback = [],
  budgetFen = 30000,
  candidateProducts = [],
  now = new Date(),
} = {}) {
  const stamp = asDate(now);
  const owned = wearable(wardrobe);
  const counts = Object.fromEntries(
    slots.map((slot) => [
      slot,
      owned.filter((g) => g.category === slot).length,
    ]),
  );
  const ratios = Object.fromEntries(
    slots.map((slot) => [slot, owned.length ? counts[slot] / owned.length : 0]),
  );
  const tones = new Map();
  const clusters = new Map();
  const difficult = [];
  for (const g of owned) {
    const tone = color(g);
    if (tone) {
      tones.set(tone, (tones.get(tone) ?? 0) + 1);
      const kind = String(g.garment_kind ?? g.kind ?? '')
        .toLowerCase()
        .trim();
      const key = JSON.stringify([g.category, tone, kind]);
      if (!clusters.has(key))
        clusters.set(key, {
          category: g.category,
          color: tone,
          kind,
          garment_ids: [],
        });
      clusters.get(key).garment_ids.push(g.id);
    }
    const others = owned.filter((o) => o.category !== g.category);
    const matches = others.filter((o) => compatible(g, o));
    const negative = wearFeedback.some(
      (f) =>
        (f.garment_id === g.id || f.garment_ids?.includes(g.id)) &&
        ((Number.isFinite(f.rating) && f.rating <= 2) ||
          f.reaction === 'dislike' ||
          f.tags?.includes('hard_to_style')),
    );
    if (!others.length || matches.length * 2 < others.length || negative)
      difficult.push({
        garment_id: g.id,
        compatible_count: matches.length,
        negative_feedback: negative,
      });
  }
  const { gaps, ranked } = rankProducts(owned, candidateProducts, budgetFen);
  const upgrade = purchasePlan(owned, ranked, budgetFen);
  const report = {
    total: owned.length,
    category_balance: { counts, ratios },
    palette: {
      counts: Object.fromEntries(tones),
      concentration: owned.length
        ? Math.max(0, ...tones.values()) / owned.length
        : 0,
      missing_neutrals: !owned.some(neutral),
      missing_accents: !owned.some((g) => color(g) && !neutral(g)),
    },
    duplicate_clusters: [...clusters.values()].filter(
      (c) => c.garment_ids.length > 1,
    ),
    hard_to_style: difficult,
    idle_garment_ids: owned.filter((g) => idle(g, stamp)).map((g) => g.id),
    missing_basics: gaps,
    upgrade_plan: upgrade,
  };
  const block = card(
    'ReportCard',
    'diagnosis-' + stamp.toISOString().slice(0, 10),
    '衣橱诊断 · 建议添置 ' + formatFenYuan(upgrade.known_subtotal_fen),
    report,
    ['open_diagnosis_plan'],
    stamp,
  );
  return { ...report, report_card: block, blocks: [block] };
}
