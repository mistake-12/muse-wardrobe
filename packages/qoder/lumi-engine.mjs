import { personalBudget, stylingRules } from '../domain/personal-style.mjs';
import { randomUUID } from 'node:crypto';
import {
  GARMENT_CATEGORIES,
  isGarmentWearable,
  validateOutfit,
  normalizeMoneyFen,
  summarizeWardrobeGain,
  safeProductUrl,
  safeProductImageUrl,
} from '../domain/muse2.mjs';
import styles from '../inspiration/styles.json' with { type: 'json' };
import {
  buildOutfitCard,
  buildLumiReplyEnvelope,
  buildReportCard,
  buildInspirationCard,
  buildProductCard,
} from './cards.mjs';

const stages = [
  '理解场景',
  '读取风格档案',
  '获取天气与日程',
  '读取真实衣橱',
  '场合与色彩推理',
  '生成三套差异化方案',
  '计算衣橱增益',
  '预算核验',
  '组装交互卡片',
];
const titles = {
  safe: '稳妥方案·纯衣橱',
  breakthrough: '风格突破方案',
  advanced: '进阶方案·混合搭配',
};
const categories = {
  coat: /外套|大衣|风衣|夹克|开衫|西装|羽绒|冲锋衣|coat|jacket/i,
  bottom: /裤|裙|trouser|jeans|skirt/i,
  shoes: /鞋|靴|sneaker|shoe|boot/i,
  bag: /包|围巾|bag/i,
  top: /衫|上衣|背心|卫衣|针织|短袖|T恤|shirt|tee/i,
};
function normalize(item, source) {
  const name = String(item.name ?? item.title ?? '');
  const slot =
    item.slot ??
    item.category ??
    GARMENT_CATEGORIES.find((k) => categories[k].test(name));
  const ref_id = String(
    item.ref_id ?? item.id ?? item.product_id ?? item.external_id ?? '',
  ).trim();
  if (!ref_id || !GARMENT_CATEGORIES.includes(slot)) return null;
  const owned = source === 'owned';
  if (
    !owned &&
    ((item.currency && item.currency !== 'CNY') ||
      (item.platform && item.platform !== 'taobao'))
  )
    return null;
  return {
    slot,
    source,
    ref_id,
    name,
    asset_id: item.asset_id ?? item.image_asset_id,
    image_url: owned
      ? item.image_url
      : safeProductImageUrl(item.image_url ?? item.image_urls?.[0]),
    price_fen: owned ? 0 : normalizeMoneyFen(item.price_fen),
    color: item.color,
    style: [item.style, item.silhouette, item.material, item.garment_kind, item.fit_notes, ...(item.tags ?? [])].filter(Boolean).join(' '),
    wear: item.wear_count ?? 0,
  };
}
function closet(wardrobe) {
  const available = wardrobe
    .filter(
      (g) =>
        isGarmentWearable(g) &&
        g.owned !== false &&
        !['wishlist', 'candidate_product'].includes(g.source),
    )
    .map((g) => normalize(g, 'owned'))
    .filter(Boolean);
  return [...new Map(available.map((g) => [g.ref_id, g])).values()];
}
const replace = (items, item) => [
  ...items.filter((i) => i.slot !== item.slot),
  item,
];
const sortSlots = (items) =>
  items
    .slice()
    .sort(
      (a, b) =>
        GARMENT_CATEGORIES.indexOf(a.slot) - GARMENT_CATEGORIES.indexOf(b.slot),
    );
function locksFor(input, items = []) {
  const locks = {};
  for (const item of items) if (item.locked) locks[item.slot] = item.ref_id;
  for (const [slot, val] of Array.isArray(input)
    ? input.map((k) => [k, true])
    : Object.entries(input)) {
    if (val === false) continue;
    const ref =
      val === true
        ? items.find((i) => i.slot === slot)?.ref_id
        : (val?.ref_id ?? val?.id ?? val);
    if (
      !ref ||
      !GARMENT_CATEGORIES.includes(slot) ||
      (locks[slot] && locks[slot] !== ref)
    )
      throw new Error('锁定槽位无效');
    locks[slot] = String(ref);
  }
  return locks;
}

// Each witness changes one unlocked owned slot while keeping the entire purchase.
function gain(items, owned, locks, scene) {
  const purchases = items.filter((i) => i.source !== 'owned');
  const combinations = [];
  if (purchases.length)
    for (const alt of owned) {
      const current = items.find((i) => i.slot === alt.slot);
      if (
        locks[alt.slot] ||
        current?.source !== 'owned' ||
        current.ref_id === alt.ref_id
      )
        continue;
      const look = sortSlots(replace(items, alt));
      combinations.push({
        scene,
        title: look.map((i) => i.name || i.ref_id).join(' + '),
        garment_ids: look
          .filter((i) => i.source === 'owned')
          .map((i) => i.ref_id),
        rationale:
          '保留' +
          purchases.map((i) => i.name || i.ref_id).join('、') +
          '，用' +
          alt.name +
          '替换' +
          current.name,
      });
    }
  return summarizeWardrobeGain({
    combinations,
    matched_garment_ids: [
      ...items.filter((i) => i.source === 'owned').map((i) => i.ref_id),
      ...combinations.flatMap((c) => c.garment_ids),
    ],
  });
}
function finish(base, items, owned, locks, cap) {
  const purchases = items.filter((i) => i.source !== 'owned');
  if (
    purchases.length > 2 ||
    new Set(purchases.map((i) => i.ref_id)).size !== purchases.length
  )
    throw new Error('候选商品不能重复或超过两件');
  for (const item of items) {
    if (
      item.source === 'owned' &&
      !owned.some((g) => g.ref_id === item.ref_id && g.slot === item.slot)
    )
      throw new Error('自有衣物与槽位不匹配');
  }
  const evidence = gain(items, owned, locks, base.scene);
  const result = validateOutfit(
    {
      ...base,
      items: sortSlots(items),
      locked_slots: Object.keys(locks),
      unlocked_evidence: evidence.combinations,
      unlocked_combinations_count: evidence.unlocked_outfit_count,
    },
    {
      ownedGarmentIds: owned.map((i) => i.ref_id),
      requiredLockedSlots: locks,
      maxAddedBudgetFen: cap,
    },
  );
  if (cap != null && !result.cost_complete)
    throw new Error('价格未知，无法核验预算');
  return result;
}
function ranker(scene, occasion, weather, profile) {
  const formal =
    ['meeting', 'commute', 'formal'].includes(scene) ||
    /汇报|通勤|会议|面试/.test(occasion);
  const rain = /雨|rain/i.test(weather?.condition ?? '');
  const colors = profile?.representative_palette ?? [];
  const style = profile?.style_dna
    ?.slice()
    .sort((a, b) => b.score - a.score)[0]?.label;
  return (i) =>
    Number(
      colors.some((c) => i.color && (c.name === i.color || c.hex === i.color)),
    ) +
    (style && i.style.includes(style) ? 4 : 0) +
    (formal && /西装|衬衫|直筒|皮鞋|通勤/.test(i.name + i.style) ? 3 : 0) +
    (rain
      ? /防水|雨靴/.test(i.name)
        ? 4
        : /麂皮|翻毛/.test(i.name)
          ? -5
          : 0
      : 0) +
    (weather?.temp_max_c >= 26 && /羽绒|厚|羊毛/.test(i.name) ? -5 : 0);
}
export function generateThreeTierOutfits({
  wardrobe = [],
  candidateProducts = [],
  scene,
  occasion = '',
  lockedSlots = {},
  maxAddedBudgetFen = null,
  weather = null,
  styleProfile = null,
} = {}) {
  const base = styleProfile?.base_profile;
  scene ??= base?.default_scene ?? 'daily';
  const cap = personalBudget(styleProfile, normalizeMoneyFen(maxAddedBudgetFen));
  const locks = locksFor(lockedSlots);
  const rank = ranker(scene, occasion, weather, styleProfile);
  const personal = stylingRules(base, scene, weather);
  const score = (item) => rank(item) + personal.score(item);
  const owned = closet(wardrobe).sort(
    (a, b) => score(b) - score(a) || b.wear - a.wear,
  );
  const available = owned.filter(
    (i) => locks[i.slot] ? locks[i.slot] === i.ref_id
      : !(i.slot === 'coat' && personal.cool && !personal.warm && !/雨|rain/i.test(weather?.condition ?? '')),
  );
  for (const slot of Object.keys(locks))
    if (!available.some((i) => i.slot === slot))
      throw new Error('锁定衣物不在可穿衣橱中');
  const safe = GARMENT_CATEGORIES.map((slot) =>
    available.find((i) => i.slot === slot),
  ).filter(Boolean);
  const outfits = [],
    unavailable = [];
  function add(tier, items, rationale, styling_tip, tradeoff) {
    outfits.push(
      finish(
        {
          id: randomUUID(),
          revision: 1,
          scene,
          tier,
          title: titles[tier],
          rationale,
          styling_tip,
          tradeoff,
        },
        items,
        owned,
        locks,
        cap,
      ),
    );
  }
  if (safe.length) {
    add(
      'safe',
      safe,
      (occasion || personal.sceneLabel || scene) + '，优先复用已有衣物，新增预算为零。' +
        (personal.advice.length ? '搭配时优先考虑' + personal.advice.join('、') + '。' : ''),
      '沿用熟悉的穿法，用相近色连接上下装。',
      '保留熟悉的轮廓。',
    );
    const alternatives = available.filter((i) => !safe.includes(i));
    const contrast = (i) => {
      const base = safe.find((b) => b.slot === i.slot);
      return (
        Number(Boolean(i.color && i.color !== base.color)) * 2 +
        Number(i.style.trim() !== base.style.trim()) +
        Number(i.wear < base.wear)
      );
    };
    const accent = alternatives.sort((a, b) => contrast(b) - contrast(a))[0];
    const optional = safe.find(
      (i) =>
        !locks[i.slot] && ['bag', 'coat'].includes(i.slot) && safe.length > 1,
    );
    const fresh = accent
      ? replace(safe, accent)
      : safe.filter((i) => i !== optional);
    add(
      'breakthrough',
      fresh,
      accent
        ? '换用' + accent.name + '，让这一件成为视觉重点。'
        : optional
          ? '减少一层' + optional.name + '，突出内搭轮廓。'
          : '沿用单品，改变穿着比例。',
      '上衣前摆半塞，露出腰线，保留下装的垂坠感。',
      '先试走坐，确认活动自如。',
    );
    const candidates = (cap === 0 ? [] : candidateProducts)
      .filter((p) => p.source !== 'wishlist')
      .map((p) => normalize(p, 'candidate_product'))
      .filter(
        (i) =>
          i &&
          !locks[i.slot] &&
          !(i.slot === 'coat' && personal.cool && !personal.warm) &&
          Number.isSafeInteger(i.price_fen) &&
          (cap === null || i.price_fen <= cap),
      )
      .filter((i) => safe.some((s) => s.slot !== i.slot))
      .sort(
        (a, b) =>
          score(b) - score(a) ||
          Number(safe.some((i) => i.slot === a.slot)) -
            Number(safe.some((i) => i.slot === b.slot)) ||
          a.price_fen - b.price_fen,
      );
    const pick = candidates[0];
    if (pick) {
      // Only add a second purchase to fill a missing slot. Never displace
      // another owned garment just to spend the remaining budget.
      const mixed = replace(safe, pick);
      const complement = candidates.find(
        (candidate) =>
          candidate.ref_id !== pick.ref_id &&
          !mixed.some((i) => i.slot === candidate.slot) &&
          candidate.price_fen <=
            (cap ?? Number.MAX_SAFE_INTEGER) - pick.price_fen,
      );
      if (complement) mixed.push(complement);
      const purchases = mixed
        .filter((i) => i.source !== 'owned')
        .map((i) => i.name)
        .join('、');
      add(
        'advanced',
        mixed,
        '以候选商品' + purchases + '搭配已有单品，先核对买入后的复用空间。',
        '保持其余配色简洁，让新件成为焦点。',
        '商品尚未拥有，购买前核对尺码和实时价格。',
      );
    } else
      unavailable.push({
        tier: 'advanced',
        reason: '缺少可保留已有衣物、符合锁定条件且价格明确的预算内候选。',
      });
  } else
    for (const tier of Object.keys(titles))
      unavailable.push({ tier, reason: '没有可穿的自有衣物。' });
  const blocks = outfits.map((o) => buildOutfitCard(o, { budgetCapFen: cap }));
  const trace = stages.map((stage, i) => ({
    stage,
    detail: [
      occasion || scene,
      styleProfile ? '已参考' : '未提供',
      weather?.condition ?? '天气未知',
      owned.length,
      '按场合、颜色与天气排序',
      outfits.length,
      outfits.at(-1)?.unlocked_combinations_count ?? 0,
      cap === null ? '未设上限' : '已核验',
      blocks.length,
    ][i],
  }));
  return {
    outfits,
    unavailable,
    trace,
    blocks,
    envelope: buildLumiReplyEnvelope({
      blocks,
      state: unavailable.length ? 'partial' : 'complete',
    }),
  };
}

export function reviseOutfitLook({
  outfit,
  swapSlot,
  replacementItem,
  wardrobe = [],
  lockedSlots = {},
  maxAddedBudgetFen = null,
}) {
  const original = validateOutfit(outfit);
  const locks = locksFor(lockedSlots, original.items);
  if (locks[swapSlot]) throw new Error('锁定槽位不可替换');
  if (!original.items.some((i) => i.slot === swapSlot))
    throw new Error('待替换槽位不存在');
  const owned = closet(wardrobe);
  const ref = String(replacementItem.ref_id ?? replacementItem.id ?? '');
  const source = replacementItem.source;
  const replacement =
    ['candidate_product', 'wishlist'].includes(source) ||
    replacementItem.owned === false ||
    (source === 'product' && !owned.some((i) => i.ref_id === ref))
      ? normalize(
          {
            ...replacementItem,
            slot: replacementItem.slot ?? replacementItem.category ?? swapSlot,
          },
          source === 'wishlist' ? source : 'candidate_product',
        )
      : owned.find((i) => i.ref_id === ref && i.slot === swapSlot);
  if (!replacement || replacement.slot !== swapSlot)
    throw new Error('替换单品来源或分类无效');
  for (const item of original.items)
    if (item.slot !== swapSlot) {
      if (locks[item.slot] && locks[item.slot] !== item.ref_id)
        throw new Error('锁定槽位不匹配');
      locks[item.slot] = item.ref_id;
    }
  const items = replace(original.items, replacement);
  const mixed = items.some((i) => i.source !== 'owned');
  if (mixed && !items.some((i) => i.source === 'owned'))
    throw new Error('混合搭配至少保留一件自有衣物');
  const tier = mixed
    ? 'advanced'
    : original.tier === 'advanced'
      ? 'safe'
      : original.tier;
  return finish(
    {
      ...original,
      tier,
      title: titles[tier],
      revision: original.revision + 1,
      parent_revision: original.revision,
      rationale: '仅替换为' + replacement.name + '，保留其余槽位。',
      tradeoff: mixed ? '核对未拥有单品的尺码和价格。' : null,
      created_at: new Date().toISOString(),
    },
    items,
    owned,
    locks,
    maxAddedBudgetFen,
  );
}

function sourceNote(note) {
  const id = String(note.note_id ?? note.id ?? '');
  let url = null;
  try {
    const u = new URL(note.note_url ?? note.url);
    if (
      u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      /(^|\.)(xiaohongshu\.com|xhslink\.com)$/.test(u.hostname)
    )
      url = u.origin + u.pathname;
  } catch {}
  return {
    id,
    note_id: id,
    title: note.title ?? '未命名笔记',
    author:
      note.author?.name ??
      note.author?.nickname ??
      note.author_name ??
      (typeof note.author === 'string' ? note.author : '未署名'),
    note_url: url,
    summary: String(note.summary ?? note.text ?? '').slice(0, 240),
    style_tags: note.tags ?? [],
    cover_url: note.cover_url ?? note.images?.[0] ?? null,
  };
}
export function runDeepResearchWorkflow({
  topic,
  limitations = [],
  wardrobe = [],
  inspirations = [],
  candidateProducts = [],
  styleProfile = null,
}) {
  if (typeof topic !== 'string' || !topic.trim())
    throw new Error('研究主题不能为空');
  const stages = [
    'scope_defined',
    'community_samples_gathered',
    'wardrobe_mapped',
    'products_matched',
    'report_synthesized',
  ];
  const samples = [
    ...new Map(
      inspirations
        .map(sourceNote)
        .filter((n) => n.id || n.note_url)
        .map((n) => [n.id || n.note_url, n]),
    ).values(),
  ];
  const owned = closet(wardrobe);
  const style =
    styles.find((s) => topic.includes(s.name) || topic === s.id) ??
    styles.find((s) =>
      s.keyword
        .split(' ')
        .some((k) => k.length >= 2 && k !== '穿搭' && topic.includes(k)),
    );
  const products = candidateProducts
    .map((p) => {
      const item = normalize(p, 'candidate_product');
      if (!item) return null;
      const items = replace(
        GARMENT_CATEGORIES.map((slot) =>
          owned.find((i) => i.slot === slot),
        ).filter(Boolean),
        item,
      );
      const evidence = gain(items, owned, {}, 'daily');
      return {
        id: item.ref_id,
        external_id: p.external_id,
        title: item.name,
        category: item.slot,
        price_fen: item.price_fen,
        price_basis: p.price_basis ?? 'unknown',
        url: safeProductUrl(p.url),
        image_urls: (p.image_urls ?? [])
          .map(safeProductImageUrl)
          .filter(Boolean),
        platform: 'taobao',
        currency: 'CNY',
        owned: false,
        source: item.source,
        wardrobe_gain: {
          ...evidence,
          duplicate_warning: owned.some(
            (i) => i.name === item.name && i.slot === item.slot,
          ),
        },
        queried_at: p.queried_at ?? null,
      };
    })
    .filter(Boolean);
  const keywords = samples.flatMap((s) => s.style_tags);
  const core = [
    ...new Set(style?.pieces ?? [...keywords, ...products.map((p) => p.title)]),
  ].slice(0, 6);
  const relevant = new Set([
    ...core.map((s) => GARMENT_CATEGORIES.find((k) => categories[k].test(s))),
    ...products.map((p) => p.category),
  ]);
  const overlap = owned.filter(
    (i) => relevant.has(i.slot) || core.some((s) => i.name.includes(s)),
  );
  const prices = products.map((p) => p.price_fen).filter(Number.isSafeInteger);
  const buys = products
    .filter((p) => !p.wardrobe_gain.duplicate_warning && p.price_fen !== null)
    .sort(
      (a, b) =>
        b.wardrobe_gain.unlocked_outfit_count -
          a.wardrobe_gain.unlocked_outfit_count || a.price_fen - b.price_fen,
    );
  const { outfits, blocks: looks } = generateThreeTierOutfits({
    wardrobe,
    candidateProducts: buys,
    styleProfile,
    occasion: topic,
  });
  const report = {
    id: randomUUID(),
    title: topic + ' · 风格研究',
    report_kind: 'deep_research',
    timeframe_label: '本次提供的样本',
    sample_count: samples.length,
    style_definition: style
      ? style.description + ' ' + style.silhouette + '。可试 ' + style.formula
      : core.length
        ? topic +
          '的样本线索包括' +
          core.join('、') +
          '，可围绕这些元素调整轮廓和配色。'
        : '缺乏足够资料界定该风格。',
    summary:
      '整理了' +
      samples.length +
      '篇社区笔记和' +
      products.length +
      '件候选，衣橱中有' +
      overlap.length +
      '件同类单品。',
    community_samples: samples,
    community_summary:
      samples
        .map((n) => n.author + '《' + n.title + '》' + n.summary)
        .join('；') || '暂无社区样本',
    core_items: core,
    price_band_fen: prices.length
      ? {
          min_fen: Math.min(...prices),
          max_fen: Math.max(...prices),
          note: '样本标价范围，非成交价',
        }
      : null,
    owned_garment_ids: overlap.map((i) => i.ref_id),
    wardrobe_match_summary: overlap.map((i) => i.name).join('、') || '暂未匹配',
    recommended_buys: buys,
    personalized_looks: outfits,
    limitations: [...limitations, '仅基于提供的样本，未核实实时库存、成交价或整体流行度。'],
    next_steps: ['先用已有衣物复刻，再核对缺口与尺码。'],
  };
  const blocks = [
    buildReportCard(report, { evidence_refs: samples.map((n) => n.id) }),
    ...samples.map((n) => buildInspirationCard(n)),
    ...products.map((p) => buildProductCard(p)),
    ...looks,
  ];
  return {
    stages,
    report,
    blocks,
    envelope: buildLumiReplyEnvelope({ blocks }),
  };
}
