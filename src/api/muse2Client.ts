import type { Api, Capabilities } from './client.ts';
import type {
  BodyMeasurements,
  CalendarCardData,
  DiscoverFeedItem,
  DiscoverSubTab,
  FitFeedbackTag,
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
  saveBodyMeasurements(current: FitProfile, measurements: BodyMeasurements, fitPreference: FitProfile['fitPreference']): Promise<Muse2Result<FitProfile>>;
  addReferenceGarment(current: FitProfile, refGarment: Omit<ReferenceGarment, 'id'>): Promise<Muse2Result<FitProfile>>;
  recommendSize(fitProfile: FitProfile, product: MuseProduct, customChart?: ProductSizeChart | null): Promise<Muse2Result<SizeRecommendation>>;
  submitFitFeedback(
    fitProfile: FitProfile,
    entry: { garmentOrProductId: string; itemName: string; sizeLabel: string | null; tags: FitFeedbackTag[]; notes?: string },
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
            ...(params.styleChannelId && params.styleChannelId !== 'all'
              ? { style_id: params.styleChannelId }
              : {}),
          });
          const raw = await api!.get<unknown>(`/discover?${query.toString()}`);
          const res = normalizeSnakeToCamel<{ data?: DiscoverFeedItem[]; items?: DiscoverFeedItem[] }>(raw);
          const list = res.items || res.data;
          if (!Array.isArray(list) || !list.length) throw new Error('empty_discover');
          return { items: rankDiscoverFeed(list, params).items, explorationRatio: params.explorationRatio };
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
          const raw = await api!.post<unknown>('/style-profile/dream-reviews', {});
          const res = normalizeSnakeToCamel<{ profile?: StyleProfile; summary?: string }>(raw);
          if (!res?.profile) throw new Error('dream_unavailable');
          return { profile: res.profile, summary: res.summary || '已完成云端 Dream 全历史记忆整理。' };
        },
        () => {
          const now = new Date().toISOString();
          const consolidated: MemoryEntry = {
            id: `mem-dream-${Date.now()}`,
            layer: 'inferred_cognition',
            kind: 'inferred',
            scope: 'persistent',
            status: 'pending_confirmation',
            statement: 'Dream 归纳观察：你在秋季偏好「高腰垂坠下装 + 温暖中性上装」，单件决策时高度看重能否搭配现有 3 条核心裤装。',
            evidenceRefs: ['dream_run_local', 'wear_history_34'],
            evidenceSummary: 'Dream 离线模拟归纳（待你确认，未覆盖任何显式偏好）',
            confidence: 0.88,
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
            summary: 'Dream 示例整理完成：已提炼 1 条新风格洞察（待你确认），所有显式偏好保持原样。',
          };
        },
        '离线模拟 Dream 整理（云端 Qoder Dream 服务未配置，不会伪装云端写入）',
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

    saveBodyMeasurements(current, measurements, fitPreference) {
      const next: FitProfile = {
        ...current,
        revision: current.revision + 1,
        bodyMeasurements: { ...measurements, updatedAt: new Date().toISOString() },
        fitPreference,
        updatedAt: new Date().toISOString(),
      };
      return tryLive(
        async () => {
          const raw = await api!.put<unknown>('/fit-profile', {
            expected_revision: current.revision,
            body_measurements: {
              height_cm: measurements.heightCm ?? null,
              weight_kg: measurements.weightKg ?? null,
              shoulder_cm: measurements.shoulderCm ?? null,
              chest_cm: measurements.chestCm ?? null,
              waist_cm: measurements.waistCm ?? null,
              hip_cm: measurements.hipCm ?? null,
              inseam_cm: measurements.inseamCm ?? null,
              arm_length_cm: measurements.armLengthCm ?? null,
            },
            fit_preference: fitPreference,
          });
          const res = normalizeSnakeToCamel<FitProfile>(raw);
          return res?.bodyMeasurements ? res : next;
        },
        () => next,
      );
    },

    addReferenceGarment(current, refGarment) {
      const created: ReferenceGarment = { ...refGarment, id: `ref-${Date.now()}` };
      const next: FitProfile = {
        ...current,
        revision: current.revision + 1,
        referenceGarments: [created, ...current.referenceGarments],
        updatedAt: new Date().toISOString(),
      };
      return tryLive(
        async () => {
          await api!.post('/fit-profile/reference-garments', {
            id: created.id,
            name: refGarment.name,
            category: refGarment.category,
            brand: refGarment.brand ?? null,
            style_code: refGarment.styleCode ?? null,
            label_size: refGarment.labelSize,
            measurements_cm: refGarment.measurementsCm,
            wear_impression: refGarment.wearImpression,
            wash_notes: refGarment.washNotes ?? null,
            measured_at: new Date().toISOString(),
          });
          return next;
        },
        () => next,
      );
    },

    recommendSize(fitProfile, product, customChart) {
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

    submitFitFeedback(fitProfile, entry) {
      const updated = applyFitFeedbackToProfile(fitProfile, entry);
      return tryLive(
        async () => {
          await api!.post('/fit-feedback', {
            garment_or_product_id: entry.garmentOrProductId,
            item_name: entry.itemName,
            size_label: entry.sizeLabel,
            tags: entry.tags,
            ...(entry.notes ? { notes: entry.notes } : {}),
          });
          return updated;
        },
        () => updated,
      );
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
