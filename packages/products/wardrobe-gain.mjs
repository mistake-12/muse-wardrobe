import {
  summarizeWardrobeGain,
  normalizeMoneyFen,
  formatFenYuan,
  EXTENDED_SCENES,
} from '../domain/index.mjs';
import { garmentSignals, wearable } from './garment-signals.mjs';
import { taobaoImages } from '../justoneapi/normalize.mjs';

const labels = {
  bottom: '条下装',
  top: '件上衣',
  coat: '件外套',
  shoes: '双鞋',
  bag: '个包',
};
const neutral =
  /黑|白|灰|米|卡其|藏蓝|棕|驼|燕麦|black|white|grey|gray|beige|navy/;
const same = (a, b) => Boolean(a && b && a === b);
const sharedStyle = (a, b) => a.styles.some((s) => b.styles.includes(s));
function duplicate(a, b) {
  if (a.slot !== b.slot) return false;
  if (a.kind && b.kind && a.kind !== b.kind) return false;
  return (
    (same(a.color, b.color) &&
      (!a.material || !b.material || a.material === b.material)) ||
    ((!a.color || !b.color) &&
      same(a.kind, b.kind) &&
      same(a.material, b.material))
  );
}
function compatibility(a, b) {
  if (!a.slot || !b.slot || a.slot === b.slot) return 0;
  let score = 50;
  if (a.color && b.color)
    score +=
      same(a.color, b.color) || neutral.test(a.color) || neutral.test(b.color)
        ? 25
        : -12;
  else score += 10;
  if (sharedStyle(a, b)) score += 15;
  else if (a.styles.length && b.styles.length) score -= 8;
  if (a.material && b.material) {
    const materials = [a.material, b.material].join(' ');
    if (/羊绒|羽绒|毛呢/.test(materials) && /亚麻|雪纺/.test(materials))
      score -= 22;
    else score += same(a.material, b.material) ? 10 : 6;
  }
  return score;
}
function sceneFor(product, pieces, options) {
  if (EXTENDED_SCENES.includes(options.scene)) return options.scene;
  const items = [product, ...pieces.map((p) => p.item)];
  const scene = items
    .map((g) => g.scene)
    .find((s) => EXTENDED_SCENES.includes(s));
  if (scene) return scene;
  const text = items
    .map((g) => [g.name, g.title, g.style_id, g.tags].join(' '))
    .join(' ');
  if (/西装|通勤|衬衫|乐福|city/.test(text)) return 'commute';
  if (/运动|卫衣|周末|sport/.test(text)) return 'weekend';
  if (/旅行|户外|outdoor/.test(text)) return 'travel';
  return 'daily';
}
const nameOf = (g) => g.title || g.name || g.garment_kind || '单品';
function explain(product, target, pieces, options) {
  const anchor = pieces.find(
    (p) =>
      p.signals.color &&
      (neutral.test(p.signals.color) || same(p.signals.color, target.color)),
  );
  const style = pieces.find((p) => sharedStyle(target, p.signals));
  const reasons = [
    anchor &&
      (same(anchor.signals.color, target.color)
        ? nameOf(anchor.item) + '与新单品同色呼应'
        : nameOf(anchor.item) + '用中性色衔接配色'),
    style && nameOf(style.item) + '延续已有风格',
  ].filter(Boolean);
  return {
    garment_ids: pieces.map((p) => p.item.id),
    scene: sceneFor(product, pieces, options),
    title: [nameOf(product), ...pieces.map((p) => nameOf(p.item))].join(' + '),
    rationale:
      reasons.join('，') ||
      '保留已有的' +
        pieces.map((p) => nameOf(p.item)).join('和') +
        '，用' +
        nameOf(product) +
        '补足搭配。',
  };
}
export function calculateWardrobeGain(
  product,
  wardrobeGarments = [],
  options = {},
) {
  const target = garmentSignals(product);
  const max = Number.isInteger(options.maxCombinations)
    ? Math.min(100, Math.max(0, options.maxCombinations))
    : 8;
  const groups = new Map(),
    duplicates = [],
    matches = [],
    seen = new Set();
  for (const item of wardrobeGarments) {
    if (!wearable(item) || seen.has(item.id) || !target.slot) continue;
    seen.add(item.id);
    const signals = garmentSignals(item);
    if (signals.slot === target.slot) {
      if (
        duplicate(target, signals) ||
        same(product.external_id, item.external_id) ||
        same(product.style_code, item.style_code)
      )
        duplicates.push(item.id);
      continue;
    }
    const score = compatibility(target, signals);
    if (score < 45) continue;
    const match = { item, signals, score };
    matches.push(match);
    if (!groups.has(signals.slot)) groups.set(signals.slot, []);
    groups.get(signals.slot).push(match);
  }
  const by_category = Object.fromEntries(
    Object.keys(labels)
      .filter((k) => groups.has(k))
      .map((k) => [k, groups.get(k).length]),
  );
  // Require a top and bottom. Shoes, outerwear and bags enrich the look where available.
  const missing_categories = ['top', 'bottom'].filter(
    (slot) => target.slot !== slot && !groups.has(slot),
  );
  let looks =
    missing_categories.length || !max || !target.slot
      ? []
      : [{ pieces: [], score: 0 }];
  for (const slot of Object.keys(labels)) {
    if (!groups.has(slot) || !looks.length) continue;
    const choices = groups
      .get(slot)
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(max, 16));
    const next = [];
    for (const look of looks) {
      for (const choice of choices) {
        const pairs = look.pieces.map((p) =>
          compatibility(p.signals, choice.signals),
        );
        if (pairs.some((score) => score < 45)) continue;
        next.push({
          pieces: [...look.pieces, choice],
          score:
            look.score + choice.score + pairs.reduce((sum, n) => sum + n, 0),
        });
      }
      if (!['top', 'bottom'].includes(slot)) next.push(look);
    }
    // Bound the search even for wardrobes with thousands of pieces.
    looks = next
      .sort((a, b) => b.score - a.score)
      .slice(0, Math.max(32, max * 2));
  }
  // An accessory alone cannot unlock an additional outfit by simply being omitted.
  const combinations = looks
    .filter(
      (look) =>
        !looks.some(
          (other) =>
            other.pieces.length > look.pieces.length &&
            look.pieces.every((p) => other.pieces.includes(p)),
        ),
    )
    .slice(0, max)
    .map((look) => explain(product, target, look.pieces, options));
  const evidence = summarizeWardrobeGain({
    matched_garment_ids: matches.map((m) => m.item.id),
    duplicate_garment_ids: duplicates,
    missing_categories,
    combinations,
  });
  const summary = Object.entries(by_category)
    .map(([k, n]) => n + ' ' + labels[k])
    .join('、');
  const headline = summary
    ? '可与现有 ' +
      summary +
      '组合 → ' +
      evidence.unlocked_outfit_count +
      ' 套可行新穿搭'
    : '暂无可搭配的衣物，尚未解锁新穿搭';
  const score =
    matches.reduce((sum, m) => sum + m.score, 0) / (matches.length || 1);
  return {
    ...evidence,
    by_category,
    headline,
    compatibility_score: Math.round(score),
  };
}
export function compareProducts(
  products = [],
  wardrobeGarments = [],
  options = {},
) {
  return products.map((product) => {
    const wardrobe_gain = calculateWardrobeGain(
      product,
      wardrobeGarments,
      options,
    );
    const { unlocked_outfit_count, duplicate_warning, combinations } =
      wardrobe_gain;
    const price_fen = normalizeMoneyFen(product.price_fen);
    const value_per_outfit_fen =
      price_fen === null || !unlocked_outfit_count
        ? null
        : Math.round(price_fen / unlocked_outfit_count);
    const occasions = [...new Set(combinations.map((c) => c.scene))];
    const lumi_verdict = duplicate_warning
      ? '衣橱里已有相似单品，建议先试穿已有款。'
      : !unlocked_outfit_count
        ? '现有衣物暂时搭不出完整造型，建议暂缓购买。'
        : '可新增 ' +
          unlocked_outfit_count +
          ' 套穿搭，' +
          (value_per_outfit_fen === null
            ? '价格待确认。'
            : '每套约 ' + formatFenYuan(value_per_outfit_fen) + '。');
    return {
      id: product.id ?? product.external_id,
      title: product.title,
      price_fen,
      wardrobe_gain,
      unlocked_outfit_count,
      duplicate_warning,
      occasion_versatility: occasions.length,
      occasions,
      value_per_outfit_fen,
      lumi_verdict,
    };
  });
}
export function extractProductSizeInfo(rawDetail) {
  const data = rawDetail?.data?.data ?? rawDetail?.data ?? rawDetail ?? {};
  const item = data.item ?? data.itemInfo ?? data;
  const props =
    data.skuBase?.props ??
    data.sku_base?.props ??
    data.sku_summary?.props ??
    [];
  const labels = [];
  for (const prop of Array.isArray(props) ? props : []) {
    if (!/尺码|尺寸|码数|size/i.test(prop?.name)) continue;
    for (const value of Array.isArray(prop.values) ? prop.values : []) {
      const label = value?.name ?? value;
      if (typeof label === 'string' && label.trim()) labels.push(label.trim());
    }
  }
  const chart =
    data.sizeChart ?? data.size_chart ?? item.sizeChart ?? item.size_chart;
  const text =
    data.sizeChartText ??
    data.size_chart_text ??
    item.sizeChartText ??
    item.size_chart_text ??
    chart?.text ??
    (typeof chart === 'string' ? chart : null);
  const tables =
    data.sizeTables ??
    data.sizeChartTables ??
    data.size_chart_tables ??
    item.sizeTables ??
    item.sizeChartTables ??
    item.size_chart_tables ??
    chart?.tables ??
    chart?.table ??
    chart?.rows ??
    (Array.isArray(chart) ? chart : []);
  return {
    size_chart_text: typeof text === 'string' ? text : null,
    size_chart_tables: Array.isArray(tables) ? tables : [tables],
    sku_size_labels: [...new Set(labels)],
    detail_images: taobaoImages(
      data.detail_images,
      data.detailImages,
      data.descImages,
      item.detail_images,
      item.detailImages,
      chart?.images,
    ),
  };
}
