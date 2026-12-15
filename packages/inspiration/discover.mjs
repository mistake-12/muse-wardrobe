import {
  DISCOVER_BASE_WEIGHTS,
  DISCOVER_SUB_TABS,
  computeDiscoverWeights,
  normalizeMoneyFen,
  yuanToFen,
  sumKnownFen,
  safeProductUrl,
  fail,
} from '../domain/index.mjs';
import { styles, noteURL } from './domain.mjs';
import {
  garmentMentions,
  garmentSignals,
  swatches,
  wearable,
} from '../products/garment-signals.mjs';

const positions = {
  coat: [30, 35],
  top: [50, 31],
  bottom: [49, 64],
  shoes: [53, 92],
  bag: [76, 55],
};
const array = (v) => (Array.isArray(v) ? v : v == null ? [] : [v]);
const tags = (n) =>
  array(n.tags)
    .map((t) => t?.name ?? t)
    .filter((t) => typeof t === 'string');
const noteText = (n) =>
  [n.title, n.desc, n.text, ...tags(n)].filter(Boolean).join('\n');
export function extractGarmentsFromNote(note) {
  const found = new Map();
  for (const item of garmentMentions(noteText(note))) {
    const [x, y] = positions[item.slot];
    if (!found.has(item.slot)) found.set(item.slot, { ...item, x, y });
  }
  return [...found.values()];
}
function attribution(note) {
  let source_url = null;
  try {
    const ref = noteURL(note.source_url ?? note.url ?? note.id);
    source_url = ref.startsWith('https:')
      ? ref
      : 'https://www.xiaohongshu.com/explore/' + ref;
  } catch {
    if (/^[a-f0-9]{24}$/i.test(note.id))
      source_url = 'https://www.xiaohongshu.com/explore/' + note.id;
  }
  return {
    source_platform: 'xiaohongshu',
    source_url,
    author:
      note.author?.nickname ??
      note.author ??
      note.user?.nickname ??
      note.author_name ??
      '',
  };
}
function bestMatch(target, pool) {
  let best = null,
    high = -1;
  for (const entry of pool) {
    const s = entry.signals;
    if (s.slot !== target.slot) continue;
    if (
      target.color &&
      s.color &&
      !target.color.includes(s.color) &&
      !s.color.includes(target.color)
    )
      continue;
    if (
      target.material &&
      s.material &&
      !s.material.includes(target.material) &&
      !target.material.includes(s.material)
    )
      continue;
    const score =
      Number(Boolean(s.color && target.color)) * 2 +
      Number(s.kind === target.kind) * 3 +
      Number(Boolean(s.material && s.material === target.material));
    if (score > high) {
      high = score;
      best = entry.item;
    }
  }
  return best;
}
const indexed = (items) =>
  items.map((item) => ({ item, signals: garmentSignals(item) }));
export function fuseInspirationWithWardrobeAndProducts({
  note,
  wardrobeGarments = [],
  candidateProducts = [],
}) {
  const owned = indexed(wardrobeGarments.filter(wearable)),
    products = indexed(candidateProducts);
  const matched_slots = [],
    matched_garments = [],
    candidate_products = [];
  const hotspots = extractGarmentsFromNote(note).map((target) => {
    const garment = bestMatch(target, owned);
    if (garment) {
      matched_slots.push(target.slot);
      matched_garments.push(garment);
      return {
        ...target,
        source: 'owned',
        garment_id: garment.id,
        action: { id: 'replicate_wardrobe', ref_id: garment.id },
      };
    }
    const match = bestMatch(target, products);
    if (!match)
      return {
        ...target,
        source: 'missing',
        action: { id: 'ask_lumi', keyword: target.keywords.join(' ') },
      };
    const price_fen =
      match.price_fen === undefined
        ? yuanToFen(match.price)
        : normalizeMoneyFen(match.price_fen);
    const product = {
      ...match,
      url: safeProductUrl(match.url),
      price_fen,
      currency: 'CNY',
      owned: false,
    };
    candidate_products.push(product);
    const product_id = product.id ?? product.external_id;
    return {
      ...target,
      source: 'candidate_product',
      product_id,
      price_fen,
      action: { id: 'open_product', ref_id: product_id, url: product.url },
    };
  });
  const budget = sumKnownFen(candidate_products);
  const replica = {
    owned_count: matched_slots.length,
    candidate_count: budget.unique_item_count,
    added_budget_fen: budget.total_fen,
    known_subtotal_fen: budget.known_subtotal_fen,
    cost_complete: budget.cost_complete,
    currency: 'CNY',
    missing_slots: hotspots
      .filter((h) => h.source === 'missing')
      .map((h) => h.slot),
  };
  return {
    ...note,
    ...attribution(note),
    hotspots,
    matched_slots,
    matched_owned_count: matched_slots.length,
    matched_garments,
    candidate_products,
    ...replica,
    replica,
  };
}

const seasons = { spring: '春', summer: '夏', autumn: '秋', winter: '冬' };
function seasonOf(n) {
  const text = [n.season, ...array(n.seasons), noteText(n)].join(' ');
  return Object.keys(seasons).filter(
    (key) => text.includes(key) || text.includes(seasons[key]),
  );
}
function styleIds(n) {
  const text = noteText(n);
  const ids = new Set([n.style_id, ...array(n.style_ids)].filter(Boolean));
  for (const style of styles) {
    if (
      text.includes(style.name) ||
      style.keyword
        .split(' ')
        .some(
          (word) =>
            word.length >= 2 &&
            !['穿搭', '日常', '基础款'].includes(word) &&
            text.includes(word),
        )
    )
      ids.add(style.id);
  }
  return [...ids];
}
function frequent(values) {
  const counts = new Map();
  for (const value of values)
    if (typeof value === 'string' && value.trim())
      counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 8);
}
const tips = {
  spring: '薄外套搭一件轻薄内搭，午后升温时方便脱下。',
  summer: '优先选透气面料，把叠穿的颜色移到鞋包上。',
  autumn: '先试衣橱里的衬衫和薄外套，早晚温差大时加一层针织。',
  winter: '用保暖内搭减少厚度，给外套袖口和肩部留出活动空间。',
};
export function aggregateTrends({
  season = 'autumn',
  styleId,
  notes = [],
  hotSearches = [],
} = {}) {
  const sample = notes.filter((n) => {
    const seasonTags = seasonOf(n);
    return (
      (!seasonTags.length || seasonTags.includes(season)) &&
      (!styleId || styleIds(n).includes(styleId))
    );
  });
  const definitions = frequent(sample.flatMap(styleIds)).map(([id, count]) => ({
    id,
    count,
    name: styles.find((s) => s.id === id)?.name ?? id,
  }));
  const style = styles.find((s) => s.id === (styleId ?? definitions[0]?.id));
  const signals = sample.flatMap(extractGarmentsFromNote);
  const palette = frequent(signals.map((s) => s.color)).map(
    ([name, count]) => ({ name, hex: swatches[name], count }),
  );
  const keywords = hotSearches.map((v) =>
    typeof v === 'string'
      ? v
      : (v?.searchWord ?? v?.keyword ?? v?.word ?? v?.title),
  );
  const silhouettes = sample.flatMap((n) => [
    n.silhouette,
    ...(noteText(n).match(
      /阔腿|直筒|短款|长款|宽松|修身|收腰|高腰|垂坠|廓形|上短下长|A字/gi,
    ) ?? []),
  ]);
  return {
    season,
    style_id: styleId ?? null,
    sample_count: sample.length,
    trending_styles: definitions,
    hot_silhouettes: frequent([
      ...silhouettes,
      ...signals.map((s) => s.kind),
    ]).map(([name, count]) => ({ name, count })),
    palette_swatches: palette.length
      ? palette
      : (style?.colors.map((name, i) => ({
          name,
          hex: style.palette[i],
          count: 0,
        })) ?? []),
    rising_keywords: frequent([...keywords, ...sample.flatMap(tags)]).map(
      ([k]) => k,
    ),
    sample_notes: sample
      .slice(0, 5)
      .map((n) => ({
        id: n.id,
        title: n.title,
        images: n.images,
        ...attribution(n),
      })),
    adaptation_tips: [tips[season], style?.formula].filter(Boolean),
  };
}

const clamp = (n) => Math.max(0, Math.min(1, n));
function affinity(n, ids, profile) {
  const dna = array(profile?.style_dna);
  const preferences = [
    ...dna,
    ...array(profile?.preferred_styles),
    ...array(profile?.style_ids),
    ...array(profile?.styles),
  ];
  if (!preferences.length) return 0.5;
  const text = noteText(n);
  return Math.max(
    0,
    ...preferences.map((axis) => {
      const match = [axis.id ?? axis, axis.label].some(
        (key) => key && (ids.includes(key) || text.includes(key)),
      );
      return match ? clamp((axis.score ?? 100) / 100) : 0;
    }),
  );
}
function weatherFit(n, weather, seasonTags) {
  const temperature =
    weather?.temperature_c ?? weather?.temp_c ?? weather?.temperature;
  if (Number.isFinite(temperature)) {
    if (n.min_temp_c != null || n.max_temp_c != null)
      return Number(
        temperature >= (n.min_temp_c ?? -Infinity) &&
          temperature <= (n.max_temp_c ?? Infinity),
      );
    if (temperature > 26 && /羽绒|毛呢|羊绒|大衣/.test(noteText(n))) return 0;
    if (temperature < 10 && /短袖|吊带|短裤/.test(noteText(n))) return 0;
  }
  const season =
    weather?.season ??
    (temperature >= 26 ? 'summer' : temperature <= 10 ? 'winter' : null);
  return season && seasonTags.length
    ? Number(seasonTags.includes(season))
    : 0.5;
}
function history(n, ids, b) {
  if (
    array(b?.disliked_ids).includes(n.id) ||
    ids.some((id) => array(b?.disliked_styles).includes(id))
  )
    return 0;
  if (
    n.saved ||
    n.liked ||
    [...array(b?.liked_ids), ...array(b?.saved_ids)].includes(n.id) ||
    ids.some((id) => array(b?.liked_styles).includes(id))
  )
    return 1;
  return 0.5;
}
function heat(n) {
  const score =
    Number(n.liked_count ?? 0) +
    2 * Number(n.collected_count ?? 0) +
    3 * Number(n.comments_count ?? 0);
  return Number.isFinite(score)
    ? clamp(Math.log10(1 + Math.max(0, score)) / 5)
    : 0;
}
export function rankDiscoverFeed({
  items = [],
  subTab = 'for_you',
  explorationRatio = 0.5,
  styleProfile = null,
  wardrobe = [],
  weather = null,
  behavior = null,
} = {}) {
  if (!DISCOVER_SUB_TABS.includes(subTab))
    fail(400, 'invalid_discover_tab', '发现分类无效');
  const weights = computeDiscoverWeights(explorationRatio);
  const owned = indexed(wardrobe.filter(wearable));
  const ranked = [];
  for (const item of items) {
    const ids = styleIds(item),
      seasonTags = seasonOf(item);
    const group = ids[0];
    const saved =
      item.saved ||
      item.is_saved ||
      item.saved_at ||
      array(behavior?.saved_ids).includes(item.id);
    const shopping =
      item.platform === 'taobao' ||
      item.source === 'taobao' ||
      item.kind === 'product' ||
      item.candidate_products?.length;
    if (
      (subTab === 'shop' && !shopping) ||
      (subTab === 'saved' && !saved) ||
      (subTab === 'styles' && !group)
    )
      continue;
    if (
      subTab === 'seasonal' &&
      !item.seasonal &&
      (!seasonTags.length ||
        (weather?.season && !seasonTags.includes(weather.season)))
    )
      continue;
    const garments = item.hotspots ?? extractGarmentsFromNote(item);
    const matched = owned.length
      ? garments.filter((g) => bestMatch(g, owned)).length
      : (item.matched_owned_count ?? 0);
    const explicitStyle = item.signals?.style_match ?? item.style_match;
    const style = Number.isFinite(explicitStyle)
      ? clamp(explicitStyle)
      : affinity(item, ids, styleProfile);
    const factors = {
      style_match: style,
      wardrobe_compatibility: garments.length
        ? matched / garments.length
        : (item.wardrobe_gain?.compatibility_score ?? 50) / 100,
      season_weather: weatherFit(item, weather, seasonTags),
      behavior_history: history(item, ids, behavior),
      community_heat: heat(item),
      exploration: array(behavior?.seen_ids).includes(item.id) ? 0 : 1 - style,
    };
    let score = 0;
    for (const key of Object.keys(DISCOVER_BASE_WEIGHTS)) {
      const explicit = item.signals?.[key] ?? item[key];
      factors[key] = clamp(Number.isFinite(explicit) ? explicit : factors[key]);
      score += weights[key] * factors[key];
    }
    ranked.push({
      ...item,
      score: Number(score.toFixed(6)),
      score_breakdown: factors,
      applied_weights: { ...weights },
      exploration_ratio: Number(explorationRatio),
      ...(subTab === 'styles' ? { group_id: group } : {}),
    });
  }
  ranked.sort((a, b) => b.score - a.score);
  if (subTab !== 'styles') return ranked;
  return [...Map.groupBy(ranked, (i) => i.group_id).values()].flat();
}
