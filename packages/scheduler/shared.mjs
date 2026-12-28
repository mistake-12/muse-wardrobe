import { stylingRules } from '../domain/personal-style.mjs';
import {
  GARMENT_CATEGORIES,
  fail,
  isGarmentWearable,
  normalizeMoneyFen,
  validateGenerativeBlock,
  validateOutfit,
} from '../domain/index.mjs';

export const slots = ['top', 'bottom', 'shoes', 'coat', 'bag'];
export const labels = {
  top: '上衣',
  bottom: '下装',
  shoes: '鞋',
  coat: '外套',
  bag: '包',
};

export function card(
  type,
  id,
  title,
  data,
  actions,
  updatedAt,
  status = 'ready',
) {
  return validateGenerativeBlock({
    kind: 'card',
    type,
    id,
    title,
    data,
    status,
    actions: actions.map((id) => ({ id })),
    updated_at: updatedAt,
  });
}

export function asDate(value) {
  const d = new Date(value);
  if (value == null || !Number.isFinite(d.getTime()))
    fail(400, 'invalid_date', '日期无效');
  return d;
}

export function wearable(wardrobe) {
  const seen = new Set();
  return wardrobe.filter((g) => {
    if (
      !isGarmentWearable(g) ||
      !GARMENT_CATEGORIES.includes(g.category) ||
      typeof g.id !== 'string' ||
      !g.id.trim() ||
      seen.has(g.id)
    )
      return false;
    seen.add(g.id);
    return true;
  });
}

export function ownedOutfit(
  id,
  scene,
  selected,
  wardrobe,
  rationale,
  createdAt,
) {
  if (!selected.length) return null;
  return validateOutfit(
    {
      id,
      scene,
      rationale,
      created_at: createdAt,
      items: selected.map((g) => ({
        slot: g.category,
        source: 'owned',
        ref_id: g.id,
        name: g.name,
        asset_id: g.image_asset_id,
      })),
    },
    { ownedGarmentIds: wardrobe.map((g) => g.id) },
  );
}

export function describe(g) {
  return [g.title, g.name, g.material, g.color, g.garment_kind, g.kind, g.tags]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

const colors = [
  ['black', /黑|black/],
  ['beige', /米白|米色|卡其|beige|khaki/],
  ['white', /白|white|ivory/],
  ['gray', /灰|gr[ae]y/],
  ['navy', /藏青|深蓝|navy/],
  ['brown', /棕|咖啡|褐|brown/],
  ['blue', /蓝|blue/],
  ['pink', /粉|pink/],
  ['red', /红|red/],
  ['green', /绿|green/],
  ['yellow', /黄|yellow/],
  ['purple', /紫|purple/],
];
export function color(g) {
  const value = String(g.color || g.title || g.name || '').toLowerCase();
  return (
    colors.find(([, re]) => re.test(value))?.[0] ?? (g.color ? value : null)
  );
}
export const neutral = (g) =>
  ['black', 'white', 'gray', 'navy', 'beige', 'brown'].includes(color(g));
export function compatible(a, b) {
  return (
    a.category !== b.category &&
    (neutral(a) ||
      neutral(b) ||
      !color(a) ||
      !color(b) ||
      color(a) === color(b))
  );
}

export function profileScore(g, profile) {
  const favorite = profile?.signature_garments?.includes(g.id);
  const preferred = profile?.representative_palette?.some(
    (c) => c.name && color({ color: c.name }) === color(g),
  );
  const disliked = profile?.preferences?.disliked_colors?.some(
    (name) => color({ color: name }) === color(g),
  );
  const tags = profile?.preferences?.preferred_styles ?? [];
  const explicit = profile?.memories?.filter(
    (entry) => entry.kind === 'explicit' && entry.status === 'active',
  ) ?? [];
  const details = [g.color,g.name,g.fit_notes,g.garment_kind,...(g.tags ?? [])].filter(Boolean);
  const confirmed = explicit.some((entry) => {
    const [label,value] = entry.statement.split(' · ');
    return ['常穿色系','常穿廓形','常穿单品','喜欢'].includes(label) &&
      value && details.some((detail) => detail.includes(value));
  });
  return (favorite ? 3 : 0) + (preferred ? 2 : 0) + (confirmed ? 5 : 0) +
    (tags.some((tag) => describe(g).includes(tag)) ? 3 : 0) - (disliked ? 20 : 0);
}

export const suede = (g) => /suede|麂皮|绒面/.test(describe(g));
export const waterproof = (g) =>
  g.waterproof === true ||
  /防水|防泼水|雨靴|雨衣|waterproof|water.repellent/.test(describe(g));
export function rainRisk(g) {
  return (
    suede(g) ||
    /真丝|silk/.test(describe(g)) ||
    (g.category === 'bottom' &&
      (['white', 'beige'].includes(color(g)) || /浅色/.test(describe(g))) &&
      !/短裤|shorts/.test(describe(g)))
  );
}

export function stylingScore(g, rules, formality, profile) {
  const text = describe(g);
  let score = profileScore(g, profile) + Number(neutral(g));
  if (
    formality === 'smart' &&
    /西装|西裤|衬衫|通勤|正装|乐福|blazer|tailored|dress shirt|loafer/.test(
      text,
    )
  )
    score += 6;
  if (
    formality === 'relaxed_polished' &&
    /针织|连衣裙|衬衫|knit|loafers/.test(text)
  )
    score += 4;
  if (rules.cold && /羊毛|保暖|羽绒|wool|down/.test(text)) score += 6;
  if (rules.hot && /亚麻|透气|轻薄|棉|linen|cotton/.test(text)) score += 6;
  if (rules.hot && /羽绒|厚重|down jacket/.test(text)) score -= 10;
  if (rules.rain && waterproof(g)) score += 15;
  if (rules.rain && rainRisk(g)) score -= 50;
  return score;
}

export function requireFen(value) {
  if (!Number.isSafeInteger(value))
    fail(400, 'invalid_money_fen', '金额必须为非负整数分');
  return normalizeMoneyFen(value);
}

// Normalized product snapshots may only carry a title, without a category.
const categoryPatterns = [
  ['shoes', /鞋|靴|sneaker|shoe|boot|loafer/],
  ['bag', /包|bag/],
  ['coat', /皮衣|夹克|外套|风衣|大衣|西装|羽绒服|冲锋衣|jacket|coat|blazer/],
  ['bottom', /裤|裙|trouser|pants|skirt|jeans/],
  ['top', /衬衫|上衣|打底|短袖|针织|毛衣|恤|shirt|sweater|blouse|top/],
];

export function pricedProducts(products, cap) {
  requireFen(cap);
  const seen = new Set();
  const result = [];
  for (const p of products) {
    if (
      !Number.isSafeInteger(p?.price_fen) ||
      p.price_fen < 0 ||
      p.price_fen > cap ||
      (p.currency != null && p.currency !== 'CNY') ||
      p.owned
    )
      continue;
    const id = String(p.external_id ?? p.id ?? '').trim();
    if (!id || seen.has(id)) continue;
    const category =
      p.category ??
      categoryPatterns.find(([, re]) => re.test(describe(p)))?.[0];
    seen.add(id);
    result.push({ ...p, external_id: id, category });
  }
  return result;
}

export function wardrobeGaps(owned) {
  const gaps = [];
  for (const category of slots) {
    const group = owned.filter((g) => g.category === category);
    if (!group.length) gaps.push({ category, reason: 'missing_category' });
    else if (!group.some(neutral))
      gaps.push({ category, reason: 'missing_neutral' });
  }
  return gaps;
}

export function rankProducts(owned, products, budget, profile) {
  const gaps = wardrobeGaps(owned);
  const ranked = [];
  const personal = stylingRules(profile?.base_profile);
  for (const product of pricedProducts(products, budget)) {
    const gap = gaps.find((g) => g.category === product.category);
    if (!gap || (gap.reason === 'missing_neutral' && !neutral(product)))
      continue;
    const matches = owned.filter((g) => compatible(product, g));
    const versatility =
      new Set(matches.map((g) => g.category)).size + Number(neutral(product));
    const score =
      (gap.reason === 'missing_category' ? 20 : 10) +
      (slots.indexOf(product.category) < 3 ? 5 : 0) +
      versatility +
      profileScore(product, profile) + personal.score(product);
    ranked.push({
      ...product,
      gap: gap.reason,
      score,
      matched_garment_ids: matches.map((g) => g.id),
    });
  }
  ranked.sort((a, b) => b.score - a.score || a.price_fen - b.price_fen);
  return { gaps, ranked };
}
