import { GARMENT_CATEGORIES, isGarmentWearable } from '../domain/index.mjs';

const vocabulary = {
  coat: '牛仔外套|西装外套|针织开衫|针织外套|羽绒服|冲锋衣|棒球服|外套|夹克|风衣|大衣|西装|西服|开衫|皮衣|棉服|马甲|外搭|jacket|blazer|coat',
  top: '针织衫|衬衫|衬衣|上衣|上装|内搭|卫衣|T恤|短袖|毛衣|背心|吊带|打底衫|针织|sweater|shirt|hoodie|top',
  bottom:
    '直筒牛仔裤|牛仔裤|直筒裤|阔腿裤|西装裤|针织裤|针织裙|西裤|长裤|短裤|半身裙|百褶裙|半裙|短裙|长裙|下装|裤|裙|jeans|pants|trousers|skirt',
  shoes:
    '乐福鞋|运动鞋|小白鞋|球鞋|平底鞋|跑鞋|皮鞋|短靴|长靴|鞋|靴|sneakers?|shoes?|boots?',
  bag: '托特包|斜挎包|手提包|双肩包|腋下包|背包|包袋|包(?![含邮])|bag',
};
const words = Object.values(vocabulary).flatMap((terms) => terms.split('|'));
// Longer compounds win at the same position, e.g. 西装裤 before 西装.
const pattern = new RegExp(
  words.sort((a, b) => b.length - a.length).join('|'),
  'gi',
);
const groups = Object.entries(vocabulary).map(([slot, terms]) => [
  slot,
  new RegExp('^(?:' + terms + ')$', 'i'),
]);
export const swatches = {
  米白: '#E6E2DB',
  奶油白: '#EEE7DA',
  燕麦: '#CAB18A',
  卡其: '#C4A67C',
  咖啡: '#77503A',
  棕: '#865B46',
  驼: '#BF9364',
  藏蓝: '#172839',
  深蓝: '#24334A',
  浅蓝: '#AEC2D2',
  蓝: '#456584',
  黑: '#222222',
  白: '#F4F1E9',
  灰: '#858F9C',
  酒红: '#782737',
  红: '#C04846',
  粉: '#E6BDCA',
  橙: '#E48844',
  黄: '#E1B441',
  绿: '#66876B',
  紫: '#8966A1',
  米: '#D6C4A6',
};
const colors = new RegExp(
  Object.keys(swatches)
    .sort((a, b) => b.length - a.length)
    .join('|'),
  'g',
);
const materials =
  /羊绒|羊毛|毛呢|牛仔|丹宁|亚麻|棉麻|纯棉|棉|针织|真丝|丝绸|雪纺|牛皮|皮革|麂皮|羽绒|尼龙|帆布|涤纶/g;
const last = (str, re) => str.match(re)?.at(-1) ?? null;
export function garmentMentions(text) {
  let start = 0;
  const found = [];
  for (const match of text.matchAll(pattern)) {
    const kind = match[0],
      slot = groups.find(([, re]) => re.test(kind))[0];
    const prefix = text
      .slice(start, match.index)
      .split(/[,，。；;+#\n]/)
      .at(-1)
      .slice(-12);
    start = match.index + kind.length;
    const color = last(prefix, colors) ?? last(kind, colors);
    const material = last(prefix + kind, materials);
    found.push({
      slot,
      category: slot,
      kind,
      color,
      material,
      keywords: [color, material, kind].filter(Boolean),
    });
  }
  return found;
}
export function garmentSignals(item) {
  const name = [item.garment_kind, item.title, item.name]
    .filter(Boolean)
    .join(' ');
  const mentions = garmentMentions(name);
  const slot =
    [item.slot, item.category].find((v) => GARMENT_CATEGORIES.includes(v)) ??
    mentions[0]?.slot;
  const mention = mentions.find((m) => m.slot === slot);
  const color = item.color ?? item.attributes?.color;
  return {
    slot,
    kind: item.garment_kind ?? mention?.kind,
    color: color
      ? (last(String(color), colors) ?? String(color).toLowerCase())
      : mention?.color,
    material: item.material ?? item.attributes?.material ?? mention?.material,
    styles: [
      item.style_id,
      item.style,
      ...(Array.isArray(item.tags) ? item.tags : []),
    ].filter(Boolean),
  };
}
export const wearable = (g) =>
  isGarmentWearable(g) &&
  g.owned !== false &&
  !g.is_reference_garment &&
  Boolean(g.id);
