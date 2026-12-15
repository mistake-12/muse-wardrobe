/**
 * MUSE 2.0 Generative UI Card Fixtures (Normal + Degraded for all 11 card types).
 * Uses verified local bundled imagery and integer-cent pricing (`*Fen`) so offline
 * demo mode, unit tests, and Lumi scenario chips stay lush, truthful, and deterministic.
 */
import type {
  CalendarCard,
  ComparisonCard,
  GenerativeCard,
  GenerativeCardType,
  InspirationCard,
  LumiReplyEnvelope,
  MemoryCard,
  MuseOutfit,
  MuseProduct,
  OutfitCard,
  ProductCard,
  ReportCard,
  SizeCard,
  TaskCard,
  TryOnCard,
  WeatherCard,
} from '../types/muse2';

const NOW = '2026-12-15T07:00:00.000Z';

export const SAMPLE_CANDIDATE_NAVY_COAT: MuseProduct = {
  id: 'prod-tb-784512369012',
  platform: 'taobao',
  externalId: '784512369012',
  title: '极简短款午夜蓝羊毛混纺外套',
  category: 'coat',
  skuSummary: {
    skuId: 'sku-navy-L',
    colorLabel: '午夜蓝',
    sizesAvailable: ['S', 'M', 'L', 'XL'],
    selectedSize: 'L',
    stockState: 'in_stock',
  },
  priceFen: 21900,
  currency: 'CNY',
  priceBasis: 'page',
  imageUrls: ['/assets/garments/navy.png'],
  url: 'https://item.taobao.com/item.htm?id=784512369012',
  shop: {
    name: 'MUSE Studio 合作买手店（示例）',
    isTmall: true,
    salesText: '月销 600+',
  },
  sponsored: false,
  wardrobeGain: {
    matchedGarmentIds: ['trouser', 'jeans', 'mint-pants', 'tee', 'cotton', 'shoe', 'sneaker', 'bag'],
    matchedGarmentCount: 8,
    unlockedOutfitCount: 8,
    combinations: [
      {
        combinationId: 'combo-client-1',
        title: '见客户利落通勤组合',
        scene: 'meeting',
        garmentIds: ['trouser', 'tee', 'shoe', 'bag'],
        garmentNames: ['垂感高腰阔腿长裤', '柔白圆领针织衫', '经典棕色乐福鞋', '半月形肩背包'],
        rationale: '深蓝短款拉高腰线，与你的灰褐阔腿裤形成干净冷暖层次，步行不累。',
      },
      {
        combinationId: 'combo-daily-2',
        title: '轻松丹宁周末步行',
        scene: 'weekend',
        garmentIds: ['jeans', 'cotton', 'sneaker'],
        garmentNames: ['复古直筒牛仔裤', '纯白圆领棉质T恤', '暖棕复古运动鞋'],
        rationale: '水洗丹宁弱化外套正式感，适合周末咖啡馆与长距离漫步。',
      },
      {
        combinationId: 'combo-fresh-3',
        title: '春季清浅薄荷撞色',
        scene: 'casual',
        garmentIds: ['mint-pants', 'cotton', 'shoe'],
        garmentNames: ['薄荷绿直筒长裤', '纯白圆领棉质T恤', '经典棕色乐福鞋'],
        rationale: '午夜蓝压住薄荷绿的明度，让闲置彩裤更容易日常穿出门。',
      },
    ],
    duplicateWarning: false,
    duplicateGarmentIds: [],
    duplicateSummary: null,
    sceneCount: 3,
  },
  queriedAt: NOW,
  owned: false,
};

export const SAMPLE_SAFE_OUTFIT: MuseOutfit = {
  id: 'outfit-client-safe-1',
  revision: 1,
  scene: 'meeting',
  tier: 'safe',
  title: '燕麦西装 × 灰褐阔腿裤（零新增预算）',
  items: [
    {
      slot: 'coat',
      source: 'owned',
      refId: 'oat',
      name: '燕麦色羊毛混纺西装',
      imageUrl: '/assets/garments/oat.png',
      locked: false,
      priceFen: 0,
      currency: 'CNY',
      color: '燕麦色',
    },
    {
      slot: 'top',
      source: 'owned',
      refId: 'tee',
      name: '柔白圆领针织衫',
      imageUrl: '/assets/garments/tee.png',
      locked: false,
      priceFen: 0,
      currency: 'CNY',
      color: '柔白色',
    },
    {
      slot: 'bottom',
      source: 'owned',
      refId: 'trouser',
      name: '垂感高腰阔腿长裤',
      imageUrl: '/assets/garments/trouser.png',
      locked: true,
      priceFen: 0,
      currency: 'CNY',
      color: '灰褐色',
    },
    {
      slot: 'shoes',
      source: 'owned',
      refId: 'shoe',
      name: '经典棕色乐福鞋',
      imageUrl: '/assets/garments/shoe.png',
      locked: false,
      priceFen: 0,
      currency: 'CNY',
      color: '暖棕色',
    },
    {
      slot: 'bag',
      source: 'owned',
      refId: 'bag',
      name: '半月形肩背包',
      imageUrl: '/assets/garments/bag.png',
      locked: false,
      priceFen: 0,
      currency: 'CNY',
      color: '浓咖色',
    },
  ],
  lockedSlots: ['bottom'],
  ownedCount: 5,
  candidateCount: 0,
  addedBudgetFen: 0,
  knownSubtotalFen: 0,
  costComplete: true,
  currency: 'CNY',
  unlockedCombinationsCount: 0,
  unlockedEvidence: [],
  afterBuying: null,
  rationale: '全套使用衣橱已有可穿单品，暖中性色过渡自然，见客户稳妥得体且不产生额外开销。',
  stylingTip: '把柔白针织下摆轻轻前塞 2cm，露出高腰裤头，走路更有松弛利落感。',
  tradeoff: '整体偏柔和低调，如果希望会议气场更清晰，可看进阶混搭方案。',
  createdAt: NOW,
};

export const SAMPLE_BREAKTHROUGH_OUTFIT: MuseOutfit = {
  ...SAMPLE_SAFE_OUTFIT,
  id: 'outfit-client-breakthrough-2',
  tier: 'breakthrough',
  title: '樱桃红点亮 × 宽松西装比例突破',
  items: [
    SAMPLE_SAFE_OUTFIT.items[0],
    {
      slot: 'top',
      source: 'owned',
      refId: 'red-knit',
      name: '樱桃红圆领针织衫',
      imageUrl: '/assets/garments/red-knit.png',
      locked: false,
      priceFen: 0,
      currency: 'CNY',
      color: '樱桃红',
    },
    SAMPLE_SAFE_OUTFIT.items[2],
    SAMPLE_SAFE_OUTFIT.items[3],
    SAMPLE_SAFE_OUTFIT.items[4],
  ],
  rationale: '同样 ¥0 预算，用你衣橱里穿得较少的樱桃红针织作为内搭提亮，给中性色通勤注入记忆点。',
  stylingTip: '外套敞开穿，让胸口露出小面积樱桃红，既有辨识度又不过分张扬。',
  tradeoff: '色彩存在感高于纯白内搭，适合创意或设计类客户沟通。',
};

export const SAMPLE_ADVANCED_OUTFIT: MuseOutfit = {
  id: 'outfit-client-advanced-3',
  revision: 2,
  parentRevision: 1,
  scene: 'meeting',
  tier: 'advanced',
  title: '午夜蓝短外套 × 锁定阔腿裤（混搭进阶）',
  items: [
    {
      slot: 'coat',
      source: 'candidate_product',
      refId: SAMPLE_CANDIDATE_NAVY_COAT.id,
      name: SAMPLE_CANDIDATE_NAVY_COAT.title,
      imageUrl: '/assets/garments/navy.png',
      locked: false,
      priceFen: 21900,
      currency: 'CNY',
      productUrl: SAMPLE_CANDIDATE_NAVY_COAT.url,
      shopName: SAMPLE_CANDIDATE_NAVY_COAT.shop.name,
      color: '午夜蓝',
    },
    SAMPLE_SAFE_OUTFIT.items[1],
    SAMPLE_SAFE_OUTFIT.items[2],
    SAMPLE_SAFE_OUTFIT.items[3],
    SAMPLE_SAFE_OUTFIT.items[4],
  ],
  lockedSlots: ['bottom'],
  ownedCount: 4,
  candidateCount: 1,
  addedBudgetFen: 21900,
  knownSubtotalFen: 21900,
  costComplete: true,
  currency: 'CNY',
  unlockedCombinationsCount: 8,
  unlockedEvidence: SAMPLE_CANDIDATE_NAVY_COAT.wardrobeGain.combinations,
  afterBuying: {
    candidateProductId: SAMPLE_CANDIDATE_NAVY_COAT.id,
    candidateName: SAMPLE_CANDIDATE_NAVY_COAT.title,
    candidatePriceFen: 21900,
    unlockedCount: 8,
    matchedOwnedCount: 6,
    duplicateWarning: null,
    combinations: SAMPLE_CANDIDATE_NAVY_COAT.wardrobeGain.combinations,
  },
  rationale: '锁定你的高腰阔腿裤不动，用 ¥219 午夜蓝短款外套替换燕麦西装，预算余 ¥81，兼顾专业度与高衣橱复用率。',
  stylingTip: '短外套下摆刚好落在胯骨上方，与阔腿裤形成上短下长三七比例。',
  tradeoff: '候补外套需购买后入库，点击「买它之后」可逐套核验衣橱增益再决定。',
  createdAt: NOW,
};

export const NORMAL_CARD_FIXTURES: Record<GenerativeCardType, GenerativeCard> = {
  OutfitCard: {
    kind: 'card',
    id: 'fixture-outfit-1',
    type: 'OutfitCard',
    rev: 2,
    status: 'ready',
    title: '明天见客户 · 三套差异化方案',
    subtitle: '已锁定灰褐阔腿裤 · 外套预算 ≤ ¥300',
    entityRef: SAMPLE_ADVANCED_OUTFIT.id,
    evidenceRefs: ['garment:trouser', 'prod:784512369012'],
    sourceLabel: 'Lumi 造型师 · 示例夹具',
    updatedAt: NOW,
    actions: [
      { id: 'try_on', label: '试穿', variant: 'primary' },
      { id: 'after_buying', label: '买它之后', variant: 'secondary' },
      { id: 'swap_item', label: '换一件', variant: 'secondary' },
    ],
    data: {
      activeTier: 'advanced',
      outfits: [
        SAMPLE_SAFE_OUTFIT,
        SAMPLE_BREAKTHROUGH_OUTFIT,
        SAMPLE_ADVANCED_OUTFIT,
      ],
      showAfterBuyingExpanded: false,
      budgetCapFen: 30000,
    },
  } satisfies OutfitCard,

  ProductCard: {
    kind: 'card',
    id: 'fixture-product-1',
    type: 'ProductCard',
    rev: 1,
    status: 'ready',
    title: SAMPLE_CANDIDATE_NAVY_COAT.title,
    subtitle: '预算内高衣橱增益候补外套',
    entityRef: SAMPLE_CANDIDATE_NAVY_COAT.id,
    evidenceRefs: ['price-21900', 'gain-8'],
    sourceLabel: '淘宝候选快照',
    updatedAt: NOW,
    actions: [
      { id: 'after_buying', label: '买它之后', variant: 'primary' },
      { id: 'check_size', label: '尺码推荐', variant: 'secondary' },
      { id: 'try_on', label: '试穿', variant: 'secondary' },
    ],
    data: {
      product: SAMPLE_CANDIDATE_NAVY_COAT,
      highlightNote: '比此前 ¥289 燕麦候选便宜 ¥70，同时能盘活你衣橱里的牛仔裤与薄荷绿长裤。',
      fitPreviewLabel: '对照参考衣建议 L 码（胸围 +2cm · 正常偏宽松）',
    },
  } satisfies ProductCard,

  InspirationCard: {
    kind: 'card',
    id: 'fixture-inspiration-1',
    type: 'InspirationCard',
    rev: 1,
    status: 'ready',
    title: '冬季短外套 × 阔腿西裤显高通勤公式',
    subtitle: '保留短廓形与低饱和冷暖撞色，用衣橱低成本复刻',
    entityRef: 'xhs-67a1b2c3d4e5f6a7b8c9d0e1',
    evidenceRefs: ['xhs:67a1b2c3d4e5f6a7b8c9d0e1'],
    sourceLabel: '小红书授权样本',
    updatedAt: NOW,
    actions: [
      { id: 'replicate_wardrobe', label: '用我的衣橱复刻', variant: 'primary' },
      { id: 'try_on', label: '直接试穿', variant: 'secondary' },
      { id: 'ask_lumi', label: '交给 Lumi', variant: 'secondary' },
    ],
    data: {
      noteId: '67a1b2c3d4e5f6a7b8c9d0e1',
      title: '冬季短外套 × 阔腿西裤显高通勤公式',
      summary: '短款深色毛呢外套搭配柔白打底与垂感阔腿裤，通勤多走路也不拖沓。',
      coverUrl: '/images/editorial.jpg',
      authorName: '林晚日常穿搭',
      noteUrl: 'https://www.xiaohongshu.com/explore/67a1b2c3d4e5f6a7b8c9d0e1',
      publishedAt: NOW,
      likesCount: 2840,
      collectsCount: 1920,
      metricsRangeLabel: '近 7 天高收藏样本',
      analysisBasis: 'visual_hotspots',
      hotspots: [
        {
          id: 'spot-coat',
          slot: 'coat',
          label: '外套',
          xPercent: 48,
          yPercent: 34,
          matchedSource: 'taobao',
          refId: SAMPLE_CANDIDATE_NAVY_COAT.id,
          itemName: '极简短款午夜蓝羊毛混纺外套',
          priceFen: 21900,
          imageUrl: '/assets/garments/navy.png',
        },
        {
          id: 'spot-top',
          slot: 'top',
          label: '内搭',
          xPercent: 52,
          yPercent: 48,
          matchedSource: 'owned',
          refId: 'tee',
          itemName: '柔白圆领针织衫（你的衣橱）',
          priceFen: 0,
          imageUrl: '/assets/garments/tee.png',
        },
        {
          id: 'spot-bottom',
          slot: 'bottom',
          label: '裤子',
          xPercent: 46,
          yPercent: 72,
          matchedSource: 'owned',
          refId: 'trouser',
          itemName: '垂感高腰阔腿长裤（你的衣橱）',
          priceFen: 0,
          imageUrl: '/assets/garments/trouser.png',
        },
      ],
      matchedOwnedCount: 2,
      mixedReplicaItems: [
        {
          slot: 'coat',
          label: '午夜蓝外套',
          source: 'taobao',
          refId: SAMPLE_CANDIDATE_NAVY_COAT.id,
          priceFen: 21900,
          imageUrl: '/assets/garments/navy.png',
        },
        {
          slot: 'top',
          label: '柔白针织',
          source: 'owned',
          refId: 'tee',
          priceFen: 0,
          imageUrl: '/assets/garments/tee.png',
        },
        {
          slot: 'bottom',
          label: '阔腿长裤',
          source: 'owned',
          refId: 'trouser',
          priceFen: 0,
          imageUrl: '/assets/garments/trouser.png',
        },
      ],
      styleTags: ['极简通勤', '短外套比例', '低饱和中性色'],
      sponsored: false,
    },
  } satisfies InspirationCard,

  ComparisonCard: {
    kind: 'card',
    id: 'fixture-compare-1',
    type: 'ComparisonCard',
    rev: 1,
    status: 'ready',
    title: '两件候选外套对比 · 保留黑/灰褐阔腿裤',
    subtitle: '价格、衣橱增益、重复度与通勤耐走度对照',
    updatedAt: NOW,
    actions: [{ id: 'try_on', label: '试穿推荐项', variant: 'primary' }],
    data: {
      subject: 'product',
      priceComparisonAllowed: true,
      recommendedEntryId: 'cmp-navy',
      dimensions: [
        { key: 'price', label: '参考价' },
        { key: 'gain', label: '衣橱增益' },
        { key: 'overlap', label: '衣橱重叠检查' },
        { key: 'occasion', label: '场合通用度' },
      ],
      entries: [
        {
          id: 'cmp-navy',
          title: '午夜蓝短款外套',
          imageUrl: '/assets/garments/navy.png',
          priceFen: 21900,
          priceBasis: 'page',
          wardrobeGainCount: 8,
          overlapWarning: null,
          occasionVersatility: '见客户 / 日常通勤 / 周末丹宁',
          metrics: {
            price: '¥219（页面参考价）',
            gain: '+8 套新搭配',
            overlap: '无同色短外套重复',
            occasion: '3 类场景全覆盖',
          },
        },
        {
          id: 'cmp-oat',
          title: '浅燕麦加厚西装',
          imageUrl: '/assets/garments/oat.png',
          priceFen: 28900,
          priceBasis: 'page',
          wardrobeGainCount: 3,
          overlapWarning: '与衣橱已有燕麦色羊毛西装高度重叠',
          occasionVersatility: '偏向通勤正式场景',
          metrics: {
            price: '¥289（页面参考价）',
            gain: '+3 套新搭配',
            overlap: '与已有燕麦西装重叠',
            occasion: '1–2 类场景',
          },
        },
      ],
      verdict: '午夜蓝款少花 ¥70、无衣橱重复且多解锁 5 套跨场景穿搭，综合性价比明显更高。',
    },
  } satisfies ComparisonCard,

  TryOnCard: {
    kind: 'card',
    id: 'fixture-tryon-1',
    type: 'TryOnCard',
    rev: 1,
    status: 'ready',
    title: '午夜蓝短外套 × 阔腿裤 · 上身预览',
    subtitle: 'Seedream 高清照片预览（示例）',
    entityRef: 'tryon-demo-1',
    updatedAt: NOW,
    actions: [
      { id: 'ask_lumi', label: '继续对话微调', variant: 'primary' },
      { id: 'compare_items', label: '多套对比', variant: 'secondary' },
      { id: 'save_look', label: '保存', variant: 'ghost' },
    ],
    data: {
      mode: 'photo',
      provider: 'seedream',
      executionMode: 'safe_preview',
      resultImageUrl: '/assets/models/female.png',
      beforeImageUrl: '/images/editorial.jpg',
      personSourceLabel: '默认人像模型（示例）',
      outfitTitle: '午夜蓝短外套 × 锁定阔腿裤',
      outfitRevision: 2,
      isStaleDraft: false,
      provenanceTags: ['Seedream 高清试穿', 'iKawn Mirror 支持实时换款'],
      truthfulFitNotice: '视觉生成仅供审美参考，松紧合身度请结合尺码卡片判断。',
      estimatedCostLabel: '本次预览消耗：示例模式 ¥0',
      compareSnapshots: [
        {
          id: 'snap-navy',
          label: '午夜蓝短外套',
          imageUrl: '/assets/models/female.png',
          priceBadge: '¥219',
        },
        {
          id: 'snap-oat',
          label: '燕麦西装（纯衣橱）',
          imageUrl: '/images/editorial.jpg',
          priceBadge: '¥0 已有',
        },
      ],
    },
  } satisfies TryOnCard,

  SizeCard: {
    kind: 'card',
    id: 'fixture-size-1',
    type: 'SizeCard',
    rev: 1,
    status: 'ready',
    title: '建议选择 L 码',
    subtitle: '对照你最合身的参考外套与商家实测表计算',
    entityRef: SAMPLE_CANDIDATE_NAVY_COAT.id,
    updatedAt: NOW,
    actions: [
      { id: 'add_to_fitting_room', label: '加入试衣间', variant: 'primary' },
      { id: 'open_source', label: '查看商家尺码表', variant: 'secondary' },
    ],
    data: {
      recommendation: {
        productId: SAMPLE_CANDIDATE_NAVY_COAT.id,
        productTitle: SAMPLE_CANDIDATE_NAVY_COAT.title,
        skuLabel: '午夜蓝 · 常规版型',
        recommendedSize: 'L',
        adjacentSizes: ['M', 'XL'],
        sizeMatrix: [
          { sizeLabel: 'M', chestCm: 108, lengthCm: 62, shoulderCm: 44, sleeveCm: 58 },
          { sizeLabel: 'L', chestCm: 112, lengthCm: 64, shoulderCm: 45, sleeveCm: 59.5 },
          { sizeLabel: 'XL', chestCm: 116, lengthCm: 66, shoulderCm: 46.5, sleeveCm: 61 },
        ],
        referenceGarmentName: '燕麦色羊毛混纺西装',
        referenceGarmentSize: 'L',
        deltas: [
          { key: 'chest', labelZh: '胸围', referenceCm: 110, candidateCm: 112, deltaCm: 2, deltaText: '+2cm' },
          { key: 'length', labelZh: '衣长', referenceCm: 63, candidateCm: 64, deltaCm: 1, deltaText: '+1cm' },
          { key: 'shoulder', labelZh: '肩宽', referenceCm: 45, candidateCm: 45, deltaCm: 0, deltaText: '相同' },
        ],
        expectedFitFeel: '正常偏宽松',
        confidence: 'high',
        confidenceLabel: '较高',
        missingFields: [],
        caveat: '厚针织内搭建议保留 ≥2cm 胸围余量；跨品牌版型受面料厚度影响。',
        sourceChartUrl: 'https://item.taobao.com/item.htm?id=784512369012',
      },
      submittedFeedback: [],
    },
  } satisfies SizeCard,

  WeatherCard: {
    kind: 'card',
    id: 'fixture-weather-1',
    type: 'WeatherCard',
    rev: 1,
    status: 'ready',
    title: '07:00 今日穿衣简报',
    subtitle: '已结合降温降雨、下午项目汇报与衣橱可用状态',
    entityRef: 'daily-2026-12-15',
    updatedAt: NOW,
    actions: [
      { id: 'wear_outfit', label: '就穿这套', variant: 'primary' },
      { id: 'swap_item', label: '换一套', variant: 'secondary' },
      { id: 'try_on', label: '查看上身效果', variant: 'secondary' },
    ],
    data: {
      city: '上海',
      dateLabel: '12月15日 星期二',
      timeLabel: '07:00',
      tempMinC: 12,
      tempMaxC: 19,
      condition: '多云转下午小雨',
      rainProbability: 65,
      windSummary: '东南风 3 级',
      agendaSummary: '下午 14:30 有项目汇报，需要兼顾体面与通勤步行',
      materialWarnings: ['今日下午预计有小雨，不建议穿麂皮鞋或浅色拖地长裤'],
      recommendedOutfit: SAMPLE_SAFE_OUTFIT,
      forecastUpdatedAt: NOW,
      isManualOverride: false,
    },
  } satisfies WeatherCard,

  CalendarCard: {
    kind: 'card',
    id: 'fixture-calendar-1',
    type: 'CalendarCard',
    rev: 1,
    status: 'ready',
    title: '东京 5 天 · 仅带 7 件行李',
    subtitle: '高频复用胶囊打包 · 覆盖晴雨温差与美术馆步行',
    entityRef: 'travel-tokyo-5d',
    updatedAt: NOW,
    actions: [
      { id: 'adopt_draft', label: '确认出行排期', variant: 'primary' },
      { id: 'swap_item', label: '只换这一天', variant: 'secondary' },
    ],
    data: {
      mode: 'travel_packing',
      timezone: 'Asia/Tokyo',
      rangeLabel: '12月18日 – 12月22日 · 东京 5 天',
      days: [
        {
          date: '2026-12-18',
          weekdayLabel: 'Day 1',
          sceneLabel: '抵达成田 + 代官山散步',
          weatherSummary: '10–16°C 晴',
          outfitId: 'tokyo-d1',
          outfitTitle: '燕麦西装 × 直筒牛仔 × 暖棕运动鞋',
          itemNames: ['燕麦色羊毛混纺西装', '纯白圆领棉质T恤', '复古直筒牛仔裤', '暖棕复古运动鞋'],
          confirmed: true,
        },
        {
          date: '2026-12-19',
          weekdayLabel: 'Day 2',
          sceneLabel: '六本木美术馆 + 晚餐',
          weatherSummary: '9–15°C 多云',
          outfitId: 'tokyo-d2',
          outfitTitle: '燕麦西装 × 柔白针织 × 垂感阔腿裤',
          itemNames: ['燕麦色羊毛混纺西装', '柔白圆领针织衫', '垂感高腰阔腿长裤', '经典棕色乐福鞋'],
          confirmed: true,
        },
        {
          date: '2026-12-20',
          weekdayLabel: 'Day 3',
          sceneLabel: '表参道买手店探索',
          weatherSummary: '8–14°C 阵雨',
          outfitId: 'tokyo-d3',
          outfitTitle: '浅紫开衫叠穿 × 直筒牛仔 × 乐福鞋',
          itemNames: ['浅紫色纽扣开衫', '纯白圆领棉质T恤', '复古直筒牛仔裤', '经典棕色乐福鞋'],
          conflictNote: '阵雨天气建议加带折叠伞，避免浅色裤脚溅水。',
          confirmed: false,
        },
        {
          date: '2026-12-21',
          weekdayLabel: 'Day 4',
          sceneLabel: '中目黑咖啡 + 河畔步行',
          weatherSummary: '11–17°C 晴',
          outfitId: 'tokyo-d4',
          outfitTitle: '柔白针织单穿 × 阔腿裤 × 复古运动鞋',
          itemNames: ['柔白圆领针织衫', '垂感高腰阔腿长裤', '暖棕复古运动鞋', '半月形肩背包'],
          confirmed: false,
        },
        {
          date: '2026-12-22',
          weekdayLabel: 'Day 5',
          sceneLabel: '退房返程机场舒适装',
          weatherSummary: '10–16°C 晴',
          outfitId: 'tokyo-d5',
          outfitTitle: '燕麦西装 × 纯白T × 直筒牛仔',
          itemNames: ['燕麦色羊毛混纺西装', '纯白圆领棉质T恤', '复古直筒牛仔裤', '暖棕复古运动鞋'],
          confirmed: false,
        },
      ],
      packingCapsule: {
        destination: '东京',
        daysCount: 5,
        totalGarmentCount: 7,
        checklist: [
          { garmentId: 'oat', name: '燕麦色羊毛混纺西装', category: 'coat', reuseCount: 3, packed: true },
          { garmentId: 'lilac-cardigan', name: '浅紫色纽扣开衫', category: 'coat', reuseCount: 2, packed: false },
          { garmentId: 'tee', name: '柔白圆领针织衫', category: 'top', reuseCount: 2, packed: true },
          { garmentId: 'cotton', name: '纯白圆领棉质T恤', category: 'top', reuseCount: 3, packed: true },
          { garmentId: 'trouser', name: '垂感高腰阔腿长裤', category: 'bottom', reuseCount: 2, packed: true },
          { garmentId: 'jeans', name: '复古直筒牛仔裤', category: 'bottom', reuseCount: 3, packed: false },
          { garmentId: 'sneaker', name: '暖棕复古运动鞋', category: 'shoes', reuseCount: 3, packed: false },
        ],
      },
    },
  } satisfies CalendarCard,

  ReportCard: {
    kind: 'card',
    id: 'fixture-report-1',
    type: 'ReportCard',
    rev: 1,
    status: 'ready',
    title: 'Urban Gorpcore · 山系都市机能深度研究',
    subtitle: '近 14 天小红书样本 × 淘宝价格带 × 你的衣橱映射',
    entityRef: 'report-gorpcore-2026',
    updatedAt: NOW,
    actions: [
      { id: 'start_deep_research', label: '继续深度研究', variant: 'primary' },
      { id: 'try_on', label: '试穿定制搭配', variant: 'secondary' },
    ],
    data: {
      reportKind: 'deep_research',
      timeframeLabel: '2026年12月 · 近 14 天去重采样',
      sampleCount: 48,
      summary: '今年冬季都市山系正向「干净中性色 + 轻量机能剪裁」演进，避免过度户外硬壳感，更适合日常通勤过渡。',
      styleDefinition: '以大地棕、深石板灰、雾蓝为主调，结合防风短夹克、微阔直筒裤与复古户外鞋履。',
      coreItems: ['轻量防风短夹克', '垂感直筒微阔裤', '暖棕复古户外鞋', '半月形尼龙/皮质斜挎包'],
      priceBandFen: { minFen: 18900, maxFen: 49900, note: '淘宝/天猫同口径参考价区间' },
      communitySamples: [
        {
          title: '城市通勤也能穿的轻山系配色公式',
          author: '山风与咖啡',
          noteUrl: 'https://www.xiaohongshu.com/explore/67a1b2c3d4e5f6a7b8c9d0e2',
        },
        {
          title: '暖棕运动鞋如何平衡机能外套的硬朗感',
          author: '阿木日常',
          noteUrl: 'https://www.xiaohongshu.com/explore/67a1b2c3d4e5f6a7b8c9d0e3',
        },
      ],
      wardrobeMatchSummary: '你的衣橱已具备 3 件核心基础（暖棕复古运动鞋、直筒牛仔裤、半月肩背包），只需补充 1 件深色短外套即可完成过渡。',
      recommendedBuys: [SAMPLE_CANDIDATE_NAVY_COAT],
      personalizedLooks: [SAMPLE_ADVANCED_OUTFIT],
      limitations: ['社区样本以一二线城市通勤图文为主，未涵盖极寒雪地装备'],
      nextSteps: ['用我的衣橱生成 2 套轻山系通勤方案', '对比两件 300 元以内深色防风短夹克'],
    },
  } satisfies ReportCard,

  MemoryCard: {
    kind: 'card',
    id: 'fixture-memory-1',
    type: 'MemoryCard',
    rev: 1,
    status: 'ready',
    title: '核对你的五层穿搭记忆',
    subtitle: '明确偏好立即生效，系统推测仅在你确认后长期应用',
    entityRef: 'style-profile-rev-4',
    updatedAt: NOW,
    actions: [{ id: 'start_dream', label: '重新认识我', variant: 'secondary' }],
    data: {
      headline: '发现 1 条明确偏好与 1 条近期观察推测',
      dreamAvailable: true,
      entries: [
        {
          id: 'mem-explicit-1',
          layer: 'explicit_preference',
          kind: 'explicit',
          scope: 'persistent',
          status: 'active',
          statement: '以后通勤不要推荐窄肩修身外套，偏好舒展宽松版型且方便多走路。',
          evidenceRefs: ['turn-2026-12-10-1'],
          evidenceSummary: '你在 12 月 10 日对话中明确提出该要求',
          confidence: 1,
          observedAt: '2026-12-10T09:15:00.000Z',
        },
        {
          id: 'mem-inferred-2',
          layer: 'inferred_cognition',
          kind: 'inferred',
          scope: 'seasonal',
          status: 'pending_confirmation',
          statement: '近期连续 3 次在「短外套 + 垂感阔腿裤」方案中停留并收藏，偏好上短下长利落比例。',
          evidenceRefs: ['event-save-1', 'event-save-2', 'event-wear-3'],
          evidenceSummary: '近 14 天内 3 次收藏与 1 次实穿确认均符合该比例特征',
          confidence: 0.84,
          observedAt: NOW,
        },
      ],
    },
  } satisfies MemoryCard,

  TaskCard: {
    kind: 'card',
    id: 'fixture-task-1',
    type: 'TaskCard',
    rev: 1,
    status: 'ready',
    title: '持续关注 ≤¥500 深棕色皮衣',
    subtitle: '匹配现有垂感阔腿裤与乐福鞋且无衣橱重复后再通知',
    entityRef: 'sched-leather-jacket',
    updatedAt: NOW,
    actions: [
      { id: 'run_schedule_now', label: '立即检查', variant: 'primary' },
      { id: 'toggle_schedule', label: '暂停', variant: 'secondary' },
      { id: 'edit_schedule', label: '编辑条件', variant: 'secondary' },
    ],
    data: {
      taskKind: 'delegation',
      stopCondition: '找到高衣橱增益且 ≤¥500 的候选并经你确认后自动结束',
      schedule: {
        id: 'sched-leather-jacket',
        kind: 'long_term_delegation',
        title: '持续关注 ≤¥500 深棕色皮衣',
        goal: '筛选版型宽松、肩宽 ≥45cm 且能搭配现有阔腿裤的深棕色皮衣',
        cadenceLabel: '每 48 小时巡检一次',
        cronOrRule: '0 10 */2 * *',
        timezone: 'Asia/Shanghai',
        budgetCapFen: 50000,
        constraints: ['预算 ≤ ¥500', '深棕色宽松版型', '可搭现有黑/灰褐西裤', '排除窄肩款'],
        channel: 'in_app',
        paused: false,
        nextRunAt: '2026-12-17T02:00:00.000Z',
        lastRunAt: NOW,
        lastRunSummary: '已核查 18 件新品，筛选出 1 件满足预算与衣橱增益 ≥6 套的候选。',
        matchedProductPreview: {
          ...SAMPLE_CANDIDATE_NAVY_COAT,
          id: 'prod-tb-819204561128',
          externalId: '819204561128',
          title: '复古宽松深棕色皮衣夹克',
          priceFen: 46900,
          imageUrls: ['/assets/garments/oat.png'],
          url: 'https://detail.tmall.com/item.htm?id=819204561128',
          wardrobeGain: {
            ...SAMPLE_CANDIDATE_NAVY_COAT.wardrobeGain,
            unlockedOutfitCount: 7,
          },
        },
        revision: 1,
      },
    },
  } satisfies TaskCard,
};

/**
 * Degraded / edge fixtures for all 11 card types (missing images, unknown prices,
 * missing size dimensions, unauthorized calendar, stale drafts, etc.) per contract.
 */
export const DEGRADED_CARD_FIXTURES: Record<GenerativeCardType, GenerativeCard> = {
  OutfitCard: {
    ...(NORMAL_CARD_FIXTURES.OutfitCard as OutfitCard),
    id: 'degraded-outfit-1',
    status: 'stale',
    stale: true,
    riskNotice: '衣橱草稿已更新，当前方案包含 1 件价格待确认单品。',
    data: {
      activeTier: 'advanced',
      outfits: [
        {
          ...SAMPLE_ADVANCED_OUTFIT,
          addedBudgetFen: null,
          costComplete: false,
          knownSubtotalFen: 0,
          items: SAMPLE_ADVANCED_OUTFIT.items.map((item) =>
            item.source === 'candidate_product'
              ? { ...item, imageUrl: null, priceFen: null }
              : item,
          ),
        },
      ],
    },
  } satisfies OutfitCard,

  ProductCard: {
    ...(NORMAL_CARD_FIXTURES.ProductCard as ProductCard),
    id: 'degraded-product-1',
    status: 'partial',
    riskNotice: '部分平台字段暂未返回，禁止猜测价格或生成无效外链。',
    data: {
      product: {
        ...SAMPLE_CANDIDATE_NAVY_COAT,
        priceFen: null,
        priceBasis: 'unknown',
        imageUrls: [],
        url: 'javascript:alert(1)',
        wardrobeGain: {
          ...SAMPLE_CANDIDATE_NAVY_COAT.wardrobeGain,
          duplicateWarning: true,
          duplicateGarmentIds: ['oat'],
          duplicateSummary: '与衣橱已有外套高度相似，建议先跳过购买。',
        },
      },
    },
  } satisfies ProductCard,

  InspirationCard: {
    ...(NORMAL_CARD_FIXTURES.InspirationCard as InspirationCard),
    id: 'degraded-inspiration-1',
    status: 'partial',
    data: {
      ...(NORMAL_CARD_FIXTURES.InspirationCard as InspirationCard).data,
      coverUrl: null,
      analysisBasis: 'text_summary',
      noteUrl: 'javascript:void(0)',
    },
  } satisfies InspirationCard,

  ComparisonCard: {
    ...(NORMAL_CARD_FIXTURES.ComparisonCard as ComparisonCard),
    id: 'degraded-compare-1',
    status: 'ready',
    data: {
      ...(NORMAL_CARD_FIXTURES.ComparisonCard as ComparisonCard).data,
      priceComparisonAllowed: false,
      priceComparisonNote: '一款为活动预估价、一款为日常页面价，口径不一致故不计算差价。',
    },
  } satisfies ComparisonCard,

  TryOnCard: {
    ...(NORMAL_CARD_FIXTURES.TryOnCard as TryOnCard),
    id: 'degraded-tryon-1',
    status: 'stale',
    stale: true,
    data: {
      ...(NORMAL_CARD_FIXTURES.TryOnCard as TryOnCard).data,
      mode: 'realtime',
      provider: 'ikawn',
      executionMode: 'safe_preview',
      resultImageUrl: null,
      isStaleDraft: true,
      provenanceTags: ['iKawn Mirror 安全预览模式', '历史草稿版本'],
    },
  } satisfies TryOnCard,

  SizeCard: {
    ...(NORMAL_CARD_FIXTURES.SizeCard as SizeCard),
    id: 'degraded-size-1',
    status: 'partial',
    data: {
      recommendation: {
        ...(NORMAL_CARD_FIXTURES.SizeCard as SizeCard).data.recommendation,
        recommendedSize: null,
        confidence: 'insufficient_data',
        confidenceLabel: '数据不足',
        referenceGarmentName: null,
        sizeMatrix: [{ sizeLabel: 'L', chestCm: null, lengthCm: 64, shoulderCm: null }],
        deltas: [
          { key: 'chest', labelZh: '胸围', referenceCm: null, candidateCm: null, deltaCm: null, deltaText: '未知' },
        ],
        missingFields: ['商家胸围数据', '个人参考外套肩宽'],
        sourceChartUrl: null,
      },
    },
  } satisfies SizeCard,

  WeatherCard: {
    ...(NORMAL_CARD_FIXTURES.WeatherCard as WeatherCard),
    id: 'degraded-weather-1',
    status: 'unauthorized',
    riskNotice: '未开启日程授权，仅基于手动输入的温度给出建议。',
    data: {
      ...(NORMAL_CARD_FIXTURES.WeatherCard as WeatherCard).data,
      agendaSummary: null,
      isManualOverride: true,
    },
  } satisfies WeatherCard,

  CalendarCard: {
    ...(NORMAL_CARD_FIXTURES.CalendarCard as CalendarCard),
    id: 'degraded-calendar-1',
    status: 'empty',
    riskNotice: '尚未授权读取日历，也没有待排期行程。',
    data: {
      mode: 'weekly',
      timezone: 'Asia/Shanghai',
      rangeLabel: '暂无排期',
      days: [],
      packingCapsule: null,
    },
  } satisfies CalendarCard,

  ReportCard: {
    ...(NORMAL_CARD_FIXTURES.ReportCard as ReportCard),
    id: 'degraded-report-1',
    status: 'ready',
    title: 'AI 衣橱诊断 · ¥300 预算改造方案',
    data: {
      reportKind: 'wardrobe_diagnosis',
      timeframeLabel: '基于当前 12 件衣橱单品体检',
      sampleCount: 12,
      summary: '你的下装与内搭基础扎实，但深色短外套存在缺口；用 ¥300 预算补 1 件深色短外套即可让可穿组合从 14 套跃升至 22 套。',
      diagnosis: {
        totalGarments: 12,
        activeCount: 9,
        careCount: 1,
        idleCount: 2,
        categoryBalance: [
          { category: 'coat', label: '外套', count: 2, status: 'gap' },
          { category: 'top', label: '上装', count: 3, status: 'balanced' },
          { category: 'bottom', label: '下装', count: 3, status: 'balanced' },
          { category: 'shoes', label: '鞋履', count: 2, status: 'balanced' },
          { category: 'bag', label: '配饰', count: 2, status: 'balanced' },
        ],
        duplicateWarnings: [
          { label: '白色基础内搭偏相似', garmentIds: ['tee', 'cotton'], advice: '暂无需再购白色圆领上衣' },
        ],
        hardToStyleItems: [
          { garmentId: 'mint-pants', name: '薄荷绿直筒长裤', reason: '缺少深色压明度短外套' },
        ],
        missingBasics: ['深色短款过渡外套'],
        budgetUpgradePlan: {
          budgetCapFen: 30000,
          currentCombinations: 14,
          projectedCombinations: 22,
          priorityBuys: [
            {
              title: '极简短款午夜蓝羊毛混纺外套',
              category: 'coat',
              estimatedPriceFen: 21900,
              unlockedOutfits: 8,
              rationale: '同时兼容灰褐阔腿裤、复古牛仔裤与闲置薄荷绿长裤，预算余 ¥81。',
              productId: SAMPLE_CANDIDATE_NAVY_COAT.id,
            },
          ],
        },
      },
      limitations: ['洗护中单品未计入本周可穿组合'],
      nextSteps: ['查看 ¥219 午夜蓝短外套的买它之后详情'],
    },
  } satisfies ReportCard,

  MemoryCard: {
    ...(NORMAL_CARD_FIXTURES.MemoryCard as MemoryCard),
    id: 'degraded-memory-1',
    status: 'empty',
    riskNotice: '你已清除历史推测记忆，可随时通过对话或「重新认识我」重新建立。',
    data: {
      headline: '暂无待确认记忆',
      entries: [],
      dreamAvailable: true,
    },
  } satisfies MemoryCard,

  TaskCard: {
    ...(NORMAL_CARD_FIXTURES.TaskCard as TaskCard),
    id: 'degraded-task-1',
    status: 'cancelled',
    riskNotice: '该委托已暂停，暂停期间不会执行外部检索或发送提醒。',
    data: {
      taskKind: 'delegation',
      schedule: {
        ...(NORMAL_CARD_FIXTURES.TaskCard as TaskCard).data.schedule!,
        paused: true,
        matchedProductPreview: null,
      },
    },
  } satisfies TaskCard,
};

export function createDemoLumiReplyEnvelope(
  scenarioText: string,
): LumiReplyEnvelope {
  const lower = scenarioText.toLowerCase();
  const blocks: LumiReplyEnvelope['blocks'] = [];

  if (/山系|深度研究|deep research|趋势/.test(lower)) {
    blocks.push(
      {
        kind: 'text',
        id: 't-res',
        text: '我已完成「Urban Gorpcore 山系都市机能」近 14 天社区采样、淘宝价格带核算与你的衣橱匹配，核心结论如下：',
      },
      NORMAL_CARD_FIXTURES.ReportCard,
    );
  } else if (/东京|旅行|打包|行李|日历|一周/.test(lower)) {
    blocks.push(
      {
        kind: 'text',
        id: 't-cal',
        text: '围绕你衣橱里复用率最高的 7 件单品，我排好了东京 5 天的逐日穿搭与胶囊行李清单：',
      },
      NORMAL_CARD_FIXTURES.CalendarCard,
    );
  } else if (/皮衣|委托|定时|持续关注|提醒/.test(lower)) {
    blocks.push(
      {
        kind: 'text',
        id: 't-task',
        text: '已为你起草「≤¥500 深棕色皮衣」长期找衣委托，你可以先确认预算、巡检频率与匹配条件：',
      },
      NORMAL_CARD_FIXTURES.TaskCard,
    );
  } else if (/尺码|size|合身|胸围|参考衣/.test(lower)) {
    blocks.push(
      {
        kind: 'text',
        id: 't-size',
        text: '结合你最合身的燕麦色羊毛混纺西装（L 码）与商家平铺表，为你算出推荐尺码与关键部位差值：',
      },
      NORMAL_CARD_FIXTURES.SizeCard,
    );
  } else if (/试穿|上身|镜子|ikawn/.test(lower)) {
    blocks.push(
      {
        kind: 'text',
        id: 't-tryon',
        text: '已整理好上身视觉预览，可切换原图对比或多套快照；实际松紧请结合尺码建议卡片确认：',
      },
      NORMAL_CARD_FIXTURES.TryOnCard,
      NORMAL_CARD_FIXTURES.SizeCard,
    );
  } else if (/小红书|复刻|灵感|链接/.test(lower)) {
    blocks.push(
      {
        kind: 'text',
        id: 't-inspo',
        text: '我已拆解这篇小红书笔记的轮廓与单品热点，并标出你衣橱里已经拥有的 2 件相似款：',
      },
      NORMAL_CARD_FIXTURES.InspirationCard,
    );
  } else if (/天气|下雨|明天.*度|早安|晨报/.test(lower)) {
    blocks.push(
      {
        kind: 'text',
        id: 't-weather',
        text: '结合今天 12–19°C、下午小雨及项目汇报日程，我避开了麂皮鞋并从可穿衣橱选出这套方案：',
      },
      NORMAL_CARD_FIXTURES.WeatherCard,
    );
  } else if (/记忆|偏好|重新认识|dream/.test(lower)) {
    blocks.push(
      {
        kind: 'text',
        id: 't-mem',
        text: '以下是你当前的显式偏好与近期观察推测，系统推测需要你确认后才会长期生效：',
      },
      NORMAL_CARD_FIXTURES.MemoryCard,
    );
  } else if (/诊断|改造|300/.test(lower)) {
    blocks.push(
      {
        kind: 'text',
        id: 't-diag',
        text: '我体检了你的衣橱品类均衡与闲置单品，这是 ¥300 预算内最大化提升搭配空间的改造方案：',
      },
      DEGRADED_CARD_FIXTURES.ReportCard,
    );
  } else if (/对比|比较|值不值得买|淘宝/.test(lower)) {
    blocks.push(
      {
        kind: 'text',
        id: 't-cmp',
        text: '我为你核查了衣橱增益与重复款，并把两件候选外套并排对比如下：',
      },
      NORMAL_CARD_FIXTURES.ProductCard,
      NORMAL_CARD_FIXTURES.ComparisonCard,
    );
  } else {
    blocks.push(
      {
        kind: 'text',
        id: 't-default',
        text: '已锁定你的高腰阔腿裤，为你准备了「稳妥纯衣橱 / 风格突破 / 进阶混搭」三套方案，点击「买它之后」可展开具体解锁的新穿搭：',
      },
      NORMAL_CARD_FIXTURES.OutfitCard,
    );
  }

  return {
    schemaVersion: 1,
    replyId: `reply-${Date.now()}`,
    turnId: `turn-${Date.now()}`,
    state: 'complete',
    blocks,
  };
}
