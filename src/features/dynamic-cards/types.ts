/**
 * MUSE-A Dynamic Interface Contract (07-动态组件.md / 02-技术.md / 06-JustOneAPI.md)
 *
 * Strictly typed discriminated unions for Ordered Reply (`schemaVersion: 1`),
 * all 11 registered dynamic card types, 8 card lifecycle states, cross-entry
 * workspace context, and safe unknown-card fallback (`M36`).
 */

export const REGISTERED_CARD_TYPES = [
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

export type RegisteredCardType = (typeof REGISTERED_CARD_TYPES)[number];

export const CARD_LIFECYCLE_STATUSES = [
  'loading',
  'partial',
  'ready',
  'empty',
  'stale',
  'error',
  'cancelled',
  'denied',
] as const;

export type CardLifecycleStatus = (typeof CARD_LIFECYCLE_STATUSES)[number];

export type EntrySurface = 'today' | 'discover' | 'lumi' | 'closet' | 'mine';

export type CardDensity = 'compact' | 'expanded';

export type CurrencyCode = 'CNY';

export type OutfitSlotKey =
  | 'coat'
  | 'top'
  | 'bottom'
  | 'shoes'
  | 'bag'
  | 'accessory';

export type ReplyState =
  | 'streaming'
  | 'partial'
  | 'complete'
  | 'needs_input'
  | 'failed'
  | 'cancelled';

export interface WorkspaceAnchorContext {
  origin: EntrySurface;
  lookVersionId?: string;
  selectedProductId?: string;
  scrollAnchor?: string;
}

export type RegisteredActionId =
  | 'lock_slot'
  | 'swap_slot_item'
  | 'revise_cheaper'
  | 'revert_version'
  | 'adopt_outfit'
  | 'expand_after_purchase'
  | 'schedule_tomorrow_owned'
  | 'compare'
  | 'request_tryon'
  | 'recommend_size'
  | 'open_source'
  | 'view_creator_more'
  | 'replicate_inspiration'
  | 'find_similar_products'
  | 'switch_comparison_target'
  | 'confirm_tryon_consent'
  | 'switch_tryon_garment'
  | 'switch_tryon_photo_mode'
  | 'save_tryon_result'
  | 'close_tryon_session'
  | 'view_size_chart'
  | 'upload_size_chart_image'
  | 'submit_fit_feedback'
  | 'override_weather_city'
  | 'override_weather_temp'
  | 'refresh_weather'
  | 'edit_calendar_day'
  | 'verify_week_plan'
  | 'adopt_week_plan'
  | 'grant_calendar_access'
  | 'inspect_report_sources'
  | 'correct_report_inference'
  | 'create_growth_plan'
  | 'confirm_memory'
  | 'edit_memory'
  | 'forget_memory'
  | 'ignore_memory_once'
  | 'confirm_enable_task'
  | 'dry_run_task'
  | 'pause_task'
  | 'reschedule_task'
  | 'cancel_task'
  | 'view_task_failure'
  | 'retry_card';

export interface CardActionDescriptor {
  id: string;
  targetRef: string;
  label?: string;
  primary?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  externalUrl?: string;
  versionRev?: number;
  visualOrderIndex?: number;
  payload?: Record<string, string | number | boolean | null>;
}

export interface CardTaskProgress {
  taskId?: string;
  stage: string;
  current?: number;
  total?: number;
  percent?: number;
  resumable?: boolean;
}

export interface CardCommonMeta {
  title: string;
  conclusion?: string;
  updatedAt?: string;
  expiresAt?: string;
  isExpired?: boolean;
  sourceLabel?: string;
  sourceRef?: string | null;
  riskNotice?: string;
  degradedReason?: string;
  taskProgress?: CardTaskProgress;
  visualOrderIndex?: number;
}

/* -------------------------------------------------------------------------- */
/* 1. OutfitCard Entity                                                       */
/* -------------------------------------------------------------------------- */

export interface OutfitSlotItem {
  slot: OutfitSlotKey;
  slotLabel: string;
  sourceKind: 'owned' | 'candidate';
  itemId: string;
  itemRevision?: number;
  name: string;
  color: string;
  categoryLabel: string;
  imageUrl?: string | null;
  locked: boolean;
  /** Integer minor units (fen). 0 for owned; null if candidate price unknown (never coerce null -> 0). */
  priceMinor: number | null;
  currency: CurrencyCode;
  availability: 'available' | 'laundry' | 'loaned' | 'unconfirmed';
  visualOrderIndex?: number;
  note?: string;
}

export interface AfterPurchaseCombo {
  comboId: string;
  title: string;
  itemIds: string[];
  itemNames: string[];
  missingSlotNotice?: string | null;
  overlapWarning?: string | null;
}

export interface OutfitCardEntity extends CardCommonMeta {
  kind: 'OutfitCard';
  entityId: string;
  lookId: string;
  lookVersionId: string;
  parentVersionId?: string | null;
  revision: number;
  scene: string;
  proposalTier: 'zero_spend' | 'proportion_explore' | 'candidate_add';
  lockedSlots: OutfitSlotKey[];
  slots: OutfitSlotItem[];
  newSpendMinor: number | null;
  budgetLimitMinor?: number | null;
  budgetRemainingMinor?: number | null;
  deltaFromParentMinor?: number | null;
  currency: CurrencyCode;
  stylingTip: string;
  tradeoff: string;
  adoptable: boolean;
  adoptBlockedReason?: string;
  afterPurchaseCombos?: AfterPurchaseCombo[];
  excludedCandidatesNote?: string;
}

/* -------------------------------------------------------------------------- */
/* 2. ProductCard Entity (JustOneAPI Taobao V2 / V12)                         */
/* -------------------------------------------------------------------------- */

export type ProductPriceBasis =
  | 'page'
  | 'sku_verified'
  | 'promotion_unverified'
  | 'range_cross_budget'
  | 'unknown';

export interface MatchedOwnedGarmentRef {
  garmentId: string;
  name: string;
  categoryLabel: string;
  pairingNote: string;
}

export interface ProductCardEntity extends CardCommonMeta {
  kind: 'ProductCard';
  entityId: string;
  platform: 'taobao' | 'tmall';
  /** Raw string integer ID from Taobao item_id; never coerced to float. */
  itemId: string;
  skuId?: string | null;
  skuName?: string | null;
  propsCode?: string | null;
  productTitle: string;
  imageUrl?: string | null;
  /** Integer cents/fen. Null when price is missing or unparseable. */
  priceMinor: number | null;
  /** Raw display price text from Taobao V2 `priceShow` (e.g. "289.00" or "289-359"). */
  priceShow?: string | null;
  currency: CurrencyCode;
  priceBasis: ProductPriceBasis;
  inBudgetRange: boolean | null;
  shopName?: string | null;
  realSalesText?: string | null;
  /** Commercial / P4P disclosure from Taobao V2 `p4pLabel`. Never stripped. */
  p4pLabel?: string | null;
  isSponsored: boolean;
  fetchedAt: string;
  provider: 'justoneapi';
  adapterVersion: 'taobao-search-v2' | 'taobao-detail-v12';
  matchedOwnedGarments: MatchedOwnedGarmentRef[];
}

/* -------------------------------------------------------------------------- */
/* 3. InspirationCard Entity (JustOneAPI Xiaohongshu V6 / V4)                 */
/* -------------------------------------------------------------------------- */

export type XiaohongshuTimeFilter =
  | 'ONE_DAY'
  | 'ONE_WEEK'
  | 'HALF_YEAR'
  | 'ALL';

export type InspirationAnalysisBasis =
  | 'image_verified'
  | 'text_only'
  | 'editorial_seed';

export interface InspirationCardEntity extends CardCommonMeta {
  kind: 'InspirationCard';
  entityId: string;
  platform: 'xiaohongshu';
  noteId: string;
  noteType: 'NORMAL_NOTE' | 'VIDEO_NOTE';
  authorRef: {
    userId: string;
    nickname: string;
  };
  noteTitle: string;
  summary: string;
  coverImageUrl?: string | null;
  imageRights: 'authorized_preview' | 'link_only_no_repost' | 'broken_or_expired';
  postedAt?: string | null;
  retrievedAt: string;
  timeFilterWindow: XiaohongshuTimeFilter;
  sortBasis:
    | 'collect_descending'
    | 'popularity_descending'
    | 'time_descending'
    | 'comment_descending'
    | 'general'
    | 'creator_cursor_v4';
  metrics: {
    likedCountText?: string | null;
    collectedCountText?: string | null;
    sampleScopeNote: string;
  };
  analysisBasis: InspirationAnalysisBasis;
  extractedElements: {
    palette: string[];
    silhouette: string;
    layering: string;
    occasion: string;
  };
  topics?: string[];
  /** Indicates untrusted note body passed through prompt-injection sanitization (M10). */
  untrustedContentIsolated?: boolean;
}

/* -------------------------------------------------------------------------- */
/* 4. ComparisonCard Entity                                                   */
/* -------------------------------------------------------------------------- */

export interface ComparisonSubjectRef {
  id: string;
  label: string;
  revisionLabel: string;
  subtitle?: string;
  priceMinor?: number | null;
  priceBasis?: ProductPriceBasis;
  currency?: CurrencyCode;
}

export interface ComparisonDimensionRow {
  key: string;
  label: string;
  unit?: string;
  leftValue: string;
  rightValue: string;
  changed: boolean;
  comparable: boolean;
  incomparabilityReason?: string;
}

export interface ComparisonCardEntity extends CardCommonMeta {
  kind: 'ComparisonCard';
  entityId: string;
  comparisonMode: 'outfits' | 'fit' | 'acquisition';
  leftSubject: ComparisonSubjectRef;
  rightSubject: ComparisonSubjectRef;
  sharedItems: Array<{
    slotLabel: string;
    itemId: string;
    name: string;
    locked?: boolean;
  }>;
  dimensions: ComparisonDimensionRow[];
  missingFields: string[];
  recommendationReason: string;
}

/* -------------------------------------------------------------------------- */
/* 5. TryOnCard Entity (iKawn Mirror Realtime + Seedream Static)              */
/* -------------------------------------------------------------------------- */

export type TryOnSessionPhase =
  | 'awaiting_confirmation'
  | 'connecting'
  | 'streaming'
  | 'switching_garment'
  | 'completed'
  | 'camera_denied'
  | 'expired'
  | 'closed';

export interface TryOnCandidateSwitchOption {
  itemId: string;
  name: string;
  priceLabel: string;
  lookVersionId: string;
  lookRevision: number;
}

export interface TryOnCardEntity extends CardCommonMeta {
  kind: 'TryOnCard';
  entityId: string;
  provider: 'ikawn_mirror' | 'seedream_static';
  mirrorModel?: 'mirror-1';
  sdkChannel?: 'mirror.js';
  /** Must stay false in dev/test per owner quota guard (`IKAWN_LIVE_CALLS_ENABLED=false`). */
  liveCallsEnabled: false;
  mode: 'realtime_mirror' | 'static_photo' | 'side_by_side';
  sessionPhase: TryOnSessionPhase;
  subjectRef: {
    personRefId: string;
    label: string;
    safetyVerified: boolean;
    consentGranted: boolean;
  };
  lookVersionId: string;
  lookRevision: number;
  /** Current active look version in the workspace; if different from lookVersionId, renders old-version badge (M18). */
  activeWorkspaceLookVersionId: string;
  garmentRef: {
    itemId: string;
    name: string;
    skuLabel?: string;
    sourceKind: 'owned' | 'candidate';
  };
  switchableGarments?: TryOnCandidateSwitchOption[];
  dataHandlingNotice: string;
  estimatedCostLabel: string;
  quotaGuardNotice: string;
  /** True while `liveSession.set({ referenceImage })` is swapping garments; locks controls against rapid-tap races. */
  busyLock?: boolean;
  frameSequenceId?: number;
  lateFramesDropped?: number;
  resultRef?: string | null;
  previewImageUrl?: string | null;
  generatedDisclosure: string;
}

/* -------------------------------------------------------------------------- */
/* 6. SizeCard Entity                                                         */
/* -------------------------------------------------------------------------- */

export type MeasurementMethodKind =
  | 'garment_flat_circumference'
  | 'garment_half_flat'
  | 'body_net'
  | 'unknown';

export interface SizeMeasurementComparisonRow {
  partKey: string;
  partLabel: string;
  referenceValue: number | null;
  chartValue: number | null;
  adjacentValue?: number | null;
  unit: 'cm' | null;
  methodKind: MeasurementMethodKind;
  methodLabel: string;
  /** Null when unit or measurement method is incompatible/unknown (M21: never auto-double 56cm). */
  deltaCm: number | null;
  note?: string;
}

export interface SizeCardEntity extends CardCommonMeta {
  kind: 'SizeCard';
  entityId: string;
  skuRef: {
    itemId: string;
    skuId?: string | null;
    productTitle: string;
    category: 'coat' | 'top' | 'bottom';
  };
  chartMeta: {
    chartId?: string | null;
    chartRevision?: number | null;
    sourceLabel: string;
    sourceKind: 'merchant_table' | 'ocr_desc_image' | 'missing';
    /** False when user switched to a different item/SKU (M22: stale chart must not carry over). */
    matchesCurrentSku: boolean;
  };
  referenceGarment?: {
    garmentId: string;
    name: string;
    methodLabel: string;
    unit: 'cm' | null;
  } | null;
  /** Null whenever chart is missing, stale, or measurement method is ambiguous. */
  recommendedSize: string | null;
  adjacentSizeNote?: string | null;
  confidenceBasis: string;
  missingRequirements: string[];
  measurements: SizeMeasurementComparisonRow[];
}

/* -------------------------------------------------------------------------- */
/* 7. WeatherCard Entity                                                      */
/* -------------------------------------------------------------------------- */

export interface WeatherCardEntity extends CardCommonMeta {
  kind: 'WeatherCard';
  entityId: string;
  regionLabel: string;
  granularity: 'district' | 'city' | 'manual_override';
  targetDate: string;
  temperatureMinC: number | null;
  temperatureMaxC: number | null;
  precipitationNote: string;
  windNote: string;
  dressingImpact: string;
  forecastPublishedAt?: string | null;
  allowManualOverride: boolean;
}

/* -------------------------------------------------------------------------- */
/* 8. CalendarCard Entity                                                     */
/* -------------------------------------------------------------------------- */

export interface CalendarDayPlan {
  date: string;
  weekdayLabel: string;
  occasionLabel: string;
  lookVersionId?: string | null;
  lookSummary: string;
  itemBadges: string[];
  availabilityConflict?: string | null;
  confirmed: boolean;
  isToday?: boolean;
}

export interface CalendarCardEntity extends CardCommonMeta {
  kind: 'CalendarCard';
  entityId: string;
  timezone: string;
  weekStartsOn: 'monday' | 'sunday';
  calendarAuthState: 'authorized' | 'unauthorized_manual';
  days: CalendarDayPlan[];
  isolationNotice: string;
}

/* -------------------------------------------------------------------------- */
/* 9. ReportCard Entity                                                       */
/* -------------------------------------------------------------------------- */

export interface ReportRepresentativeLook {
  id: string;
  title: string;
  formula: string;
  wearCount: number | null;
  eventClass: 'worn_verified' | 'saved_only' | 'no_record';
}

export interface ReportCardEntity extends CardCommonMeta {
  kind: 'ReportCard';
  entityId: string;
  reportKind:
    | 'trend_research'
    | 'personal_style_profile'
    | 'seasonal_review'
    | 'growth_plan';
  timeWindowLabel: string;
  sampleSize: number;
  deduplicatedAuthorCount?: number;
  coverageLabel: string;
  metricDenominator: string;
  keyConclusions: string[];
  representativeLooks: ReportRepresentativeLook[];
  evidenceSummary: Array<{
    label: string;
    value: string;
    sourceNote: string;
  }>;
  limitations: string[];
  nextStepLabel: string;
}

/* -------------------------------------------------------------------------- */
/* 10. MemoryCard Entity                                                      */
/* -------------------------------------------------------------------------- */

export interface MemoryCardEntity extends CardCommonMeta {
  kind: 'MemoryCard';
  entityId: string;
  preferenceId: string;
  preferenceStatement: string;
  originKind: 'explicit_user' | 'inferred_behavior' | 'wear_feedback';
  applyScope: 'this_turn_only' | 'long_term_profile';
  affectedSurfaces: string[];
  observedAt: string;
  ttlLabel: string;
  revision: number;
  consentState:
    | 'pending_confirmation'
    | 'confirmed'
    | 'ignored_once'
    | 'forgotten';
}

/* -------------------------------------------------------------------------- */
/* 11. TaskCard Entity                                                        */
/* -------------------------------------------------------------------------- */

export interface TaskBatchProgress {
  totalEligible: number;
  batchSizes: number[];
  completedBatches: number;
  interruptedAtBatch?: number | null;
  ownerIsolationVerified: boolean;
}

export interface TaskCardEntity extends CardCommonMeta {
  kind: 'TaskCard';
  entityId: string;
  taskId: string;
  taskKind:
    | 'morning_brief'
    | 'weekly_buyer'
    | 'long_term_hunt'
    | 'dream_history_review'
    | 'async_trend_research';
  goalSummary: string;
  triggerCondition: string;
  frequencyLabel: string;
  timezone: string;
  nextRunAt?: string | null;
  channelLabel: string;
  budgetCapLabel: string;
  estimatedCostLabel: string;
  stopCondition: string;
  taskState:
    | 'draft_awaiting_confirm'
    | 'active'
    | 'running_batched'
    | 'paused'
    | 'completed'
    | 'failed'
    | 'revoked';
  batchProgress?: TaskBatchProgress;
  lastResultSummary?: string | null;
  failureReason?: string | null;
}

/* -------------------------------------------------------------------------- */
/* Discriminated Union of All 11 Entities & Ordered Reply                     */
/* -------------------------------------------------------------------------- */

export type ReplyEntity =
  | OutfitCardEntity
  | ProductCardEntity
  | InspirationCardEntity
  | ComparisonCardEntity
  | TryOnCardEntity
  | SizeCardEntity
  | WeatherCardEntity
  | CalendarCardEntity
  | ReportCardEntity
  | MemoryCardEntity
  | TaskCardEntity;

export type EntityByCardType = {
  OutfitCard: OutfitCardEntity;
  ProductCard: ProductCardEntity;
  InspirationCard: InspirationCardEntity;
  ComparisonCard: ComparisonCardEntity;
  TryOnCard: TryOnCardEntity;
  SizeCard: SizeCardEntity;
  WeatherCard: WeatherCardEntity;
  CalendarCard: CalendarCardEntity;
  ReportCard: ReportCardEntity;
  MemoryCard: MemoryCardEntity;
  TaskCard: TaskCardEntity;
};

export interface TextReplyBlock {
  kind: 'text';
  id?: string;
  text: string;
}

export interface RegisteredCardReplyBlock<
  T extends RegisteredCardType = RegisteredCardType,
> {
  kind: 'card';
  id: string;
  type: T;
  rev: number;
  entityRef: string;
  status: CardLifecycleStatus;
  evidenceRefs: string[];
  actions?: CardActionDescriptor[];
  fallbackSummary?: string;
}

/**
 * Wire-compatible unknown card block (`M36`): allows old clients or defensive
 * renderers to accept unrecognized future card types and degrade safely to text.
 */
export interface UnknownWireCardReplyBlock {
  kind: 'card';
  id: string;
  type: string;
  rev?: number;
  entityRef?: string;
  status?: string;
  evidenceRefs?: string[];
  actions?: CardActionDescriptor[];
  fallbackSummary?: string;
  title?: string;
}

export type ReplyBlock =
  | TextReplyBlock
  | RegisteredCardReplyBlock
  | UnknownWireCardReplyBlock;

export interface OrderedReply {
  schemaVersion: 1;
  replyId: string;
  turnId: string;
  conversationId?: string;
  seq?: number;
  state: ReplyState;
  blocks: ReplyBlock[];
  entities: Record<string, ReplyEntity | Record<string, unknown>>;
  generatedAt?: string;
}

export interface DispatchedCardActionEvent {
  actionId: RegisteredActionId;
  cardId: string;
  cardType: RegisteredCardType;
  targetRef: string;
  versionRev: number;
  visualOrderIndex?: number;
  externalUrl?: string;
  workspaceContext?: WorkspaceAnchorContext;
  payload?: Record<string, string | number | boolean | null>;
}
