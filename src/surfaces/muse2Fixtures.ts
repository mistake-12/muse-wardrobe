import { sameSizeProduct } from './size-entry.ts';
import { reviewedReference } from '../reference-measurements.ts';
import { bodyMeasurementsPayload, normalizeMerchantChart } from '../size-measurements.ts';
import { isFeedbackReference, syncFeedbackReferences } from '../../packages/size/archive.mjs';
import { recommendSize, completeFeedbackTargets } from '../../packages/size/recommender.mjs';
import {
  computeDiscoverWeights,
  formatFenYuan,
  scoreDiscoverItem,
  type AfterBuyingPreview,
  type CalendarCardData,
  type DiscoverFeedItem,
  type DiscoverSubTab,
  type FitFeedbackInput,
  type FitProfile,
  type GarmentCategory,
  type GenerativeCard,
  type InspirationCardData,
  type LumiReplyEnvelope,
  type MemoryEntry,
  type MuseGarment,
  type MuseOutfit,
  type MuseProduct,
  type ProactiveSchedule,
  type ProductSizeChart,
  type ProductSizeRow,
  type FitFeedbackEntry,
  type ReportCardData,
  type SeasonalStyleReport,
  type SizeDimensionDelta,
  type SizeRecommendation,
  type StyleGrowthPlan,
  type StyleProfile,
  type StyleQuizCard,
  type StyleQuizReaction,
  type VirtualCartItem,
  type WardrobeDiagnosisData,
  type WeatherCardData,
} from '../types/muse2.ts';

export type DataProvenance = 'live' | 'demo_sample';

export const CATEGORY_LABELS: Record<GarmentCategory, string> = {
  coat: '外套',
  top: '上装',
  bottom: '下装',
  shoes: '鞋履',
  bag: '配饰',
};

export const DISCOVER_STYLE_CHANNELS = [
  { id: 'minimal_commute', label: '极简通勤', accent: '#242224' },
  { id: 'american_vintage', label: '美式复古', accent: '#7b283c' },
  { id: 'gorpcore_mountain', label: '山系户外', accent: '#4a5746' },
  { id: 'neo_chinese', label: '新中式', accent: '#6d4b3e' },
  { id: 'japanese_casual', label: '日系休闲', accent: '#586574' },
] as const;

export const SHOP_FILTER_CHIPS = [
  { id: 'all', label: '全部推荐' },
  { id: 'gap', label: '衣橱缺口' },
  { id: 'fit_new', label: '适合新品' },
  { id: 'versatile', label: '一衣多搭' },
  { id: 'budget', label: '¥300内优选' },
] as const;

export function createInitialMuse2Garments(): MuseGarment[] {
  return [
    {
      id: 'oat',
      name: '燕麦色羊毛混纺西装',
      category: 'coat',
      garmentKind: 'blazer',
      color: '燕麦色',
      material: '羊毛混纺',
      imageUrl: '/assets/garments/oat.png',
      brand: 'COS',
      styleCode: 'COS-BLZ-041',
      labelSize: 'M',
      fitNotes: '肩线挺括，内搭薄针织刚刚好，袖长盖过腕骨 1cm。',
      washNotes: '干洗，忌水洗防缩水',
      purchasePriceFen: 79900,
      currency: 'CNY',
      lifecycleState: 'active',
      wearCount: 16,
      lastWornAt: '2026-10-18T08:00:00Z',
      tags: ['极简通勤', '核心单品'],
      isReferenceGarment: true,
      source: 'manual',
      revision: 3,
      measurements: {
        chest: { value: 112, unit: 'cm', measurementType: 'garment_circumference', source: 'user_measured' },
        length: { value: 70, unit: 'cm', measurementType: 'length', source: 'user_measured' },
        shoulder: { value: 44, unit: 'cm', measurementType: 'length', source: 'user_measured' },
        sleeve: { value: 60, unit: 'cm', measurementType: 'length', source: 'user_measured' },
      },
    },
    {
      id: 'tee',
      name: '柔白圆领针织衫',
      category: 'top',
      garmentKind: 'knit',
      color: '柔白色',
      material: '美利奴羊毛混纺',
      imageUrl: '/assets/garments/tee.png',
      brand: 'Uniqlo U',
      styleCode: 'UQ-KNIT-209',
      labelSize: 'L',
      fitNotes: '落肩微松，不紧绷，日常最舒适的打底。',
      washNotes: '冷水手洗平铺晾干',
      purchasePriceFen: 19900,
      currency: 'CNY',
      lifecycleState: 'active',
      wearCount: 24,
      lastWornAt: '2026-10-19T08:00:00Z',
      tags: ['百搭内搭', '高频'],
      isReferenceGarment: true,
      source: 'manual',
      revision: 4,
      measurements: {
        chest: { value: 108, unit: 'cm', measurementType: 'garment_circumference', source: 'user_measured' },
        length: { value: 65, unit: 'cm', measurementType: 'length', source: 'user_measured' },
        shoulder: { value: 45, unit: 'cm', measurementType: 'length', source: 'user_measured' },
        sleeve: { value: 59, unit: 'cm', measurementType: 'length', source: 'user_measured' },
      },
    },
    {
      id: 'trouser',
      name: '垂感高腰阔腿西裤',
      category: 'bottom',
      garmentKind: 'trousers',
      color: '深炭灰',
      material: '垂感混纺',
      imageUrl: '/assets/garments/trouser.png',
      brand: 'Theory',
      styleCode: 'TH-TRS-118',
      labelSize: 'M',
      fitNotes: '高腰刚好贴合，裤脚盖住乐福鞋面 1/3。',
      washNotes: '低温熨烫，挂放防褶',
      purchasePriceFen: 52900,
      currency: 'CNY',
      lifecycleState: 'active',
      wearCount: 21,
      lastWornAt: '2026-10-17T08:00:00Z',
      tags: ['极简通勤', '最高复用'],
      isReferenceGarment: true,
      source: 'manual',
      revision: 3,
      measurements: {
        waist: { value: 74, unit: 'cm', measurementType: 'garment_circumference', source: 'user_measured' },
        hip: { value: 102, unit: 'cm', measurementType: 'garment_circumference', source: 'user_measured' },
        length: { value: 101, unit: 'cm', measurementType: 'length', source: 'user_measured' },
        inseam: { value: 72, unit: 'cm', measurementType: 'length', source: 'user_measured' },
      },
    },
    {
      id: 'jeans',
      name: '复古直筒牛仔裤',
      category: 'bottom',
      garmentKind: 'denim',
      color: '水洗蓝',
      material: '13oz 纯棉丹宁',
      imageUrl: '/assets/garments/jeans.png',
      brand: "Levi's",
      labelSize: 'W29',
      fitNotes: '直筒利落，周末步行舒适。',
      washNotes: '翻面冷水机洗',
      purchasePriceFen: 39900,
      currency: 'CNY',
      lifecycleState: 'active',
      wearCount: 18,
      lastWornAt: '2026-10-16T09:00:00Z',
      tags: ['日系休闲', '复古'],
      source: 'manual',
      revision: 2,
    },
    {
      id: 'shoe',
      name: '经典棕色光面乐福鞋',
      category: 'shoes',
      garmentKind: 'loafer',
      color: '暖棕色',
      material: '光面头层牛皮',
      imageUrl: '/assets/garments/shoe.png',
      brand: 'G.H.Bass',
      labelSize: '39',
      fitNotes: '防泼水光面皮，雨天通勤也安心。',
      purchasePriceFen: 68900,
      currency: 'CNY',
      lifecycleState: 'active',
      wearCount: 19,
      lastWornAt: '2026-10-18T08:00:00Z',
      tags: ['雨天可用', '通勤'],
      source: 'manual',
      revision: 2,
    },
    {
      id: 'bag',
      name: '半月形浓咖肩背包',
      category: 'bag',
      garmentKind: 'shoulder_bag',
      color: '浓咖色',
      material: '植鞣牛皮',
      imageUrl: '/assets/garments/bag.png',
      brand: 'Songmont',
      labelSize: 'OS',
      purchasePriceFen: 89000,
      currency: 'CNY',
      lifecycleState: 'active',
      wearCount: 27,
      lastWornAt: '2026-10-19T08:00:00Z',
      tags: ['通勤主力', '可装13寸'],
      source: 'manual',
      revision: 2,
    },
    {
      id: 'red-knit',
      name: '樱桃红圆领针织衫',
      category: 'top',
      garmentKind: 'knit',
      color: '樱桃红',
      material: '精纺羊毛',
      imageUrl: '/assets/garments/red-knit.png',
      brand: 'ARKET',
      labelSize: 'M',
      purchasePriceFen: 32900,
      currency: 'CNY',
      lifecycleState: 'active',
      wearCount: 8,
      lastWornAt: '2026-10-12T08:00:00Z',
      tags: ['重点亮色', '风格突破'],
      source: 'manual',
      revision: 2,
    },
    {
      id: 'lilac-cardigan',
      name: '浅紫色纽扣针织开衫',
      category: 'coat',
      garmentKind: 'cardigan',
      color: '浅紫色',
      material: '马海毛混纺',
      imageUrl: '/assets/garments/lilac-cardigan.png',
      brand: 'Mardi',
      labelSize: 'F',
      careAlert: '已连续穿着 4 次，建议轻柔除毛球并通风静置',
      purchasePriceFen: 35900,
      currency: 'CNY',
      lifecycleState: 'care',
      wearCount: 5,
      lastWornAt: '2026-10-10T08:00:00Z',
      tags: ['温柔叠穿', '洗护中'],
      source: 'manual',
      revision: 2,
    },
    {
      id: 'mint-pants',
      name: '薄荷绿直筒长裤',
      category: 'bottom',
      garmentKind: 'trousers',
      color: '薄荷绿',
      material: '棉质斜纹',
      imageUrl: '/assets/garments/mint-pants.png',
      brand: 'Massimo Dutti',
      labelSize: 'M',
      purchasePriceFen: 29900,
      currency: 'CNY',
      lifecycleState: 'idle',
      wearCount: 1,
      lastWornAt: '2026-08-29T08:00:00Z',
      careAlert: '已闲置 51 天 · 搭配柔白针织与燕麦西装即可柔和降饱和',
      tags: ['闲置待激活', '冷调点缀'],
      source: 'manual',
      revision: 2,
    },
    {
      id: 'suede-sneaker',
      name: '沙棕麂皮复古德训鞋',
      category: 'shoes',
      garmentKind: 'suede_sneaker',
      color: '沙棕色',
      material: '反绒麂皮',
      imageUrl: '/images/sneakers.jpg',
      brand: 'Adidas Originals',
      labelSize: '39',
      purchasePriceFen: 59900,
      currency: 'CNY',
      lifecycleState: 'active',
      wearCount: 11,
      lastWornAt: '2026-10-15T08:00:00Z',
      careAlert: '麂皮怕水：降雨天气自动规避，建议喷防泼水喷雾',
      tags: ['麂皮注意雨天', '周末漫步'],
      source: 'manual',
      revision: 1,
    },
    {
      id: 'cotton-tee',
      name: '重磅纯白圆领打底 T 恤',
      category: 'top',
      garmentKind: 'tshirt',
      color: '纯白色',
      material: '260g 精梳棉',
      imageUrl: '/images/tee-plain.jpg',
      brand: 'MUJI',
      labelSize: 'L',
      purchasePriceFen: 8900,
      currency: 'CNY',
      lifecycleState: 'active',
      wearCount: 14,
      lastWornAt: '2026-10-14T08:00:00Z',
      tags: ['基础打底'],
      source: 'manual',
      revision: 1,
    },
    {
      id: 'winter-scarf-owned',
      name: '浅灰羊绒混纺围巾',
      category: 'bag',
      garmentKind: 'scarf',
      color: '浅灰色',
      material: '羊绒混纺',
      imageUrl: '/assets/garments/scarf.png',
      brand: 'Acne Studio 平替',
      labelSize: 'OS',
      purchasePriceFen: 15900,
      currency: 'CNY',
      lifecycleState: 'archived',
      wearCount: 0,
      lastWornAt: null,
      careAlert: '冬季收纳中，气温跌破 10°C 时 Lumi 自动提醒取出',
      tags: ['季节收纳'],
      source: 'manual',
      revision: 1,
    },
  ];
}

export function createInitialProducts(): MuseProduct[] {
  const samples = createSampleProducts();
  const base = samples[0];
  const real: MuseProduct = {
    ...base, id: 'taobao:830948926355', externalId: '830948926355',
    title: '350G重磅纯棉宽松衬衫 · 尺码核对样本', category: 'top',
    url: 'https://detail.tmall.com/item.htm?id=830948926355',
    imageUrls: ['/api/v1/product-reference/830948926355/image/0'],
    priceFen: null, priceBasis: 'unknown',
    shop: { name: '纯团旗舰店', isTmall: true, salesText: null },
    skuSummary: { colorLabel: null, sizesAvailable: ['M','L','XL','2XL','3XL'], selectedSize: null, stockState: 'unknown' },
    wardrobeGain: { ...base.wardrobeGain, matchedGarmentIds: [], matchedGarmentCount: 0,
      unlockedOutfitCount: 0, combinations: [], duplicateGarmentIds: [], duplicateWarning: false, duplicateSummary: null, sceneCount: 0 },
  };
  const second: MuseProduct = {
    ...real, id: 'taobao:1080652879579', externalId: '1080652879579',
    title: "啄木鸟男士长袖衬衫秋季纯棉磨毛翻领条纹休闲宽松中年爸爸装衬衣", url: 'https://item.taobao.com/item.htm?id=1080652879579&skuId=6299764418515',
    imageUrls: ['/api/v1/product-reference/1080652879579/image/0'],
    shop: { name: "啄木鸟正品服饰衬衫店", isTmall: null, salesText: null },
    skuSummary: { colorLabel: null, sizesAvailable: [], selectedSize: null, stockState: 'unknown' },
  };
  return [real, second, ...samples];
}
function createSampleProducts(): MuseProduct[] {
  return [
    {
      id: 'prod-brown-leather',
      platform: 'taobao',
      externalId: 'tb-8842109412',
      title: '复古深棕色短款植鞣感皮夹克 宽松微落肩春秋外套',
      category: 'coat',
      skuSummary: {
        skuId: 'sku-brn-l',
        colorLabel: '深棕咖',
        sizesAvailable: ['S', 'M', 'L', 'XL'],
        selectedSize: 'L',
        stockState: 'in_stock',
      },
      priceFen: 46900,
      currency: 'CNY',
      priceBasis: 'page',
      imageUrls: ['/assets/garments/navy.png', '/images/city.jpg'],
      url: 'https://item.taobao.com/item.htm?id=8842109412',
      shop: { name: 'NOIR ATELIER 独立工作室', isTmall: false, salesText: '月销 1.2k+' },
      sponsored: false,
      queriedAt: '2026-10-20T06:40:00Z',
      owned: false,
      wardrobeGain: {
        matchedGarmentIds: ['trouser', 'jeans', 'mint-pants', 'tee', 'red-knit', 'cotton-tee', 'shoe', 'suede-sneaker', 'bag'],
        matchedGarmentCount: 9,
        unlockedOutfitCount: 8,
        duplicateWarning: false,
        duplicateGarmentIds: [],
        duplicateSummary: null,
        sceneCount: 3,
        combinations: [
          {
            combinationId: 'combo-bl-1',
            title: '利落松弛汇报套 · 短皮衣 + 柔白针织 + 垂感西裤',
            scene: 'meeting',
            garmentIds: ['tee', 'trouser', 'shoe', 'bag'],
            garmentNames: ['柔白圆领针织衫', '垂感高腰阔腿西裤', '经典棕色光面乐福鞋', '半月形浓咖肩背包'],
            garmentImages: ['/assets/garments/tee.png', '/assets/garments/trouser.png', '/assets/garments/shoe.png', '/assets/garments/bag.png'],
            rationale: '上短下长切出高腰线，深棕与炭灰西裤形成克制质感对比，比传统西装更松弛。',
          },
          {
            combinationId: 'combo-bl-2',
            title: '复古红棕周末套 · 短皮衣 + 樱桃红针织 + 直筒丹宁',
            scene: 'weekend',
            garmentIds: ['red-knit', 'jeans', 'shoe'],
            garmentNames: ['樱桃红圆领针织衫', '复古直筒牛仔裤', '经典棕色光面乐福鞋'],
            garmentImages: ['/assets/garments/red-knit.png', '/assets/garments/jeans.png', '/assets/garments/shoe.png'],
            rationale: '深棕外套压住樱桃红饱和度，领口露出一截红调，兼顾层次与实穿度。',
          },
          {
            combinationId: 'combo-bl-3',
            title: '闲置激活套 · 短皮衣 + 白T + 薄荷绿直筒裤',
            scene: 'daily',
            garmentIds: ['cotton-tee', 'mint-pants', 'suede-sneaker'],
            garmentNames: ['重磅纯白圆领打底 T 恤', '薄荷绿直筒长裤', '沙棕麂皮复古德训鞋'],
            garmentImages: ['/images/tee-plain.jpg', '/assets/garments/mint-pants.png', '/images/sneakers.jpg'],
            rationale: '用中性深棕与纯白缓冲薄荷绿，直接激活闲置 51 天的薄荷绿长裤。',
          },
        ],
      },
    },
    {
      id: 'prod-navy-blazer',
      platform: 'taobao',
      externalId: 'tb-7731920511',
      title: '午夜蓝双排扣微廓形羊毛西装 都市极简通勤外套',
      category: 'coat',
      skuSummary: {
        skuId: 'sku-nvy-m',
        colorLabel: '午夜蓝',
        sizesAvailable: ['S', 'M', 'L'],
        selectedSize: 'M',
        stockState: 'in_stock',
      },
      priceFen: 42900,
      currency: 'CNY',
      priceBasis: 'promotion',
      imageUrls: ['/assets/garments/navy.png', '/images/editorial.jpg'],
      url: 'https://detail.tmall.com/item.htm?id=7731920511',
      shop: { name: 'STUDIO LINE 官方旗舰店', isTmall: true, salesText: '月销 3.8k+' },
      sponsored: false,
      queriedAt: '2026-10-20T06:42:00Z',
      owned: false,
      wardrobeGain: {
        matchedGarmentIds: ['tee', 'trouser', 'jeans', 'shoe', 'bag'],
        matchedGarmentCount: 5,
        unlockedOutfitCount: 5,
        duplicateWarning: true,
        duplicateGarmentIds: ['oat'],
        duplicateSummary: '衣橱已有「燕麦色羊毛混纺西装」（同为宽松西装版型），若非补深色正式外套可谨慎考虑。',
        sceneCount: 2,
        combinations: [
          {
            combinationId: 'combo-nb-1',
            title: '深蓝正式汇报套 · 午夜蓝西装 + 柔白针织 + 垂感西裤',
            scene: 'meeting',
            garmentIds: ['tee', 'trouser', 'shoe', 'bag'],
            garmentNames: ['柔白圆领针织衫', '垂感高腰阔腿西裤', '经典棕色光面乐福鞋', '半月形浓咖肩背包'],
            garmentImages: ['/assets/garments/tee.png', '/assets/garments/trouser.png', '/assets/garments/shoe.png', '/assets/garments/bag.png'],
            rationale: '藏蓝与灰褐裤装构成经典冷暖中性组合，适合高正式度客户会议。',
          },
          {
            combinationId: 'combo-nb-2',
            title: '法式丹宁通勤套 · 午夜蓝西装 + 白T + 复古直筒牛仔裤',
            scene: 'daily',
            garmentIds: ['cotton-tee', 'jeans', 'shoe'],
            garmentNames: ['重磅纯白圆领打底 T 恤', '复古直筒牛仔裤', '经典棕色光面乐福鞋'],
            garmentImages: ['/images/tee-plain.jpg', '/assets/garments/jeans.png', '/assets/garments/shoe.png'],
            rationale: '用直筒牛仔裤弱化双排扣的正式感，日常出街同样自然。',
          },
        ],
      },
    },
    {
      id: 'prod-striped-shirt',
      platform: 'taobao',
      externalId: 'tb-6612093488',
      title: '蓝白细条纹牛津纺宽松衬衫 叠穿通勤打底衬衣',
      category: 'top',
      skuSummary: {
        skuId: 'sku-str-l',
        colorLabel: '雾蓝细条纹',
        sizesAvailable: ['S', 'M', 'L', 'XL'],
        selectedSize: 'L',
        stockState: 'in_stock',
      },
      priceFen: 16900,
      currency: 'CNY',
      priceBasis: 'page',
      imageUrls: ['/images/knit.jpg', '/assets/garments/tee.png'],
      url: 'https://item.taobao.com/item.htm?id=6612093488',
      shop: { name: 'PLAIN FABRIC 基础实验室', isTmall: false, salesText: '月销 5.4k+' },
      sponsored: false,
      queriedAt: '2026-10-20T06:45:00Z',
      owned: false,
      wardrobeGain: {
        matchedGarmentIds: ['oat', 'trouser', 'jeans', 'mint-pants', 'red-knit', 'shoe', 'suede-sneaker', 'bag'],
        matchedGarmentCount: 8,
        unlockedOutfitCount: 9,
        duplicateWarning: false,
        duplicateGarmentIds: [],
        duplicateSummary: null,
        missingCategories: ['top'],
        sceneCount: 4,
        combinations: [
          {
            combinationId: 'combo-ss-1',
            title: '干净知识分子套 · 细条纹衬衫 + 燕麦西装 + 垂感西裤',
            scene: 'meeting',
            garmentIds: ['oat', 'trouser', 'shoe', 'bag'],
            garmentNames: ['燕麦色羊毛混纺西装', '垂感高腰阔腿西裤', '经典棕色光面乐福鞋', '半月形浓咖肩背包'],
            garmentImages: ['/assets/garments/oat.png', '/assets/garments/trouser.png', '/assets/garments/shoe.png', '/assets/garments/bag.png'],
            rationale: '补齐衣橱中缺失的有领衬衫，露出一截领口与袖口即大幅提升层次精致度。',
          },
          {
            combinationId: 'combo-ss-2',
            title: '三层叠穿套 · 细条纹衬衫 + 樱桃红针织披肩 + 直筒牛仔裤',
            scene: 'weekend',
            garmentIds: ['red-knit', 'jeans', 'suede-sneaker'],
            garmentNames: ['樱桃红圆领针织衫', '复古直筒牛仔裤', '沙棕麂皮复古德训鞋'],
            garmentImages: ['/assets/garments/red-knit.png', '/assets/garments/jeans.png', '/images/sneakers.jpg'],
            rationale: '樱桃红针织作为披肩或外搭叠穿，让单品利用率翻倍。',
          },
          {
            combinationId: 'combo-ss-3',
            title: '清爽春日通勤套 · 细条纹衬衫 + 薄荷绿直筒裤 + 乐福鞋',
            scene: 'daily',
            garmentIds: ['mint-pants', 'shoe', 'bag'],
            garmentNames: ['薄荷绿直筒长裤', '经典棕色光面乐福鞋', '半月形浓咖肩背包'],
            garmentImages: ['/assets/garments/mint-pants.png', '/assets/garments/shoe.png', '/assets/garments/bag.png'],
            rationale: '雾蓝与薄荷绿属邻近冷调，轻松救活长期闲置裤装。',
          },
        ],
      },
    },
    {
      id: 'prod-chelsea-boots',
      platform: 'taobao',
      externalId: 'tb-5598301290',
      title: '黑色厚底切尔西防雨短靴 轻质EVA底通勤女靴',
      category: 'shoes',
      skuSummary: {
        skuId: 'sku-blk-39',
        colorLabel: '哑光黑',
        sizesAvailable: ['36', '37', '38', '39', '40'],
        selectedSize: '39',
        stockState: 'in_stock',
      },
      priceFen: 28900,
      currency: 'CNY',
      priceBasis: 'page',
      imageUrls: ['/assets/garments/black-boots.png'],
      url: 'https://detail.tmall.com/item.htm?id=5598301290',
      shop: { name: 'STEP CRAFT 鞋履专门店', isTmall: true, salesText: '月销 2.1k+' },
      sponsored: false,
      queriedAt: '2026-10-20T06:45:00Z',
      owned: false,
      wardrobeGain: {
        matchedGarmentIds: ['oat', 'trouser', 'jeans', 'tee', 'red-knit', 'bag'],
        matchedGarmentCount: 6,
        unlockedOutfitCount: 7,
        duplicateWarning: false,
        duplicateGarmentIds: [],
        duplicateSummary: null,
        sceneCount: 3,
        combinations: [
          {
            combinationId: 'combo-cb-1',
            title: '雨天通勤无忧套 · 燕麦西装 + 炭灰阔腿裤 + 黑色短靴',
            scene: 'commute',
            garmentIds: ['oat', 'tee', 'trouser', 'bag'],
            garmentNames: ['燕麦色羊毛混纺西装', '柔白圆领针织衫', '垂感高腰阔腿西裤', '半月形浓咖肩背包'],
            garmentImages: ['/assets/garments/oat.png', '/assets/garments/tee.png', '/assets/garments/trouser.png', '/assets/garments/bag.png'],
            rationale: '补齐衣橱雨雪天鞋履缺口，厚底拉长腿部比例，与炭灰西裤无缝衔接。',
          },
          {
            combinationId: 'combo-cb-2',
            title: '都市机能周末套 · 樱桃红针织 + 直筒丹宁 + 黑色短靴',
            scene: 'weekend',
            garmentIds: ['red-knit', 'jeans', 'bag'],
            garmentNames: ['樱桃红圆领针织衫', '复古直筒牛仔裤', '半月形浓咖肩背包'],
            garmentImages: ['/assets/garments/red-knit.png', '/assets/garments/jeans.png', '/assets/garments/bag.png'],
            rationale: '黑色靴筒收紧牛仔裤脚，比德训鞋更有秋冬俐落感。',
          },
        ],
      },
    },
    {
      id: 'prod-cream-shawl',
      platform: 'taobao',
      externalId: 'tb-4490123801',
      title: '奶油白细羊绒流苏针织披肩 一巾两用秋冬叠穿配饰',
      category: 'bag',
      skuSummary: {
        skuId: 'sku-crm-os',
        colorLabel: '奶油白',
        sizesAvailable: ['均码'],
        selectedSize: '均码',
        stockState: 'in_stock',
      },
      priceFen: 12900,
      currency: 'CNY',
      priceBasis: 'promotion',
      imageUrls: ['/assets/garments/scarf.png', '/images/details.jpg'],
      url: 'https://item.taobao.com/item.htm?id=4490123801',
      shop: { name: 'SOFT LOOM 织物社', isTmall: false, salesText: '月销 4.6k+' },
      sponsored: false,
      queriedAt: '2026-10-20T06:46:00Z',
      owned: false,
      wardrobeGain: {
        matchedGarmentIds: ['oat', 'trouser', 'jeans', 'tee', 'red-knit'],
        matchedGarmentCount: 5,
        unlockedOutfitCount: 6,
        duplicateWarning: false,
        duplicateGarmentIds: [],
        duplicateSummary: null,
        sceneCount: 3,
        combinations: [
          {
            combinationId: 'combo-cs-1',
            title: '温差叠穿通勤套 · 燕麦西装 + 奶油披肩 + 垂感西裤',
            scene: 'daily',
            garmentIds: ['oat', 'tee', 'trouser', 'shoe'],
            garmentNames: ['燕麦色羊毛混纺西装', '柔白圆领针织衫', '垂感高腰阔腿西裤', '经典棕色光面乐福鞋'],
            garmentImages: ['/assets/garments/oat.png', '/assets/garments/tee.png', '/assets/garments/trouser.png', '/assets/garments/shoe.png'],
            rationale: '早晚 12°C 可当围巾保暖，室内披在肩上直接增加视觉重心与柔和度。',
          },
        ],
      },
    },
    {
      id: 'prod-gorpcore-shell',
      platform: 'taobao',
      externalId: 'tb-9102348811',
      title: '鼠尾草绿防泼水三合一山系冲锋夹克 城市机能短外套',
      category: 'coat',
      skuSummary: {
        skuId: 'sku-sge-l',
        colorLabel: '鼠尾草绿',
        sizesAvailable: ['M', 'L', 'XL'],
        selectedSize: 'L',
        stockState: 'in_stock',
      },
      priceFen: 38900,
      currency: 'CNY',
      priceBasis: 'page',
      imageUrls: ['/images/denim.jpg'],
      url: 'https://detail.tmall.com/item.htm?id=9102348811',
      shop: { name: 'RIDGE WALK 山系户外旗舰店', isTmall: true, salesText: '月销 6.1k+' },
      sponsored: false,
      queriedAt: '2026-10-20T06:46:00Z',
      owned: false,
      wardrobeGain: {
        matchedGarmentIds: ['tee', 'cotton-tee', 'trouser', 'jeans', 'suede-sneaker'],
        matchedGarmentCount: 5,
        unlockedOutfitCount: 6,
        duplicateWarning: false,
        duplicateGarmentIds: [],
        duplicateSummary: null,
        sceneCount: 3,
        combinations: [
          {
            combinationId: 'combo-gs-1',
            title: '城市山系混搭 · 鼠尾草冲锋衣 + 垂感西裤 + 德训鞋',
            scene: 'weekend',
            garmentIds: ['cotton-tee', 'trouser', 'suede-sneaker'],
            garmentNames: ['重磅纯白圆领打底 T 恤', '垂感高腰阔腿西裤', '沙棕麂皮复古德训鞋'],
            garmentImages: ['/images/tee-plain.jpg', '/assets/garments/trouser.png', '/images/sneakers.jpg'],
            rationale: '用你已有的极简垂感西裤中和机能感，零门槛跨入山系户外风格。',
          },
        ],
      },
    },
  ];
}

export function createInitialDiscoverFeed(products = createInitialProducts()): DiscoverFeedItem[] {
  const byId = (id: string) => products.find((p) => p.id === id) || products[0];
  const brownLeather = byId('prod-brown-leather');
  const stripedShirt = byId('prod-striped-shirt');
  const navyBlazer = byId('prod-navy-blazer');
  const chelseaBoots = byId('prod-chelsea-boots');
  const creamShawl = byId('prod-cream-shawl');
  const gorpShell = byId('prod-gorpcore-shell');

  const fusionCommute: InspirationCardData = {
    noteId: '66f8a210000000001e029a01',
    title: '早秋 15°C 极简通勤：短外套 + 高腰垂感西裤的松弛感公式',
    summary: '把西装换成微落肩深棕短夹克，配白针织和炭灰西裤，见客户不紧绷，下班直接去咖啡馆也刚好。',
    coverUrl: '/images/editorial.jpg',
    authorName: '林晚晚 Studio',
    noteUrl: 'https://www.xiaohongshu.com/explore/66f8a210000000001e029a01',
    publishedAt: '2026-10-16',
    likesCount: 14200,
    collectsCount: 6890,
    metricsRangeLabel: '近 14 天热门 · 1.4万赞',
    analysisBasis: 'visual_hotspots',
    matchedOwnedCount: 2,
    styleTags: ['极简通勤', '短外套+宽松裤装', '早秋层叠'],
    sponsored: false,
    hotspots: [
      {
        id: 'hs-1-coat',
        slot: 'coat',
        label: '外套',
        xPercent: 48,
        yPercent: 34,
        matchedSource: 'taobao',
        refId: brownLeather.id,
        itemName: '深棕短款植鞣感皮夹克',
        priceFen: brownLeather.priceFen,
        imageUrl: brownLeather.imageUrls[0],
      },
      {
        id: 'hs-1-top',
        slot: 'top',
        label: '内搭',
        xPercent: 52,
        yPercent: 49,
        matchedSource: 'owned',
        refId: 'tee',
        itemName: '柔白圆领针织衫（已有）',
        priceFen: 0,
        imageUrl: '/assets/garments/tee.png',
      },
      {
        id: 'hs-1-bottom',
        slot: 'bottom',
        label: '裤子',
        xPercent: 46,
        yPercent: 72,
        matchedSource: 'owned',
        refId: 'trouser',
        itemName: '垂感高腰阔腿西裤（已有）',
        priceFen: 0,
        imageUrl: '/assets/garments/trouser.png',
      },
    ],
    mixedReplicaItems: [
      { slot: 'coat', label: '深棕短皮衣', source: 'taobao', refId: brownLeather.id, priceFen: brownLeather.priceFen, imageUrl: brownLeather.imageUrls[0] },
      { slot: 'top', label: '柔白针织衫', source: 'owned', refId: 'tee', priceFen: 0, imageUrl: '/assets/garments/tee.png' },
      { slot: 'bottom', label: '垂感阔腿裤', source: 'owned', refId: 'trouser', priceFen: 0, imageUrl: '/assets/garments/trouser.png' },
      { slot: 'bag', label: '奶油羊绒披肩', source: 'taobao', refId: creamShawl.id, priceFen: creamShawl.priceFen, imageUrl: creamShawl.imageUrls[0] },
    ],
  };

  const fusionVintage: InspirationCardData = {
    noteId: '66f8a210000000001e029b02',
    title: '美式复古学院感：一抹樱桃红 + 条纹衬衫领口叠穿',
    summary: '不必换掉衣橱底色，用一件雾蓝细条纹衬衫做夹层，把原本单穿的樱桃红针织和直筒牛仔裤拉出三层节奏。',
    coverUrl: '/images/city.jpg',
    authorName: '周屿日常',
    noteUrl: 'https://www.xiaohongshu.com/explore/66f8a210000000001e029b02',
    publishedAt: '2026-10-14',
    likesCount: 9800,
    collectsCount: 4120,
    metricsRangeLabel: '近 14 天 · 9.8千赞',
    analysisBasis: 'visual_hotspots',
    matchedOwnedCount: 2,
    styleTags: ['美式复古', '三层叠穿', '红蓝撞色'],
    sponsored: false,
    hotspots: [
      {
        id: 'hs-2-top',
        slot: 'top',
        label: '内搭',
        xPercent: 45,
        yPercent: 38,
        matchedSource: 'taobao',
        refId: stripedShirt.id,
        itemName: '蓝白细条纹牛津衬衫',
        priceFen: stripedShirt.priceFen,
        imageUrl: stripedShirt.imageUrls[0],
      },
      {
        id: 'hs-2-coat',
        slot: 'coat',
        label: '外搭',
        xPercent: 56,
        yPercent: 46,
        matchedSource: 'owned',
        refId: 'red-knit',
        itemName: '樱桃红圆领针织衫（已有）',
        priceFen: 0,
        imageUrl: '/assets/garments/red-knit.png',
      },
      {
        id: 'hs-2-bottom',
        slot: 'bottom',
        label: '裤子',
        xPercent: 49,
        yPercent: 74,
        matchedSource: 'owned',
        refId: 'jeans',
        itemName: '复古直筒牛仔裤（已有）',
        priceFen: 0,
        imageUrl: '/assets/garments/jeans.png',
      },
    ],
    mixedReplicaItems: [
      { slot: 'top', label: '细条纹衬衫', source: 'taobao', refId: stripedShirt.id, priceFen: stripedShirt.priceFen, imageUrl: stripedShirt.imageUrls[0] },
      { slot: 'coat', label: '樱桃红针织', source: 'owned', refId: 'red-knit', priceFen: 0, imageUrl: '/assets/garments/red-knit.png' },
      { slot: 'bottom', label: '直筒牛仔裤', source: 'owned', refId: 'jeans', priceFen: 0, imageUrl: '/assets/garments/jeans.png' },
      { slot: 'shoes', label: '切尔西短靴', source: 'taobao', refId: chelseaBoots.id, priceFen: chelseaBoots.priceFen, imageUrl: chelseaBoots.imageUrls[0] },
    ],
  };

  const fusionMountain: InspirationCardData = {
    noteId: '66f8a210000000001e029c03',
    title: '轻山系 Urban Outdoor：冲锋衣配通勤垂感裤的跨风格实验',
    summary: '打破“户外必须配工装裤”的定式，鼠尾草绿短冲锋衣直接套在垂感西裤和白 T 上，探索舒适圈外的新比例。',
    coverUrl: '/images/denim.jpg',
    authorName: '阿苔的山野笔记',
    noteUrl: 'https://www.xiaohongshu.com/explore/66f8a210000000001e029c03',
    publishedAt: '2026-10-18',
    likesCount: 23600,
    collectsCount: 11400,
    metricsRangeLabel: '本周上升趋势 · 2.3万赞',
    analysisBasis: 'visual_hotspots',
    matchedOwnedCount: 2,
    styleTags: ['山系户外', '风格突破', '防雨机能'],
    sponsored: false,
    hotspots: [
      {
        id: 'hs-3-coat',
        slot: 'coat',
        label: '外套',
        xPercent: 49,
        yPercent: 32,
        matchedSource: 'taobao',
        refId: gorpShell.id,
        itemName: '鼠尾草绿山系冲锋夹克',
        priceFen: gorpShell.priceFen,
        imageUrl: gorpShell.imageUrls[0],
      },
      {
        id: 'hs-3-top',
        slot: 'top',
        label: '内搭',
        xPercent: 46,
        yPercent: 48,
        matchedSource: 'owned',
        refId: 'cotton-tee',
        itemName: '重磅纯白打底 T 恤（已有）',
        priceFen: 0,
        imageUrl: '/images/tee-plain.jpg',
      },
      {
        id: 'hs-3-bottom',
        slot: 'bottom',
        label: '裤子',
        xPercent: 52,
        yPercent: 70,
        matchedSource: 'owned',
        refId: 'trouser',
        itemName: '垂感高腰阔腿西裤（已有）',
        priceFen: 0,
        imageUrl: '/assets/garments/trouser.png',
      },
    ],
    mixedReplicaItems: [
      { slot: 'coat', label: '鼠尾草冲锋衣', source: 'taobao', refId: gorpShell.id, priceFen: gorpShell.priceFen, imageUrl: gorpShell.imageUrls[0] },
      { slot: 'top', label: '重磅纯白 T', source: 'owned', refId: 'cotton-tee', priceFen: 0, imageUrl: '/images/tee-plain.jpg' },
      { slot: 'bottom', label: '垂感阔腿裤', source: 'owned', refId: 'trouser', priceFen: 0, imageUrl: '/assets/garments/trouser.png' },
    ],
  };

  const fusionNeoChinese: InspirationCardData = {
    noteId: '66f8a210000000001e029d04',
    title: '克制新中式留白：奶油羊绒披肩 + 燕麦色直筒剪裁',
    summary: '不靠夸张盘扣，用柔和浅调织物与大面积留白营造东方静谧感，几乎全部复用衣橱现有中性单品。',
    coverUrl: '/images/details.jpg',
    authorName: '苏叶白',
    noteUrl: 'https://www.xiaohongshu.com/explore/66f8a210000000001e029d04',
    publishedAt: '2026-10-15',
    likesCount: 16500,
    collectsCount: 8200,
    metricsRangeLabel: '近 7 天热议 · 1.6万赞',
    analysisBasis: 'visual_hotspots',
    matchedOwnedCount: 3,
    styleTags: ['新中式', '同色系留白', '高复用'],
    sponsored: false,
    hotspots: [
      {
        id: 'hs-4-bag',
        slot: 'bag',
        label: '披肩',
        xPercent: 54,
        yPercent: 30,
        matchedSource: 'taobao',
        refId: creamShawl.id,
        itemName: '奶油白流苏针织披肩',
        priceFen: creamShawl.priceFen,
        imageUrl: creamShawl.imageUrls[0],
      },
      {
        id: 'hs-4-coat',
        slot: 'coat',
        label: '外套',
        xPercent: 45,
        yPercent: 46,
        matchedSource: 'owned',
        refId: 'oat',
        itemName: '燕麦色羊毛混纺西装（已有）',
        priceFen: 0,
        imageUrl: '/assets/garments/oat.png',
      },
      {
        id: 'hs-4-bottom',
        slot: 'bottom',
        label: '裤子',
        xPercent: 48,
        yPercent: 72,
        matchedSource: 'owned',
        refId: 'trouser',
        itemName: '垂感高腰阔腿西裤（已有）',
        priceFen: 0,
        imageUrl: '/assets/garments/trouser.png',
      },
    ],
    mixedReplicaItems: [
      { slot: 'bag', label: '奶油针织披肩', source: 'taobao', refId: creamShawl.id, priceFen: creamShawl.priceFen, imageUrl: creamShawl.imageUrls[0] },
      { slot: 'coat', label: '燕麦色西装', source: 'owned', refId: 'oat', priceFen: 0, imageUrl: '/assets/garments/oat.png' },
      { slot: 'bottom', label: '垂感阔腿裤', source: 'owned', refId: 'trouser', priceFen: 0, imageUrl: '/assets/garments/trouser.png' },
    ],
  };

  const makeItem = (
    id: string,
    subTab: DiscoverSubTab,
    kind: DiscoverFeedItem['kind'],
    styleChannelId: string,
    rawScores: Omit<DiscoverFeedItem['scores'], 'totalScore'>,
    extra: Partial<DiscoverFeedItem>,
  ): DiscoverFeedItem => ({
    id,
    subTab,
    kind,
    styleChannelId,
    scores: {
      ...rawScores,
      totalScore: scoreDiscoverItem(rawScores, 0.5),
    },
    ...extra,
  });

  return [
    // Familiar high style match, low exploration -> rises at slider 0.0
    makeItem(
      'feed-commute-fusion',
      'for_you',
      'fusion_look',
      'minimal_commute',
      {
        styleMatch: 94,
        wardrobeCompatibility: 90,
        seasonWeather: 92,
        behaviorHistory: 91,
        communityHeat: 76,
        exploration: 32,
      },
      {
        inspiration: fusionCommute,
        product: brownLeather,
        wardrobeGain: brownLeather.wardrobeGain,
        saved: true,
        savedBucket: 'inspiration',
      },
    ),
    // High exploration + high community heat -> jumps to #1 when slider approaches 1.0!
    makeItem(
      'feed-mountain-fusion',
      'seasonal',
      'fusion_look',
      'gorpcore_mountain',
      {
        styleMatch: 54,
        wardrobeCompatibility: 84,
        seasonWeather: 90,
        behaviorHistory: 48,
        communityHeat: 97,
        exploration: 96,
      },
      {
        inspiration: fusionMountain,
        product: gorpShell,
        wardrobeGain: gorpShell.wardrobeGain,
        saved: false,
      },
    ),
    // Balanced vintage breakthrough
    makeItem(
      'feed-vintage-fusion',
      'styles',
      'fusion_look',
      'american_vintage',
      {
        styleMatch: 72,
        wardrobeCompatibility: 93,
        seasonWeather: 86,
        behaviorHistory: 70,
        communityHeat: 84,
        exploration: 78,
      },
      {
        inspiration: fusionVintage,
        product: stripedShirt,
        wardrobeGain: stripedShirt.wardrobeGain,
        saved: true,
        savedBucket: 'to_try_outfit',
      },
    ),
    // Neo-Chinese gentle exploration
    makeItem(
      'feed-neochinese-fusion',
      'seasonal',
      'fusion_look',
      'neo_chinese',
      {
        styleMatch: 66,
        wardrobeCompatibility: 89,
        seasonWeather: 88,
        behaviorHistory: 60,
        communityHeat: 90,
        exploration: 88,
      },
      {
        inspiration: fusionNeoChinese,
        product: creamShawl,
        wardrobeGain: creamShawl.wardrobeGain,
        saved: false,
      },
    ),
    // Shop products with rich Wardrobe Gain evidence
    makeItem(
      'feed-prod-striped',
      'shop',
      'product',
      'minimal_commute',
      {
        styleMatch: 90,
        wardrobeCompatibility: 96,
        seasonWeather: 88,
        behaviorHistory: 86,
        communityHeat: 74,
        exploration: 44,
      },
      {
        product: stripedShirt,
        wardrobeGain: stripedShirt.wardrobeGain,
        saved: true,
        savedBucket: 'wishlist_product',
      },
    ),
    makeItem(
      'feed-prod-leather',
      'shop',
      'product',
      'american_vintage',
      {
        styleMatch: 82,
        wardrobeCompatibility: 92,
        seasonWeather: 91,
        behaviorHistory: 79,
        communityHeat: 88,
        exploration: 74,
      },
      {
        product: brownLeather,
        wardrobeGain: brownLeather.wardrobeGain,
        saved: true,
        savedBucket: 'wishlist_product',
      },
    ),
    makeItem(
      'feed-prod-boots',
      'shop',
      'product',
      'japanese_casual',
      {
        styleMatch: 85,
        wardrobeCompatibility: 88,
        seasonWeather: 95,
        behaviorHistory: 83,
        communityHeat: 79,
        exploration: 52,
      },
      {
        product: chelseaBoots,
        wardrobeGain: chelseaBoots.wardrobeGain,
        saved: false,
      },
    ),
    makeItem(
      'feed-prod-navy',
      'shop',
      'product',
      'minimal_commute',
      {
        styleMatch: 92,
        wardrobeCompatibility: 72,
        seasonWeather: 85,
        behaviorHistory: 88,
        communityHeat: 71,
        exploration: 24,
      },
      {
        product: navyBlazer,
        wardrobeGain: navyBlazer.wardrobeGain,
        saved: false,
      },
    ),
    makeItem(
      'feed-prod-shawl',
      'shop',
      'product',
      'neo_chinese',
      {
        styleMatch: 76,
        wardrobeCompatibility: 87,
        seasonWeather: 90,
        behaviorHistory: 73,
        communityHeat: 83,
        exploration: 68,
      },
      {
        product: creamShawl,
        wardrobeGain: creamShawl.wardrobeGain,
        saved: false,
      },
    ),
    makeItem(
      'feed-prod-gorp',
      'shop',
      'product',
      'gorpcore_mountain',
      {
        styleMatch: 52,
        wardrobeCompatibility: 82,
        seasonWeather: 91,
        behaviorHistory: 46,
        communityHeat: 95,
        exploration: 94,
      },
      {
        product: gorpShell,
        wardrobeGain: gorpShell.wardrobeGain,
        saved: false,
      },
    ),
  ];
}

export function rankDiscoverFeed(
  items: DiscoverFeedItem[],
  options: {
    explorationRatio: number;
    subTab: DiscoverSubTab;
    styleChannelId?: string;
    shopFilter?: string;
    savedIds?: string[];
    savedBucket?: 'all' | 'inspiration' | 'wishlist_product' | 'to_try_outfit';
  },
): {
  weights: ReturnType<typeof computeDiscoverWeights>;
  items: DiscoverFeedItem[];
} {
  const weights = computeDiscoverWeights(options.explorationRatio);
  const savedSet = new Set(options.savedIds ?? []);

  const filtered = items.filter((item) => {
    if (options.subTab === 'for_you') return true;
    if (options.subTab === 'seasonal') {
      return item.subTab === 'seasonal' || item.scores.seasonWeather >= 88;
    }
    if (options.subTab === 'styles') {
      return !options.styleChannelId || options.styleChannelId === 'all'
        ? item.kind === 'fusion_look' || Boolean(item.styleChannelId)
        : item.styleChannelId === options.styleChannelId;
    }
    if (options.subTab === 'shop') {
      if (!item.product) return false;
      if (options.shopFilter === 'gap') {
        return !item.product.wardrobeGain.duplicateWarning && item.product.wardrobeGain.unlockedOutfitCount >= 6;
      }
      if (options.shopFilter === 'fit_new') {
        return item.scores.styleMatch >= 75;
      }
      if (options.shopFilter === 'versatile') {
        return item.product.wardrobeGain.unlockedOutfitCount >= 7;
      }
      if (options.shopFilter === 'budget') {
        return item.product.priceFen !== null && item.product.priceFen <= 30000;
      }
      return true;
    }
    if (options.subTab === 'saved') {
      const isSaved = savedSet.size > 0 ? savedSet.has(item.id) : Boolean(item.saved);
      if (!isSaved) return false;
      if (!options.savedBucket || options.savedBucket === 'all') return true;
      return item.savedBucket === options.savedBucket;
    }
    return true;
  });

  const ranked = filtered
    .map((item) => ({
      ...item,
      scores: {
        ...item.scores,
        totalScore: scoreDiscoverItem(
          {
            styleMatch: item.scores.styleMatch,
            wardrobeCompatibility: item.scores.wardrobeCompatibility,
            seasonWeather: item.scores.seasonWeather,
            behaviorHistory: item.scores.behaviorHistory,
            communityHeat: item.scores.communityHeat,
            exploration: item.scores.exploration,
          },
          options.explorationRatio,
        ),
      },
    }))
    .sort((a, b) => b.scores.totalScore - a.scores.totalScore);

  return { weights, items: ranked };
}

export function createTodayBriefing(): {
  weather: WeatherCardData;
  alternatives: MuseOutfit[];
} {
  const primary: MuseOutfit = {
    id: 'briefing-outfit-primary',
    revision: 1,
    scene: 'meeting',
    tier: 'safe',
    title: '07:00 晨间主推 · 燕麦西装 + 光面乐福鞋',
    items: [
      { slot: 'coat', source: 'owned', refId: 'oat', name: '燕麦色羊毛混纺西装', imageUrl: '/assets/garments/oat.png', locked: false, priceFen: 0, currency: 'CNY', color: '燕麦色' },
      { slot: 'top', source: 'owned', refId: 'tee', name: '柔白圆领针织衫', imageUrl: '/assets/garments/tee.png', locked: false, priceFen: 0, currency: 'CNY', color: '柔白色' },
      { slot: 'bottom', source: 'owned', refId: 'trouser', name: '垂感高腰阔腿西裤', imageUrl: '/assets/garments/trouser.png', locked: false, priceFen: 0, currency: 'CNY', color: '深炭灰' },
      { slot: 'shoes', source: 'owned', refId: 'shoe', name: '经典棕色光面乐福鞋', imageUrl: '/assets/garments/shoe.png', locked: false, priceFen: 0, currency: 'CNY', color: '暖棕色' },
      { slot: 'bag', source: 'owned', refId: 'bag', name: '半月形浓咖肩背包', imageUrl: '/assets/garments/bag.png', locked: false, priceFen: 0, currency: 'CNY', color: '浓咖色' },
    ],
    lockedSlots: [],
    ownedCount: 5,
    candidateCount: 0,
    addedBudgetFen: 0,
    knownSubtotalFen: 0,
    costComplete: true,
    currency: 'CNY',
    unlockedCombinationsCount: 1,
    unlockedEvidence: [],
    rationale: '针对 12–19°C 温差采用两层可脱卸结构；下午项目汇报选燕麦西装建立专业亲和力，同时避开麂皮德训鞋防下午小雨。',
    tradeoff: '若晚上降温明显，可在包内加带一条轻薄羊绒围巾。',
    stylingTip: '把柔白针织前摆轻塞进高腰西裤 2cm，拉高比例且不紧绷。',
    createdAt: '2026-10-20T07:00:00+08:00',
  };

  const alt1: MuseOutfit = {
    ...primary,
    id: 'briefing-outfit-alt1',
    tier: 'breakthrough',
    title: '备选方案 · 一抹樱桃红提气色',
    items: [
      primary.items[0],
      { slot: 'top', source: 'owned', refId: 'red-knit', name: '樱桃红圆领针织衫', imageUrl: '/assets/garments/red-knit.png', locked: false, priceFen: 0, currency: 'CNY', color: '樱桃红' },
      primary.items[2],
      primary.items[3],
      primary.items[4],
    ],
    rationale: '阴雨天用樱桃红内搭提亮气色，燕麦西装稳住职场分寸感，既防雨又有记忆点。',
  };

  const alt2: MuseOutfit = {
    ...primary,
    id: 'briefing-outfit-alt2',
    scene: 'daily',
    tier: 'safe',
    title: '轻通勤备选 · 燕麦西装 + 复古直筒丹宁',
    items: [
      primary.items[0],
      primary.items[1],
      { slot: 'bottom', source: 'owned', refId: 'jeans', name: '复古直筒牛仔裤', imageUrl: '/assets/garments/jeans.png', locked: false, priceFen: 0, currency: 'CNY', color: '水洗蓝' },
      primary.items[3],
      primary.items[4],
    ],
    rationale: '若下午汇报偏创意团队内部沟通，直筒丹宁更显松弛，整日步行也更轻快。',
  };

  return {
    weather: {
      city: '上海',
      dateLabel: '10月20日 · 周二',
      timeLabel: '07:00',
      tempMinC: 12,
      tempMaxC: 19,
      condition: '多云转小雨（15:00 后降水概率 65%）',
      rainProbability: 65,
      windSummary: '东南风 3 级',
      agendaSummary: '14:30 客户项目方案汇报（线下会议室）',
      materialWarnings: ['下午有小雨：今日不建议穿沙棕麂皮德训鞋，已自动切换光面皮乐福鞋'],
      recommendedOutfit: primary,
      forecastUpdatedAt: '2026-10-20T06:55:00+08:00',
    },
    alternatives: [primary, alt1, alt2],
  };
}

export function createWeeklyCalendar(): CalendarCardData {
  return {
    mode: 'weekly',
    timezone: 'Asia/Shanghai',
    rangeLabel: '本周穿搭日历 · 10/19 – 10/25',
    days: [
      {
        date: '2026-10-19',
        weekdayLabel: '周一',
        sceneLabel: '轻松日常',
        weatherSummary: '14–21°C 晴',
        outfitTitle: '燕麦西装 + 柔白针织 + 直筒丹宁',
        itemNames: ['燕麦色羊毛混纺西装', '柔白圆领针织衫', '复古直筒牛仔裤'],
        itemImages: ['/assets/garments/oat.png', '/assets/garments/tee.png', '/assets/garments/jeans.png'],
        confirmed: true,
      },
      {
        date: '2026-10-20',
        weekdayLabel: '周二 · 今天',
        sceneLabel: '下午项目汇报',
        weatherSummary: '12–19°C 午后小雨',
        outfitTitle: '燕麦西装 + 垂感阔腿西裤 + 光面乐福鞋',
        itemNames: ['燕麦色羊毛混纺西装', '柔白圆领针织衫', '垂感高腰阔腿西裤', '经典棕色光面乐福鞋'],
        itemImages: ['/assets/garments/oat.png', '/assets/garments/trouser.png', '/assets/garments/shoe.png'],
        conflictNote: '已避开麂皮德训鞋（降雨防护）',
        confirmed: false,
      },
      {
        date: '2026-10-21',
        weekdayLabel: '周三',
        sceneLabel: '见面时刻',
        weatherSummary: '13–20°C 阴转多云',
        outfitTitle: '燕麦西装 + 樱桃红针织 + 垂感西裤',
        itemNames: ['燕麦色羊毛混纺西装', '樱桃红圆领针织衫', '垂感高腰阔腿西裤'],
        itemImages: ['/assets/garments/oat.png', '/assets/garments/red-knit.png', '/assets/garments/trouser.png'],
        confirmed: false,
      },
      {
        date: '2026-10-22',
        weekdayLabel: '周四',
        sceneLabel: '轻松日常',
        weatherSummary: '15–22°C 晴',
        outfitTitle: '重磅纯白 T + 薄荷绿直筒裤（闲置激活）',
        itemNames: ['重磅纯白圆领打底 T 恤', '薄荷绿直筒长裤', '沙棕麂皮复古德训鞋'],
        itemImages: ['/images/tee-plain.jpg', '/assets/garments/mint-pants.png', '/images/sneakers.jpg'],
        confirmed: false,
      },
      {
        date: '2026-10-23',
        weekdayLabel: '周五',
        sceneLabel: '下班小聚',
        weatherSummary: '14–20°C 晴',
        outfitTitle: '樱桃红针织 + 直筒丹宁 + 浓咖半月包',
        itemNames: ['樱桃红圆领针织衫', '复古直筒牛仔裤', '经典棕色光面乐福鞋', '半月形浓咖肩背包'],
        itemImages: ['/assets/garments/red-knit.png', '/assets/garments/jeans.png', '/assets/garments/bag.png'],
        confirmed: false,
      },
      {
        date: '2026-10-24',
        weekdayLabel: '周六',
        sceneLabel: '周末漫步',
        weatherSummary: '16–23°C 晴暖',
        outfitTitle: '浅紫开衫（洗护完成）+ 白T + 丹宁',
        itemNames: ['浅紫色纽扣针织开衫', '重磅纯白圆领打底 T 恤', '复古直筒牛仔裤'],
        itemImages: ['/assets/garments/lilac-cardigan.png', '/assets/garments/jeans.png'],
        conflictNote: '浅紫开衫当前洗护中，周五前需确认干透',
        confirmed: false,
      },
      {
        date: '2026-10-25',
        weekdayLabel: '周日',
        sceneLabel: '展馆咖啡',
        weatherSummary: '15–21°C 多云',
        outfitTitle: '柔白针织 + 垂感阔腿西裤 + 德训鞋',
        itemNames: ['柔白圆领针织衫', '垂感高腰阔腿西裤', '沙棕麂皮复古德训鞋'],
        itemImages: ['/assets/garments/tee.png', '/assets/garments/trouser.png', '/images/sneakers.jpg'],
        confirmed: false,
      },
    ],
  };
}

export function createTokyoTravelCapsule(): CalendarCardData {
  return {
    mode: 'travel_packing',
    timezone: 'Asia/Tokyo',
    rangeLabel: '东京 5 天 · 仅带 7 件核心胶囊行李',
    days: [
      { date: 'Day 1', weekdayLabel: '第1天', sceneLabel: '抵达成田 + 涩谷步行', weatherSummary: '13–18°C 多云', outfitTitle: '燕麦西装 + 纯白T + 直筒丹宁 + 德训鞋', itemNames: ['燕麦色羊毛混纺西装', '重磅纯白圆领打底 T 恤', '复古直筒牛仔裤', '沙棕麂皮复古德训鞋'], confirmed: true },
      { date: 'Day 2', weekdayLabel: '第2天', sceneLabel: '代官山书店 & 展馆', weatherSummary: '11–17°C 晴', outfitTitle: '燕麦西装 + 柔白针织 + 垂感西裤 + 乐福鞋', itemNames: ['燕麦色羊毛混纺西装', '柔白圆领针织衫', '垂感高腰阔腿西裤', '经典棕色光面乐福鞋'], confirmed: true },
      { date: 'Day 3', weekdayLabel: '第3天', sceneLabel: '清澄白河咖啡 + 表参道晚餐', weatherSummary: '12–19°C 晴', outfitTitle: '樱桃红针织 + 垂感西裤 + 乐福鞋 + 半月包', itemNames: ['樱桃红圆领针织衫', '垂感高腰阔腿西裤', '经典棕色光面乐福鞋', '半月形浓咖肩背包'], confirmed: false },
      { date: 'Day 4', weekdayLabel: '第4天', sceneLabel: '镰仓海边短途', weatherSummary: '10–16°C 有风', outfitTitle: '燕麦西装 + 樱桃红针织叠穿 + 丹宁 + 德训鞋', itemNames: ['燕麦色羊毛混纺西装', '樱桃红圆领针织衫', '复古直筒牛仔裤', '沙棕麂皮复古德训鞋'], confirmed: false },
      { date: 'Day 5', weekdayLabel: '第5天', sceneLabel: '银座伴手礼 + 返程', weatherSummary: '12–18°C 小雨', outfitTitle: '柔白针织 + 垂感西裤 + 光面乐福鞋（防雨）', itemNames: ['柔白圆领针织衫', '垂感高腰阔腿西裤', '经典棕色光面乐福鞋'], conflictNote: '返程防雨优先光面乐福鞋', confirmed: false },
    ],
    packingCapsule: {
      destination: '东京',
      daysCount: 5,
      totalGarmentCount: 7,
      checklist: [
        { garmentId: 'oat', name: '燕麦色羊毛混纺西装', category: 'coat', reuseCount: 3, packed: true },
        { garmentId: 'tee', name: '柔白圆领针织衫', category: 'top', reuseCount: 2, packed: true },
        { garmentId: 'red-knit', name: '樱桃红圆领针织衫', category: 'top', reuseCount: 2, packed: false },
        { garmentId: 'cotton-tee', name: '重磅纯白圆领打底 T 恤', category: 'top', reuseCount: 2, packed: true },
        { garmentId: 'trouser', name: '垂感高腰阔腿西裤', category: 'bottom', reuseCount: 3, packed: true },
        { garmentId: 'jeans', name: '复古直筒牛仔裤', category: 'bottom', reuseCount: 2, packed: false },
        { garmentId: 'shoe', name: '经典棕色光面乐福鞋', category: 'shoes', reuseCount: 3, packed: false },
      ],
    },
  };
}

export function computeWardrobeDiagnosis(garments: MuseGarment[]): WardrobeDiagnosisData {
  const activeCount = garments.filter((g) => g.lifecycleState === 'active').length;
  const careCount = garments.filter((g) => g.lifecycleState === 'care').length;
  const idleCount = garments.filter((g) => g.lifecycleState === 'idle').length;

  const counts: Record<GarmentCategory, number> = {
    coat: 0,
    top: 0,
    bottom: 0,
    shoes: 0,
    bag: 0,
  };
  for (const g of garments) counts[g.category] += 1;

  const categoryBalance = (Object.keys(counts) as GarmentCategory[]).map((category) => {
    const count = counts[category];
    const status: 'balanced' | 'surplus' | 'gap' =
      category === 'top' && count <= 3
        ? 'gap'
        : category === 'coat' && count <= 2
          ? 'gap'
          : count >= 4
            ? 'surplus'
            : 'balanced';
    return {
      category,
      label: CATEGORY_LABELS[category],
      count,
      status,
    };
  });

  const coats = garments.filter((g) => g.category === 'coat');
  const bottoms = garments.filter((g) => g.category === 'bottom');
  const tops = garments.filter((g) => g.category === 'top');
  const currentCombinations = Math.max(
    6,
    coats.filter((g) => g.lifecycleState === 'active').length *
      tops.filter((g) => g.lifecycleState === 'active').length *
      bottoms.filter((g) => g.lifecycleState === 'active').length +
      tops.filter((g) => g.lifecycleState === 'active').length *
        bottoms.filter((g) => g.lifecycleState === 'active').length,
  );

  const duplicateWarnings: WardrobeDiagnosisData['duplicateWarnings'] = [
    {
      label: '浅白圆领上装偏重复（2 件）',
      garmentIds: ['tee', 'cotton-tee'],
      advice: '已有柔白针织与纯白 T，不建议再购同色无领基础款，优先补有领条纹衬衫。',
    },
  ];

  const hardToStyleItems = garments
    .filter((g) => g.lifecycleState === 'idle' || g.wearCount <= 1)
    .slice(0, 3)
    .map((g) => ({
      garmentId: g.id,
      name: g.name,
      reason:
        g.id === 'mint-pants'
          ? '冷调高明度偏难配深冬外套；用「纯白打底 + 燕麦或深棕短外套」即可快速激活。'
          : '近期未穿或尚未进入高频组合，建议纳入本周试穿计划。',
    }));

  return {
    totalGarments: garments.length,
    activeCount,
    careCount,
    idleCount,
    categoryBalance,
    duplicateWarnings,
    hardToStyleItems,
    missingBasics: ['有领条纹/蓝白牛津衬衫（提升三层叠穿精致度）', '深色防雨短靴（补足阴雨通勤鞋履）', '短款结构感深色外套（强化上短下长公式）'],
    budgetUpgradePlan: {
      budgetCapFen: 30000,
      currentCombinations,
      projectedCombinations: currentCombinations + 15,
      priorityBuys: [
        {
          title: '蓝白细条纹牛津纺宽松衬衫',
          category: 'top',
          estimatedPriceFen: 16900,
          unlockedOutfits: 9,
          rationale: '单件即可衔接 2 件外套、3 条裤装，直接填补“无领内搭过多”的层次缺口。',
          productId: 'prod-striped-shirt',
        },
        {
          title: '奶油白细羊绒流苏针织披肩',
          category: 'bag',
          estimatedPriceFen: 12900,
          unlockedOutfits: 6,
          rationale: '两件合计 ¥298（≤¥300 预算），解决早晚温差并点亮深炭灰/燕麦色全身造型。',
          productId: 'prod-cream-shawl',
        },
      ],
    },
  };
}

export function createInitialStyleProfile(): StyleProfile {
  const seasonalReport: SeasonalStyleReport = {
    id: 'report-2026-autumn',
    seasonLabel: '2026 秋季穿搭报告',
    summary: '你在本季稳步收敛到「极简通勤 × 柔和松弛」路线，衣橱利用率达到 78%，高腰垂感裤装是全季最稳的风格支点。',
    outfitsWornCount: 34,
    wardrobeUtilizationRate: 0.78,
    topGarments: [
      { garmentId: 'bag', name: '半月形浓咖肩背包', wearCount: 27, imageUrl: '/assets/garments/bag.png' },
      { garmentId: 'tee', name: '柔白圆领针织衫', wearCount: 24, imageUrl: '/assets/garments/tee.png' },
      { garmentId: 'trouser', name: '垂感高腰阔腿西裤', wearCount: 21, imageUrl: '/assets/garments/trouser.png' },
      { garmentId: 'shoe', name: '经典棕色光面乐福鞋', wearCount: 19, imageUrl: '/assets/garments/shoe.png' },
      { garmentId: 'jeans', name: '复古直筒牛仔裤', wearCount: 18, imageUrl: '/assets/garments/jeans.png' },
    ],
    unwornPurchases: [
      { garmentId: 'mint-pants', name: '薄荷绿直筒长裤', daysSinceAdded: 51 },
      { garmentId: 'winter-scarf-owned', name: '浅灰羊绒混纺围巾（待入冬）', daysSinceAdded: 29 },
    ],
    highestValueGarment: {
      garmentId: 'trouser',
      name: '垂感高腰阔腿西裤',
      combinationsCount: 14,
      note: '单次穿着成本已降至 ¥25.2，横跨汇报、日常、周末 3 大场景。',
    },
    bestExperiment: '用樱桃红圆领针织替代白内搭穿在燕麦西装里，收到了 2 次正向舒适度反馈。',
    nextSeasonKeepIds: ['oat', 'trouser', 'tee', 'shoe', 'bag'],
    nextSeasonGaps: ['防雨黑色切尔西短靴', '深棕色短款植鞣感皮夹克（预算 ≤¥500）', '细条纹叠穿衬衫'],
    coverageNote: '统计基于已记录的 34 次实穿与 12 件衣橱单品，未录入线下穿着不计入。',
    generatedAt: '2026-10-19T21:00:00+08:00',
  };

  const growthPlan: StyleGrowthPlan = {
    id: 'growth-plan-2026q4',
    title: '3 个月个人风格成长计划',
    fromStyle: '安全中性基础款',
    targetStyle: '有层次与松弛辨识度的都市极简',
    durationMonths: 3,
    currentPhaseIndex: 1,
    milestones: [
      {
        id: 'ms-1',
        phaseLabel: '第 1–2 周 · 廓形定调',
        goal: '固定「短/中长挺括外套 + 宽松垂坠裤装」的高复用比例公式',
        focusElement: '上下松紧比例',
        completed: true,
        evidenceNote: '已连续 4 次采纳燕麦西装 + 垂感阔腿西裤组合',
      },
      {
        id: 'ms-2',
        phaseLabel: '第 3–4 周 · 材质与小面积亮色',
        goal: '每周尝试 1 次「中性基底 + 1 个暖调/樱桃红重点色」或条纹领口叠穿',
        focusElement: '焦点色与领口层次',
        completed: false,
        evidenceNote: '本周已完成樱桃红内搭 1/2 次',
      },
      {
        id: 'ms-3',
        phaseLabel: '第 2 个月 · 补齐关键缺口',
        goal: '用 ≤¥500 预算引入深棕皮夹克或防雨短靴，将可穿组合提升至 24+ 套',
        focusElement: '高衣橱增益补缺',
        completed: false,
      },
      {
        id: 'ms-4',
        phaseLabel: '第 3 个月 · 跨风格微实验',
        goal: '用已有垂感西裤融合 1 次山系轻机能或克制新中式留白，沉淀专属 Style DNA',
        focusElement: '个人风格签名感',
        completed: false,
      },
    ],
    createdAt: '2026-10-01T00:00:00Z',
    updatedAt: '2026-10-19T21:00:00Z',
  };

  const memories: MemoryEntry[] = [
    {
      id: 'mem-exp-1',
      layer: 'base_profile',
      kind: 'explicit',
      scope: 'persistent',
      status: 'active',
      statement: '常驻上海，工作日以写字楼通勤与客户提案为主，周末偏爱逛展、咖啡馆与城市漫步。',
      evidenceRefs: ['user_onboarding'],
      evidenceSummary: '日常场景',
      confidence: 1,
      observedAt: '2026-09-12T08:00:00Z',
    },
    {
      id: 'mem-exp-2',
      layer: 'base_profile',
      kind: 'explicit',
      scope: 'persistent',
      status: 'active',
      statement: '客户汇报偏好「精纺西装 + 垂感长裤」保持利落专业，日常上班习惯用软糯针织柔化正式感。',
      evidenceRefs: ['scene_commute'],
      evidenceSummary: '日常场景',
      confidence: 1,
      observedAt: '2026-09-18T09:20:00Z',
    },
    {
      id: 'mem-exp-3',
      layer: 'base_profile',
      kind: 'explicit',
      scope: 'persistent',
      status: 'active',
      statement: '跨天出差与换季优先「一衣多穿」胶囊搭配，希望核心外套能无缝衔接 3 套以上场合造型。',
      evidenceRefs: ['capsule_pref'],
      evidenceSummary: '日常场景',
      confidence: 1,
      observedAt: '2026-09-25T11:00:00Z',
    },
    {
      id: 'mem-exp-4',
      layer: 'explicit_preference',
      kind: 'explicit',
      scope: 'persistent',
      status: 'active',
      statement: '偏爱燕麦米、暖灰褐、象牙白与焦糖棕等低饱和中性色，偶尔用小面积樱桃红或浅紫提气色。',
      evidenceRefs: ['palette_pref'],
      evidenceSummary: '色彩材质',
      confidence: 1,
      observedAt: '2026-09-20T10:15:00Z',
    },
    {
      id: 'mem-exp-5',
      layer: 'explicit_preference',
      kind: 'explicit',
      scope: 'persistent',
      status: 'active',
      statement: '排斥大面积荧光色与浮夸亮片，更偏爱耐看克制的同色系深浅叠穿。',
      evidenceRefs: ['color_boundary'],
      evidenceSummary: '色彩材质',
      confidence: 1,
      observedAt: '2026-09-22T14:30:00Z',
    },
    {
      id: 'mem-exp-6',
      layer: 'explicit_preference',
      kind: 'explicit',
      scope: 'persistent',
      status: 'active',
      statement: '注重亲肤与垂坠质感，优先精纺羊毛、美利奴羊绒、高支纯棉与植鞣牛皮，避开易起静电化纤。',
      evidenceRefs: ['material_pref'],
      evidenceSummary: '色彩材质',
      confidence: 1,
      observedAt: '2026-09-28T16:10:00Z',
    },
    {
      id: 'mem-exp-7',
      layer: 'explicit_preference',
      kind: 'explicit',
      scope: 'persistent',
      status: 'active',
      statement: '核心版型偏好「微廓形垫肩外套 + 高腰垂感长裤」，兼顾显高比例与松弛活动余量。',
      evidenceRefs: ['silhouette_pref'],
      evidenceSummary: '版型风格',
      confidence: 1,
      observedAt: '2026-10-03T10:00:00Z',
    },
    {
      id: 'mem-exp-8',
      layer: 'explicit_preference',
      kind: 'explicit',
      scope: 'persistent',
      status: 'active',
      statement: '不喜欢紧绷包身、超短露腰或过于拖沓的版型，领口偏好干净圆领与修饰颈线的 V 领。',
      evidenceRefs: ['fit_boundary'],
      evidenceSummary: '版型风格',
      confidence: 1,
      observedAt: '2026-10-06T12:40:00Z',
    },
    {
      id: 'mem-exp-9',
      layer: 'behavioral_memory',
      kind: 'explicit',
      scope: 'persistent',
      status: 'active',
      statement: '添置新单品时看重衣橱复用率，至少能与现有 3 件以上衣物自然组合才会考虑入手。',
      evidenceRefs: ['wardrobe_gain_habit'],
      evidenceSummary: '选品习惯',
      confidence: 1,
      observedAt: '2026-10-10T18:00:00Z',
    },
    {
      id: 'mem-exp-10',
      layer: 'wear_feedback',
      kind: 'explicit',
      scope: 'persistent',
      status: 'active',
      statement: '降雨概率 ≥50% 时自动避开麂皮鞋与浅色拖地裤，优先炭黑粗跟短靴与防泼水植鞣皮包。',
      evidenceRefs: ['wear_fb_1015'],
      evidenceSummary: '实穿经验',
      confidence: 1,
      observedAt: '2026-10-15T19:30:00Z',
    },
    {
      id: 'mem-exp-11',
      layer: 'wear_feedback',
      kind: 'explicit',
      scope: 'persistent',
      status: 'active',
      statement: '日常步行较多，鞋履优先鞋头秀气不挤脚、3–4cm 稳妥低跟，光面乐福鞋与方头短靴最常穿。',
      evidenceRefs: ['shoe_comfort'],
      evidenceSummary: '实穿经验',
      confidence: 1,
      observedAt: '2026-10-16T20:15:00Z',
    },
    {
      id: 'mem-exp-12',
      layer: 'wear_feedback',
      kind: 'explicit',
      scope: 'persistent',
      status: 'active',
      statement: '外套肩宽偏好微落肩 1–2cm 便于叠穿针织内搭，常规上装 M 码与高腰直筒裤版型最合身。',
      evidenceRefs: ['fit_size_anchor'],
      evidenceSummary: '合身经验',
      confidence: 1,
      observedAt: '2026-10-17T09:45:00Z',
    },
    {
      id: 'mem-inf-1',
      layer: 'behavioral_memory',
      kind: 'inferred',
      scope: 'seasonal',
      status: 'pending_confirmation',
      statement: '近期在社区连续收藏多套深棕/焦糖色短外套，似乎正想从浅米燕麦过渡到更有秋冬层次的深暖棕调。',
      evidenceRefs: ['fav_note_01', 'click_prod_leather'],
      evidenceSummary: '来自近期收藏趋势',
      confidence: 0.84,
      observedAt: '2026-10-18T21:10:00Z',
    },
    {
      id: 'mem-inf-2',
      layer: 'inferred_cognition',
      kind: 'inferred',
      scope: 'seasonal',
      status: 'pending_confirmation',
      statement: '虽然欣赏山系机能外套的视觉氛围，但实际穿着更偏向「垂感西裤 + 利落短外套」的城市克制混搭。',
      evidenceRefs: ['adopt_trouser_mix'],
      evidenceSummary: '来自近期搭配偏好',
      confidence: 0.78,
      observedAt: '2026-10-19T14:20:00Z',
    },
  ];

  return {
    ownerId: 'demo-user',
    revision: 5,
    baseProfile: {
      city: '上海',
      primaryScenes: ['轻松日常', '客户汇报', '周末漫步'],
      commuteStyle: '极简松弛通勤',
      budgetBandFen: { minFen: 15000, maxFen: 50000 },
    },
    memories,
    styleDna: [
      { id: 'minimal_commute', label: '极简通勤', score: 82 },
      { id: 'japanese_casual', label: '日系休闲', score: 71 },
      { id: 'urban_tech', label: '都市机能', score: 68 },
      { id: 'vintage', label: '美式复古', score: 45 },
      { id: 'mountain', label: '山系户外', score: 36 },
    ],
    representativePalette: [
      { name: '燕麦米', hex: '#dfd7c8' },
      { name: '深炭灰', hex: '#383a3f' },
      { name: '浓咖棕', hex: '#5c4134' },
      { name: '柔雾白', hex: '#f4f2ee' },
      { name: '酒红点缀', hex: '#7b283c' },
    ],
    signatureGarments: ['燕麦色羊毛混纺西装', '垂感高腰阔腿西裤', '半月形浓咖肩背包'],
    commonFormulas: ['短/中长挺括外套 + 宽松垂坠裤装', '中性底色 + 1 处小面积樱桃红/条纹提亮'],
    seasonalReport,
    growthPlan,
    lastDreamAt: '2026-10-14T22:30:00+08:00',
    updatedAt: '2026-10-20T07:00:00+08:00',
  };
}

export function createStyleQuizCards(): StyleQuizCard[] {
  return [
    {
      id: 'quiz-1',
      styleTag: '极简通勤',
      title: '松弛廓形西装 + 垂感长裤',
      subtitle: '低饱和燕麦与深灰，利落但不紧绷',
      imageUrl: '/images/editorial.jpg',
      palette: ['#dfd7c8', '#383a3f', '#f4f2ee'],
      silhouette: 'H 型微松直线',
    },
    {
      id: 'quiz-2',
      styleTag: '美式复古',
      title: '深棕短皮衣 + 丹宁暖棕层次',
      subtitle: '上短下长，带有一点旧日胶片故事感',
      imageUrl: '/images/city.jpg',
      palette: ['#5c4134', '#456584', '#c9bea8'],
      silhouette: '上短下直',
    },
    {
      id: 'quiz-3',
      styleTag: '山系户外',
      title: '鼠尾草冲锋衣 × 城市阔腿裤',
      subtitle: '机能面料混搭日常基础款，雨天也能自由出行',
      imageUrl: '/images/denim.jpg',
      palette: ['#62674e', '#d6c4a6', '#292b2c'],
      silhouette: '立体宽肩层次',
    },
    {
      id: 'quiz-4',
      styleTag: '新中式',
      title: '奶油织物披肩 + 同色留白叠穿',
      subtitle: '靠材质肌理替代复杂装饰，安静克制',
      imageUrl: '/images/details.jpg',
      palette: ['#efe7db', '#c5b8a5', '#7b283c'],
      silhouette: '柔和垂坠',
    },
    {
      id: 'quiz-5',
      styleTag: '日系休闲',
      title: '重磅针织 + 细条纹衬衫领口叠穿',
      subtitle: '舒适第一，日常逛展与通勤无缝切换',
      imageUrl: '/images/knit.jpg',
      palette: ['#aec2d2', '#f1f1ec', '#586574'],
      silhouette: '落肩微松',
    },
  ];
}

export function applyStyleQuizResults(
  profile: StyleProfile,
  answers: Array<{ cardId: string; styleTag: string; reaction: StyleQuizReaction }>,
): StyleProfile {
  const deltaByTag: Record<string, number> = {};
  const wantToTryTags: string[] = [];
  const avoidTags: string[] = [];

  for (const ans of answers) {
    if (ans.reaction === 'like') deltaByTag[ans.styleTag] = (deltaByTag[ans.styleTag] || 0) + 7;
    if (ans.reaction === 'want_to_try') {
      deltaByTag[ans.styleTag] = (deltaByTag[ans.styleTag] || 0) + 5;
      wantToTryTags.push(ans.styleTag);
    }
    if (ans.reaction === 'own_similar') deltaByTag[ans.styleTag] = (deltaByTag[ans.styleTag] || 0) + 3;
    if (ans.reaction === 'pretty_not_me') deltaByTag[ans.styleTag] = (deltaByTag[ans.styleTag] || 0) - 2;
    if (ans.reaction === 'dislike') {
      deltaByTag[ans.styleTag] = (deltaByTag[ans.styleTag] || 0) - 8;
      avoidTags.push(ans.styleTag);
    }
  }

  const nextDna = profile.styleDna.map((axis) => {
    const delta = deltaByTag[axis.label] || 0;
    return { ...axis, score: Math.max(10, Math.min(98, axis.score + delta)) };
  });

  const summaryParts: string[] = [];
  if (wantToTryTags.length) summaryParts.push(`想尝试方向：${[...new Set(wantToTryTags)].join('、')}`);
  if (avoidTags.length) summaryParts.push(`明确回避：${[...new Set(avoidTags)].join('、')}`);

  const quizMemory: MemoryEntry = {
    id: `mem-quiz-${Date.now()}`,
    layer: 'explicit_preference',
    kind: 'explicit',
    scope: 'persistent',
    status: 'active',
    statement: `风格人格测试更新：${summaryParts.length ? summaryParts.join('；') : '维持当前极简通勤与松弛质感审美基线'}。`,
    evidenceRefs: answers.map((a) => `${a.cardId}:${a.reaction}`),
    evidenceSummary: `来自 ${answers.length} 张风格人格测试卡`,
    confidence: 1,
    observedAt: new Date().toISOString(),
  };

  return {
    ...profile,
    revision: profile.revision + 1,
    styleDna: nextDna,
    memories: [quizMemory, ...profile.memories.filter((m) => !m.id.startsWith('mem-quiz-'))],
    updatedAt: new Date().toISOString(),
  };
}

export function createInitialFitProfile(): FitProfile {
  return {
    ownerId: 'demo-user',
    revision: 3,
    bodyMeasurements: {
      heightCm: 168,
      weightKg: 54,
      shoulderCm: 40,
      chestCm: 86,
      waistCm: 67,
      hipCm: 93,
      inseamCm: 75,
      armLengthCm: 56,
      updatedAt: '2026-10-12T08:00:00Z',
    },
    fitPreference: 'relaxed',
    referenceGarments: [
      {
        id: 'ref-oat-blazer',
        garmentId: 'oat',
        name: 'COS 燕麦色羊毛混纺西装',
        category: 'coat',
        brand: 'COS',
        styleCode: 'COS-BLZ-041',
        labelSize: 'M',
        measurementsCm: { chest: 112, length: 70, shoulder: 44, sleeve: 60 },
        wearImpression: '最合身的外套版型：内搭薄针织活动轻松，肩线利落不垮。',
        washNotes: '干洗两次无明显缩水',
        measuredAt: '2026-10-05',
      },
      {
        id: 'ref-uniqlo-knit',
        garmentId: 'tee',
        name: 'Uniqlo U 柔白圆领针织衫',
        category: 'top',
        brand: 'Uniqlo U',
        styleCode: 'UQ-KNIT-209',
        labelSize: 'L',
        measurementsCm: { chest: 108, length: 65, shoulder: 45, sleeve: 59 },
        wearImpression: '微落肩宽松，贴身舒适，胸围余量很舒服。',
        washNotes: '冷水手洗，衣长缩约 0.5cm',
        measuredAt: '2026-10-08',
      },
      {
        id: 'ref-theory-trouser',
        garmentId: 'trouser',
        name: 'Theory 垂感高腰阔腿西裤',
        category: 'bottom',
        brand: 'Theory',
        styleCode: 'TH-TRS-118',
        labelSize: 'M',
        measurementsCm: { waist: 74, hip: 102, length: 101, inseam: 72 },
        wearImpression: '高腰刚好贴合，坐下不勒腰，配乐福鞋裤长理想。',
        measuredAt: '2026-10-10',
      },
    ],
    fitFeedback: [
      {
        id: 'fb-init-1',
        garmentOrProductId: 'oat',
        itemName: 'COS 燕麦色羊毛混纺西装',
        sizeLabel: 'M',
        tags: ['just_right'],
        notes: '肩宽 44cm、胸围 112cm 作为外套标准很稳。',
        recordedAt: '2026-10-12T10:00:00Z',
      },
    ],
    updatedAt: '2026-10-12T10:00:00Z',
  };
}

export function getDefaultSizeChartForProduct(product: MuseProduct): ProductSizeChart | null {
  // Bundled charts describe demonstration products only.
  const demoIds = ['prod-brown-leather', 'prod-navy-blazer', 'prod-striped-shirt', 'prod-gorpcore-shell'];
  if (!demoIds.includes(product.id)) return null;
  const category = product.category || 'coat';
  if (category === 'shoes' || category === 'bag') return null;
  if (category === 'bottom') {
    return {
      productId: product.id,
      chartRev: 1,
      unit: 'cm',
      measurementMethod: 'garment_circumference',
      source: 'merchant_detail',
      rows: [
        { sizeLabel: 'S', waistCm: 70, hipCm: 98, lengthCm: 99, inseamCm: 70 },
        { sizeLabel: 'M', waistCm: 74, hipCm: 102, lengthCm: 101, inseamCm: 72 },
        { sizeLabel: 'L', waistCm: 78, hipCm: 106, lengthCm: 103, inseamCm: 73 },
      ],
      parsedAt: '2026-10-20T06:40:00Z',
    };
  }
  if (category === 'top') {
    return {
      productId: product.id,
      chartRev: 1,
      unit: 'cm',
      measurementMethod: 'garment_circumference',
      source: 'merchant_detail',
      rows: [
        { sizeLabel: 'M', chestCm: 106, lengthCm: 64, shoulderCm: 44, sleeveCm: 58 },
        { sizeLabel: 'L', chestCm: 110, lengthCm: 66, shoulderCm: 45, sleeveCm: 59 },
        { sizeLabel: 'XL', chestCm: 114, lengthCm: 68, shoulderCm: 46, sleeveCm: 60 },
      ],
      parsedAt: '2026-10-20T06:40:00Z',
    };
  }
  return {
    productId: product.id,
    chartRev: 1,
    unit: 'cm',
    measurementMethod: 'garment_circumference',
    source: 'merchant_detail',
    rows: [
      { sizeLabel: 'M', chestCm: 110, lengthCm: 68, shoulderCm: 43, sleeveCm: 59 },
      { sizeLabel: 'L', chestCm: 114, lengthCm: 71, shoulderCm: 44, sleeveCm: 60 },
      { sizeLabel: 'XL', chestCm: 118, lengthCm: 73, shoulderCm: 46, sleeveCm: 61 },
    ],
    parsedAt: '2026-10-20T06:40:00Z',
  };
}

// Compare merchant advice only when centimeter-based fitting has no usable baseline.
function recommendByBodyGuidance(rows: ProductSizeRow[], body: FitProfile['bodyMeasurements']) {
  const candidates = rows.flatMap((row) => {
    const distances = (['heightCm', 'weightKg'] as const).flatMap(key => {
      const range = row.suggestedBody?.[key];
      const value = body[key];
      if (!range || !value || range.length !== 2 || !range.every(Number.isFinite) || range[0] > range[1]) return [];
      const [min, max] = range;
      return [Math.max(min - value, value - max, 0) / Math.max(max - min, 1)];
    });
    if (!distances.length || distances.every(distance => distance > 0)) return [];
    return [{ row, coverage: distances.length, distance: distances.reduce((sum, value) => sum + value, 0) }];
  });
  candidates.sort((a, b) => b.coverage - a.coverage || a.distance - b.distance);
  if (candidates.length > 1 && candidates[0].coverage === candidates[1].coverage && candidates[0].distance === candidates[1].distance) return undefined;
  return candidates[0]?.row;
}

function sizeDomainProfile(fitProfile: FitProfile, references = fitProfile.referenceGarments.map(reviewedReference)) {
  return {
    revision: fitProfile.revision,
    body_measurements: bodyMeasurementsPayload(fitProfile.bodyMeasurements),
    fit_preference: fitProfile.fitPreference,
    reference_garments: references.map(ref => ({
      id: ref.id, garment_id: ref.garmentId, name: ref.name, category: ref.category,
      label_size: ref.labelSize, measurements: ref.measurementsCm, wash_notes: ref.washNotes, measurement_review: ref.measurementReview ? { sourceUrl: ref.measurementReview.sourceUrl, sourceKind: ref.measurementReview.sourceKind } : undefined,
    })),
    fit_feedback: fitProfile.fitFeedback.map(entry => ({
      id: entry.id, garment_or_product_id: entry.garmentOrProductId, item_name: entry.itemName, size_label: entry.sizeLabel,
      tags: entry.tags, recorded_at: entry.recordedAt, status: entry.status, category: entry.category,
      fit_preference: entry.fitPreference, purchased_measurements_cm: entry.purchasedMeasurementsCm,
      base_target_cm: entry.baseTargetCm, shoe_length_basis: entry.shoeLengthBasis, updated_at: entry.updatedAt,
    })),
  };
}

export function completeLocalFeedbackTargets(profile: FitProfile): FitProfile {
  const completedProfile = syncFeedbackReferences(completeFeedbackTargets(sizeDomainProfile(profile)));
  const completed = completedProfile.fit_feedback;
  const derived = completedProfile.reference_garments.filter(isFeedbackReference).map(ref => ({
    id: ref.id, name: ref.name, category: ref.category, labelSize: ref.label_size, measurementsCm: ref.measurements_cm,
    wearImpression: ref.wear_impression, measuredAt: ref.measured_at, measurementReview: ref.measurement_review,
  }));
  return { ...profile, referenceGarments: [...profile.referenceGarments.filter(ref => !isFeedbackReference(ref)), ...derived],
    fitFeedback: profile.fitFeedback.map(entry => {
    const target = completed.find(item => item.id === entry.id);
    return target ? { ...entry, baseTargetCm: target.base_target_cm, updatedAt: target.updated_at } : entry;
  }) };
}

export function completeFeedbackFromChart(entry: FitFeedbackEntry, recommendation: SizeRecommendation): FitFeedbackInput | undefined {
  if (entry.status === 'revoked' || !sameSizeProduct(entry.garmentOrProductId, recommendation.productId) ||
    recommendation.pendingReview?.length || !recommendation.merchantChart) return;
  const row = recommendation.sizeMatrix.find(item => item.sizeLabel.toUpperCase() === entry.sizeLabel?.toUpperCase());
  if (!row) return;
  const chart = recommendation.merchantChart;
  const guidance = normalizeMerchantChart(chart, entry.category).footGuidance;
  const shoeLengthBasis = guidance ? 'recommended_foot' : 'inner_length';
  if (entry.category === 'shoes' && entry.shoeLengthBasis && entry.shoeLengthBasis !== shoeLengthBasis) return;
  const purchased = { ...entry.purchasedMeasurementsCm };
  for (const key of ['chestCm', 'waistCm', 'hipCm', 'shoulderCm', 'lengthCm', 'sleeveCm', 'footLengthCm'] as const) {
    if (purchased[key] == null && row[key] != null) purchased[key] = row[key]!;
  }
  if (Object.keys(purchased).length === Object.keys(entry.purchasedMeasurementsCm ?? {}).length) return;
  return { ...entry, feedbackId: entry.id, completeMissing: true, purchasedMeasurementsCm: purchased,
    chartRevision: chart.productId + ':' + chart.chartRev + ':' + (chart.parsedAt ?? ''), shoeLengthBasis };
}

export function computeSizeRecommendation(
  fitProfile: FitProfile,
  product: MuseProduct,
  customChart?: ProductSizeChart | null,
): SizeRecommendation {
  const merchantChart = customChart === undefined ? getDefaultSizeChartForProduct(product) : customChart;
  const category = product.category ?? (merchantChart?.rows.some((row) => row.footLengthCm != null) ? 'shoes' : 'coat');
  const normalized = merchantChart ? normalizeMerchantChart(merchantChart, category) : null;
  const sizeMatrix = normalized?.rows ?? [];
  const context = {
    productId: product.id, productTitle: product.title, skuLabel: product.skuSummary?.colorLabel ?? null,
    sizeMatrix, sourceChartUrl: merchantChart?.sourceImageUrl ?? product.url,
    merchantChart: merchantChart ?? undefined, pendingReview: normalized?.pending ?? [],
  };
  const unavailable: SizeRecommendation = {
    ...context, recommendedSize: null, adjacentSizes: [], referenceGarmentName: null, deltas: [],
    expectedFitFeel: '待补充尺寸', confidence: 'insufficient_data', confidenceLabel: '数据不足',
    missingFields: [], caveat: '',
  };
  if (!sizeMatrix.length) return {
    ...unavailable, expectedFitFeel: '待补充商家尺码表',
    missingFields: [category === 'shoes' ? '商家鞋码与鞋内长' : '商家成衣尺寸表'],
    caveat: category === 'shoes' ? '请补充商家鞋码与鞋内长进行比对。' : '当前商品缺少成衣尺寸表，请补充商家尺码数据。',
  };
  if (category === 'bag') return { ...unavailable, caveat: '配饰可按商家规格查看尺寸。' };

  const fields = {
    chest: 'chestCm', waist: 'waistCm', hip: 'hipCm', length: 'lengthCm',
    shoulder: 'shoulderCm', sleeve: 'sleeveCm', foot_length: 'footLengthCm',
  } as const;
  const labels: Record<SizeDimensionDelta['key'], string> = {
    chest: '胸围', waist: '腰围', hip: '臀围', length: category === 'bottom' ? '裤长' : '衣长',
    shoulder: '肩宽', sleeve: '袖长', inseam: '内长', foot_length: normalized?.footGuidance ? '商家建议脚长' : '鞋内长',
  };
  const references = category === 'shoes' ? [] : completeLocalFeedbackTargets(fitProfile).referenceGarments
    .map(reviewedReference).filter((ref) => ref.category === category)
    .sort((a,b) => (b.measuredAt ?? '').localeCompare(a.measuredAt ?? ''));
  const result = recommendSize({
    category, shoeLengthBasis: normalized?.footGuidance ? 'recommended_foot' : 'inner_length',
    fitProfile: sizeDomainProfile(fitProfile, references),
    sizeChart: {
      rows: sizeMatrix.map((row) => ({
        size: row.sizeLabel,
        measurements: Object.fromEntries(Object.entries(fields)
          .filter(([dimension, key]) => row[key] != null && ((category === 'shoes') === (dimension === 'foot_length')))
          .map(([dimension, key]) => [dimension, row[key] as number])),
      })),
    },
  });
  const reference = result.reference_garment ? references.find((ref) => ref.id === result.reference_garment?.id) : undefined;
  const comparison = result.comparisons.find((row) => row.size === result.recommended_size);
  const deltas: SizeDimensionDelta[] = (comparison?.deltas ?? []).map((delta) => ({
    key: delta.key, labelZh: labels[delta.key], referenceCm: delta.reference_cm, candidateCm: delta.candidate_cm,
    deltaCm: delta.delta_cm, deltaText: delta.label,
  }));
  const reviewLimits: Record<SizeDimensionDelta['key'], number> = {
    chest: 16, waist: 12, shoulder: 6, length: 12, sleeve: 10, hip: 16, inseam: 10, foot_length: 3,
  };
  const conflicts = reference ? deltas.filter((delta) => delta.deltaCm != null && Math.abs(delta.deltaCm) > reviewLimits[delta.key]) : [];
  const guidanceMatch = category !== 'shoes' &&
    (result.basis === 'reference_garment' || (!result.recommended_size &&
      (result.missing_primary_dimensions?.length || !Object.keys(result.base_target_cm ?? {}).length)))
    ? recommendByBodyGuidance(sizeMatrix, fitProfile.bodyMeasurements) : undefined;
  const recommendedSize = guidanceMatch?.sizeLabel ?? result.recommended_size ?? null;
  const idx = sizeMatrix.findIndex((row) => row.sizeLabel === recommendedSize);
  const known = deltas.filter((delta) => delta.deltaCm != null).length;
  const confidence = !recommendedSize ? 'insufficient_data'
    : conflicts.length || guidanceMatch || result.confidence === 'low' ? 'low'
    : reference && known >= 3 && reference.measurementReview?.sourceKind === 'measured' && merchantChart?.source !== 'ocr_image' ? 'high'
    : 'medium';
  const shoeMissing = [
    !sizeMatrix.some((row) => row.footLengthCm != null) ? '商家鞋内长或建议脚长' : '',
    !fitProfile.bodyMeasurements.footLengthCm ? '脚长' : '',
  ].filter(Boolean);
  const missingFields = conflicts.length ? conflicts.map((delta) => delta.labelZh + '量法或数值')
    : category === 'shoes' ? shoeMissing
    : result.missing_primary_dimensions?.length ? result.missing_primary_dimensions.map(key => labels[key])
    : deltas.length ? deltas.filter((delta) => delta.deltaCm == null).map((delta) => delta.labelZh)
    : ['可比较的参考衣或身体尺寸'];
  return {
    ...context, recommendedSize,
    adjacentSizes: idx < 0 ? [] : [sizeMatrix[idx - 1]?.sizeLabel, sizeMatrix[idx + 1]?.sizeLabel].filter((size): size is string => Boolean(size)),
    referenceGarmentName: reference?.name ?? null, referenceGarmentSize: reference?.labelSize ?? null,
    deltas: guidanceMatch && guidanceMatch.sizeLabel !== result.recommended_size ? [] : deltas, expectedFitFeel: conflicts.length ? '尺寸差异较大，请先核对' : guidanceMatch ? '商家身高体重参考' : result.expected_fit_feel ?? '待核对尺寸',
    confidence, confidenceLabel: confidence === 'high' ? '较高' : confidence === 'medium' ? '中等' : confidence === 'low' ? '较低' : '数据不足',
    missingFields, caveat: guidanceMatch ? '按商家建议身高体重区间初步匹配，优先选择区间至少有一项匹配且综合偏差最小的尺码；补充可比尺寸后可进一步核对。' : conflicts.length ? '款式与参考衣尺寸差异较大，当前为初步建议，请结合面料和版型判断。'
      : category === 'shoes' && shoeMissing.length ? '请补充' + shoeMissing.join('、') + '。'
      : result.explanation,
    baseTargetCm: result.base_target_cm, feedbackAdjustmentsCm: result.feedback_adjustments_cm,
  };
}

export function createInitialSchedules(products = createInitialProducts()): ProactiveSchedule[] {
  const brownLeather = products.find((p) => p.id === 'prod-brown-leather') || products[0];
  return [
    {
      id: 'sched-daily-0700',
      kind: 'daily_outfit',
      title: '每日 07:00 穿搭助理',
      goal: '结合当日气温降雨、日程与衣橱可穿状态，推送主推 + 备选纯衣橱方案',
      cadenceLabel: '每天 07:00',
      cronOrRule: '0 7 * * *',
      timezone: 'Asia/Shanghai',
      budgetCapFen: 0,
      constraints: ['仅使用可穿已有单品', '降水概率≥50% 禁用麂皮材质', '避开近 3 天完全重复组合'],
      channel: 'in_app',
      paused: false,
      nextRunAt: '明天 07:00',
      lastRunAt: '今天 07:00',
      lastRunSummary: '已推送「燕麦西装 + 垂感西裤 + 光面乐福鞋」，并规避下午小雨麂皮风险。',
      revision: 2,
    },
    {
      id: 'sched-delegation-leather',
      kind: 'long_term_delegation',
      title: '长期委托 · ≤¥500 深棕色皮衣',
      goal: '持续检索 ≤¥500 深棕色短款皮衣，确认可搭现有炭灰阔腿西裤且尺码匹配后再通知',
      cadenceLabel: '每 48 小时巡检',
      cronOrRule: '0 10 */2 * *',
      timezone: 'Asia/Shanghai',
      budgetCapFen: 50000,
      constraints: ['预算上限 ≤ ¥500', '必须与「垂感高腰阔腿西裤」兼容', '非重复款且含成衣尺码表'],
      channel: 'in_app',
      paused: false,
      nextRunAt: '周四 10:00',
      lastRunAt: '今天 06:40',
      lastRunSummary: `命中 1 件候选：${brownLeather.title}（${formatFenYuan(brownLeather.priceFen)}，+8 套新穿搭）`,
      matchedProductPreview: brownLeather,
      revision: 3,
    },
    {
      id: 'sched-friday-buyer',
      kind: 'weekly_buyer',
      title: '每周五 18:00 私人买手',
      goal: '汇总本周社区趋势与衣橱缺口：1 个风格焦点 + 最多 3 件高增益新品 + 1 件防重复提醒',
      cadenceLabel: '每周五 18:00',
      cronOrRule: '0 18 * * 5',
      timezone: 'Asia/Shanghai',
      budgetCapFen: 50000,
      constraints: ['无高匹配新品则跳过不打扰', '明确标出与衣橱重复的单品'],
      channel: 'in_app',
      paused: false,
      nextRunAt: '本周五 18:00',
      lastRunAt: '上周五 18:00',
      lastRunSummary: '推荐了「蓝白细条纹衬衫 (+9 套)」，并提醒午夜蓝西装与现有燕麦西装版型偏重复。',
      revision: 1,
    },
    {
      id: 'sched-weather-drop',
      kind: 'weather_alert',
      title: '降温与换季衣橱提醒',
      goal: '连续 3 天最低温低于 10°C 时提醒取出已收纳的羊绒围巾与厚外套',
      cadenceLabel: '降温触发',
      cronOrRule: 'event:temp_drop_10c',
      timezone: 'Asia/Shanghai',
      budgetCapFen: 0,
      constraints: ['关联已收纳衣物列表'],
      channel: 'in_app',
      paused: false,
      nextRunAt: '天气监控中',
      lastRunSummary: '本周最低 12°C，暂无需切换冬装。',
      revision: 1,
    },
    {
      id: 'sched-price-drop',
      kind: 'price_drop',
      title: '心愿商品降价与补货盯盘',
      goal: '追踪心愿清单商品价格变动，触及目标价或 L 码补货时通知',
      cadenceLabel: '每日 12:00 检查',
      cronOrRule: '0 12 * * *',
      timezone: 'Asia/Shanghai',
      budgetCapFen: 40000,
      constraints: ['仅盯盘用户主动收藏商品'],
      channel: 'in_app',
      paused: false,
      nextRunAt: '今天 12:00',
      lastRunSummary: '蓝白细条纹衬衫维持 ¥169（库存充足）。',
      revision: 1,
    },
    {
      id: 'sched-idle-care',
      kind: 'idle_activation',
      title: '闲置激活与衣物护理提醒',
      goal: '对超过 45 天未穿的单品给出 2 套即刻穿法；对羊绒/麂皮推送养护提醒',
      cadenceLabel: '每周日 20:00',
      cronOrRule: '0 20 * * 0',
      timezone: 'Asia/Shanghai',
      budgetCapFen: 0,
      constraints: ['优先盘活现有衣橱'],
      channel: 'in_app',
      paused: true,
      nextRunAt: null,
      lastRunSummary: '已为「薄荷绿直筒长裤」生成 2 套低饱和日常激活方案。',
      revision: 1,
    },
  ];
}

export function createInitialVirtualCart(
  garments = createInitialMuse2Garments(),
  products = createInitialProducts(),
): VirtualCartItem[] {
  const leather = products[0];
  const shirt = products[2];
  const boots = products[3];
  const oat = garments.find((g) => g.id === 'oat')!;
  const trouser = garments.find((g) => g.id === 'trouser')!;
  return [
    {
      id: 'cart-brown-leather',
      source: 'taobao',
      slot: 'coat',
      name: '深棕短款植鞣皮夹克',
      imageUrl: leather.imageUrls[0],
      priceFen: leather.priceFen,
      productUrl: leather.url,
      wardrobeGainCount: leather.wardrobeGain.unlockedOutfitCount,
      selectedForCompare: true,
    },
    {
      id: 'cart-striped-shirt',
      source: 'taobao',
      slot: 'top',
      name: '蓝白细条纹牛津衬衫',
      imageUrl: shirt.imageUrls[0],
      priceFen: shirt.priceFen,
      productUrl: shirt.url,
      wardrobeGainCount: shirt.wardrobeGain.unlockedOutfitCount,
      selectedForCompare: true,
    },
    {
      id: 'cart-chelsea-boots',
      source: 'taobao',
      slot: 'shoes',
      name: '黑色厚底切尔西短靴',
      imageUrl: boots.imageUrls[0],
      priceFen: boots.priceFen,
      productUrl: boots.url,
      wardrobeGainCount: boots.wardrobeGain.unlockedOutfitCount,
      selectedForCompare: false,
    },
    {
      id: 'cart-owned-oat',
      source: 'owned',
      slot: 'coat',
      name: oat.name,
      imageUrl: oat.imageUrl || '/assets/garments/oat.png',
      priceFen: 0,
      selectedForCompare: true,
    },
    {
      id: 'cart-owned-trouser',
      source: 'owned',
      slot: 'bottom',
      name: trouser.name,
      imageUrl: trouser.imageUrl || '/assets/garments/trouser.png',
      priceFen: 0,
      selectedForCompare: false,
    },
  ];
}

export const LUMI_QUICK_SCENARIOS = [
  {
    id: 'tomorrow-client',
    label: '明天见客户三套方案',
    prompt: '明天见客户不想太正式，结合 12–19°C 天气和我的衣橱，给我稳妥、突破、进阶三套方案',
  },
  {
    id: 'black-trouser-after-buying',
    label: '黑色西裤混合搭配+买它之后',
    prompt: '帮我用现有垂感西裤做混合衣橱搭配，推荐 300 元内高增益上衣并展开「买它之后」组合',
  },
  {
    id: 'mountain-deep-research',
    label: '山系穿搭深度研究',
    prompt: '做一份城市山系穿搭（Urban Outdoor）深度研究报告，告诉我怎么用现有衣橱切入',
  },
  {
    id: 'tokyo-5d-7items',
    label: '东京5天7件行李打包',
    prompt: '下周去东京出差兼逛展 5 天，帮我规划仅带 7 件衣服的胶囊行李清单和每日穿搭',
  },
  {
    id: 'brown-leather-delegation',
    label: '≤500元深棕皮衣长期委托',
    prompt: '帮我创建一个长期委托：持续关注 ≤500 元深棕色短款皮衣，匹配我的阔腿西裤和尺码后通知我',
  },
  {
    id: 'size-and-memory',
    label: '尺码对比 + 五层记忆体检',
    prompt: '帮我对比深棕皮夹克的 M/L/XL 尺码，顺便整理一下你记住的我的穿搭偏好',
  },
] as const;

export function buildDemoLumiReply(
  prompt: string,
  context: {
    garments: MuseGarment[];
    products: MuseProduct[];
    styleProfile: StyleProfile;
    fitProfile: FitProfile;
    schedules: ProactiveSchedule[];
    discoverFeed: DiscoverFeedItem[];
  },
): {
  envelope: LumiReplyEnvelope;
  isDeepResearch: boolean;
  reasoningSummary: string;
} {
  const now = new Date().toISOString();
  const q = prompt.toLowerCase();
  const striped = context.products.find((p) => p.id === 'prod-striped-shirt') || context.products[0];
  const leather = context.products.find((p) => p.id === 'prod-brown-leather') || context.products[0];
  const navy = context.products.find((p) => p.id === 'prod-navy-blazer') || context.products[0];
  const briefing = createTodayBriefing();

  const threeTierOutfits: MuseOutfit[] = [
    {
      ...briefing.weather.recommendedOutfit,
      id: 'lumi-tier-safe',
      tier: 'safe',
      title: '稳妥方案 · 纯衣橱松弛汇报',
    },
    {
      ...briefing.alternatives[1],
      id: 'lumi-tier-breakthrough',
      tier: 'breakthrough',
      title: '风格突破方案 · 樱桃红焦点叠穿',
    },
    {
      id: 'lumi-tier-advanced',
      revision: 1,
      scene: 'meeting',
      tier: 'advanced',
      title: '进阶方案 · 补齐蓝白细条纹衬衫',
      items: [
        briefing.weather.recommendedOutfit.items[0],
        {
          slot: 'top',
          source: 'candidate_product',
          refId: striped.id,
          name: striped.title,
          imageUrl: striped.imageUrls[0],
          locked: false,
          priceFen: striped.priceFen,
          currency: 'CNY',
          productUrl: striped.url,
          shopName: striped.shop.name,
          color: '雾蓝细条纹',
        },
        briefing.weather.recommendedOutfit.items[2],
        briefing.weather.recommendedOutfit.items[3],
        briefing.weather.recommendedOutfit.items[4],
      ],
      lockedSlots: ['bottom'],
      ownedCount: 4,
      candidateCount: 1,
      addedBudgetFen: striped.priceFen,
      knownSubtotalFen: striped.priceFen || 0,
      costComplete: true,
      currency: 'CNY',
      unlockedCombinationsCount: striped.wardrobeGain.unlockedOutfitCount,
      unlockedEvidence: striped.wardrobeGain.combinations,
      afterBuying: {
        candidateProductId: striped.id,
        candidateName: striped.title,
        candidatePriceFen: striped.priceFen,
        unlockedCount: striped.wardrobeGain.unlockedOutfitCount,
        matchedOwnedCount: striped.wardrobeGain.matchedGarmentCount,
        duplicateWarning: striped.wardrobeGain.duplicateSummary,
        combinations: striped.wardrobeGain.combinations,
      },
      rationale: '在保留你现有垂感西裤与燕麦西装的基础上，仅补充 1 件 ¥169 细条纹衬衫即可多出 9 套新穿搭，立领层次让汇报更显干净专业。',
      tradeoff: '新增 ¥169 预算；需注意细条纹衬衫的袖长与肩宽（已附尺码建议）。',
      stylingTip: '解开最上方两颗扣子，把袖口翻出西装袖 1.5cm。',
      createdAt: now,
    },
  ];

  const cards: GenerativeCard[] = [];
  let leadText = '';
  let isDeepResearch = false;

  if (q.includes('深度研究') || q.includes('山系') || q.includes('趋势') || q.includes('research')) {
    isDeepResearch = true;
    leadText = '已完成「城市山系（Urban Outdoor）」深度研究（离线示例报告）。核心发现：不必整套购置户外装备，用你已有的垂感西裤和纯白 T 就能先完成 70% 的风格迁移。';
    const reportData: ReportCardData = {
      reportKind: 'deep_research',
      timeframeLabel: '近 30 天社区样本（示例数据）',
      sampleCount: 48,
      summary: '今年秋冬城市山系从硬核冲锋转向「轻量机能外套 + 通勤垂感下装」的干净混搭，鼠尾草绿与炭灰是最易融入现有极简衣橱的过渡色。',
      styleDefinition: 'Urban Outdoor 轻量城市机能：保留防风防泼水功能廓形，同时用通勤直筒裤与低饱和中性色收敛户外粗犷感。',
      coreItems: ['防泼水短款冲锋夹克', '重磅纯白/灰打底 T 恤', '高腰垂感阔腿裤', '复古德训鞋或厚底防雨短靴'],
      priceBandFen: { minFen: 16900, maxFen: 49900, note: '外套 ¥320–¥500，基础内搭复用已有衣橱 ¥0' },
      communitySamples: [
        { title: '轻山系 Urban Outdoor：冲锋衣配通勤垂感裤', author: '阿苔的山野笔记', noteUrl: 'https://www.xiaohongshu.com/explore/66f8a210000000001e029c03', coverUrl: '/images/denim.jpg' },
        { title: '早秋防雨通勤：鼠尾草绿如何压住饱和度', author: '山风与衣', noteUrl: 'https://www.xiaohongshu.com/explore/66f8a210000000001e029a01', coverUrl: '/images/editorial.jpg' },
      ],
      wardrobeMatchSummary: '你已拥有 3 件核心匹配单品（垂感阔腿西裤、重磅纯白 T、沙棕德训鞋），只需补 1 件鼠尾草绿轻冲锋衣即可解锁 6 套新组合。',
      recommendedBuys: [context.products[5]],
      personalizedLooks: [threeTierOutfits[2]],
      limitations: ['当前为离线演示样本，接入 JustOneAPI 实时检索后将动态更新近 7 天真实笔记与价格快照。'],
      nextSteps: ['直接试穿「鼠尾草绿山系冲锋夹克」', '在发现页把探索滑块拉向「尝试全新风格」'],
    };
    cards.push({
      kind: 'card',
      id: `card-report-${Date.now()}`,
      type: 'ReportCard',
      rev: 1,
      status: 'ready',
      title: 'Fashion Deep Research · 城市山系穿搭深度研究',
      subtitle: '样本 48 篇 · 结合你的衣橱匹配度 72%',
      sourceLabel: '示例研究报告',
      updatedAt: now,
      actions: [
        { id: 'try_on', label: '试穿推荐冲锋衣', variant: 'primary', targetRef: context.products[5].id },
        { id: 'after_buying', label: '查看买它之后 (+6 套)', variant: 'secondary', targetRef: context.products[5].id },
      ],
      data: reportData,
    });
    const mountainInspo = context.discoverFeed.find((d) => d.id === 'feed-mountain-fusion')?.inspiration;
    if (mountainInspo) {
      cards.push({
        kind: 'card',
        id: `card-inspo-${Date.now()}`,
        type: 'InspirationCard',
        rev: 1,
        status: 'ready',
        title: mountainInspo.title,
        subtitle: '小红书样本 × 淘宝补缺单品',
        sourceLabel: '小红书参考 · 示例',
        updatedAt: now,
        actions: [
          { id: 'replicate_wardrobe', label: '用我的衣橱复刻', variant: 'primary' },
          { id: 'try_on', label: '直接试穿', variant: 'secondary', targetRef: context.products[5].id },
        ],
        data: mountainInspo,
      });
    }
  } else if (q.includes('东京') || q.includes('行李') || q.includes('打包') || q.includes('日历') || q.includes('行程')) {
    leadText = '为你生成了「东京 5 天 · 仅带 7 件核心单品」胶囊打包计划，围绕燕麦西装与垂感西裤做高复用组合，第 5 天返程已提前按小雨切回光面乐福鞋。';
    cards.push({
      kind: 'card',
      id: `card-calendar-${Date.now()}`,
      type: 'CalendarCard',
      rev: 1,
      status: 'ready',
      title: '智能旅行打包 · 东京 5 天 7 件胶囊',
      subtitle: '平均每件单品复用 2.4 次 · 含返程防雨预案',
      sourceLabel: '示例规划',
      updatedAt: now,
      actions: [
        { id: 'adopt_draft', label: '把第1天套用为今日草稿', variant: 'primary' },
        { id: 'ask_lumi', label: '把第3天换成更休闲', variant: 'secondary', payload: { prompt: '东京第3天想更休闲一点，可以换成直筒牛仔裤吗？' } },
      ],
      data: createTokyoTravelCapsule(),
    });
  } else if (q.includes('委托') || q.includes('皮衣') || q.includes('500') || q.includes('定时')) {
    const delegation = context.schedules.find((s) => s.kind === 'long_term_delegation') || context.schedules[1];
    leadText = '已整理你的长期商品委托任务：持续盯盘 ≤¥500 深棕色短款皮衣，并强制要求匹配你现有的「垂感高腰阔腿西裤」。首次检索已命中 1 件高衣橱增益候选。';
    cards.push({
      kind: 'card',
      id: `card-task-${Date.now()}`,
      type: 'TaskCard',
      rev: 1,
      status: 'ready',
      title: delegation.title,
      subtitle: `${delegation.cadenceLabel} · 预算上限 ${formatFenYuan(delegation.budgetCapFen)}`,
      sourceLabel: '主动委托 · 示例',
      updatedAt: now,
      actions: [
        { id: 'run_schedule_now', label: '立即巡检一次', variant: 'primary', targetRef: delegation.id },
        { id: 'toggle_schedule', label: delegation.paused ? '恢复委托' : '暂停委托', variant: 'secondary', targetRef: delegation.id },
      ],
      data: {
        taskKind: 'delegation',
        schedule: delegation,
        stopCondition: '连续 30 天无匹配或用户手动停止',
      },
    });
    cards.push({
      kind: 'card',
      id: `card-prod-leather-${Date.now()}`,
      type: 'ProductCard',
      rev: 1,
      status: 'ready',
      title: leather.title,
      subtitle: '已命中委托条件 · 可搭 9 件已有单品',
      sourceLabel: '淘宝候选 · 未拥有',
      updatedAt: now,
      actions: [
        { id: 'after_buying', label: '买它之后 (+8 套)', variant: 'primary', targetRef: leather.id },
        { id: 'check_size', label: '查尺码 L', variant: 'secondary', targetRef: leather.id },
        { id: 'try_on', label: '直接试穿', variant: 'ghost', targetRef: leather.id },
      ],
      data: { product: leather, highlightNote: '匹配委托预算 ≤¥500，与垂感阔腿西裤无缝衔接', fitPreviewLabel: '建议 L 码 · 胸围 +2cm' },
    });
  } else if (q.includes('尺码') || q.includes('记忆') || q.includes('偏好') || q.includes('对比')) {
    const sizeRec = computeSizeRecommendation(context.fitProfile, leather);
    leadText = '先给你看基于你最合身参考衣（COS 燕麦西装 M 码）算出的成衣尺码差值，并列出我当前保存的五层记忆供你确认。';
    cards.push({
      kind: 'card',
      id: `card-size-${Date.now()}`,
      type: 'SizeCard',
      rev: 1,
      status: 'ready',
      title: `建议选择 ${sizeRec.recommendedSize || 'L'} 码 · ${leather.title.slice(0, 14)}`,
      subtitle: `对照 ${sizeRec.referenceGarmentName} (${sizeRec.referenceGarmentSize})`,
      sourceLabel: '尺码顾问 · 成衣尺寸比对',
      updatedAt: now,
      actions: [
        { id: 'add_to_fitting_room', label: '加入试衣间', variant: 'primary', targetRef: leather.id },
        { id: 'check_size', label: '打开完整尺码档案', variant: 'secondary', targetRef: leather.id },
      ],
      data: { recommendation: sizeRec },
    });
    cards.push({
      kind: 'card',
      id: `card-memory-${Date.now()}`,
      type: 'MemoryCard',
      rev: 1,
      status: 'ready',
      title: '五层个人风格记忆 · 待确认观察',
      subtitle: '你的明确陈述永远优先于 AI 观察推测',
      sourceLabel: 'StyleProfile v' + context.styleProfile.revision,
      updatedAt: now,
      actions: [
        { id: 'start_dream', label: '重新认识我 (Dream)', variant: 'secondary' },
      ],
      data: {
        headline: '已记录 3 条显式偏好，2 条近期观察等待你确认',
        entries: context.styleProfile.memories,
        dreamAvailable: true,
      },
    });
  } else if (q.includes('西裤') || q.includes('买它之后') || q.includes('值不值得买') || q.includes('300')) {
    leadText = '围绕你的高复用「垂感高腰阔腿西裤」，我帮你算了两件候选单品的衣橱增益并直接展开「买它之后」组合：蓝白细条纹衬衫仅 ¥169 就能解锁 9 套新穿搭，且零重复！';
    cards.push({
      kind: 'card',
      id: `card-outfit-mix-${Date.now()}`,
      type: 'OutfitCard',
      rev: 1,
      status: 'ready',
      title: '垂感西裤混合衣橱提案 · 买它之后实景展开',
      subtitle: '锁定下装：垂感高腰阔腿西裤',
      sourceLabel: 'Lumi 混合衣橱 · 示例',
      updatedAt: now,
      actions: [
        { id: 'try_on', label: '试穿这套', variant: 'primary', targetRef: striped.id },
        { id: 'after_buying', label: '完整衣橱增益', variant: 'secondary', targetRef: striped.id },
        { id: 'check_size', label: '测测尺码', variant: 'ghost', targetRef: striped.id },
      ],
      data: {
        activeTier: 'advanced',
        outfits: threeTierOutfits,
        showAfterBuyingExpanded: true,
        budgetCapFen: 30000,
      },
    });
    cards.push({
      kind: 'card',
      id: `card-compare-${Date.now()}`,
      type: 'ComparisonCard',
      rev: 1,
      status: 'ready',
      title: '买手横向对比 · 条纹衬衫 vs 午夜蓝西装',
      subtitle: '同场景衣橱增益与重复度评估',
      sourceLabel: '衣橱增益对比',
      updatedAt: now,
      actions: [
        { id: 'after_buying', label: '选条纹衬衫看买它之后', variant: 'primary', targetRef: striped.id },
        { id: 'try_on', label: '放入试衣间对比', variant: 'secondary', targetRef: striped.id },
      ],
      data: {
        subject: 'product',
        dimensions: [
          { key: 'price', label: '参考价' },
          { key: 'gain', label: '衣橱增益' },
          { key: 'overlap', label: '衣橱重复度' },
          { key: 'scenes', label: '适用场景' },
        ],
        entries: [
          {
            id: striped.id,
            title: '蓝白细条纹牛津衬衫',
            subtitle: '页面参考价',
            imageUrl: striped.imageUrls[0],
            priceFen: striped.priceFen,
            priceBasis: striped.priceBasis,
            wardrobeGainCount: 9,
            occasionVersatility: '通勤 / 汇报 / 周末 / 旅行',
            metrics: { price: '¥169（页面价）', gain: '+9 套新穿搭', overlap: '无重复 · 填补有领缺口', scenes: '4 大场景' },
          },
          {
            id: navy.id,
            title: '午夜蓝双排扣西装',
            subtitle: '推广参考价',
            imageUrl: navy.imageUrls[0],
            priceFen: navy.priceFen,
            priceBasis: navy.priceBasis,
            wardrobeGainCount: 5,
            overlapWarning: '与燕麦西装版型偏重复',
            occasionVersatility: '通勤 / 汇报',
            metrics: { price: '¥429（推广价）', gain: '+5 套新穿搭', overlap: '与已有燕麦西装偏重', scenes: '2 大场景' },
          },
        ],
        priceComparisonAllowed: false,
        priceComparisonNote: '两件商品价格口径不同（页面价 vs 推广价），仅并列展示不直接计算差价。',
        recommendedEntryId: striped.id,
        verdict: '优先入手蓝白细条纹衬衫：预算不到一半，衣橱增益更高且完全不与已有外套重复。',
      },
    });
  } else {
    // Default flagship: 明天见客户三套方案 + WeatherCard + TryOnCard preview
    leadText = '已结合上海 12–19°C 午后小雨天气、你的极简通勤 Style DNA 和现有可穿衣橱，整理出「稳妥 / 风格突破 / 进阶补缺」三套差异化方案，并自动规避了麂皮鞋雨天风险。';
    cards.push({
      kind: 'card',
      id: `card-weather-${Date.now()}`,
      type: 'WeatherCard',
      rev: 1,
      status: 'ready',
      title: '明日天气与汇报日程简报',
      subtitle: '上海 12–19°C · 14:30 客户方案汇报',
      sourceLabel: '天气与材质规则 · 示例',
      updatedAt: now,
      actions: [
        { id: 'wear_outfit', label: '就穿主推这套', variant: 'primary' },
        { id: 'try_on', label: '查看上身效果', variant: 'secondary' },
      ],
      data: briefing.weather,
    });
    cards.push({
      kind: 'card',
      id: `card-outfit-3tier-${Date.now()}`,
      type: 'OutfitCard',
      rev: 1,
      status: 'ready',
      title: '三阶差异化穿搭方案',
      subtitle: '点击切换稳妥 / 突破 / 进阶，进阶款可展开「买它之后」',
      sourceLabel: 'Lumi 造型师 · 示例',
      updatedAt: now,
      actions: [
        { id: 'adopt_draft', label: '采纳到今日草稿', variant: 'primary' },
        { id: 'try_on', label: '进入试衣间', variant: 'secondary' },
        { id: 'swap_item', label: '只换内搭', variant: 'ghost', payload: { slot: 'top' } },
      ],
      data: {
        activeTier: 'safe',
        outfits: threeTierOutfits,
        showAfterBuyingExpanded: false,
        budgetCapFen: 30000,
      },
    });
    cards.push({
      kind: 'card',
      id: `card-tryon-preview-${Date.now()}`,
      type: 'TryOnCard',
      rev: 1,
      status: 'ready',
      title: '上身效果预览卡（Seedream 示例）',
      subtitle: '点击打开 3 模式虚拟试衣间，切换高清照片 / iKawn Mirror 实时试衣镜 / 多套对比',
      sourceLabel: '示例预览 · 非真实模型计费',
      updatedAt: now,
      actions: [
        { id: 'try_on', label: '打开 3 模式试衣间', variant: 'primary' },
        { id: 'check_size', label: '看尺码合身度', variant: 'secondary', targetRef: striped.id },
      ],
      data: {
        mode: 'photo',
        provider: 'safe_preview',
        executionMode: 'safe_preview',
        resultImageUrl: '/assets/models/female.png',
        beforeImageUrl: '/assets/models/female.png',
        personSourceLabel: 'AI 示例模特 · 演示预置图',
        outfitTitle: '稳妥方案 · 燕麦西装 + 垂感西裤',
        outfitRevision: 1,
        isStaleDraft: false,
        provenanceTags: ['示例图预览', '高腰比例参考', '未触发付费生图'],
        truthfulFitNotice: '视觉生成仅供审美与风格参考，松紧合身度请结合尺码卡片判断。',
      },
    });
  }

  return {
    envelope: {
      schemaVersion: 1,
      replyId: `reply-${Date.now()}`,
      turnId: `turn-${Date.now()}`,
      state: 'complete',
      blocks: [
        { kind: 'text', id: `txt-${Date.now()}`, text: leadText },
        ...cards,
      ],
    },
    isDeepResearch,
    reasoningSummary: isDeepResearch
      ? '意图拆解 → 采样48篇社区笔记 → 提取单品与价格带 → 匹配你的12件衣橱 → 生成风格迁移报告'
      : '理解场景 → 读取Style DNA → 校验12–19°C雨天规则 → 扫描10件可穿衣橱 → 生成3阶差异化方案',
  };
}

export function buildFriendShareSummary(
  outfit: MuseOutfit,
  styleProfile: StyleProfile,
): {
  title: string;
  shareCode: string;
  summaryText: string;
  topStyle: string;
} {
  const topStyle = [...styleProfile.styleDna].sort((a, b) => b.score - a.score)[0]?.label || '极简通勤';
  const itemNames = outfit.items.map((item) => item.name).join(' + ');
  const budgetText =
    outfit.addedBudgetFen === 0
      ? '全部已有 ¥0'
      : `新增候选 ${formatFenYuan(outfit.addedBudgetFen)}`;
  return {
    title: `好友帮选 · ${outfit.title}`,
    shareCode: `MUSE-${outfit.id.slice(-4).toUpperCase()}-2026`,
    topStyle,
    summaryText: `【MUSE 好友帮选】这套「${outfit.title}」（${itemNames} · ${budgetText}）适合明天穿吗？主风格偏向「${topStyle}」，请帮我投票：更喜欢这套还是换亮色内搭？`,
  };
}

export function applyFitFeedbackToProfile(profile: FitProfile, input: FitFeedbackInput): FitProfile {
  const { feedbackId, revoke, completeMissing, ...entry } = input;
  const existing = feedbackId ? profile.fitFeedback.find((record) => record.id === feedbackId)
    : entry.category ? profile.fitFeedback.find((record) => record.garmentOrProductId === entry.garmentOrProductId &&
        record.sizeLabel === entry.sizeLabel && record.category === entry.category && record.status !== 'revoked') : undefined;
  if ((feedbackId || revoke) && !existing) throw new Error('找不到这条反馈');
  const now = new Date().toISOString();
  if (completeMissing && (!existing || existing.status === 'revoked' || existing.sizeLabel !== entry.sizeLabel ||
    existing.category !== entry.category || existing.garmentOrProductId !== entry.garmentOrProductId ||
    (existing.shoeLengthBasis && entry.shoeLengthBasis && existing.shoeLengthBasis !== entry.shoeLengthBasis))) return profile;
  const saved = completeMissing && existing ? { ...existing,
    purchasedMeasurementsCm: { ...entry.purchasedMeasurementsCm, ...existing.purchasedMeasurementsCm },
    baseTargetCm: { ...entry.baseTargetCm, ...existing.baseTargetCm },
    chartRevision: existing.chartRevision ?? entry.chartRevision, shoeLengthBasis: existing.shoeLengthBasis ?? entry.shoeLengthBasis, updatedAt: now,
  } : revoke && existing ? { ...existing, status: 'revoked' as const, updatedAt: now } : {
    ...entry, id: existing?.id ?? `fitfb-${Date.now()}-${profile.revision}`, recordedAt: existing?.recordedAt ?? now, updatedAt: now, status: 'active' as const,
  };
  return completeLocalFeedbackTargets({
    ...profile, revision: profile.revision + 1,
    fitFeedback: [saved, ...profile.fitFeedback.filter((record) => record.id !== saved.id)],
    updatedAt: now,
  });
}

export const BATCH_INTAKE_PRESETS: Array<Omit<MuseGarment, 'id' | 'revision'>> = [
  {
    name: '雾蓝细条纹牛津衬衫',
    category: 'top',
    garmentKind: 'shirt',
    color: '雾蓝色',
    material: '纯棉牛津纺',
    imageUrl: '/images/knit.jpg',
    brand: '批量识别 · 待确认',
    labelSize: 'L',
    purchasePriceFen: 16900,
    currency: 'CNY',
    lifecycleState: 'active',
    wearCount: 0,
    tags: ['批量识别', '待确认'],
    source: 'batch_scan',
  },
  {
    name: '炭黑直筒羊毛西装外套',
    category: 'coat',
    garmentKind: 'blazer',
    color: '炭黑色',
    material: '精纺羊毛',
    imageUrl: '/assets/garments/navy.png',
    brand: '批量识别 · 待确认',
    labelSize: 'M',
    purchasePriceFen: 49900,
    currency: 'CNY',
    lifecycleState: 'active',
    wearCount: 0,
    tags: ['批量识别', '待确认'],
    source: 'batch_scan',
  },
  {
    name: '黑色厚底切尔西短靴',
    category: 'shoes',
    garmentKind: 'boots',
    color: '黑色',
    material: '防泼水牛皮',
    imageUrl: '/assets/garments/black-boots.png',
    brand: '批量识别 · 待确认',
    labelSize: '39',
    purchasePriceFen: 28900,
    currency: 'CNY',
    lifecycleState: 'active',
    wearCount: 0,
    tags: ['批量识别', '待确认'],
    source: 'batch_scan',
  },
];
