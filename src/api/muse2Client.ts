import { bodyMeasurementsPayload } from '../size-measurements.ts';
import type { Api, Capabilities } from './client.ts';
import { buildXhsSearchUrl } from '../generative/utils.ts';
import type {
  BodyMeasurements,
  CalendarCardData,
  DiscoverFeedItem,
  DiscoverSubTab,
  FitFeedbackInput,
  FitProfile,
  GarmentCategory,
  GarmentLifecycleState,
  IkawnCapability,
  IkawnMirrorSetPayload,
  MemoryEntry,
  MuseGarment,
  MuseOutfit,
  MuseProduct,
  ProactiveSchedule,
  ProductSizeChart,
  RealtimeTryOnExecutionMode,
  RealtimeTryOnSession,
  ReferenceGarment,
  SizeRecommendation,
  StyleGrowthPlan,
  StyleProfile,
  StyleQuizReaction,
  WardrobeDiagnosisData,
  WardrobeGainSummary,
  WeatherCardData,
} from '../types/muse2.ts';
import {
  applyFitFeedbackToProfile,
  applyStyleQuizResults,
  computeSizeRecommendation,
  completeLocalFeedbackTargets,
  computeWardrobeDiagnosis,
  createInitialDiscoverFeed,
  createInitialFitProfile,
  createInitialMuse2Garments,
  createInitialProducts,
  createInitialSchedules,
  createInitialStyleProfile,
  createTodayBriefing,
  createTokyoTravelCapsule,
  createWeeklyCalendar,
  rankDiscoverFeed,
  type DataProvenance,
} from '../surfaces/muse2Fixtures.ts';

export interface Muse2Result<T> {
  data: T;
  provenance: DataProvenance;
  notice?: string;
}

/**
 * Recursively converts OpenAPI `snake_case` wire responses to frontend `camelCase`
 * while preserving primitive values and arrays cleanly.
 */
export function normalizeSnakeToCamel<T = unknown>(input: unknown): T {
  if (Array.isArray(input)) {
    return input.map((item) => normalizeSnakeToCamel(item)) as T;
  }
  if (!input || typeof input !== 'object') {
    return input as T;
  }
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    const camelKey = key.replace(/_([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
    out[camelKey] = normalizeSnakeToCamel(value);
  }
  return out as T;
}

export function normalizeTodayBriefing(
  raw: unknown,
): { weather: WeatherCardData; alternatives: MuseOutfit[] } | null {
  const c = normalizeSnakeToCamel<Record<string, unknown>>(raw);
  if (!c || typeof c !== 'object') return null;

  // Support nested `{ weather, alternatives }` shape
  if (c.weather && typeof c.weather === 'object') {
    const weather = c.weather as WeatherCardData;
    if (weather.recommendedOutfit) {
      const alts = Array.isArray(c.alternatives) && c.alternatives.length
        ? (c.alternatives as MuseOutfit[])
        : [weather.recommendedOutfit];
      return { weather, alternatives: alts };
    }
  }

  // Support OpenAPI flat `TodayBriefing` shape (`date`, `city`, `temp_min_c`, `recommended_look`, `generated_at`)
  if (typeof c.city === 'string' && typeof c.condition === 'string') {
    const fallbackBriefing = createTodayBriefing();
    const look =
      (c.recommendedLook as MuseOutfit | null | undefined) ||
      fallbackBriefing.weather.recommendedOutfit;
    const weather: WeatherCardData = {
      city: c.city,
      dateLabel: typeof c.date === 'string' ? c.date : fallbackBriefing.weather.dateLabel,
      timeLabel: '07:00',
      tempMinC: typeof c.tempMinC === 'number' ? c.tempMinC : fallbackBriefing.weather.tempMinC,
      tempMaxC: typeof c.tempMaxC === 'number' ? c.tempMaxC : fallbackBriefing.weather.tempMaxC,
      condition: c.condition,
      agendaSummary:
        typeof c.agendaSummary === 'string' || c.agendaSummary === null
          ? c.agendaSummary
          : fallbackBriefing.weather.agendaSummary,
      materialWarnings: Array.isArray(c.materialWarnings)
        ? (c.materialWarnings as string[])
        : [],
      recommendedOutfit: look,
      forecastUpdatedAt:
        typeof c.generatedAt === 'string'
          ? c.generatedAt
          : fallbackBriefing.weather.forecastUpdatedAt,
    };
    const alternatives = Array.isArray(c.alternatives) && c.alternatives.length
      ? (c.alternatives as MuseOutfit[])
      : [look, ...fallbackBriefing.alternatives.slice(1)];
    return { weather, alternatives };
  }

  return null;
}

export function normalizeRealtimeSession(raw: unknown): RealtimeTryOnSession {
  const c = normalizeSnakeToCamel<Record<string, unknown>>(raw || {});
  const execMode: RealtimeTryOnExecutionMode =
    c.executionMode === 'live_inference' ? 'live_inference' : 'safe_preview';
  const modelRaw = c.modelName ?? c.model;
  const modelName: RealtimeTryOnSession['modelName'] =
    modelRaw === 'ikawn-mirror-pro-1' || modelRaw === 'seedream-photo'
      ? modelRaw
      : 'ikawn-mirror';

  return {
    sessionId: String(c.sessionId || `ikawn-${Date.now()}`),
    provider:
      c.provider === 'ikawn' || c.provider === 'decart' || c.provider === 'safe_preview'
        ? c.provider
        : execMode === 'live_inference'
          ? 'ikawn'
          : 'safe_preview',
    capability: c.capability === 'video_edit' ? 'video_edit' : 'tryon',
    executionMode: execMode,
    liveQuotaConfirmed: Boolean(c.liveQuotaConfirmed),
    status: (c.status as RealtimeTryOnSession['status']) || (execMode === 'live_inference' ? 'connecting' : 'safe_preview'),
    cameraActive: Boolean(c.cameraActive),
    activeSlot: (c.activeSlot as GarmentCategory | 'full_outfit') || 'coat',
    activeItemId: (c.activeItemId as string | null) ?? null,
    referenceImageUrl: (c.referenceImageUrl as string | null) ?? null,
    referenceAssetId: (c.referenceAssetId as string | null) ?? null,
    prompt: (c.prompt as string | null) ?? null,
    modelName,
    sdkUrl: (c.sdkUrl as string | null) ?? null,
    sessionToken: ((c.sessionToken ?? c.clientToken) as string | null) ?? null,
    queuePosition: typeof c.queuePosition === 'number' ? c.queuePosition : null,
    expiresAt: typeof c.expiresAt === 'string' ? c.expiresAt : undefined,
    releasedAt: (c.releasedAt as string | null) ?? null,
  };
}

export function normalizeSizeRecommendation(raw: unknown): SizeRecommendation | null {
  const c = normalizeSnakeToCamel<Record<string, unknown>>(raw);
  if (!c || typeof c.productId !== 'string') return null;
  const confidence = (c.confidence as SizeRecommendation['confidence']) || 'medium';
  const confidenceLabel =
    typeof c.confidenceLabel === 'string' && c.confidenceLabel
      ? c.confidenceLabel
      : confidence === 'high'
        ? '较高'
        : confidence === 'medium'
          ? '中等'
          : confidence === 'low'
            ? '较低'
            : '数据不足';
  return {
    ...(c as unknown as SizeRecommendation),
    confidence,
    confidenceLabel,
    adjacentSizes: Array.isArray(c.adjacentSizes) ? (c.adjacentSizes as string[]) : [],
    sizeMatrix: Array.isArray(c.sizeMatrix) ? (c.sizeMatrix as SizeRecommendation['sizeMatrix']) : [],
    deltas: Array.isArray(c.deltas) ? (c.deltas as SizeRecommendation['deltas']) : [],
    missingFields: Array.isArray(c.missingFields) ? (c.missingFields as string[]) : [],
  };
}

export interface Muse2Client {
  readonly isLive: boolean;
  getTodayBriefing(): Promise<Muse2Result<{ weather: WeatherCardData; alternatives: MuseOutfit[] }>>;
  getWeeklyCalendar(): Promise<Muse2Result<CalendarCardData>>;
  createTravelPacking(destination: string, days: number, maxItems: number): Promise<Muse2Result<CalendarCardData>>;
  getDiscoverFeed(params: {
    subTab: DiscoverSubTab;
    explorationRatio: number;
    styleChannelId?: string;
    shopFilter?: string;
    savedIds?: string[];
    savedBucket?: 'all' | 'inspiration' | 'wishlist_product' | 'to_try_outfit';
  }): Promise<Muse2Result<{ items: DiscoverFeedItem[]; explorationRatio: number }>>;
  toggleDiscoverSaved(
    itemId: string,
    saved: boolean,
    bucket?: 'inspiration' | 'wishlist_product' | 'to_try_outfit',
  ): Promise<Muse2Result<{ itemId: string; saved: boolean }>>;
  getProductWardrobeGain(product: MuseProduct): Promise<Muse2Result<WardrobeGainSummary>>;
  getWardrobeDiagnosis(garments: MuseGarment[]): Promise<Muse2Result<WardrobeDiagnosisData>>;
  updateGarmentLifecycle(
    garmentId: string,
    lifecycleState: GarmentLifecycleState,
    wearCountDelta?: number,
    expectedRevision?: number,
  ): Promise<Muse2Result<{ garmentId: string; lifecycleState: GarmentLifecycleState }>>;
  batchIntakeGarments(items: Array<Omit<MuseGarment, 'id' | 'revision'>>): Promise<Muse2Result<MuseGarment[]>>;
  getStyleProfile(): Promise<Muse2Result<StyleProfile>>;
  updateMemoryStatus(
    memoryId: string,
    action: 'confirm' | 'dismiss' | 'correct',
    statement?: string,
  ): Promise<Muse2Result<{ memoryId: string; status: MemoryEntry['status'] }>>;
  triggerDreamConsolidation(currentProfile: StyleProfile): Promise<Muse2Result<{ profile: StyleProfile; summary: string }>>;
  submitStyleQuiz(
    currentProfile: StyleProfile,
    answers: Array<{ cardId: string; styleTag: string; reaction: StyleQuizReaction }>,
  ): Promise<Muse2Result<StyleProfile>>;
  updateGrowthPlan(plan: StyleGrowthPlan): Promise<Muse2Result<StyleGrowthPlan>>;
  getFitProfile(): Promise<Muse2Result<FitProfile>>;
  importReferenceSizeChart(url: string): Promise<{ chart: ProductSizeChart; note: string; sourceUrl: string; productId: string }>;
  saveBodyMeasurements(current: FitProfile, measurements: BodyMeasurements, fitPreference: FitProfile['fitPreference']): Promise<Muse2Result<FitProfile>>;
  addReferenceGarment(current: FitProfile, refGarment: Omit<ReferenceGarment, 'id'>): Promise<Muse2Result<FitProfile>>;
  recommendSize(fitProfile: FitProfile, product: MuseProduct, customChart?: ProductSizeChart | null, refresh?: boolean): Promise<Muse2Result<SizeRecommendation>>;
  submitFitFeedback(
    fitProfile: FitProfile,
    entry: FitFeedbackInput,
  ): Promise<Muse2Result<FitProfile>>;
  getSchedules(): Promise<Muse2Result<ProactiveSchedule[]>>;
  createSchedule(input: {
    kind: ProactiveSchedule['kind'];
    title: string;
    goal: string;
    cadenceLabel: string;
    budgetCapFen?: number | null;
    constraints?: string[];
  }): Promise<Muse2Result<ProactiveSchedule>>;
  toggleSchedule(schedule: ProactiveSchedule): Promise<Muse2Result<ProactiveSchedule>>;
  runScheduleNow(schedule: ProactiveSchedule): Promise<Muse2Result<{ schedule: ProactiveSchedule; runSummary: string }>>;
  createRealtimeTryonSession(input: {
    executionMode: RealtimeTryOnExecutionMode;
    liveQuotaConfirmed: boolean;
    cameraConsent: boolean;
    capability?: IkawnCapability;
    slot: GarmentCategory | 'full_outfit';
    itemId: string | null;
    referenceImageUrl?: string | null;
    prompt?: string | null;
  }): Promise<Muse2Result<RealtimeTryOnSession>>;
  switchRealtimeTryonGarment(
    sessionId: string,
    payload: IkawnMirrorSetPayload,
    executionMode: RealtimeTryOnExecutionMode,
  ): Promise<Muse2Result<{ switched: boolean; payload: IkawnMirrorSetPayload }>>;
  endRealtimeTryonSession(sessionId: string, executionMode: RealtimeTryOnExecutionMode): Promise<Muse2Result<{ releasedAt: string }>>;
}

const STYLE_CHANNEL_MAP: Record<string, string> = {
  city: 'minimal_commute',
  minimal: 'minimal_commute',
  commute: 'minimal_commute',
  college: 'american_vintage',
  vintage: 'american_vintage',
  outdoor: 'gorpcore_mountain',
  new_chinese: 'neo_chinese',
  japanese: 'japanese_casual',
  casual: 'japanese_casual',
};

const SLOT_LABELS: Record<string, string> = {
  coat: '外套',
  top: '内搭',
  bottom: '裤子',
  shoes: '鞋履',
  bag: '配饰',
};

function toScore100(value: unknown, fallback = 70): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return value <= 1 ? Math.round(value * 100) : Math.round(value);
}

const IRRELEVANT_PRODUCT_RE = /护士|医院|工作服|不退不换|胖mm|JK制服|学生制服|童装|老年|妈妈装/i;

function cleanDisplayProductTitle(raw: string): string {
  const cleaned = raw
    .replace(/【[^】]*】|\[[^\]]*\]/g, '')
    .replace(/(?:202\d|新款|爆款|网红|同款|特价|包邮|清仓|捡漏|福利|限时|女装|女春|女秋|女冬|春秋冬|秋冬季|冬季|秋季|春季|夏季|高个子|小个子|大码|显瘦|显高|洋气|减龄|气质|百搭|网红款)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || raw).slice(0, 22);
}

export function adaptBackendProduct(raw: Record<string, unknown>): MuseProduct {
  const shop = (raw.shop as Record<string, unknown> | undefined) ?? {};
  const gain = (raw.wardrobeGain as Record<string, unknown> | undefined) ?? {};
  const combos = Array.isArray(gain.combinations) ? gain.combinations : [];
  const rawTitle = String(raw.title ?? '精选单品');
  return {
    id: String(raw.id ?? ''),
    platform: 'taobao',
    externalId: String(raw.externalId ?? raw.id ?? ''),
    title: cleanDisplayProductTitle(rawTitle),
    category: (raw.category as MuseProduct['category']) ?? undefined,
    skuSummary: (raw.skuSummary as MuseProduct['skuSummary']) ?? null,
    priceFen: typeof raw.priceFen === 'number' ? raw.priceFen : null,
    currency: 'CNY',
    priceBasis: (raw.priceBasis as MuseProduct['priceBasis']) ?? 'unknown',
    imageUrls: Array.isArray(raw.imageUrls)
      ? raw.imageUrls.filter((u): u is string => typeof u === 'string' && Boolean(u))
      : [],
    url: String(raw.url ?? ''),
    shop: {
      name: typeof shop.name === 'string' ? shop.name : null,
      isTmall: typeof shop.isTmall === 'boolean' ? shop.isTmall : null,
      salesText: typeof shop.salesText === 'string' ? shop.salesText : null,
    },
    sponsored: typeof raw.sponsored === 'boolean' ? raw.sponsored : null,
    wardrobeGain: {
      matchedGarmentIds: Array.isArray(gain.matchedGarmentIds)
        ? gain.matchedGarmentIds.map(String)
        : [],
      matchedGarmentCount:
        typeof gain.matchedGarmentCount === 'number'
          ? gain.matchedGarmentCount
          : Array.isArray(gain.matchedGarmentIds)
            ? gain.matchedGarmentIds.length
            : 0,
      unlockedOutfitCount:
        typeof gain.unlockedOutfitCount === 'number' ? gain.unlockedOutfitCount : combos.length,
      combinations: combos.map((c: Record<string, unknown>, idx: number) => ({
        combinationId: String(c.combinationId ?? `combo-${idx}`),
        title: String(c.title ?? ''),
        scene: (c.scene as MuseProduct['wardrobeGain']['combinations'][number]['scene']) ?? 'daily',
        garmentIds: Array.isArray(c.garmentIds) ? c.garmentIds.map(String) : [],
        rationale: String(c.rationale ?? ''),
      })),
      duplicateWarning: Boolean(gain.duplicateWarning),
      duplicateGarmentIds: Array.isArray(gain.duplicateGarmentIds)
        ? gain.duplicateGarmentIds.map(String)
        : [],
      missingCategories: Array.isArray(gain.missingCategories)
        ? (gain.missingCategories as MuseProduct['wardrobeGain']['missingCategories'])
        : [],
    },
    queriedAt: typeof raw.queriedAt === 'string' ? raw.queriedAt : new Date().toISOString(),
    owned: false,
  };
}

function adaptBackendDiscoverItems(
  rawList: unknown[],
  fallbackSubTab: DiscoverSubTab,
): DiscoverFeedItem[] {
  const adapted: DiscoverFeedItem[] = [];
  for (const entry of rawList) {
    if (!entry || typeof entry !== 'object') continue;
    const raw = entry as Record<string, unknown>;
    if (
      (raw.kind === 'fusion_look' || raw.kind === 'product' || raw.kind === 'trend_topic') &&
      raw.scores &&
      typeof raw.scores === 'object'
    ) {
      adapted.push(raw as unknown as DiscoverFeedItem);
      continue;
    }
    const sb = (raw.scoreBreakdown as Record<string, unknown> | undefined) ?? {};
    const scores = {
      totalScore: toScore100(raw.score, 72),
      styleMatch: toScore100(sb.styleMatch, 72),
      wardrobeCompatibility: toScore100(sb.wardrobeCompatibility, 75),
      seasonWeather: toScore100(sb.seasonWeather, 82),
      behaviorHistory: toScore100(sb.behaviorHistory, 65),
      communityHeat: toScore100(sb.communityHeat, 70),
      exploration: toScore100(sb.exploration, 60),
    };

    if (raw.platform === 'taobao') {
      if (IRRELEVANT_PRODUCT_RE.test(String(raw.title ?? ''))) continue;
      const product = adaptBackendProduct(raw);
      adapted.push({
        id: product.id,
        subTab: 'shop',
        kind: 'product',
        product,
        scores,
        wardrobeGain: product.wardrobeGain,
      });
      continue;
    }

    if (raw.source === 'xiaohongshu' || raw.sourcePlatform === 'xiaohongshu' || raw.images) {
      const images = Array.isArray(raw.images)
        ? raw.images.filter((u): u is string => typeof u === 'string' && Boolean(u))
        : [];
      const matchedGarments = Array.isArray(raw.matchedGarments)
        ? (raw.matchedGarments as Array<Record<string, unknown>>)
        : [];
      const candidateProducts = Array.isArray(raw.candidateProducts)
        ? (raw.candidateProducts as Array<Record<string, unknown>>).map(adaptBackendProduct)
        : [];
      const rawHotspots = Array.isArray(raw.hotspots)
        ? (raw.hotspots as Array<Record<string, unknown>>)
        : [];
      const hotspots = rawHotspots.map((h, idx) => {
        const slot = (String(h.slot ?? h.category ?? 'top') as MuseProduct['category']) || 'top';
        const isOwned = h.source === 'owned';
        const g = matchedGarments.find((item) => String(item.id) === String(h.garmentId));
        const p = candidateProducts.find((item) => item.id === String(h.productId));
        return {
          id: `${String(raw.id ?? 'note')}-hs-${idx}`,
          slot,
          label: SLOT_LABELS[slot] ?? String(h.kind ?? '单品'),
          xPercent: typeof h.x === 'number' ? h.x : 50,
          yPercent: typeof h.y === 'number' ? h.y : 40 + idx * 18,
          matchedSource: (isOwned ? 'owned' : 'taobao') as 'owned' | 'taobao',
          refId: isOwned ? String(h.garmentId ?? g?.id ?? '') : String(h.productId ?? p?.id ?? ''),
          itemName: isOwned
            ? String(g?.name ?? h.kind ?? SLOT_LABELS[slot] ?? '已有单品')
            : String(p?.title ?? h.kind ?? SLOT_LABELS[slot] ?? '淘宝候选'),
          priceFen: isOwned ? 0 : (p?.priceFen ?? null),
          imageUrl: isOwned ? undefined : p?.imageUrls?.[0],
        };
      });
      const mixedReplicaItems = [
        ...matchedGarments.map((g) => ({
          slot: (String(g.category ?? 'top') as MuseProduct['category']) || 'top',
          label: String(g.name ?? '已有单品'),
          source: 'owned' as const,
          refId: String(g.id ?? ''),
          priceFen: 0,
        })),
        ...candidateProducts.map((p) => ({
          slot: p.category ?? ('top' as const),
          label: p.title.slice(0, 14),
          source: 'taobao' as const,
          refId: p.id,
          priceFen: p.priceFen,
          imageUrl: p.imageUrls[0],
        })),
      ];
      const likesCount = typeof raw.likedCount === 'number' ? raw.likedCount : null;
      const collectsCount = typeof raw.collectedCount === 'number' ? raw.collectedCount : null;
      const metricsParts: string[] = [];
      if (likesCount != null) metricsParts.push(`${likesCount} 赞`);
      if (collectsCount != null) metricsParts.push(`${collectsCount} 藏`);
      const text = typeof raw.text === 'string' ? raw.text.trim() : '';
      const rawTitle = typeof raw.title === 'string' ? raw.title.trim() : '';
      const title = rawTitle || (text ? text.slice(0, 34) + (text.length > 34 ? '…' : '') : '小红书穿搭灵感');
      const styleId = typeof raw.styleId === 'string' ? raw.styleId : '';
      const tags = Array.isArray(raw.tags)
        ? raw.tags.filter((t): t is string => typeof t === 'string' && Boolean(t))
        : [];
      adapted.push({
        id: String(raw.id ?? `xhs-${adapted.length}`),
        subTab: fallbackSubTab === 'seasonal' ? 'seasonal' : 'for_you',
        styleChannelId: STYLE_CHANNEL_MAP[styleId] ?? 'minimal_commute',
        kind: 'fusion_look',
        inspiration: {
          noteId: String(raw.id ?? ''),
          title,
          summary: text || title,
          coverUrl: images[0] ?? null,
          images,
          authorName: typeof raw.author === 'string' && raw.author.trim() ? raw.author.trim() : 'MUSE 穿搭达人',
          noteUrl: '',
          likesCount,
          collectsCount,
          metricsRangeLabel: metricsParts.length ? metricsParts.join(' · ') : '社区精选',
          analysisBasis: hotspots.length ? 'visual_hotspots' : 'text_summary',
          hotspots,
          matchedOwnedCount:
            typeof raw.matchedOwnedCount === 'number'
              ? raw.matchedOwnedCount
              : matchedGarments.length,
          mixedReplicaItems,
          styleTags: tags.length ? tags : styleId ? [styleId] : ['日常穿搭'],
          sponsored: typeof raw.sponsored === 'boolean' ? raw.sponsored : null,
        },
        product: candidateProducts[0],
        scores,
      });
    }
  }
  return adapted;
}

export function createMuse2Client(options: {
  api?: Api | null;
  capabilities?: Capabilities | null;
}): Muse2Client {
  const api = options.api ?? null;
  const caps = options.capabilities ?? null;
  const isLive = Boolean(api && caps?.mode === 'live');
  const demoProducts = createInitialProducts();
  const demoFeed = createInitialDiscoverFeed(demoProducts);

  async function tryLive<T>(
    fn: () => Promise<T>,
    fallback: () => T,
    fallbackNotice?: string,
  ): Promise<Muse2Result<T>> {
    if (!isLive || !api) {
      return {
        data: fallback(),
        provenance: 'demo_sample',
        notice: fallbackNotice || '离线示例数据（未连接云端业务服务）',
      };
    }
    try {
      const data = await fn();
      return { data, provenance: 'live' };
    } catch {
      return {
        data: fallback(),
        provenance: 'demo_sample',
        notice: fallbackNotice || '该能力暂未启用实时后端，当前展示可交互示例数据',
      };
    }
  }

  return {
    isLive,

    getTodayBriefing() {
      return tryLive(
        async () => {
          const raw = await api!.get<unknown>('/today/briefing');
          const normalized = normalizeTodayBriefing(raw);
          if (!normalized) throw new Error('invalid_briefing');
          return normalized;
        },
        () => createTodayBriefing(),
        '07:00 晨间简报示例（未连接天气与日程同步接口）',
      );
    },

    getWeeklyCalendar() {
      return tryLive(
        async () => {
          const raw = await api!.get<unknown>('/calendar');
          const normalized = normalizeSnakeToCamel<CalendarCardData>(raw);
          if (!Array.isArray(normalized?.days) || !normalized.days.length) {
            throw new Error('invalid_calendar');
          }
          return normalized;
        },
        () => createWeeklyCalendar(),
        '本周穿搭日历示例数据',
      );
    },

    createTravelPacking(destination, days, maxItems) {
      return tryLive(
        async () => {
          const raw = await api!.post<unknown>('/travel-packing-tasks', {
            destination,
            days_count: days,
            max_items: maxItems,
          });
          const normalized = normalizeSnakeToCamel<CalendarCardData>(raw);
          if (!Array.isArray(normalized?.days)) throw new Error('invalid_travel');
          return normalized;
        },
        () => {
          const base = createTokyoTravelCapsule();
          return {
            ...base,
            rangeLabel: `${destination} ${days} 天 · 仅带 ${maxItems} 件核心胶囊行李`,
            packingCapsule: base.packingCapsule
              ? { ...base.packingCapsule, destination, daysCount: days, totalGarmentCount: maxItems }
              : null,
          };
        },
        '智能胶囊行李规划示例（离线计算）',
      );
    },

    getDiscoverFeed(params) {
      return tryLive(
        async () => {
          const query = new URLSearchParams({
            sub_tab: params.subTab,
            exploration_ratio: String(params.explorationRatio),
            limit: '50',
            ...(params.styleChannelId && params.styleChannelId !== 'all'
              ? { style_id: params.styleChannelId }
              : {}),
          });
          const raw = await api!.get<unknown>(`/discover?${query.toString()}`);
          const res = normalizeSnakeToCamel<{ data?: unknown[]; items?: unknown[] }>(raw);
          const list = res.items || res.data;
          if (!Array.isArray(list) || !list.length) throw new Error('empty_discover');
          const adapted = adaptBackendDiscoverItems(list, params.subTab);
          if (!adapted.length) throw new Error('empty_discover');
          return { items: rankDiscoverFeed(adapted, params).items, explorationRatio: params.explorationRatio };
        },
        () => ({
          items: rankDiscoverFeed(demoFeed, params).items,
          explorationRatio: params.explorationRatio,
        }),
        '发现流示例数据（六因子探索权重本地实时重算）',
      );
    },

    toggleDiscoverSaved(itemId, saved, bucket = 'inspiration') {
      return tryLive(
        async () => {
          await api!.post('/discover/saved', {
            bucket,
            ref_id: itemId,
          });
          return { itemId, saved };
        },
        () => ({ itemId, saved }),
      );
    },

    getProductWardrobeGain(product) {
      return tryLive(
        async () => {
          const raw = await api!.post<unknown>(`/products/${encodeURIComponent(product.id)}/wardrobe-gain`, {});
          const normalized = normalizeSnakeToCamel<WardrobeGainSummary>(raw);
          if (typeof normalized?.unlockedOutfitCount !== 'number') throw new Error('invalid_gain');
          return normalized;
        },
        () => product.wardrobeGain,
      );
    },

    getWardrobeDiagnosis(garments) {
      return tryLive(
        async () => {
          const raw = await api!.get<unknown>('/wardrobe/diagnosis');
          const res = normalizeSnakeToCamel<WardrobeDiagnosisData>(raw);
          if (!res || !Array.isArray(res.categoryBalance)) throw new Error('invalid_diagnosis');
          return res;
        },
        () => computeWardrobeDiagnosis(garments.length ? garments : createInitialMuse2Garments()),
        '基于当前衣橱本地体检规则计算',
      );
    },

    updateGarmentLifecycle(garmentId, lifecycleState, wearCountDelta = 0, expectedRevision = 1) {
      return tryLive(
        async () => {
          await api!.post(`/garments/${encodeURIComponent(garmentId)}/lifecycle`, {
            expected_revision: Math.max(0, Math.floor(expectedRevision)),
            lifecycle_state: lifecycleState,
            increment_wear_count: wearCountDelta > 0,
          });
          return { garmentId, lifecycleState };
        },
        () => ({ garmentId, lifecycleState }),
      );
    },

    batchIntakeGarments(items) {
      return tryLive(
        async () => {
          const raw = await api!.post<unknown>('/wardrobe/batch-intake', { items });
          const res = normalizeSnakeToCamel<{ data?: MuseGarment[] }>(raw);
          if (!res?.data?.length) throw new Error('empty_batch');
          return res.data;
        },
        () =>
          items.map((item, idx) => ({
            ...item,
            id: `batch-${Date.now()}-${idx}`,
            revision: 1,
          })),
        '已保存到本机演示衣橱（未上传云端）',
      );
    },

    getStyleProfile() {
      return tryLive(
        async () => {
          const raw = await api!.get<unknown>('/style-profile');
          const res = normalizeSnakeToCamel<StyleProfile>(raw);
          if (!Array.isArray(res?.styleDna) || !res.styleDna.length) {
            throw new Error('invalid_style_profile');
          }
          return res;
        },
        () => createInitialStyleProfile(),
        '风格档案示例数据（连接 Qoder Memory 后同步云端记忆）',
      );
    },

    updateMemoryStatus(memoryId, action, statement) {
      const nextStatus: MemoryEntry['status'] =
        action === 'confirm' ? 'active' : action === 'dismiss' ? 'revoked' : 'active';
      return tryLive(
        async () => {
          if (action === 'dismiss') {
            await api!.del(`/style-profile/memories/${encodeURIComponent(memoryId)}`);
          } else {
            await api!.patch(`/style-profile/memories/${encodeURIComponent(memoryId)}`, {
              status: nextStatus,
              promote_to_explicit: true,
              ...(statement ? { statement } : {}),
            });
          }
          return { memoryId, status: nextStatus };
        },
        () => ({ memoryId, status: nextStatus }),
      );
    },

    triggerDreamConsolidation(currentProfile) {
      return tryLive(
        async () => {
          const raw = await api!.post<{ task_id?: string; profile?: StyleProfile; summary?: string }>(
            '/style-profile/dream-reviews',
            { scope: 'full_history', confirmed_by_user: true },
          );
          const taskId = raw?.task_id;
          if (taskId) {
            for (let i = 0; i < 12; i += 1) {
              await new Promise((r) => setTimeout(r, 350));
              const t = await api!.get<{ status?: string }>(`/tasks/${taskId}`).catch(() => null);
              if (t?.status === 'succeeded' || t?.status === 'failed') break;
            }
            const refreshed = await api!.get<unknown>('/style-profile');
            const norm = normalizeSnakeToCamel<Partial<StyleProfile>>(refreshed);
            if (norm && Array.isArray(norm.memories)) {
              const mergedProfile: StyleProfile = {
                ...currentProfile,
                ...norm,
                memories: norm.memories.length > 0 ? norm.memories : currentProfile.memories,
                styleDna:
                  Array.isArray(norm.styleDna) && norm.styleDna.length >= 3
                    ? norm.styleDna
                    : currentProfile.styleDna,
                representativePalette:
                  Array.isArray(norm.representativePalette) && norm.representativePalette.length > 0
                    ? norm.representativePalette
                    : currentProfile.representativePalette,
                seasonalReport: norm.seasonalReport || currentProfile.seasonalReport,
                growthPlan: norm.growthPlan || currentProfile.growthPlan,
              };
              const pendingCnt = mergedProfile.memories.filter(
                (m) => m.status === 'pending_confirmation',
              ).length;
              return {
                profile: mergedProfile,
                summary: `已完成衣橱与历史对话深度整理，提炼出 ${pendingCnt} 条待确认风格洞察。`,
              };
            }
          }
          const res = normalizeSnakeToCamel<{ profile?: StyleProfile; summary?: string }>(raw);
          if (!res?.profile) throw new Error('dream_unavailable');
          return { profile: res.profile, summary: res.summary || '已完成全历史风格记忆整理。' };
        },
        () => {
          const now = new Date().toISOString();
          const consolidated: MemoryEntry = {
            id: `mem-dream-${Date.now()}`,
            layer: 'inferred_cognition',
            kind: 'inferred',
            scope: 'persistent',
            status: 'pending_confirmation',
            statement: '衣橱以燕麦米、暖灰褐与羊毛纯棉材质为主，适合低饱和极简通勤叠穿。',
            evidenceRefs: ['dream_run_local'],
            evidenceSummary: '来自衣橱结构与色系整理',
            confidence: 0.86,
            observedAt: now,
          };
          return {
            profile: {
              ...currentProfile,
              revision: currentProfile.revision + 1,
              lastDreamAt: now,
              memories: [consolidated, ...currentProfile.memories.filter((m) => !m.id.startsWith('mem-dream-'))],
              updatedAt: now,
            },
            summary: '已完成衣橱与历史对话整理，提炼出 1 条待确认风格洞察。',
          };
        },
      );
    },

    submitStyleQuiz(currentProfile, answers) {
      return tryLive(
        async () => {
          const raw = await api!.post<unknown>('/style-profile/quiz', {
            answers: answers.map((a) => ({
              card_id: a.cardId,
              style_tag: a.styleTag,
              reaction: a.reaction,
            })),
          });
          const res = normalizeSnakeToCamel<StyleProfile>(raw);
          if (!Array.isArray(res?.styleDna) || !res.styleDna.length) throw new Error('quiz_fallback');
          return res;
        },
        () => applyStyleQuizResults(currentProfile, answers),
      );
    },

    updateGrowthPlan(plan) {
      const updatedAt = new Date().toISOString();
      return tryLive(
        async () => {
          const raw = await api!.put<unknown>('/style-profile/growth-plan', {
            id: plan.id,
            title: plan.title,
            from_style: plan.fromStyle,
            target_style: plan.targetStyle,
            duration_months: plan.durationMonths,
            current_phase_index: plan.currentPhaseIndex,
            milestones: plan.milestones.map((m) => ({
              id: m.id,
              phase_label: m.phaseLabel,
              goal: m.goal,
              focus_element: m.focusElement,
              completed: m.completed,
              ...(m.evidenceNote !== undefined ? { evidence_note: m.evidenceNote } : {}),
            })),
            created_at: plan.createdAt,
            updated_at: updatedAt,
          });
          return normalizeSnakeToCamel<StyleGrowthPlan>(raw);
        },
        () => ({ ...plan, updatedAt }),
      );
    },

    async importReferenceSizeChart(url) {
      if (!isLive || !api) throw new Error('请连接真实业务服务后导入商品尺码表');
      return api.post('/fit-profile/import-reference-chart', { url });
    },

    getFitProfile() {
      return tryLive(
        async () => {
          const raw = await api!.get<unknown>('/fit-profile');
          const res = normalizeSnakeToCamel<FitProfile>(raw);
          if (!res?.bodyMeasurements) throw new Error('invalid_fit_profile');
          return res;
        },
        () => createInitialFitProfile(),
        '个人尺码档案示例数据',
      );
    },

    async saveBodyMeasurements(current, measurements, fitPreference) {
      const next: FitProfile = {
        ...current,
        revision: current.revision + 1,
        bodyMeasurements: { ...measurements, updatedAt: new Date().toISOString() },
        fitPreference,
        updatedAt: new Date().toISOString(),
      };
      if (!isLive || !api) return { data: completeLocalFeedbackTargets(next), provenance: 'demo_sample' };
      const raw = await api.put<unknown>('/fit-profile', {
        expected_revision: current.revision,
        body_measurements: bodyMeasurementsPayload(measurements),
        fit_preference: fitPreference,
      });
      const saved = normalizeSnakeToCamel<FitProfile>(raw);
      if (!saved?.bodyMeasurements || !Number.isInteger(saved.revision) || saved.revision <= current.revision) {
        throw new Error('暂时无法确认身体档案已保存，请刷新档案后核对。');
      }
      return { data: saved, provenance: 'live' };
    },

    async addReferenceGarment(current, refGarment) {
      const created: ReferenceGarment = { ...refGarment, id: (refGarment as ReferenceGarment).id || `ref-${Date.now()}` };
      const next: FitProfile = {
        ...current,
        revision: current.revision + 1,
        referenceGarments: [created, ...current.referenceGarments.filter((r) => r.id !== created.id)],
        updatedAt: new Date().toISOString(),
      };
      const persist = async () => {
          await api!.post('/fit-profile/reference-garments', {
            id: created.id,
            name: refGarment.name,
            category: refGarment.category,
            brand: refGarment.brand ?? null,
            style_code: refGarment.styleCode ?? null,
            label_size: refGarment.labelSize,
            measurements_cm: refGarment.measurementsCm,
            ...(refGarment.measurementReview ? { measurement_review: refGarment.measurementReview } : {}),
            wear_impression: refGarment.wearImpression,
            wash_notes: refGarment.washNotes ?? null,
            measured_at: new Date().toISOString(),
          });
          const saved = normalizeSnakeToCamel<FitProfile>(await api!.get('/fit-profile'));
          if (!Array.isArray(saved.referenceGarments) || !saved.referenceGarments.some((r) => r.id === created.id)) throw new Error('参考衣保存后未能核实，请刷新重试');
          return saved;
      };
      if (isLive && api) return { data: await persist(), provenance: 'live' as const };
      return { data: completeLocalFeedbackTargets(next), provenance: 'demo_sample' as const };
    },

    async recommendSize(fitProfile, product, customChart, refresh = false) {
      const external = product.externalId?.replace(/^taobao:/, '') || product.id.replace(/^taobao:/, '');
      if (!customChart && api && /^\d{5,20}$/.test(external)) {
        const result = await api.post<{ chart: ProductSizeChart; note: string }>(
          '/products/' + encodeURIComponent(external) + '/auto-size-chart', refresh ? {refresh:true} : {});
        const data = computeSizeRecommendation(fitProfile, product, result.chart);
        data.caveat = data.caveat + ' ' + result.note;
        return { data, provenance: 'live' as const, notice: result.note };
      }
      // OpenAPI POST /size-recommendations enforces `additionalProperties: false` without `custom_chart`;
      // user-supplied manual charts are calculated deterministically client-side.
      if (customChart) {
        return Promise.resolve({
          data: computeSizeRecommendation(fitProfile, product, customChart),
          provenance: 'demo_sample',
          notice: '已基于你补充录入的成衣尺码表在本地实时比对差值',
        });
      }
      return tryLive(
        async () => {
          const raw = await api!.post<unknown>('/size-recommendations', {
            product_id: product.id,
          });
          const normalized = normalizeSizeRecommendation(raw);
          if (!normalized) throw new Error('size_fallback');
          return normalized;
        },
        () => computeSizeRecommendation(fitProfile, product, customChart),
      );
    },

    async submitFitFeedback(fitProfile, entry) {
      if (!isLive || !api) {
        return { data: applyFitFeedbackToProfile(fitProfile, entry), provenance: 'demo_sample' };
      }
      const raw = await api.post<unknown>('/fit-feedback', {
        garment_or_product_id: entry.garmentOrProductId,
        item_name: entry.itemName,
        size_label: entry.sizeLabel,
        tags: entry.tags,
        ...(entry.feedbackId ? { feedback_id: entry.feedbackId } : {}),
        ...(entry.completeMissing ? { complete_missing: true } : {}),
        ...(entry.revoke ? { revoke: true } : {}),
        ...(entry.category ? { category: entry.category } : {}),
        ...(entry.fitPreference ? { fit_preference: entry.fitPreference } : {}),
        ...(entry.purchasedMeasurementsCm ? { purchased_measurements_cm: entry.purchasedMeasurementsCm } : {}),
        ...(entry.baseTargetCm ? { base_target_cm: entry.baseTargetCm } : {}),
        ...(entry.chartRevision ? { chart_revision: entry.chartRevision } : {}),
        ...(entry.shoeLengthBasis ? { shoe_length_basis: entry.shoeLengthBasis } : {}),
        ...(entry.notes ? { notes: entry.notes } : {}),
      });
      const saved = normalizeSnakeToCamel<FitProfile>(raw);
      if (!Array.isArray(saved?.fitFeedback) || !Number.isInteger(saved.revision)) {
        throw new Error('暂时无法确认合身反馈已保存，请刷新档案后核对。');
      }
      return { data: saved, provenance: 'live' };
    },

    getSchedules() {
      return tryLive(
        async () => {
          const raw = await api!.get<unknown>('/schedules');
          const res = normalizeSnakeToCamel<{ data?: ProactiveSchedule[] }>(raw);
          if (!Array.isArray(res?.data) || !res.data.length) throw new Error('schedules_fallback');
          return res.data;
        },
        () => createInitialSchedules(demoProducts),
        '主动服务与长期委托示例数据',
      );
    },

    createSchedule(input) {
      const created: ProactiveSchedule = {
        id: `sched-${Date.now()}`,
        kind: input.kind,
        title: input.title,
        goal: input.goal,
        cadenceLabel: input.cadenceLabel,
        cronOrRule: '0 9 * * *',
        timezone: 'Asia/Shanghai',
        budgetCapFen: input.budgetCapFen ?? null,
        constraints: input.constraints?.length ? input.constraints : ['仅匹配当前可穿衣橱'],
        channel: 'in_app',
        paused: false,
        nextRunAt: '明天 09:00',
        lastRunAt: null,
        lastRunSummary: '已创建，等待首次巡检',
        revision: 1,
      };
      return tryLive(
        async () => {
          const raw = await api!.post<unknown>('/schedules', {
            kind: input.kind,
            title: input.title,
            goal: input.goal,
            cadence_label: input.cadenceLabel,
            cron_or_rule: created.cronOrRule,
            timezone: created.timezone,
            budget_cap_fen: input.budgetCapFen ?? null,
            constraints: created.constraints,
            channel: created.channel,
            confirmed_by_user: true,
          });
          const normalized = normalizeSnakeToCamel<ProactiveSchedule>(raw);
          return normalized?.id ? normalized : created;
        },
        () => created,
      );
    },

    toggleSchedule(schedule) {
      const next: ProactiveSchedule = {
        ...schedule,
        paused: !schedule.paused,
        nextRunAt: schedule.paused ? '下次计划窗口' : null,
        revision: schedule.revision + 1,
      };
      return tryLive(
        async () => {
          const raw = await api!.patch<unknown>(`/schedules/${encodeURIComponent(schedule.id)}`, {
            expected_revision: schedule.revision,
            paused: next.paused,
          });
          const normalized = normalizeSnakeToCamel<ProactiveSchedule>(raw);
          return normalized?.id ? normalized : next;
        },
        () => next,
      );
    },

    runScheduleNow(schedule) {
      const runSummary =
        schedule.kind === 'long_term_delegation'
          ? '试跑完成：核对 6 件深棕短外套，仅 1 件同时满足 ≤¥500 且匹配垂感西裤（+8 套新穿搭）。'
          : schedule.kind === 'daily_outfit'
            ? '试跑完成：已依据 12–19°C 午后小雨更新今日主推，避开麂皮德训鞋。'
            : `试跑完成：已检查「${schedule.title}」并记录本次预览摘要。`;
      const updated: ProactiveSchedule = {
        ...schedule,
        lastRunAt: '刚刚',
        lastRunSummary: runSummary,
        revision: schedule.revision + 1,
      };
      return tryLive(
        async () => {
          const raw = await api!.post<unknown>(`/schedules/${encodeURIComponent(schedule.id)}/run-now`, {});
          const res = normalizeSnakeToCamel<{ summary?: string }>(raw);
          return {
            schedule: { ...updated, lastRunSummary: res?.summary || runSummary },
            runSummary: res?.summary || runSummary,
          };
        },
        () => ({ schedule: updated, runSummary }),
        '离线试跑预览（未消耗外部检索额度）',
      );
    },

    createRealtimeTryonSession(input) {
      const allowLive =
        input.executionMode === 'live_inference' &&
        input.liveQuotaConfirmed &&
        input.cameraConsent &&
        Boolean(caps?.ikawn_realtime_tryon || caps?.realtime_tryon);

      const safeSession: RealtimeTryOnSession = {
        sessionId: `ikawn-safe-${Date.now()}`,
        provider: 'safe_preview',
        capability: input.capability || 'tryon',
        executionMode: 'safe_preview',
        liveQuotaConfirmed: false,
        status: 'safe_preview',
        cameraActive: false,
        activeSlot: input.slot,
        activeItemId: input.itemId,
        referenceImageUrl: input.referenceImageUrl ?? null,
        prompt: input.prompt ?? null,
        modelName: 'ikawn-mirror',
        sdkUrl: null,
        sessionToken: null,
      };

      if (!allowLive) {
        return Promise.resolve({
          data: safeSession,
          provenance: 'demo_sample',
          notice: '安全预览模式（零额度消耗）：可自由切换单品、调试口令与虚拟购物车，不会发起 iKawn 实时推理计费。',
        });
      }

      return tryLive(
        async () => {
          const raw = await api!.post<unknown>('/realtime-tryon-sessions', {
            provider: 'ikawn',
            capability: input.capability || 'tryon',
            execution_mode: 'live_inference',
            live_quota_confirmed: true,
            camera_consent: true,
            initial_slot: input.slot,
            ...(input.itemId ? { initial_item_id: input.itemId } : {}),
            reference_image_url: input.referenceImageUrl ?? null,
            prompt: input.prompt ?? null,
          });
          return normalizeRealtimeSession(raw);
        },
        () => safeSession,
        '后端 iKawn Mirror 实时会话尚未启用，已自动回退到安全预览模式（零额度消耗）',
      );
    },

    switchRealtimeTryonGarment(sessionId, payload, executionMode) {
      if (executionMode !== 'live_inference' || !isLive) {
        return Promise.resolve({
          data: { switched: true, payload },
          provenance: 'demo_sample',
        });
      }
      return tryLive(
        async () => {
          await api!.patch(`/realtime-tryon-sessions/${encodeURIComponent(sessionId)}`, {
            ...(payload.slot ? { slot: payload.slot } : {}),
            ...(payload.itemId ? { item_id: payload.itemId } : {}),
            ...(payload.referenceImageUrl !== undefined
              ? { reference_image_url: payload.referenceImageUrl }
              : {}),
            ...(payload.referenceAssetId !== undefined
              ? { reference_asset_id: payload.referenceAssetId }
              : {}),
            ...(payload.prompt !== undefined ? { prompt: payload.prompt } : {}),
          });
          return { switched: true, payload };
        },
        () => ({ switched: true, payload }),
      );
    },

    endRealtimeTryonSession(sessionId, executionMode) {
      const releasedAt = new Date().toISOString();
      if (executionMode !== 'live_inference' || !isLive) {
        return Promise.resolve({ data: { releasedAt }, provenance: 'demo_sample' });
      }
      return tryLive(
        async () => {
          await api!.del(`/realtime-tryon-sessions/${encodeURIComponent(sessionId)}`);
          return { releasedAt };
        },
        () => ({ releasedAt }),
      );
    },
  };
}
