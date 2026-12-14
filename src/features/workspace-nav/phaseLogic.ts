/**
 * MUSE-A Phase 3 & Phase 4 Pure Domain Logic & Test Fixtures
 * (A15 Cold-Start / A16 Travel Capsule / A17 In-Store Visit / A19 Style Room / A20 Garment Lifecycle)
 *
 * Kept strictly framework-agnostic so both React views and offline Node unit tests
 * verify the exact same product invariants.
 */

/* ========================================================================== */
/* Shared Core Story Fixtures (01-产品.md / S01 / S11 / S15 / S18 / S19)      */
/* ========================================================================== */

export interface DiscoverNoteFixture {
  id: string;
  author: string;
  channel: 'for_you' | 'seasonal' | 'style' | 'product' | 'collection';
  title: string;
  summary: string;
  extractRule: string;
  palette: string[];
  silhouette: string;
  occasion: string;
  savesCount: number;
  rangeLabel: string;
  imageAuthorized: boolean;
  sourceUrl: string;
  suggestedLookId: string;
  suggestedLookVersionId: string;
  lockedGarmentIds: string[];
  budgetYuan: number;
}

export const DISCOVER_NOTE_FIXTURES: readonly DiscoverNoteFixture[] = [
  {
    id: 'xhs-note-2026-winter-01',
    author: '@林雾穿搭志',
    channel: 'for_you',
    title: '冬季见客户不想穿太死板：短外套 + 垂感黑西裤拉出三七比例',
    summary: '高腰黑西裤打底，短款微宽松外套落在胯骨上方，日行一万步依然轻盈利落。',
    extractRule: '保留短外套比例',
    palette: ['炭黑', '燕麦米', '暖灰'],
    silhouette: '上短下长 · 微宽松利落',
    occasion: '见客户 / 城市通勤',
    savesCount: 4820,
    rangeLabel: '近 7 天关键词「冬季通勤穿搭」高收藏',
    imageAuthorized: true,
    sourceUrl: 'https://www.xiaohongshu.com/explore/muse-fixture-01',
    suggestedLookId: 'look-commute-01',
    suggestedLookVersionId: 'lv-02-oat-289',
    lockedGarmentIds: ['garment-black-trousers'],
    budgetYuan: 300,
  },
  {
    id: 'xhs-note-2026-winter-02',
    author: '@慢调衣橱笔记',
    channel: 'seasonal',
    title: '一衣多穿：米白针织作内搭也作披肩，寒潮通勤层次感',
    summary: '仅凭标题与摘要提取配色层次与叠穿结构，原文图文受版权限制保留来源入口。',
    extractRule: '保留同色系叠穿',
    palette: ['米白', '藏蓝', '深棕'],
    silhouette: '柔和肩线 · 轻叠穿',
    occasion: '日常办公 / 咖啡约谈',
    savesCount: 2390,
    rangeLabel: '当季 8–14°C 实穿高频参考',
    imageAuthorized: false,
    sourceUrl: 'https://www.xiaohongshu.com/explore/muse-fixture-02',
    suggestedLookId: 'look-commute-01',
    suggestedLookVersionId: 'lv-03-navy-219',
    lockedGarmentIds: ['garment-black-trousers', 'garment-cream-knit'],
    budgetYuan: 300,
  },
  {
    id: 'xhs-note-2026-winter-03',
    author: '@阿梨的行走衣柜',
    channel: 'style',
    title: '平底乐福鞋如何撑起正式感？靠裤脚长度和肩部结构感',
    summary: '避开窄肩紧绷版型，让乐福鞋和阔腿西裤成为走路通勤的长期底盘。',
    extractRule: '保留乐福鞋利落底盘',
    palette: ['墨黑', '雾灰', '原白'],
    silhouette: '垂感直筒 · 舒适步行',
    occasion: '高强度通勤 / 出差',
    savesCount: 3150,
    rangeLabel: '通勤多步行偏好匹配',
    imageAuthorized: true,
    sourceUrl: 'https://www.xiaohongshu.com/explore/muse-fixture-03',
    suggestedLookId: 'look-commute-01',
    suggestedLookVersionId: 'lv-01-zero-budget',
    lockedGarmentIds: ['garment-black-trousers', 'garment-loafers'],
    budgetYuan: 0,
  },
];

export interface LookVersionFixture {
  lookId: string;
  versionId: string;
  label: string;
  tier: 'zero_budget' | 'explore_owned' | 'budget_upgrade';
  newSpendYuan: number;
  budgetCapYuan: number;
  lockedSlot: string;
  outerwearName: string;
  outerwearOwned: boolean;
  productRef?: {
    productId: string;
    skuId: string;
    title: string;
    brand: string;
    priceYuan: number;
    sourcePlatform: 'taobao';
    ownershipStatus: 'candidate';
  };
  walkComfortNote: string;
  tradeoffNote: string;
  afterPurchaseCombos: number;
}

export const LUMI_LOOK_VERSIONS: readonly LookVersionFixture[] = [
  {
    lookId: 'look-commute-01',
    versionId: 'lv-01-zero-budget',
    label: 'v1 · 零新增预算（衣橱自有灰外套）',
    tier: 'zero_budget',
    newSpendYuan: 0,
    budgetCapYuan: 300,
    lockedSlot: '黑西裤（已锁定）',
    outerwearName: '衣橱自有 · 暖灰短夹克',
    outerwearOwned: true,
    walkComfortNote: '衣长及胯、平底乐福鞋与宽松黑西裤构成零磨合步行底盘。',
    tradeoffNote: '灰黑配偏冷淡沉稳，客户首次见面明亮度略低。',
    afterPurchaseCombos: 0,
  },
  {
    lookId: 'look-commute-01',
    versionId: 'lv-02-oat-289',
    label: 'v2 · 燕麦色微宽短外套（¥289）',
    tier: 'budget_upgrade',
    newSpendYuan: 289,
    budgetCapYuan: 300,
    lockedSlot: '黑西裤（已锁定）',
    outerwearName: '待购候选 · 燕麦色双面呢短外套',
    outerwearOwned: false,
    productRef: {
      productId: 'tb-coat-oat-289',
      skuId: 'sku-oat-L',
      title: '燕麦色微宽短款毛呢通勤外套',
      brand: '简素衣研',
      priceYuan: 289,
      sourcePlatform: 'taobao',
      ownershipStatus: 'candidate',
    },
    walkComfortNote: '落肩宽松袖笼不卡摆臂，总重量约 680g，久走不压肩。',
    tradeoffNote: '浅燕麦色雨雪天易显渍，且与预算上限仅剩 ¥11 余量。',
    afterPurchaseCombos: 7,
  },
  {
    lookId: 'look-commute-01',
    versionId: 'lv-03-navy-219',
    label: 'v3 · 换便宜的：藏蓝短外套（¥219，省 ¥70）',
    tier: 'budget_upgrade',
    newSpendYuan: 219,
    budgetCapYuan: 300,
    lockedSlot: '黑西裤（已锁定）',
    outerwearName: '待购候选 · 藏蓝色廓形短外套',
    outerwearOwned: false,
    productRef: {
      productId: 'tb-coat-navy-219',
      skuId: 'sku-navy-L',
      title: '藏蓝色防风斜纹短款通勤外套',
      brand: '素序通勤',
      priceYuan: 219,
      sourcePlatform: 'taobao',
      ownershipStatus: 'candidate',
    },
    walkComfortNote: '防风挺括不易皱，挤地铁与长距离步行后仍保持利落肩线。',
    tradeoffNote: '深藏蓝配黑西裤需靠米白针织提亮领口，否则整体偏暗。',
    afterPurchaseCombos: 5,
  },
];

/* ========================================================================== */
/* A15 / S11: Cold-Start Visual Preference Quiz (5 Distinct Signals + Slider) */
/* ========================================================================== */

export const COLD_START_SIGNALS = [
  'like',
  'dislike',
  'pretty_not_for_me',
  'want_to_try',
  'already_own_similar',
] as const;

export type ColdStartSignal = (typeof COLD_START_SIGNALS)[number];

export interface ColdStartSignalMeta {
  id: ColdStartSignal;
  label: string;
  shortLabel: string;
  effectDescription: string;
  badgeTone: 'owned' | 'danger' | 'neutral' | 'accent' | 'warn';
}

export const COLD_START_SIGNAL_META: Record<ColdStartSignal, ColdStartSignalMeta> = {
  like: {
    id: 'like',
    label: '喜欢',
    shortLabel: '喜欢',
    effectDescription: '提升该风格、版型与配色的核心推荐权重',
    badgeTone: 'owned',
  },
  dislike: {
    id: 'dislike',
    label: '不喜欢',
    shortLabel: '不喜欢',
    effectDescription: '降低此类廓形与细节出现频率，避免强推',
    badgeTone: 'danger',
  },
  pretty_not_for_me: {
    id: 'pretty_not_for_me',
    label: '好看但不适合',
    shortLabel: '好看但不适合',
    effectDescription: '仅保留为视觉欣赏记录，绝不混入个人实穿或买手推荐',
    badgeTone: 'neutral',
  },
  want_to_try: {
    id: 'want_to_try',
    label: '想尝试',
    shortLabel: '想尝试',
    effectDescription: '进入低风险探索池，优先用已有单品做一周一次轻尝试',
    badgeTone: 'accent',
  },
  already_own_similar: {
    id: 'already_own_similar',
    label: '已有类似款',
    shortLabel: '已有类似款',
    effectDescription: '标记衣橱已覆盖，优先衣橱复刻并防止买手重复推荐同类',
    badgeTone: 'warn',
  },
};

export interface ColdStartLookCard {
  id: string;
  title: string;
  subtitle: string;
  styleTags: string[];
  paletteHex: [string, string, string];
  paletteNames: [string, string, string];
  keyFormula: string;
  comfortNote: string;
}

export const COLD_START_CARDS: readonly ColdStartLookCard[] = [
  {
    id: 'cs-look-01',
    title: '短夹克 + 垂感直筒西裤',
    subtitle: 'Clean Commute · 利落松弛',
    styleTags: ['微宽松', '高腰比例', '平底鞋友好'],
    paletteHex: ['#d8cfc2', '#262528', '#f5f2eb'],
    paletteNames: ['燕麦', '炭黑', '原白'],
    keyFormula: '短外套 + 白T + 垂感黑裤 + 乐福鞋',
    comfortNote: '活动度高，适合每日通勤步行',
  },
  {
    id: 'cs-look-02',
    title: '修身窄肩西装 + 尖头细跟',
    subtitle: 'Sharp Tailored · 强轮廓职场',
    styleTags: ['收腰', '窄肩', '高跟鞋'],
    paletteHex: ['#2c2b30', '#9a8c84', '#ece8e3'],
    paletteNames: ['曜黑', '冷 taupe', '雪白'],
    keyFormula: '修身西装 + 真丝衬衫 + 烟管裤',
    comfortNote: '仪态感强，但肩背与步行自由度较低',
  },
  {
    id: 'cs-look-03',
    title: '复古勃艮第针织 + 深丹宁',
    subtitle: 'Soft Editorial · 低饱和撞色',
    styleTags: ['针织质感', '柔和酒红', '周末可穿'],
    paletteHex: ['#7b283c', '#2e3c52', '#f3ede7'],
    paletteNames: ['酒红', '深靛蓝', '奶白'],
    keyFormula: '酒红开衫 + 宽松直筒牛仔 + 德训鞋',
    comfortNote: '只需换一件上装色彩即可打破黑白灰惯性',
  },
  {
    id: 'cs-look-04',
    title: '极简长风衣 + 灰调同色叠穿',
    subtitle: 'Quiet Monochrome · 雾灰层次',
    styleTags: ['长风衣', '同色系', '防风'],
    paletteHex: ['#6e706d', '#c7c5be', '#252627'],
    paletteNames: ['雾灰', '浅岩灰', '墨黑'],
    keyFormula: '长风衣 + 灰色针织 + 黑裤',
    comfortNote: '大概率与衣橱灰调单品重叠，适合复刻',
  },
  {
    id: 'cs-look-05',
    title: '解构不对称层叠长裙 + 厚底靴',
    subtitle: 'Avant Street · 街头建筑感',
    styleTags: ['大廓形', '不对称', '实验穿搭'],
    paletteHex: ['#212325', '#525b4b', '#d9d5cc'],
    paletteNames: ['铁黑', '苔绿', '石膏灰'],
    keyFormula: '解构马甲 + 衬衫裙 + 机能靴',
    comfortNote: '视觉上很有风格，但是否贴合日常通勤需区分',
  },
];

export interface ColdStartQuizState {
  signals: Partial<Record<string, ColdStartSignal>>;
  /** 0 = 极度熟悉稳妥, 100 = 高比例风格探索 */
  explorationRatio: number;
  confirmedAt: string | null;
}

export interface ColdStartSignalSummary {
  totalResponded: number;
  counts: Record<ColdStartSignal, number>;
  /** Explicit check: pretty_not_for_me MUST stay distinct from like & dislike. */
  aestheticOnlyIds: string[];
  wearCandidateIds: string[];
  excludedIds: string[];
  exploreIds: string[];
  overlapIds: string[];
  explorationBand: 'familiar' | 'balanced' | 'exploratory';
  explorationLabel: string;
}

export function clampExplorationRatio(value: number): number {
  if (!Number.isFinite(value)) return 35;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function summarizeColdStartSignals(
  signals: Partial<Record<string, ColdStartSignal>>,
  explorationRatio: number,
): ColdStartSignalSummary {
  const counts: Record<ColdStartSignal, number> = {
    like: 0,
    dislike: 0,
    pretty_not_for_me: 0,
    want_to_try: 0,
    already_own_similar: 0,
  };
  const aestheticOnlyIds: string[] = [];
  const wearCandidateIds: string[] = [];
  const excludedIds: string[] = [];
  const exploreIds: string[] = [];
  const overlapIds: string[] = [];

  for (const [cardId, signal] of Object.entries(signals)) {
    if (!signal || !(signal in counts)) continue;
    counts[signal] += 1;
    if (signal === 'like') wearCandidateIds.push(cardId);
    else if (signal === 'dislike') excludedIds.push(cardId);
    else if (signal === 'pretty_not_for_me') aestheticOnlyIds.push(cardId);
    else if (signal === 'want_to_try') exploreIds.push(cardId);
    else if (signal === 'already_own_similar') overlapIds.push(cardId);
  }

  const ratio = clampExplorationRatio(explorationRatio);
  const explorationBand =
    ratio <= 33 ? 'familiar' : ratio <= 66 ? 'balanced' : 'exploratory';
  const explorationLabel =
    explorationBand === 'familiar'
      ? `熟悉优先（${ratio}% 探索）：85% 沿用熟悉版型与配色`
      : explorationBand === 'balanced'
        ? `稳中微探（${ratio}% 探索）：每周只试探 1 个新元素`
        : `积极探索（${ratio}% 探索）：优先呈现跨风格与新轮廓实验`;

  const totalResponded = Object.values(counts).reduce((sum, n) => sum + n, 0);

  return {
    totalResponded,
    counts,
    aestheticOnlyIds,
    wearCandidateIds,
    excludedIds,
    exploreIds,
    overlapIds,
    explorationBand,
    explorationLabel,
  };
}

/* ========================================================================== */
/* A16 / S11: 5-Day 7-Item Travel Capsule & ¥300 Budget Upgrade Comparison    */
/* ========================================================================== */

export interface CapsuleItem {
  id: string;
  name: string;
  slot: 'outerwear' | 'top' | 'bottom' | 'shoes';
  slotLabel: string;
  color: string;
  weightGrams: number;
  owned: boolean;
}

export interface TravelDayPlan {
  day: number;
  dateLabel: string;
  occasion: string;
  tempRange: string;
  itemIds: string[];
  stylingTip: string;
}

export interface DeduplicatedPackingItem {
  item: CapsuleItem;
  usedOnDays: number[];
  reuseCount: number;
  packed: boolean;
}

export interface BudgetUpgradeScenario {
  id: string;
  label: string;
  spendYuan: number;
  budgetCapYuan: number;
  addedItemName: string | null;
  totalCombos: number;
  comboDelta: number;
  overlapWarning: string | null;
  verdict: string;
  handoffLookVersionId: string;
}

export const TRAVEL_CAPSULE_ITEMS: readonly CapsuleItem[] = [
  {
    id: 'cap-grey-jacket',
    name: '暖灰短夹克',
    slot: 'outerwear',
    slotLabel: '外套',
    color: '暖灰',
    weightGrams: 540,
    owned: true,
  },
  {
    id: 'cap-trench',
    name: '防风中长风衣',
    slot: 'outerwear',
    slotLabel: '外套',
    color: '卡其灰',
    weightGrams: 680,
    owned: true,
  },
  {
    id: 'cap-white-tee',
    name: '重磅纯棉白 T',
    slot: 'top',
    slotLabel: '内搭',
    color: '本白',
    weightGrams: 210,
    owned: true,
  },
  {
    id: 'cap-cream-knit',
    name: '米白细羊绒针织',
    slot: 'top',
    slotLabel: '上装',
    color: '米白',
    weightGrams: 310,
    owned: true,
  },
  {
    id: 'cap-black-trousers',
    name: '垂感宽松黑西裤',
    slot: 'bottom',
    slotLabel: '下装',
    color: '炭黑',
    weightGrams: 420,
    owned: true,
  },
  {
    id: 'cap-loafers',
    name: '软底通勤乐福鞋',
    slot: 'shoes',
    slotLabel: '鞋履',
    color: '墨黑',
    weightGrams: 560,
    owned: true,
  },
  {
    id: 'cap-trainers',
    name: '轻便米白德训鞋',
    slot: 'shoes',
    slotLabel: '鞋履',
    color: '米白',
    weightGrams: 480,
    owned: true,
  },
];

export const TRAVEL_FIVE_DAY_PLANS: readonly TravelDayPlan[] = [
  {
    day: 1,
    dateLabel: 'Day 1 · 周一',
    occasion: '高铁出发 + 晚间抵达简餐',
    tempRange: '10–16°C',
    itemIds: ['cap-grey-jacket', 'cap-white-tee', 'cap-black-trousers', 'cap-trainers'],
    stylingTip: '久坐车程优先白 T + 德训鞋，短夹克敞开穿减少褶皱。',
  },
  {
    day: 2,
    dateLabel: 'Day 2 · 周二',
    occasion: '客户方案汇报（正式感 + 多步行）',
    tempRange: '8–14°C',
    itemIds: ['cap-grey-jacket', 'cap-cream-knit', 'cap-black-trousers', 'cap-loafers'],
    stylingTip: '米白针织提亮气色，黑西裤与乐福鞋保持利落正式底盘。',
  },
  {
    day: 3,
    dateLabel: 'Day 3 · 周三',
    occasion: '行业展馆巡展（日行 1.4 万步）',
    tempRange: '9–15°C · 微风',
    itemIds: ['cap-trench', 'cap-white-tee', 'cap-black-trousers', 'cap-trainers'],
    stylingTip: '换防风长风衣应对展馆外温差，米白针织可系在肩头备用。',
  },
  {
    day: 4,
    dateLabel: 'Day 4 · 周四',
    occasion: '合作方午餐 + 城市美术馆漫步',
    tempRange: '11–16°C',
    itemIds: ['cap-trench', 'cap-cream-knit', 'cap-black-trousers', 'cap-loafers'],
    stylingTip: '挽起风衣袖口露出米白针织边，正式与松弛之间平衡。',
  },
  {
    day: 5,
    dateLabel: 'Day 5 · 周五',
    occasion: '早餐复盘 + 返程',
    tempRange: '10–15°C',
    itemIds: ['cap-grey-jacket', 'cap-white-tee', 'cap-cream-knit', 'cap-black-trousers', 'cap-trainers'],
    stylingTip: '白 T 叠穿针织与短夹克穿在身上，行李箱减重不超件。',
  },
];

export const TRAVEL_BUDGET_UPGRADES: readonly BudgetUpgradeScenario[] = [
  {
    id: 'upgrade-zero',
    label: '不新增购买（¥0）',
    spendYuan: 0,
    budgetCapYuan: 300,
    addedItemName: null,
    totalCombos: 7,
    comboDelta: 0,
    overlapWarning: null,
    verdict: '现有 7 件已完整覆盖 5 天，零支出即可出行。',
    handoffLookVersionId: 'lv-01-zero-budget',
  },
  {
    id: 'upgrade-navy-219',
    label: '补一件：藏蓝廓形短外套（¥219）',
    spendYuan: 219,
    budgetCapYuan: 300,
    addedItemName: '藏蓝色防风斜纹短外套',
    totalCombos: 12,
    comboDelta: 5,
    overlapWarning: '与衣橱暖灰短夹克版型接近，但藏蓝色更能压住正式晚宴场合。',
    verdict: '预算结余 ¥81，解锁 +5 套深浅对比通勤组合。',
    handoffLookVersionId: 'lv-03-navy-219',
  },
  {
    id: 'upgrade-oat-289',
    label: '补一件：燕麦双面呢短外套（¥289）',
    spendYuan: 289,
    budgetCapYuan: 300,
    addedItemName: '燕麦色微宽短款毛呢外套',
    totalCombos: 14,
    comboDelta: 7,
    overlapWarning: null,
    verdict: '预算内最高增量（结余 ¥11），填补浅色正式短外套空白，+7 套组合。',
    handoffLookVersionId: 'lv-02-oat-289',
  },
];

export function buildDeduplicatedPackingList(
  days: readonly TravelDayPlan[],
  items: readonly CapsuleItem[],
  packedIds: ReadonlySet<string> = new Set(),
): DeduplicatedPackingItem[] {
  const itemById = new Map<string, CapsuleItem>(items.map((item) => [item.id, item]));
  const usageMap = new Map<string, Set<number>>();

  for (const dayPlan of days) {
    for (const id of dayPlan.itemIds) {
      if (!itemById.has(id)) continue;
      let set = usageMap.get(id);
      if (!set) {
        set = new Set<number>();
        usageMap.set(id, set);
      }
      set.add(dayPlan.day);
    }
  }

  const list: DeduplicatedPackingItem[] = [];
  for (const [id, daySet] of usageMap.entries()) {
    const item = itemById.get(id)!;
    const usedOnDays = [...daySet].sort((a, b) => a - b);
    list.push({
      item,
      usedOnDays,
      reuseCount: usedOnDays.length,
      packed: packedIds.has(id),
    });
  }

  return list.sort((a, b) => b.reuseCount - a.reuseCount);
}

/* ========================================================================== */
/* A17 / S15: Physical In-Store Visit Capture & Multi-Store Comparison        */
/* ========================================================================== */

export type MobilityRating = 'free' | 'slightly_snug' | 'restricted';
export type FitFeelRating = 'ideal' | 'narrow_shoulder' | 'roomy';

export interface InStoreCandidateItem {
  id: string;
  storeName: string;
  brand: string;
  itemName: string;
  skuCode: string;
  sizeTried: string;
  tagPriceYuan: number;
  fabricNote: string;
  hangtagVerified: boolean;
  mobility: MobilityRating;
  fitFeel: FitFeelRating;
  comfortScore: number; // 1..5
  lightingNote: string;
  comfortNotes: string;
  pairedHomeGarments: string[];
  /** CRITICAL INVARIANT (S15): unpurchased in-store items stay candidate_only until explicitly bought. */
  ownershipState: 'candidate_only' | 'confirmed_purchased';
  capturedAt: string;
}

export const INITIAL_IN_STORE_CANDIDATES: readonly InStoreCandidateItem[] = [
  {
    id: 'visit-cos-01',
    storeName: '静安嘉里 COS 门店',
    brand: 'COS',
    itemName: '燕麦灰羊毛混纺短夹克',
    skuCode: 'COS-1248910-002',
    sizeTried: 'M',
    tagPriceYuan: 890,
    fabricNote: '62% 羊毛 / 38% 再生聚酯',
    hangtagVerified: true,
    mobility: 'free',
    fitFeel: 'roomy',
    comfortScore: 5,
    lightingNote: '试衣间暖灯下偏米黄，自然光近燕麦灰',
    comfortNotes: '抬手无牵拉，内搭米白针织依然宽松不鼓包。',
    pairedHomeGarments: ['黑西裤', '米白针织', '乐福鞋'],
    ownershipState: 'candidate_only',
    capturedAt: '2026-12-14 15:20',
  },
  {
    id: 'visit-uq-02',
    storeName: '淮海路优衣库旗舰店',
    brand: 'UNIQLO',
    itemName: '短款针织质感通勤外套',
    skuCode: 'UQ-471902-08',
    sizeTried: 'L',
    tagPriceYuan: 299,
    fabricNote: '弹力双面针织',
    hangtagVerified: true,
    mobility: 'free',
    fitFeel: 'ideal',
    comfortScore: 4,
    lightingNote: '白光准确，色差小',
    comfortNotes: '价格刚好落入 ¥300 预算线，久坐不起皱；挡风度略弱于毛呢。',
    pairedHomeGarments: ['黑西裤', '白 T', '乐福鞋', '德训鞋'],
    ownershipState: 'candidate_only',
    capturedAt: '2026-12-14 16:40',
  },
  {
    id: 'visit-md-03',
    storeName: '环贸 Massimo Dutti',
    brand: 'Massimo Dutti',
    itemName: '藏蓝修身双排扣短西装',
    skuCode: 'MD-6021-511-401',
    sizeTried: 'M',
    tagPriceYuan: 1190,
    fabricNote: '100% 精纺羊毛',
    hangtagVerified: false,
    mobility: 'slightly_snug',
    fitFeel: 'narrow_shoulder',
    comfortScore: 2,
    lightingNote: '射灯偏冷，实物更深',
    comfortNotes: '肩部偏窄，符合「通勤避开窄肩款」禁忌，仅留对照不建议购入。',
    pairedHomeGarments: ['黑西裤'],
    ownershipState: 'candidate_only',
    capturedAt: '2026-12-14 17:15',
  },
];

export interface NewInStoreCaptureInput {
  storeName: string;
  brand: string;
  itemName: string;
  skuCode: string;
  sizeTried: string;
  tagPriceYuan: number;
  fabricNote?: string;
  mobility: MobilityRating;
  fitFeel: FitFeelRating;
  comfortScore: number;
  lightingNote?: string;
  comfortNotes: string;
  pairedHomeGarments?: string[];
  timestamp?: string;
}

export function createInStoreCandidate(
  input: NewInStoreCaptureInput,
): InStoreCandidateItem {
  return {
    id: `visit-${Date.now().toString(36)}-${input.skuCode.replace(/[^a-zA-Z0-9]/g, '').slice(-5) || 'item'}`,
    storeName: input.storeName.trim() || '未命名门店',
    brand: input.brand.trim() || '待核对品牌',
    itemName: input.itemName.trim() || '试穿候选单品',
    skuCode: input.skuCode.trim() || 'SKU-PENDING',
    sizeTried: input.sizeTried.trim() || 'M',
    tagPriceYuan: Math.max(0, Math.round(input.tagPriceYuan)),
    fabricNote: input.fabricNote?.trim() || '吊牌成分待核对',
    hangtagVerified: Boolean(input.skuCode.trim() && input.tagPriceYuan > 0),
    mobility: input.mobility,
    fitFeel: input.fitFeel,
    comfortScore: Math.max(1, Math.min(5, Math.round(input.comfortScore))),
    lightingNote: input.lightingNote?.trim() || '室内标准灯光',
    comfortNotes: input.comfortNotes.trim() || '未填写试穿体感备注',
    pairedHomeGarments:
      input.pairedHomeGarments && input.pairedHomeGarments.length > 0
        ? [...input.pairedHomeGarments]
        : ['黑西裤', '米白针织'],
    // NEVER automatically owned!
    ownershipState: 'candidate_only',
    capturedAt: input.timestamp ?? '刚刚',
  };
}

export function promoteInStoreCandidateToOwned(
  list: readonly InStoreCandidateItem[],
  candidateId: string,
  explicitConfirmed: boolean,
): InStoreCandidateItem[] {
  if (!explicitConfirmed) return [...list];
  return list.map((item) =>
    item.id === candidateId
      ? { ...item, ownershipState: 'confirmed_purchased' }
      : item,
  );
}

/* ========================================================================== */
/* A19 / S18: Theme Style Room (Approved-Only Sharing, Anti-Clash, Revoke)    */
/* ========================================================================== */

export interface RoomCandidateLook {
  id: string;
  ownerId: string;
  ownerName: string;
  isSelf: boolean;
  title: string;
  keyOuterwearCategory: string;
  dominantColor: string;
  palette: string[];
  /** CRITICAL INVARIANT (S18): Only items with approvedForRoom=true are visible to room members. */
  approvedForRoom: boolean;
  votes: number;
}

export interface RoomSwapSuggestion {
  id: string;
  fromMemberName: string;
  targetLookId: string;
  replaceSlotLabel: string;
  suggestedItemName: string;
  suggestedDominantColor: string;
  rationale: string;
  /** Must be explicitly confirmed by the look owner themselves. */
  status: 'pending' | 'previewing' | 'self_confirmed' | 'declined';
}

export interface StyleRoomState {
  roomId: string;
  themeTitle: string;
  eventDateLabel: string;
  targetPalette: string[];
  myMemberId: string;
  joined: boolean;
  accessRevoked: boolean;
  revokedAt: string | null;
  revokedGrantIds: string[];
  looks: RoomCandidateLook[];
  suggestions: RoomSwapSuggestion[];
}

export interface RoomCoordinationReport {
  status: 'harmonious' | 'clash_detected' | 'revoked';
  headline: string;
  clashes: string[];
  sharedPalette: string[];
  visibleLookCount: number;
}

export function createInitialStyleRoomState(): StyleRoomState {
  return {
    roomId: 'room-gallery-friday',
    themeTitle: '周五画廊开幕 · 三人大地色系协调房',
    eventDateLabel: '12 月 18 日 19:00 · 室内展览 + 轻社交',
    targetPalette: ['燕麦米', '炭黑', '焦糖棕', '暖灰'],
    myMemberId: 'user-self',
    joined: true,
    accessRevoked: false,
    revokedAt: null,
    revokedGrantIds: [],
    looks: [
      {
        id: 'room-look-self-1',
        ownerId: 'user-self',
        ownerName: '我',
        isSelf: true,
        title: '暖灰短夹克 + 黑西裤（衣橱自有）',
        keyOuterwearCategory: 'short_jacket',
        dominantColor: '暖灰',
        palette: ['暖灰', '炭黑', '米白'],
        approvedForRoom: true,
        votes: 2,
      },
      {
        id: 'room-look-self-2',
        ownerId: 'user-self',
        ownerName: '我',
        isSelf: true,
        title: '燕麦短外套 + 黑西裤（待购候选）',
        keyOuterwearCategory: 'short_coat',
        dominantColor: '燕麦米',
        palette: ['燕麦米', '炭黑', '米白'],
        approvedForRoom: true,
        votes: 3,
      },
      {
        id: 'room-look-self-private',
        ownerId: 'user-self',
        ownerName: '我',
        isSelf: true,
        title: '居家卫衣 + 运动裤（未获准共享的私人草稿）',
        keyOuterwearCategory: 'hoodie',
        dominantColor: '深绿',
        palette: ['深绿', '炭黑'],
        approvedForRoom: false,
        votes: 0,
      },
      {
        id: 'room-look-linxi',
        ownerId: 'friend-linxi',
        ownerName: '林溪',
        isSelf: false,
        title: '焦糖长风衣 + 奶油针织裙',
        keyOuterwearCategory: 'trench',
        dominantColor: '焦糖棕',
        palette: ['焦糖棕', '米白'],
        approvedForRoom: true,
        votes: 2,
      },
      {
        id: 'room-look-azhe',
        ownerId: 'friend-azhe',
        ownerName: '阿哲',
        isSelf: false,
        title: '暖灰短夹克 + 深灰西裤',
        keyOuterwearCategory: 'short_jacket',
        dominantColor: '暖灰',
        palette: ['暖灰', '深灰'],
        approvedForRoom: true,
        votes: 1,
      },
    ],
    suggestions: [
      {
        id: 'swap-01',
        fromMemberName: '林溪',
        targetLookId: 'room-look-self-1',
        replaceSlotLabel: '外套',
        suggestedItemName: '燕麦色短外套（避开与阿哲同款暖灰短夹克）',
        suggestedDominantColor: '燕麦米',
        rationale: '你和阿哲都穿暖灰短夹克会撞款；改燕麦色既显轻盈又和我的焦糖风衣呼应。',
        status: 'pending',
      },
    ],
  };
}

/** Returns ONLY looks explicitly approved for room sharing (never leaks private looks or revoked self looks). */
export function getRoomVisibleLooks(room: StyleRoomState): RoomCandidateLook[] {
  return room.looks.filter((look) => {
    if (!look.approvedForRoom) return false;
    if (room.accessRevoked && look.isSelf) return false;
    return true;
  });
}

export function analyzeRoomCoordination(
  room: StyleRoomState,
): RoomCoordinationReport {
  if (room.accessRevoked || !room.joined) {
    return {
      status: 'revoked',
      headline: '你已离开房间，此前共享的候选权限已全部撤销',
      clashes: [],
      sharedPalette: [],
      visibleLookCount: getRoomVisibleLooks(room).length,
    };
  }

  const visible = getRoomVisibleLooks(room);
  const clashes: string[] = [];

  for (let i = 0; i < visible.length; i += 1) {
    for (let j = i + 1; j < visible.length; j += 1) {
      const a = visible[i];
      const b = visible[j];
      if (a.ownerId === b.ownerId) continue;
      if (
        a.keyOuterwearCategory === b.keyOuterwearCategory &&
        a.dominantColor === b.dominantColor
      ) {
        clashes.push(
          `撞款提醒：${a.ownerName} 与 ${b.ownerName} 均包含「${a.dominantColor}」同品类外套`,
        );
      }
    }
  }

  const paletteSet = new Set<string>();
  for (const look of visible) {
    for (const c of look.palette) paletteSet.add(c);
  }

  if (clashes.length > 0) {
    return {
      status: 'clash_detected',
      headline: `检测到 ${clashes.length} 处撞款风险，建议采纳替换方案避撞`,
      clashes,
      sharedPalette: [...paletteSet],
      visibleLookCount: visible.length,
    };
  }

  return {
    status: 'harmonious',
    headline: '三人配色处于同一大地中性色域，且无同款撞衫',
    clashes: [],
    sharedPalette: [...paletteSet],
    visibleLookCount: visible.length,
  };
}

export function adoptSwapSuggestionBySelf(
  room: StyleRoomState,
  suggestionId: string,
  explicitSelfConfirm: boolean,
): StyleRoomState {
  if (!explicitSelfConfirm || room.accessRevoked) return room;
  const target = room.suggestions.find((s) => s.id === suggestionId);
  if (!target) return room;

  return {
    ...room,
    looks: room.looks.map((look) =>
      look.id === target.targetLookId && look.isSelf
        ? {
            ...look,
            title: `${target.suggestedItemName.split('（')[0]} + 黑西裤（本人确认替换）`,
            keyOuterwearCategory: 'short_coat',
            dominantColor: target.suggestedDominantColor,
            palette: [target.suggestedDominantColor, '炭黑', '米白'],
          }
        : look,
    ),
    suggestions: room.suggestions.map((s) =>
      s.id === suggestionId ? { ...s, status: 'self_confirmed' } : s,
    ),
  };
}

export function leaveStyleRoomAndRevoke(
  room: StyleRoomState,
  timestamp = '2026-12-15T10:30:00Z',
): StyleRoomState {
  const revokedGrantIds = room.looks
    .filter((look) => look.isSelf && look.approvedForRoom)
    .map((look) => look.id);

  return {
    ...room,
    joined: false,
    accessRevoked: true,
    revokedAt: timestamp,
    revokedGrantIds,
    looks: room.looks.map((look) =>
      look.isSelf ? { ...look, approvedForRoom: false } : look,
    ),
  };
}

/* ========================================================================== */
/* A20 / S19: Garment Lifecycle (Buy/Borrow/Rent/Alter & Availability Filter) */
/* ========================================================================== */

export const GARMENT_AVAILABILITY_STATES = [
  'available',
  'in_laundry',
  'lent',
  'resold',
  'altering',
] as const;

export type GarmentAvailability = (typeof GARMENT_AVAILABILITY_STATES)[number];

export const AVAILABILITY_META: Record<
  GarmentAvailability,
  {
    label: string;
    canWearToday: boolean;
    tone: 'owned' | 'warn' | 'accent' | 'neutral';
    reasonIfExcluded?: string;
  }
> = {
  available: {
    label: '可穿',
    canWearToday: true,
    tone: 'owned',
  },
  in_laundry: {
    label: '洗护中',
    canWearToday: false,
    tone: 'warn',
    reasonIfExcluded: '正在清洗/干洗，自动排除出今日穿搭方案',
  },
  lent: {
    label: '已借出',
    canWearToday: false,
    tone: 'accent',
    reasonIfExcluded: '外借未归还，确认归还后自动恢复可穿',
  },
  resold: {
    label: '已转卖',
    canWearToday: false,
    tone: 'neutral',
    reasonIfExcluded: '已转卖流转，仅保留历史穿着记录',
  },
  altering: {
    label: '改衣中',
    canWearToday: false,
    tone: 'warn',
    reasonIfExcluded: '裁缝修改衣长/腰围中，完成后恢复可穿',
  },
};

export interface LifecycleGarment {
  id: string;
  name: string;
  category: 'outerwear' | 'top' | 'bottom' | 'shoes';
  categoryLabel: string;
  color: string;
  wearCountSeason: number;
  availability: GarmentAvailability;
  counterparty?: string;
  expectedReturnDate?: string;
  careNote?: string;
}

export interface LifecycleReminder {
  dedupeKey: string;
  garmentId: string;
  garmentName: string;
  kind: 'return_loan' | 'pickup_laundry' | 'pickup_alteration';
  dueDate: string;
  message: string;
  resolved: boolean;
}

export interface AcquisitionPathOption {
  mode: 'buy' | 'borrow' | 'rent' | 'alter';
  label: string;
  costYuan: number;
  leadTime: string;
  estimatedWears: number;
  costPerWearText: string;
  availabilityEffect: string;
  pros: string;
  caveat: string;
}

export const INITIAL_LIFECYCLE_GARMENTS: readonly LifecycleGarment[] = [
  {
    id: 'garment-black-trousers',
    name: '垂感宽松黑西裤',
    category: 'bottom',
    categoryLabel: '下装',
    color: '炭黑',
    wearCountSeason: 19,
    availability: 'available',
  },
  {
    id: 'garment-white-tee',
    name: '重磅纯棉白 T',
    category: 'top',
    categoryLabel: '内搭',
    color: '本白',
    wearCountSeason: 14,
    availability: 'available',
  },
  {
    id: 'garment-cream-knit',
    name: '米白细羊绒针织',
    category: 'top',
    categoryLabel: '上装',
    color: '米白',
    wearCountSeason: 9,
    availability: 'in_laundry',
    expectedReturnDate: '2026-12-16',
    careNote: '冷水手洗平铺晾干中',
  },
  {
    id: 'garment-grey-jacket',
    name: '暖灰短夹克',
    category: 'outerwear',
    categoryLabel: '外套',
    color: '暖灰',
    wearCountSeason: 11,
    availability: 'available',
  },
  {
    id: 'garment-camel-coat',
    name: '长款驼色羊毛大衣',
    category: 'outerwear',
    categoryLabel: '外套',
    color: '驼色',
    wearCountSeason: 3,
    availability: 'lent',
    counterparty: '林溪',
    expectedReturnDate: '2026-12-19',
    careNote: '借出参加婚礼，归还前提醒',
  },
  {
    id: 'garment-loafers',
    name: '软底通勤乐福鞋',
    category: 'shoes',
    categoryLabel: '鞋履',
    color: '墨黑',
    wearCountSeason: 21,
    availability: 'available',
  },
  {
    id: 'garment-old-blazer',
    name: '旧款窄肩藏青西装',
    category: 'outerwear',
    categoryLabel: '外套',
    color: '藏青',
    wearCountSeason: 1,
    availability: 'resold',
    careNote: '因窄肩不适已于多抓鱼转卖',
  },
];

export const GAP_RESOLUTION_OPTIONS: readonly AcquisitionPathOption[] = [
  {
    mode: 'buy',
    label: '买 · 补入常穿款',
    costYuan: 289,
    leadTime: '2 天送达',
    estimatedWears: 18,
    costPerWearText: '约 ¥16 / 次',
    availabilityEffect: '确认收货后纳入长期可用衣橱',
    pros: '可覆盖周通勤与见客户高频需求，与黑西裤/米白针织搭出 7 套。',
    caveat: '需要占用预算与收纳空间。',
  },
  {
    mode: 'borrow',
    label: '借 · 好友衣橱互借',
    costYuan: 0,
    leadTime: '当日可取',
    estimatedWears: 2,
    costPerWearText: '¥0（需按期归还）',
    availabilityEffect: '设置自动归还提醒，且同步影响出借方可用状态',
    pros: '零花费试穿短外套比例，判断真实适合度后再决定是否买。',
    caveat: '需注意干洗与归还时限。',
  },
  {
    mode: 'rent',
    label: '租 · 4 日礼服短租',
    costYuan: 79,
    leadTime: '次日达',
    estimatedWears: 1,
    costPerWearText: '¥79 / 次（含基础洗护）',
    availabilityEffect: '仅在租期内可穿，到期前自动提醒寄回',
    pros: '适合单次画廊晚宴或年会等极低频正式需求，不积压闲置。',
    caveat: '不适合每周高频通勤复穿。',
  },
  {
    mode: 'alter',
    label: '改 · 激活现有旧衣',
    costYuan: 45,
    leadTime: '3 天裁缝改短',
    estimatedWears: 12,
    costPerWearText: '约 ¥3.8 / 次',
    availabilityEffect: '送改期间标记「改衣中」不入今日方案，取回后恢复可穿',
    pros: '把闲置中长外套改短 8cm 立刻获得短外套比例，最低成本盘活衣橱。',
    caveat: '版型改动不可逆，需先别针试穿确认衣长。',
  },
];

/**
 * CRITICAL INVARIANT (01-产品.md / A20 / S19):
 * Only garments with `availability === 'available'` are eligible for Today's look.
 * `in_laundry`, `lent`, `resold`, and `altering` MUST be excluded.
 */
export function getWearableGarmentsForToday(
  garments: readonly LifecycleGarment[],
): LifecycleGarment[] {
  return garments.filter((item) => item.availability === 'available');
}

export function getUnavailableGarmentsForToday(
  garments: readonly LifecycleGarment[],
): LifecycleGarment[] {
  return garments.filter((item) => item.availability !== 'available');
}

export function updateGarmentAvailability(
  garments: readonly LifecycleGarment[],
  garmentId: string,
  nextAvailability: GarmentAvailability,
  details?: { counterparty?: string; expectedReturnDate?: string; careNote?: string },
): LifecycleGarment[] {
  return garments.map((item) => {
    if (item.id !== garmentId) return item;
    if (nextAvailability === 'available') {
      return {
        ...item,
        availability: 'available',
        counterparty: undefined,
        expectedReturnDate: undefined,
        careNote: details?.careNote ?? '已确认恢复可穿状态',
      };
    }
    return {
      ...item,
      availability: nextAvailability,
      counterparty: details?.counterparty ?? item.counterparty,
      expectedReturnDate: details?.expectedReturnDate ?? item.expectedReturnDate,
      careNote: details?.careNote ?? item.careNote,
    };
  });
}

/**
 * Generates deduplicated return / care reminders (S19: 归还提醒去重，归还确认后恢复).
 */
export function syncLifecycleReminders(
  garments: readonly LifecycleGarment[],
  existingReminders: readonly LifecycleReminder[] = [],
): LifecycleReminder[] {
  const byKey = new Map<string, LifecycleReminder>();
  for (const rem of existingReminders) {
    byKey.set(rem.dedupeKey, { ...rem });
  }

  for (const g of garments) {
    if (g.availability === 'lent' && g.expectedReturnDate) {
      const dedupeKey = `${g.id}:return_loan:${g.expectedReturnDate}`;
      if (!byKey.has(dedupeKey)) {
        byKey.set(dedupeKey, {
          dedupeKey,
          garmentId: g.id,
          garmentName: g.name,
          kind: 'return_loan',
          dueDate: g.expectedReturnDate,
          message: `向 ${g.counterparty ?? '好友'} 收回「${g.name}」（约定 ${g.expectedReturnDate}）`,
          resolved: false,
        });
      }
    } else if (g.availability === 'in_laundry' && g.expectedReturnDate) {
      const dedupeKey = `${g.id}:pickup_laundry:${g.expectedReturnDate}`;
      if (!byKey.has(dedupeKey)) {
        byKey.set(dedupeKey, {
          dedupeKey,
          garmentId: g.id,
          garmentName: g.name,
          kind: 'pickup_laundry',
          dueDate: g.expectedReturnDate,
          message: `检查「${g.name}」洗护晾干并恢复可穿（预计 ${g.expectedReturnDate}）`,
          resolved: false,
        });
      }
    } else if (g.availability === 'altering' && g.expectedReturnDate) {
      const dedupeKey = `${g.id}:pickup_alteration:${g.expectedReturnDate}`;
      if (!byKey.has(dedupeKey)) {
        byKey.set(dedupeKey, {
          dedupeKey,
          garmentId: g.id,
          garmentName: g.name,
          kind: 'pickup_alteration',
          dueDate: g.expectedReturnDate,
          message: `取回改衣单品「${g.name}」（预计 ${g.expectedReturnDate}）`,
          resolved: false,
        });
      }
    } else if (g.availability === 'available') {
      // Mark active reminders for this garment resolved upon return confirmation.
      for (const [key, rem] of byKey.entries()) {
        if (rem.garmentId === g.id && !rem.resolved) {
          byKey.set(key, { ...rem, resolved: true });
        }
      }
    }
  }

  return [...byKey.values()];
}
