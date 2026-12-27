/**
 * MUSE 2.0 Shared Frontend & Generative UI Contract Types.
 *
 * Aligns 1-to-1 with:
 * - Six Shared Business Objects in `packages/domain/muse2.mjs`
 * - REST & SSE contracts in `docs/contracts/openapi.json`
 * - Product & Editorial UX specifications in `docs/MUSE_2_0_PRODUCT_DESIGN.md`
 *
 * Conventions:
 * - All monetary values are integer cents (`*Fen`, CNY `整数分`) or `null` when unknown.
 * - Unknown prices are NEVER treated as `0`.
 * - Candidate products always carry `owned: false` until explicitly purchased & confirmed into Wardrobe.
 * - Visual try-on outputs are aesthetic previews only; physical fit comes exclusively from `FitProfile` / `SizeCard`.
 * - Memory strictly distinguishes `explicit` user statements from `inferred` tentative AI observations.
 */

export type CurrencyCode = 'CNY';

export type GarmentCategory = 'coat' | 'top' | 'bottom' | 'shoes' | 'bag';

export type DraftScene = 'daily' | 'weekend' | 'meeting';

export type ExtendedScene =
  | DraftScene
  | 'commute'
  | 'date'
  | 'travel'
  | 'formal'
  | 'casual';

export type Muse2Tab = 'today' | 'discover' | 'lumi' | 'wardrobe' | 'profile';

export type DiscoverSubTab = 'for_you' | 'seasonal' | 'styles' | 'shop' | 'saved';

export type FittingRoomMode = 'photo' | 'realtime' | 'compare';

// ---------------------------------------------------------------------------
// 1. Shared Business Object: Garment
// ---------------------------------------------------------------------------

export const GARMENT_LIFECYCLE_STATES = [
  'active',
  'care',
  'idle',
  'archived',
] as const;
export type GarmentLifecycleState = (typeof GARMENT_LIFECYCLE_STATES)[number];

export const GARMENT_LIFECYCLE_LABELS: Record<GarmentLifecycleState, string> = {
  active: '可穿',
  care: '洗护中',
  idle: '闲置待激活',
  archived: '已收纳',
};

export type GarmentSource = 'manual' | 'upload' | 'product' | 'batch_scan';

export type MeasurementType =
  | 'body_circumference'
  | 'garment_half_width'
  | 'garment_circumference'
  | 'length';

export interface StructuredMeasurement {
  value: number | null;
  unit: 'cm' | 'inch';
  measurementType: MeasurementType;
  source: string;
}

export interface MuseGarment {
  id: string;
  ownerId?: string;
  name: string;
  category: GarmentCategory;
  garmentKind?: string;
  color?: string;
  material?: string;
  imageAssetId?: string;
  imageUrl?: string;
  measurements?: Record<string, StructuredMeasurement>;
  brand?: string;
  styleCode?: string;
  labelSize?: string;
  fitNotes?: string;
  washNotes?: string;
  purchasePriceFen?: number | null;
  currency?: CurrencyCode;
  lifecycleState: GarmentLifecycleState;
  wearCount: number;
  lastWornAt?: string | null;
  careAlert?: string | null;
  tags?: string[];
  isReferenceGarment?: boolean;
  source: GarmentSource;
  revision: number;
  createdAt?: string;
  updatedAt?: string;
}

// ---------------------------------------------------------------------------
// 2. Shared Business Object: Product
// ---------------------------------------------------------------------------

export type ProductPlatform = 'taobao';

export type PriceBasis = 'page' | 'list' | 'promotion' | 'sku' | 'unknown';

export interface ProductShopInfo {
  name: string | null;
  isTmall: boolean | null;
  salesText?: string | null;
}

export interface ProductSkuSummary {
  skuId?: string | null;
  colorLabel?: string | null;
  sizesAvailable?: string[];
  selectedSize?: string | null;
  stockState?: 'in_stock' | 'low_stock' | 'out_of_stock' | 'unknown';
}

export interface UnlockedCombination {
  combinationId: string;
  title: string;
  scene: ExtendedScene;
  garmentIds: string[];
  garmentNames?: string[];
  garmentImages?: string[];
  rationale: string;
}

export interface WardrobeGainSummary {
  matchedGarmentIds: string[];
  matchedGarmentCount: number;
  unlockedOutfitCount: number;
  combinations: UnlockedCombination[];
  duplicateWarning: boolean;
  duplicateGarmentIds: string[];
  duplicateSummary?: string | null;
  missingCategories?: GarmentCategory[];
  sceneCount?: number;
}

export interface MuseProduct {
  id: string;
  platform: ProductPlatform;
  externalId: string;
  title: string;
  category?: GarmentCategory;
  skuSummary?: ProductSkuSummary | null;
  priceFen: number | null;
  currency: CurrencyCode;
  priceBasis: PriceBasis;
  imageUrls: string[];
  url: string;
  shop: ProductShopInfo;
  sponsored: boolean | null;
  wardrobeGain: WardrobeGainSummary;
  queriedAt: string;
  owned: false;
}

// ---------------------------------------------------------------------------
// 3. Shared Business Object: Outfit (Mixed Wardrobe + 3-Tier + 买它之后)
// ---------------------------------------------------------------------------

export const OUTFIT_ITEM_SOURCES = [
  'owned',
  'wishlist',
  'candidate_product',
] as const;
export type OutfitItemSource = (typeof OUTFIT_ITEM_SOURCES)[number];

export const OUTFIT_TIERS = ['safe', 'breakthrough', 'advanced'] as const;
export type OutfitTier = (typeof OUTFIT_TIERS)[number];

export const OUTFIT_TIER_LABELS: Record<
  OutfitTier,
  { title: string; badge: string; subtitle: string }
> = {
  safe: {
    title: '稳妥方案',
    badge: '纯衣橱 · ¥0',
    subtitle: '完全使用现有可穿单品',
  },
  breakthrough: {
    title: '风格突破方案',
    badge: '比例/配色微创新',
    subtitle: '用衣橱发掘少见组合',
  },
  advanced: {
    title: '进阶方案',
    badge: '混合衣橱补缺',
    subtitle: '补充一件高增益候选单品',
  },
};

export interface OutfitItem {
  slot: GarmentCategory;
  source: OutfitItemSource;
  refId: string;
  name: string;
  imageUrl?: string | null;
  assetId?: string | null;
  locked: boolean;
  priceFen: number | null;
  currency: CurrencyCode;
  productUrl?: string | null;
  shopName?: string | null;
  color?: string;
}

export interface AfterBuyingPreview {
  candidateProductId: string;
  candidateName: string;
  candidatePriceFen: number | null;
  unlockedCount: number;
  matchedOwnedCount: number;
  duplicateWarning?: string | null;
  combinations: UnlockedCombination[];
}

export interface MuseOutfit {
  id: string;
  revision: number;
  parentRevision?: number | null;
  scene: ExtendedScene;
  tier: OutfitTier;
  title: string;
  items: OutfitItem[];
  lockedSlots: GarmentCategory[];
  ownedCount: number;
  candidateCount: number;
  addedBudgetFen: number | null;
  knownSubtotalFen: number;
  costComplete: boolean;
  currency: CurrencyCode;
  unlockedCombinationsCount: number;
  unlockedEvidence: UnlockedCombination[];
  afterBuying?: AfterBuyingPreview | null;
  rationale: string;
  tradeoff?: string | null;
  stylingTip?: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------------------
// 4. Shared Business Object: StyleProfile (5-Layer Memory + DNA + Reports)
// ---------------------------------------------------------------------------

export const MEMORY_LAYERS = [
  'base_profile',
  'explicit_preference',
  'behavioral_memory',
  'wear_feedback',
  'inferred_cognition',
] as const;
export type MemoryLayer = (typeof MEMORY_LAYERS)[number];

export const MEMORY_LAYER_LABELS: Record<MemoryLayer, string> = {
  base_profile: '基础档案',
  explicit_preference: '显式偏好',
  behavioral_memory: '行为记忆',
  wear_feedback: '实穿经验',
  inferred_cognition: '风格认知',
};

export type MemoryAssertionKind = 'explicit' | 'inferred';
export type MemoryScope = 'session_only' | 'seasonal' | 'persistent';
export type MemoryStatus =
  | 'active'
  | 'pending_confirmation'
  | 'superseded'
  | 'revoked';

export interface MemoryEntry {
  id: string;
  layer: MemoryLayer;
  kind: MemoryAssertionKind;
  scope: MemoryScope;
  status: MemoryStatus;
  statement: string;
  evidenceRefs: string[];
  evidenceSummary?: string;
  confidence: number | null;
  observedAt: string;
  expiresAt?: string | null;
  revokedAt?: string | null;
}

export interface StyleDnaAxis {
  id: string;
  label: string;
  score: number; // 0..100
}

export interface ColorSwatch {
  name: string;
  hex: string;
}

export interface StyleGrowthMilestone {
  id: string;
  phaseLabel: string; // e.g. '第一周', '第二个月'
  goal: string;
  focusElement: string;
  completed: boolean;
  evidenceNote?: string;
}

export interface StyleGrowthPlan {
  id: string;
  title: string;
  fromStyle: string;
  targetStyle: string;
  durationMonths: number;
  currentPhaseIndex: number;
  milestones: StyleGrowthMilestone[];
  createdAt: string;
  updatedAt: string;
}

export interface SeasonalStyleReport {
  id: string;
  seasonLabel: string; // e.g. '2026 秋季穿搭报告'
  summary: string;
  outfitsWornCount: number;
  wardrobeUtilizationRate: number; // 0..1
  topGarments: Array<{ garmentId: string; name: string; wearCount: number; imageUrl?: string }>;
  unwornPurchases: Array<{ garmentId: string; name: string; daysSinceAdded: number }>;
  highestValueGarment: { garmentId: string; name: string; combinationsCount: number; note: string } | null;
  bestExperiment?: string | null;
  nextSeasonKeepIds: string[];
  nextSeasonGaps: string[];
  coverageNote: string;
  generatedAt: string;
}

export const QUIZ_REACTIONS = [
  'like',
  'dislike',
  'pretty_not_me',
  'want_to_try',
  'own_similar',
] as const;
export type StyleQuizReaction = (typeof QUIZ_REACTIONS)[number];

export const QUIZ_REACTION_LABELS: Record<StyleQuizReaction, string> = {
  like: '喜欢',
  dislike: '不喜欢',
  pretty_not_me: '好看但不适合我',
  want_to_try: '想尝试',
  own_similar: '已拥有类似款',
};

export interface StyleQuizCard {
  id: string;
  styleTag: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  palette: string[];
  silhouette: string;
}

export interface StyleProfile {
  ownerId?: string;
  revision: number;
  baseProfile: {
    city?: string;
    primaryScenes?: string[];
    commuteStyle?: string;
    budgetBandFen?: { minFen: number; maxFen: number };
  };
  memories: MemoryEntry[];
  styleDna: StyleDnaAxis[];
  representativePalette: ColorSwatch[];
  signatureGarments: string[];
  commonFormulas: string[];
  seasonalReport?: SeasonalStyleReport | null;
  growthPlan?: StyleGrowthPlan | null;
  lastDreamAt?: string | null;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// 5. Shared Business Object: FitProfile (3-Archive Size Consultant)
// ---------------------------------------------------------------------------

export type FitPreference =
  | 'slim'
  | 'fitted'
  | 'regular'
  | 'relaxed'
  | 'oversized'
  | 'unspecified';

export type FitConfidence = 'high' | 'medium' | 'low' | 'insufficient_data';

export const FIT_FEEDBACK_TAGS = [
  'just_right',
  'too_tight',
  'too_loose',
  'sleeve_long',
  'sleeve_short',
  'shoulder_tight',
  'shoulder_wide',
  'length_long',
  'length_short',
  'waist_tight',
  'waist_loose',
  'hip_tight',
  'hip_loose',
] as const;
export type FitFeedbackTag = (typeof FIT_FEEDBACK_TAGS)[number];

export const FIT_FEEDBACK_LABELS: Record<FitFeedbackTag, string> = {
  just_right: '刚刚好',
  too_tight: '太紧',
  too_loose: '太宽松',
  sleeve_long: '袖子偏长',
  sleeve_short: '袖子偏短',
  shoulder_tight: '肩宽偏紧',
  shoulder_wide: '肩宽偏宽',
  length_long: '衣长/裤长偏长',
  length_short: '衣长/裤长偏短',
  waist_tight: '腰围偏紧',
  waist_loose: '腰围偏松',
  hip_tight: '臀围偏紧',
  hip_loose: '臀围偏松',
};

export interface BodyMeasurements {
  heightCm?: number | null;
  weightKg?: number | null;
  shoulderCm?: number | null;
  chestCm?: number | null;
  waistCm?: number | null;
  hipCm?: number | null;
  inseamCm?: number | null;
  armLengthCm?: number | null;
  footLengthCm?: number | null;
  shoeSizeEu?: number | null;
  updatedAt?: string;
}

export interface ReferenceGarment {
  measurementReview?: import('../reference-measurements').MeasurementReview;
  id: string;
  garmentId?: string | null;
  name: string;
  category: GarmentCategory;
  brand?: string | null;
  styleCode?: string | null;
  labelSize: string;
  measurementsCm: {
    chest?: number | null;
    length?: number | null;
    shoulder?: number | null;
    sleeve?: number | null;
    waist?: number | null;
    hip?: number | null;
    inseam?: number | null;
  };
  wearImpression: string;
  washNotes?: string | null;
  measuredAt?: string;
}

export interface ProductSizeRow {
  reviewFields?: string[];
  suggestedBody?: { heightCm?: [number, number]; weightKg?: [number, number] };
  sizeLabel: string; // e.g. 'S' | 'M' | 'L' | 'XL'
  chestCm?: number | null;
  lengthCm?: number | null;
  shoulderCm?: number | null;
  sleeveCm?: number | null;
  waistCm?: number | null;
  hipCm?: number | null;
  inseamCm?: number | null;
  footLengthCm?: number | null; // Merchant shoe inner length
}

export type ChartMeasureKey = Exclude<keyof ProductSizeRow, 'sizeLabel' | 'reviewFields' | 'suggestedBody'>;
export type ChartUnit = 'cm' | 'mm' | 'inch' | 'unknown';
export type ChartMeasureMethod = 'full' | 'flat' | 'body' | 'total' | 'single' | 'length' | 'recommended_foot' | 'unknown' | 'omit';

export interface ChartOriginal {
  unit: ChartUnit;
  fieldUnits?: Partial<Record<ChartMeasureKey, ChartUnit>>;
  fieldMethods?: Partial<Record<ChartMeasureKey, ChartMeasureMethod>>;
  rows: ProductSizeRow[];
}

export interface ProductSizeChart {
  productId: string;
  skuId?: string | null;
  chartRev: number;
  unit: ChartUnit;
  fieldUnits?: ChartOriginal['fieldUnits'];
  fieldMethods?: ChartOriginal['fieldMethods'];
  original?: ChartOriginal;
  reviewChoice?: 'standard' | 'merchant';
  measurementNotes?: string[];
  ambiguousFields?: ChartMeasureKey[];
  measurementMethod: 'garment_circumference' | 'garment_half_width' | 'mixed';
  source: 'merchant_detail' | 'ocr_image' | 'user_upload';
  sourceImageUrl?: string | null;
  rows: ProductSizeRow[];
  parsedAt: string;
}

export interface SizeDimensionDelta {
  key: 'chest' | 'length' | 'shoulder' | 'sleeve' | 'waist' | 'hip' | 'inseam' | 'foot_length';
  labelZh: string;
  referenceCm: number | null;
  candidateCm: number | null;
  deltaCm: number | null;
  deltaText: string; // e.g. '+2cm', '+1cm', '相同', '未知'
}

export interface SizeRecommendation {
  productId: string;
  productTitle: string;
  skuLabel?: string | null;
  recommendedSize: string | null;
  adjacentSizes: string[];
  sizeMatrix: ProductSizeRow[];
  referenceGarmentName: string | null;
  referenceGarmentSize?: string | null;
  deltas: SizeDimensionDelta[];
  expectedFitFeel: string; // e.g. '正常偏宽松'
  confidence: FitConfidence;
  confidenceLabel: string; // e.g. '较高'
  missingFields: string[];
  caveat: string;
  sourceChartUrl?: string | null;
  merchantChart?: ProductSizeChart;
  pendingReview?: string[];
  baseTargetCm?: Partial<Record<ChartMeasureKey, number>>;
  feedbackAdjustmentsCm?: Partial<Record<ChartMeasureKey, number>>;
}

export interface FitFeedbackInput {
  feedbackId?: string;
  revoke?: boolean;
  completeMissing?: boolean;
  garmentOrProductId: string;
  itemName: string;
  sizeLabel: string | null;
  tags: FitFeedbackTag[];
  notes?: string;
  category?: GarmentCategory;
  fitPreference?: FitPreference;
  purchasedMeasurementsCm?: Partial<Record<ChartMeasureKey, number>>;
  baseTargetCm?: Partial<Record<ChartMeasureKey, number>>;
  chartRevision?: string;
  shoeLengthBasis?: 'inner_length' | 'recommended_foot';
}

export interface FitFeedbackEntry extends Omit<FitFeedbackInput, 'feedbackId' | 'revoke' | 'completeMissing'> {
  id: string;
  status?: 'active' | 'revoked';
  recordedAt: string;
  updatedAt?: string;
}

export interface FitProfile {
  ownerId?: string;
  revision: number;
  bodyMeasurements: BodyMeasurements;
  fitPreference: FitPreference;
  referenceGarments: ReferenceGarment[];
  fitFeedback: FitFeedbackEntry[];
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// 6. Shared Business Object: AgentTask, Schedules & Proactive Services
// ---------------------------------------------------------------------------

export type AgentTaskType =
  | 'styling'
  | 'tryon'
  | 'garment_extract'
  | 'account_deletion'
  | 'inspiration'
  | 'product_search'
  | 'deep_research'
  | 'realtime_tryon'
  | 'dream_review'
  | 'wardrobe_diagnosis'
  | 'size_recommendation'
  | 'travel_packing'
  | 'proactive_daily'
  | 'proactive_buyer'
  | 'long_term_delegation';

export type AgentTaskStatus =
  | 'queued'
  | 'running'
  | 'waiting_tools'
  | 'needs_input'
  | 'awaiting_confirmation'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'unconfirmed';

export type ScheduleKind =
  | 'daily_outfit'
  | 'weekly_buyer'
  | 'long_term_delegation'
  | 'weather_alert'
  | 'price_drop'
  | 'idle_activation'
  | 'travel_packing'
  | 'care_reminder'
  | 'monthly_review'
  | 'growth_plan_checkin';

export interface TaskCostLedger {
  provider: string;
  estimatedUnits: number;
  settledUnits?: number | null;
  unit: string;
  estimatedCostFen?: number | null;
  cachedHit?: boolean;
}

export interface ReasoningStage {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'done' | 'skipped' | 'failed';
  detail?: string;
}

export interface ProactiveSchedule {
  id: string;
  kind: ScheduleKind;
  title: string;
  goal: string;
  cadenceLabel: string; // e.g. '每天 07:00', '每周五 18:00', '每 48 小时巡检'
  cronOrRule: string;
  timezone: string;
  budgetCapFen?: number | null;
  constraints: string[];
  channel: 'in_app' | 'push_authorized';
  paused: boolean;
  nextRunAt: string | null;
  lastRunAt?: string | null;
  lastRunSummary?: string | null;
  matchedProductPreview?: MuseProduct | null;
  revision: number;
}

export interface ScheduleRun {
  id: string;
  scheduleId: string;
  dueAt: string;
  taskId?: string | null;
  status: 'succeeded' | 'skipped_no_match' | 'paused_before_send' | 'failed';
  summary: string;
  sentAt?: string | null;
}

export interface AgentTask {
  id: string;
  type: AgentTaskType;
  status: AgentTaskStatus;
  stage: string | null;
  progress: number | null;
  lastEventSeq: number;
  confirmationRequired: boolean;
  confirmedAt?: string | null;
  scheduleId?: string | null;
  costLedger?: TaskCostLedger | null;
  reasoningStages?: ReasoningStage[];
  replyEnvelope?: LumiReplyEnvelope | null;
  result: unknown;
  error: {
    code: string;
    message: string;
    retryable: boolean;
    requestId: string;
  } | null;
  question?: string | null;
  cancelRequestedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// 7. All 11 Generative UI Dynamic Cards & Structured Action Payloads
// ---------------------------------------------------------------------------

export const GENERATIVE_CARD_TYPES = [
  'OutfitCard',
  'ProductCard',
  'InspirationCard',
  'ComparisonCard',
  'TryOnCard',
  'SizeCard',
  'WeatherCard',
  'CalendarCard',
  'ReportCard',
  'MemoryCard',
  'TaskCard',
] as const;
export type GenerativeCardType = (typeof GENERATIVE_CARD_TYPES)[number];

export type CardStatus =
  | 'loading'
  | 'partial'
  | 'ready'
  | 'empty'
  | 'stale'
  | 'error'
  | 'cancelled'
  | 'unauthorized';

export type GenerativeCardActionId =
  | 'try_on'
  | 'after_buying'
  | 'swap_item'
  | 'replicate_wardrobe'
  | 'add_to_fitting_room'
  | 'confirm_memory'
  | 'dismiss_memory'
  | 'correct_memory'
  | 'wear_outfit'
  | 'adopt_draft'
  | 'open_product'
  | 'check_size'
  | 'compare_items'
  | 'open_source'
  | 'ask_lumi'
  | 'toggle_schedule'
  | 'run_schedule_now'
  | 'edit_schedule'
  | 'start_dream'
  | 'submit_fit_feedback'
  | 'save_look'
  | 'start_deep_research'
  | 'toggle_lock_slot'
  | 'select_calendar_day'
  | 'open_diagnosis_plan';

export interface GenerativeCardAction {
  id: GenerativeCardActionId;
  label: string;
  variant?: 'primary' | 'secondary' | 'ghost';
  targetRef?: string;
  payload?: Record<string, unknown>;
}

export interface CardEnvelopeBase<TType extends GenerativeCardType, TData> {
  kind: 'card';
  id: string;
  type: TType;
  rev: number;
  status: CardStatus;
  title: string;
  subtitle?: string;
  entityRef?: string | null;
  evidenceRefs?: string[];
  sourceLabel?: string;
  updatedAt: string;
  stale?: boolean;
  riskNotice?: string | null;
  actions: GenerativeCardAction[];
  data: TData;
}

/** 1. OutfitCard — single look or 3-tier proposals + 买它之后 */
export interface OutfitCardData {
  activeTier?: OutfitTier;
  outfits: MuseOutfit[];
  showAfterBuyingExpanded?: boolean;
  budgetCapFen?: number | null;
}

/** 2. ProductCard — Taobao candidate item + 衣橱增益 + 买它之后 */
export interface ProductCardData {
  product: MuseProduct;
  highlightNote?: string;
  fitPreviewLabel?: string | null;
}

/** 3. InspirationCard — Xiaohongshu × Taobao fusion hotspot card */
export interface InspirationHotspot {
  id: string;
  slot: GarmentCategory;
  label: string; // e.g. '外套', '内搭', '裤子'
  xPercent: number; // 0..100
  yPercent: number; // 0..100
  matchedSource: 'owned' | 'taobao';
  refId: string;
  itemName: string;
  priceFen: number | null;
  imageUrl?: string;
}

export interface InspirationCardData {
  noteId: string;
  title: string;
  summary: string;
  coverUrl: string | null;
  images?: string[];
  authorName: string;
  authorId?: string;
  noteUrl: string;
  publishedAt?: string;
  likesCount?: number | null;
  collectsCount?: number | null;
  metricsRangeLabel?: string;
  analysisBasis: 'visual_hotspots' | 'text_summary' | 'editorial_curated';
  hotspots: InspirationHotspot[];
  matchedOwnedCount: number;
  mixedReplicaItems: Array<{
    slot: GarmentCategory;
    label: string;
    source: 'owned' | 'taobao';
    refId: string;
    priceFen: number | null;
    imageUrl?: string;
  }>;
  styleTags: string[];
  sponsored?: boolean | null;
}

/** 4. ComparisonCard — side-by-side outfits or products */
export interface ComparisonEntry {
  id: string;
  title: string;
  subtitle?: string;
  imageUrl?: string | null;
  priceFen?: number | null;
  priceBasis?: PriceBasis;
  wardrobeGainCount?: number;
  overlapWarning?: string | null;
  occasionVersatility?: string;
  metrics: Record<string, string>;
}

export interface ComparisonCardData {
  subject: 'outfit' | 'product' | 'fit';
  dimensions: Array<{ key: string; label: string; unit?: string }>;
  entries: ComparisonEntry[];
  priceComparisonAllowed: boolean;
  priceComparisonNote?: string;
  recommendedEntryId?: string | null;
  verdict: string;
}

/** 5. TryOnCard — photo (Seedream) / realtime (iKawn Mirror) / compare preview */
export interface TryOnCardData {
  mode: FittingRoomMode;
  provider?: 'seedream' | 'ikawn' | 'safe_preview';
  executionMode?: RealtimeTryOnExecutionMode;
  resultImageUrl: string | null;
  beforeImageUrl?: string | null;
  personSourceLabel: string;
  outfitTitle: string;
  outfitRevision: number;
  isStaleDraft: boolean;
  provenanceTags: string[];
  truthfulFitNotice: string;
  estimatedCostLabel?: string;
  compareSnapshots?: Array<{
    id: string;
    label: string;
    imageUrl: string;
    priceBadge?: string;
  }>;
}

/** 6. SizeCard — structured M/L/XL size matrix + reference garment deltas */
export interface SizeCardData {
  recommendation: SizeRecommendation;
  submittedFeedback?: FitFeedbackTag[];
}

/** 7. WeatherCard — 07:00 daily / travel weather + agenda + material rules */
export interface WeatherCardData {
  city: string;
  dateLabel: string;
  timeLabel: string; // e.g. '07:00'
  tempMinC: number;
  tempMaxC: number;
  condition: string; // e.g. '下午可能有小雨'
  rainProbability?: number | null;
  windSummary?: string;
  agendaSummary?: string | null; // e.g. '下午有一个项目汇报'
  materialWarnings: string[]; // e.g. ['今日不建议穿麂皮鞋']
  recommendedOutfit: MuseOutfit;
  forecastUpdatedAt: string;
  isManualOverride?: boolean;
}

/** 8. CalendarCard — 7-day outfit calendar or Smart Travel Packing */
export interface CalendarDayEntry {
  date: string; // YYYY-MM-DD
  weekdayLabel: string;
  sceneLabel: string;
  weatherSummary?: string;
  outfitId?: string;
  outfitTitle: string;
  itemNames: string[];
  itemImages?: string[];
  conflictNote?: string | null;
  confirmed: boolean;
}

export interface TravelPackingCapsule {
  destination: string;
  daysCount: number;
  totalGarmentCount: number;
  checklist: Array<{
    garmentId: string;
    name: string;
    category: GarmentCategory;
    reuseCount: number;
    packed: boolean;
  }>;
}

export interface CalendarCardData {
  mode: 'weekly' | 'travel_packing';
  timezone: string;
  rangeLabel: string;
  days: CalendarDayEntry[];
  packingCapsule?: TravelPackingCapsule | null;
}

/** 9. ReportCard — Fashion Deep Research / Wardrobe Diagnosis / Seasonal Report */
export interface WardrobeDiagnosisData {
  totalGarments: number;
  activeCount: number;
  careCount: number;
  idleCount: number;
  categoryBalance: Array<{
    category: GarmentCategory;
    label: string;
    count: number;
    status: 'balanced' | 'surplus' | 'gap';
  }>;
  duplicateWarnings: Array<{ label: string; garmentIds: string[]; advice: string }>;
  hardToStyleItems: Array<{ garmentId: string; name: string; reason: string }>;
  missingBasics: string[];
  budgetUpgradePlan: {
    budgetCapFen: number; // e.g. 30000 (¥300)
    currentCombinations: number;
    projectedCombinations: number;
    priorityBuys: Array<{
      title: string;
      category: GarmentCategory;
      estimatedPriceFen: number;
      unlockedOutfits: number;
      rationale: string;
      productId?: string;
    }>;
  };
}

export interface ReportCardData {
  reportKind:
    | 'deep_research'
    | 'wardrobe_diagnosis'
    | 'seasonal_report'
    | 'trend_brief';
  timeframeLabel: string;
  sampleCount: number;
  summary: string;
  styleDefinition?: string;
  coreItems?: string[];
  priceBandFen?: { minFen: number; maxFen: number; note?: string } | null;
  communitySamples?: Array<{ title: string; author: string; noteUrl: string; coverUrl?: string }>;
  wardrobeMatchSummary?: string;
  recommendedBuys?: MuseProduct[];
  personalizedLooks?: MuseOutfit[];
  diagnosis?: WardrobeDiagnosisData | null;
  seasonal?: SeasonalStyleReport | null;
  limitations: string[];
  nextSteps: string[];
}

/** 10. MemoryCard — 5-layer memory confirmation (explicit vs inferred) */
export interface MemoryCardData {
  headline: string;
  entries: MemoryEntry[];
  dreamAvailable?: boolean;
}

/** 11. TaskCard — Proactive schedule & long-term product delegation */
export interface TaskCardData {
  taskKind: 'schedule' | 'delegation' | 'deep_research';
  schedule?: ProactiveSchedule | null;
  taskId?: string;
  progressPercent?: number | null;
  stages?: ReasoningStage[];
  stopCondition?: string;
}

export type OutfitCard = CardEnvelopeBase<'OutfitCard', OutfitCardData>;
export type ProductCard = CardEnvelopeBase<'ProductCard', ProductCardData>;
export type InspirationCard = CardEnvelopeBase<'InspirationCard', InspirationCardData>;
export type ComparisonCard = CardEnvelopeBase<'ComparisonCard', ComparisonCardData>;
export type TryOnCard = CardEnvelopeBase<'TryOnCard', TryOnCardData>;
export type SizeCard = CardEnvelopeBase<'SizeCard', SizeCardData>;
export type WeatherCard = CardEnvelopeBase<'WeatherCard', WeatherCardData>;
export type CalendarCard = CardEnvelopeBase<'CalendarCard', CalendarCardData>;
export type ReportCard = CardEnvelopeBase<'ReportCard', ReportCardData>;
export type MemoryCard = CardEnvelopeBase<'MemoryCard', MemoryCardData>;
export type TaskCard = CardEnvelopeBase<'TaskCard', TaskCardData>;

export type GenerativeCard =
  | OutfitCard
  | ProductCard
  | InspirationCard
  | ComparisonCard
  | TryOnCard
  | SizeCard
  | WeatherCard
  | CalendarCard
  | ReportCard
  | MemoryCard
  | TaskCard;

export type LumiReplyBlock =
  | { kind: 'text'; id?: string; text: string }
  | GenerativeCard;

export interface LumiReplyEnvelope {
  schemaVersion: 1;
  replyId: string;
  turnId: string;
  state: 'streaming' | 'complete' | 'partial' | 'needs_input' | 'failed';
  blocks: LumiReplyBlock[];
}

// ---------------------------------------------------------------------------
// 8. Multimodal & Share-to-MUSE Composer Contracts
// ---------------------------------------------------------------------------

export const MULTIMODAL_INTENTS = [
  'selfie_critique',
  'outfit_screenshot_replicate',
  'product_image_evaluate',
  'xhs_link_extract',
  'taobao_link_size_tryon',
  'closet_photo_batch_intake',
  'schedule_screenshot_plan',
  'voice_input',
] as const;
export type MultimodalIntent = (typeof MULTIMODAL_INTENTS)[number];

export const MULTIMODAL_INTENT_META: Record<
  MultimodalIntent,
  { label: string; shortLabel: string; placeholder: string; accepts: 'image' | 'link' | 'voice' }
> = {
  selfie_critique: {
    label: '上传自拍评价穿搭',
    shortLabel: '自拍评搭',
    placeholder: '说说今天要去哪里，Lumi 帮你看比例和配色…',
    accepts: 'image',
  },
  outfit_screenshot_replicate: {
    label: '穿搭截图用衣橱复刻',
    shortLabel: '截图复刻',
    placeholder: '想保留这套的配色、版型，还是整套风格？',
    accepts: 'image',
  },
  product_image_evaluate: {
    label: '淘宝商品图值不值得买',
    shortLabel: '值不值得买',
    placeholder: '补充预算或想搭的已有单品，Lumi 帮你算衣橱增益…',
    accepts: 'image',
  },
  xhs_link_extract: {
    label: '分享小红书链接提取灵感',
    shortLabel: '小红书链接',
    placeholder: '粘贴小红书笔记链接或分享口令…',
    accepts: 'link',
  },
  taobao_link_size_tryon: {
    label: '分享淘宝链接看尺码+试穿',
    shortLabel: '淘宝链接',
    placeholder: '粘贴淘宝/天猫商品链接…',
    accepts: 'link',
  },
  closet_photo_batch_intake: {
    label: '衣柜照片批量识别录入',
    shortLabel: '衣柜批量录',
    placeholder: '拍一张衣柜或叠放衣物照片，识别后由你确认入库…',
    accepts: 'image',
  },
  schedule_screenshot_plan: {
    label: '日程截图生成一周穿搭',
    shortLabel: '日程排穿搭',
    placeholder: '上传本周日程或出差行程截图…',
    accepts: 'image',
  },
  voice_input: {
    label: '语音描述复杂需求',
    shortLabel: '语音输入',
    placeholder: '例如：明天见客户不想太正式，用我的黑西裤，外套300内…',
    accepts: 'voice',
  },
};

export interface MultimodalAttachment {
  id: string;
  intent: MultimodalIntent;
  label: string;
  previewUrl?: string;
  assetId?: string;
  externalUrl?: string;
  sourcePlatform?: 'xiaohongshu' | 'taobao' | 'camera' | 'album' | 'voice';
  parsedRefId?: string;
  transcript?: string;
}

export interface LumiComposerSubmit {
  text: string;
  attachments: MultimodalAttachment[];
  scenarioPresetId?: string;
  deepResearch?: boolean;
}

// ---------------------------------------------------------------------------
// 9. Discover 6-Factor Ranking, Fitting Room, & Cross-Tab Workspace State
// ---------------------------------------------------------------------------

export interface DiscoverWeights {
  styleMatch: number;
  wardrobeCompatibility: number;
  seasonWeather: number;
  behaviorHistory: number;
  communityHeat: number;
  exploration: number;
}

export const DISCOVER_BASE_WEIGHTS: Readonly<DiscoverWeights> = Object.freeze({
  styleMatch: 0.25,
  wardrobeCompatibility: 0.25,
  seasonWeather: 0.15,
  behaviorHistory: 0.15,
  communityHeat: 0.1,
  exploration: 0.1,
});

export interface DiscoverScoreBreakdown {
  totalScore: number; // 0..100
  styleMatch: number;
  wardrobeCompatibility: number;
  seasonWeather: number;
  behaviorHistory: number;
  communityHeat: number;
  exploration: number;
}

export interface DiscoverFeedItem {
  id: string;
  subTab: DiscoverSubTab;
  styleChannelId?: string;
  kind: 'fusion_look' | 'product' | 'trend_topic';
  inspiration?: InspirationCardData;
  product?: MuseProduct;
  scores: DiscoverScoreBreakdown;
  wardrobeGain?: WardrobeGainSummary;
  saved?: boolean;
  savedBucket?: 'inspiration' | 'wishlist_product' | 'to_try_outfit';
}

export interface VirtualCartItem {
  id: string;
  source: 'owned' | 'taobao' | 'lumi_outfit';
  slot: GarmentCategory | 'full_outfit';
  name: string;
  imageUrl: string;
  priceFen: number | null;
  productUrl?: string | null;
  wardrobeGainCount?: number;
  selectedForCompare: boolean;
}

export type RealtimeTryOnProvider = 'ikawn' | 'safe_preview' | 'decart';
export type RealtimeTryOnExecutionMode = 'safe_preview' | 'live_inference';
export type IkawnCapability = 'tryon' | 'video_edit';

/** Mirrors official iKawn Mirror Web SDK `live.set({ referenceImage, prompt })` payload */
export interface IkawnMirrorSetPayload {
  referenceImage?: string | Blob | File | null;
  referenceImageUrl?: string | null;
  referenceAssetId?: string | null;
  prompt?: string | null;
  slot?: GarmentCategory | 'full_outfit';
  itemId?: string | null;
}

export interface RealtimeTryOnSession {
  sessionId: string;
  provider: RealtimeTryOnProvider;
  capability: IkawnCapability;
  executionMode: RealtimeTryOnExecutionMode;
  liveQuotaConfirmed: boolean;
  status:
    | 'idle'
    | 'consent_required'
    | 'queued'
    | 'connecting'
    | 'live'
    | 'safe_preview'
    | 'ended';
  cameraActive: boolean;
  activeSlot: GarmentCategory | 'full_outfit';
  activeItemId: string | null;
  referenceImageUrl?: string | null;
  referenceAssetId?: string | null;
  prompt?: string | null;
  modelName: 'ikawn-mirror' | 'ikawn-mirror-pro-1' | 'seedream-photo';
  sdkUrl?: string | null;
  sessionToken?: string | null;
  queuePosition?: number | null;
  lastVoicePrompt?: string;
  expiresAt?: string;
  releasedAt?: string | null;
}

export interface GlobalOverlayState {
  fittingRoomOpen: boolean;
  fittingRoomMode: FittingRoomMode;
  fittingRoomTargetOutfit?: MuseOutfit | null;
  fittingRoomTargetProduct?: MuseProduct | null;
  sizeConsultantOpen: boolean;
  sizeTargetProduct?: MuseProduct | null;
  productDetailOpen: boolean;
  activeProduct?: MuseProduct | null;
  afterBuyingDrawerOpen: boolean;
  afterBuyingTarget?: AfterBuyingPreview | null;
}

// ---------------------------------------------------------------------------
// 10. Pure Helpers (safe for both browser Vite & Node strip-types tests)
// ---------------------------------------------------------------------------

export function formatFenYuan(fen: number | null | undefined): string {
  if (fen === null || fen === undefined) return '价格待确认';
  if (!Number.isInteger(fen) || fen < 0) return '价格异常';
  const whole = Math.floor(fen / 100);
  const rem = fen % 100;
  return rem === 0 ? `¥${whole}` : `¥${whole}.${String(rem).padStart(2, '0')}`;
}

export function computeDiscoverWeights(explorationRatio = 0.5): DiscoverWeights {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(explorationRatio) ? explorationRatio : 0.5));
  const delta = clamped - 0.5;
  const exploration = Number((0.1 + delta * 0.16).toFixed(4));
  const communityHeat = Number((0.1 + delta * 0.04).toFixed(4));
  const styleMatch = Number((0.25 - delta * 0.12).toFixed(4));
  const behaviorHistory = Number((0.15 - delta * 0.08).toFixed(4));
  const wardrobeCompatibility = 0.25;
  const seasonWeather = Number(
    (1 - (styleMatch + wardrobeCompatibility + behaviorHistory + communityHeat + exploration)).toFixed(4),
  );
  return {
    styleMatch,
    wardrobeCompatibility,
    seasonWeather,
    behaviorHistory,
    communityHeat,
    exploration,
  };
}

export function scoreDiscoverItem(
  scores: Omit<DiscoverScoreBreakdown, 'totalScore'>,
  explorationRatio = 0.5,
): number {
  const w = computeDiscoverWeights(explorationRatio);
  const weighted =
    scores.styleMatch * w.styleMatch +
    scores.wardrobeCompatibility * w.wardrobeCompatibility +
    scores.seasonWeather * w.seasonWeather +
    scores.behaviorHistory * w.behaviorHistory +
    scores.communityHeat * w.communityHeat +
    scores.exploration * w.exploration;
  return Math.round(weighted * 10) / 10;
}
