/**
 * Pure formatting, URL safety, XSS sanitization, card envelope validation,
 * and multimodal share parsing utilities for MUSE 2.0 Generative UI cards.
 */
import {
  GENERATIVE_CARD_TYPES,
  formatFenYuan,
  type CardStatus,
  type GarmentCategory,
  type GenerativeCard,
  type GenerativeCardAction,
  type GenerativeCardActionId,
  type GenerativeCardType,
  type LumiReplyBlock,
  type LumiReplyEnvelope,
  type MultimodalIntent,
  type PriceBasis,
} from '../types/muse2.ts';

export const PRICE_BASIS_LABELS: Record<PriceBasis, string> = {
  page: '页面参考价',
  list: '划线价',
  promotion: '活动参考价',
  sku: 'SKU 规格价',
  unknown: '参考价口径未知',
};

export const SLOT_LABELS: Record<GarmentCategory, string> = {
  coat: '外套',
  top: '上装',
  bottom: '下装',
  shoes: '鞋履',
  bag: '配饰',
};

export const ALLOWED_CARD_TYPES = new Set<string>(GENERATIVE_CARD_TYPES);

export const ALLOWED_ACTION_IDS = new Set<GenerativeCardActionId>([
  'try_on',
  'after_buying',
  'swap_item',
  'replicate_wardrobe',
  'add_to_fitting_room',
  'confirm_memory',
  'dismiss_memory',
  'correct_memory',
  'wear_outfit',
  'adopt_draft',
  'open_product',
  'check_size',
  'compare_items',
  'open_source',
  'ask_lumi',
  'toggle_schedule',
  'run_schedule_now',
  'edit_schedule',
  'start_dream',
  'submit_fit_feedback',
  'save_look',
  'start_deep_research',
  'toggle_lock_slot',
  'select_calendar_day',
  'open_diagnosis_plan',
]);

const ALLOWED_CARD_STATUSES = new Set<CardStatus>([
  'loading',
  'partial',
  'ready',
  'empty',
  'stale',
  'error',
  'cancelled',
  'unauthorized',
]);

/**
 * Format integer minor units (分, CNY cents) into crisp editorial Yuan display.
 * Unknown / null / negative / non-integer amounts NEVER silently become ¥0.
 */
export function formatCents(
  cents: number | null | undefined,
  options: { currency?: string; exactDecimals?: boolean } = {},
): string {
  const { currency = 'CNY', exactDecimals = false } = options;
  if (cents === null || cents === undefined) return '价格待确认';
  if (typeof cents !== 'number' || !Number.isFinite(cents) || !Number.isInteger(cents) || cents < 0) {
    return '价格待确认';
  }
  if (currency === 'CNY' && !exactDecimals) {
    return formatFenYuan(cents);
  }
  const symbol = currency === 'CNY' ? '¥' : `${currency} `;
  return `${symbol}${(cents / 100).toFixed(2)}`;
}

/**
 * Format added budget and optional budget cap cleanly in integer cents.
 */
export function formatBudgetSummary(
  addedFen: number | null | undefined,
  budgetCapFen?: number | null,
  costComplete = true,
  knownSubtotalFen?: number,
): string {
  if (!costComplete && (addedFen === null || addedFen === undefined)) {
    return typeof knownSubtotalFen === 'number' && knownSubtotalFen > 0
      ? `已知补购 ${formatFenYuan(knownSubtotalFen)}（含待确认价格单品）`
      : '部分候补商品价格待确认';
  }
  if (typeof addedFen !== 'number' || !Number.isInteger(addedFen) || addedFen < 0) {
    return '预算待确认';
  }
  if (addedFen === 0) return '零新增预算';
  const spent = formatFenYuan(addedFen);
  if (typeof budgetCapFen === 'number' && Number.isInteger(budgetCapFen) && budgetCapFen > 0) {
    const remaining = budgetCapFen - addedFen;
    if (remaining >= 0) {
      return `补购 ${spent} · 预算余 ${formatFenYuan(remaining)}`;
    }
    return `补购 ${spent} · 超出预算 ${formatFenYuan(Math.abs(remaining))}`;
  }
  return `补购 ${spent}`;
}

/**
 * Format centimeter delta against user's reference garment (e.g. "+2cm", "-1cm", "相同", "未知").
 */
export function formatDeltaCm(delta: number | null | undefined): string {
  if (typeof delta !== 'number' || !Number.isFinite(delta)) return '未知';
  const rounded = Math.round(delta * 10) / 10;
  if (Math.abs(rounded) < 0.05) return '相同';
  return rounded > 0 ? `+${rounded}cm` : `${rounded}cm`;
}

/**
 * Format a dimension in centimeters or display '未知' when absent.
 */
export function formatMeasureCm(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return '未知';
  }
  const rounded = Math.round(value * 10) / 10;
  return `${rounded}cm`;
}

const TRUSTED_IMAGE_HOSTS = [
  'xhscdn.com',
  'xiaohongshu.com',
  'alicdn.com',
  'taobaocdn.com',
  'tbcdn.cn',
  'tmall.com',
];

const LOCAL_ASSET_PATTERN = /^\/(?:images|assets|icons)\/[a-zA-Z0-9._/-]+$/;
const PRIVATE_MEDIA_PATTERN = /^\/api\/v1\/media\/[a-f0-9-]+\/content(?:\?.*)?$/i;

/**
 * Strict image URL validator for Generative UI cards.
 * Allows bundled /images, /assets, /icons, protected /api/v1/media/:id/content,
 * allowlisted HTTPS Xiaohongshu/Taobao CDNs, and explicitly authorized URLs.
 * Blocks javascript:, data:, file:, vbscript:, credentials-in-URL, arbitrary trackers.
 */
export function safeCardImageUrl(
  value: unknown,
  options: {
    origin?: string;
    allowedUrls?: Iterable<string>;
    allowBlobPreview?: boolean;
  } = {},
): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  if (/^(?:javascript|vbscript|data|file):/i.test(trimmed)) return '';
  if (options.allowBlobPreview && trimmed.startsWith('blob:')) return trimmed;

  if (LOCAL_ASSET_PATTERN.test(trimmed) || PRIVATE_MEDIA_PATTERN.test(trimmed)) {
    return trimmed;
  }

  const origin =
    options.origin ||
    (typeof location !== 'undefined' && location.origin
      ? location.origin
      : 'https://muse.local');

  try {
    const parsed = new URL(trimmed, origin);
    if (parsed.username || parsed.password) return '';
    if (parsed.origin === origin) {
      if (
        LOCAL_ASSET_PATTERN.test(parsed.pathname) ||
        PRIVATE_MEDIA_PATTERN.test(parsed.pathname)
      ) {
        return parsed.pathname + parsed.search;
      }
    }
    if (parsed.protocol === 'https:' && !parsed.port) {
      const host = parsed.hostname.toLowerCase();
      const trusted = TRUSTED_IMAGE_HOSTS.some(
        (domain) => host === domain || host.endsWith(`.${domain}`),
      );
      if (trusted) {
        return host === 'xhscdn.com' || host.endsWith('.xhscdn.com')
          ? parsed.href.replace(
              /\/format\/(?:heif|heic)(?=\/|[&|]|$)/gi,
              '/format/webp',
            )
          : parsed.href;
      }
    }
    if (options.allowedUrls) {
      for (const candidate of options.allowedUrls) {
        try {
          if (
            new URL(candidate, origin).href === parsed.href &&
            (parsed.protocol === 'https:' || parsed.origin === origin)
          ) {
            return parsed.href;
          }
        } catch {
          /* ignore malformed allowedUrl */
        }
      }
    }
  } catch {
    return '';
  }
  return '';
}

/**
 * Strict external link validator. Permits only http(s) without embedded credentials.
 * Blocks javascript:, data:, vbscript:, file:, etc.
 */
export function safeExternalUrl(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (!['https:', 'http:'].includes(parsed.protocol)) return '';
    if (parsed.username || parsed.password) return '';
    return parsed.href;
  } catch {
    return '';
  }
}

export function buildXhsSearchUrl(
  title: string,
  authorName?: string,
  rawUrl?: string,
): string {
  const safe = safeExternalUrl(rawUrl);
  if (safe) {
    try {
      const parsed = new URL(safe);
      const isXhs = /(?:^|\.)xiaohongshu\.com$/i.test(parsed.hostname);
      if (!isXhs) return safe;
    } catch {
      /* fall through to search URL */
    }
  }
  const cleanAuthor =
    authorName && !['小红书博主', '小红书作者'].includes(authorName.trim())
      ? authorName.trim()
      : '';
  const cleanTitle = (title || '')
    .replace(/#[^\s#]+/g, ' ')
    .replace(/[…]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 28);
  const keyword = [cleanAuthor, cleanTitle].filter(Boolean).join(' ').trim();
  if (!keyword) return safe;
  return `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(keyword)}&source=web_search_result_notes`;
}

/**
 * Strip raw HTML tags and control characters from untrusted external snippets.
 */
export function sanitizePlainText(value: unknown, maxLength = 240): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

/**
 * Format ISO timestamp into compact zh-CN timestamp.
 */
export function formatShortTimestamp(iso?: string | null): string {
  if (!iso) return '时间未知';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return '时间未知';
  const d = new Date(parsed);
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${month}月${day}日 ${hh}:${mm}`;
}

export function isGenerativeCardType(value: unknown): value is GenerativeCardType {
  return typeof value === 'string' && ALLOWED_CARD_TYPES.has(value);
}

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function snakeToCamelKey(key: string): string {
  return key.replace(/_([a-z0-9])/g, (_, ch: string) => ch.toUpperCase());
}

/**
 * Recursively convert snake_case keys to camelCase while blocking prototype
 * pollution keys and optionally preserving dictionary map keys (e.g. `metrics`).
 */
export function deepCamelCase(
  value: unknown,
  preserveChildrenOfKeys: ReadonlySet<string> = new Set(['metrics']),
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => deepCamelCase(item, preserveChildrenOfKeys));
  }
  if (!value || typeof value !== 'object') return value;
  const out: Record<string, unknown> = {};
  for (const [rawKey, rawVal] of Object.entries(value as Record<string, unknown>)) {
    if (UNSAFE_OBJECT_KEYS.has(rawKey)) continue;
    const camelKey = snakeToCamelKey(rawKey);
    if (
      preserveChildrenOfKeys.has(rawKey) ||
      preserveChildrenOfKeys.has(camelKey)
    ) {
      out[camelKey] =
        rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)
          ? Object.fromEntries(
              Object.entries(rawVal as Record<string, unknown>).filter(
                ([k]) => !UNSAFE_OBJECT_KEYS.has(k),
              ),
            )
          : rawVal;
      continue;
    }
    const normalizedVal = deepCamelCase(rawVal, preserveChildrenOfKeys);
    // Do not let a snake_case sibling overwrite an explicit camelCase field
    if (!(camelKey in out) || rawKey === camelKey) {
      out[camelKey] = normalizedVal;
    }
  }
  return out;
}

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function normalizeProductObject(raw: unknown): Record<string, unknown> {
  const p = { ...asRecord(raw) };
  if (!Array.isArray(p.imageUrls)) {
    p.imageUrls = Array.isArray(p.images)
      ? p.images
      : typeof p.imageUrl === 'string'
        ? [p.imageUrl]
        : [];
  }
  if (!p.shop || typeof p.shop !== 'object') {
    p.shop = {
      name: typeof p.shopName === 'string' ? p.shopName : null,
      isTmall: typeof p.isTmall === 'boolean' ? p.isTmall : null,
      salesText: typeof p.salesText === 'string' ? p.salesText : null,
    };
  }
  const wg = asRecord(p.wardrobeGain);
  p.wardrobeGain = {
    matchedGarmentIds: Array.isArray(wg.matchedGarmentIds) ? wg.matchedGarmentIds : [],
    matchedGarmentCount:
      typeof wg.matchedGarmentCount === 'number'
        ? wg.matchedGarmentCount
        : Array.isArray(wg.matchedGarmentIds)
          ? wg.matchedGarmentIds.length
          : 0,
    unlockedOutfitCount:
      typeof wg.unlockedOutfitCount === 'number'
        ? wg.unlockedOutfitCount
        : Array.isArray(wg.combinations)
          ? wg.combinations.length
          : 0,
    combinations: Array.isArray(wg.combinations) ? wg.combinations : [],
    duplicateWarning: Boolean(wg.duplicateWarning),
    duplicateGarmentIds: Array.isArray(wg.duplicateGarmentIds) ? wg.duplicateGarmentIds : [],
    duplicateSummary:
      typeof wg.duplicateSummary === 'string' ? wg.duplicateSummary : null,
    ...(typeof wg.sceneCount === 'number' ? { sceneCount: wg.sceneCount } : {}),
  };
  p.owned = false;
  if (!p.currency) p.currency = 'CNY';
  if (!p.priceBasis) p.priceBasis = 'unknown';
  if (!p.platform) p.platform = 'taobao';
  if (p.priceFen === undefined) p.priceFen = null;
  if (!p.queriedAt) p.queriedAt = new Date().toISOString();
  return p;
}

/**
 * Normalize backend snake_case or partial card.data shapes into canonical camelCase
 * structures expected by all 11 Generative UI card components.
 */
export function normalizeCardData(
  type: GenerativeCardType,
  rawData: unknown,
  fallbackTitle = '',
): Record<string, unknown> {
  const data = asRecord(deepCamelCase(rawData));

  switch (type) {
    case 'OutfitCard': {
      const rawOutfits = Array.isArray(data.outfits)
        ? data.outfits
        : data.outfit
          ? [data.outfit, data.alternative].filter(Boolean)
          : data.items
            ? [data]
            : [];
      const outfits = rawOutfits.map((entry) => {
        const o = { ...asRecord(entry) };
        const items = Array.isArray(o.items)
          ? o.items.map((it) => {
              const item = { ...asRecord(it) };
              if (!item.currency) item.currency = 'CNY';
              if (item.priceFen === undefined) item.priceFen = null;
              item.locked = Boolean(item.locked);
              return item;
            })
          : [];
        const ownedCount =
          typeof o.ownedCount === 'number'
            ? o.ownedCount
            : items.filter((i) => i.source === 'owned').length;
        const candidateCount =
          typeof o.candidateCount === 'number'
            ? o.candidateCount
            : items.filter((i) => i.source !== 'owned').length;
        return {
          ...o,
          id: typeof o.id === 'string' ? o.id : `outfit-${Math.random().toString(36).slice(2, 8)}`,
          revision: typeof o.revision === 'number' ? o.revision : 1,
          scene: typeof o.scene === 'string' ? o.scene : 'daily',
          tier:
            o.tier === 'safe' || o.tier === 'breakthrough' || o.tier === 'advanced'
              ? o.tier
              : candidateCount > 0
                ? 'advanced'
                : 'safe',
          title: typeof o.title === 'string' ? o.title : fallbackTitle || '搭配方案',
          items,
          lockedSlots: Array.isArray(o.lockedSlots) ? o.lockedSlots : [],
          ownedCount,
          candidateCount,
          addedBudgetFen: o.addedBudgetFen === undefined ? null : o.addedBudgetFen,
          knownSubtotalFen:
            typeof o.knownSubtotalFen === 'number' ? o.knownSubtotalFen : 0,
          costComplete: o.costComplete !== undefined ? Boolean(o.costComplete) : true,
          currency: 'CNY',
          unlockedCombinationsCount:
            typeof o.unlockedCombinationsCount === 'number'
              ? o.unlockedCombinationsCount
              : 0,
          unlockedEvidence: Array.isArray(o.unlockedEvidence)
            ? o.unlockedEvidence
            : [],
          rationale: typeof o.rationale === 'string' ? o.rationale : '',
          createdAt:
            typeof o.createdAt === 'string'
              ? o.createdAt
              : new Date().toISOString(),
        };
      });
      return { ...data, outfits };
    }

    case 'ProductCard': {
      const productRaw = data.product ? data.product : data;
      return {
        ...data,
        product: normalizeProductObject(productRaw),
      };
    }

    case 'InspirationCard': {
      const images = Array.isArray(data.images) ? data.images : [];
      const coverUrl =
        typeof data.coverUrl === 'string'
          ? data.coverUrl
          : typeof images[0] === 'string'
            ? images[0]
            : null;
      const resolvedTitle = typeof data.title === 'string' ? data.title : fallbackTitle;
      const resolvedAuthor =
        typeof data.authorName === 'string'
          ? data.authorName
          : typeof data.author === 'string'
            ? data.author
            : '小红书作者';
      const rawNoteUrl =
        typeof data.noteUrl === 'string'
          ? data.noteUrl
          : typeof data.url === 'string'
            ? data.url
            : '';
      return {
        ...data,
        noteId:
          typeof data.noteId === 'string'
            ? data.noteId
            : typeof data.id === 'string'
              ? data.id
              : '',
        title: resolvedTitle,
        summary:
          typeof data.summary === 'string'
            ? data.summary
            : typeof data.text === 'string'
              ? data.text
              : '',
        coverUrl,
        authorName: resolvedAuthor,
        noteUrl: buildXhsSearchUrl(resolvedTitle, resolvedAuthor, rawNoteUrl),
        analysisBasis:
          data.analysisBasis === 'visual_hotspots' ||
          data.analysisBasis === 'text_summary' ||
          data.analysisBasis === 'editorial_curated'
            ? data.analysisBasis
            : 'text_summary',
        hotspots: Array.isArray(data.hotspots) ? data.hotspots : [],
        matchedOwnedCount:
          typeof data.matchedOwnedCount === 'number' ? data.matchedOwnedCount : 0,
        mixedReplicaItems: Array.isArray(data.mixedReplicaItems)
          ? data.mixedReplicaItems
          : [],
        styleTags: Array.isArray(data.styleTags)
          ? data.styleTags
          : Array.isArray(data.tags)
            ? data.tags
            : [],
      };
    }

    case 'TryOnCard': {
      const rawMode = data.mode;
      let mode: 'photo' | 'realtime' | 'compare' = 'photo';
      let executionMode = data.executionMode;
      let provider = data.provider;
      if (rawMode === 'realtime' || rawMode === 'safe_preview' || rawMode === 'live_ikawn') {
        mode = 'realtime';
        if (!provider) provider = 'ikawn';
        if (!executionMode) {
          executionMode = rawMode === 'live_ikawn' ? 'live_inference' : 'safe_preview';
        }
      } else if (rawMode === 'compare') {
        mode = 'compare';
      }
      return {
        ...data,
        mode,
        ...(provider ? { provider } : {}),
        ...(executionMode ? { executionMode } : {}),
        resultImageUrl:
          typeof data.resultImageUrl === 'string' ? data.resultImageUrl : null,
        personSourceLabel:
          typeof data.personSourceLabel === 'string'
            ? data.personSourceLabel
            : '试穿人像',
        outfitTitle:
          typeof data.outfitTitle === 'string'
            ? data.outfitTitle
            : fallbackTitle || '搭配试穿',
        outfitRevision:
          typeof data.outfitRevision === 'number' ? data.outfitRevision : 1,
        isStaleDraft: Boolean(data.isStaleDraft),
        provenanceTags: Array.isArray(data.provenanceTags)
          ? data.provenanceTags
          : [],
        truthfulFitNotice:
          typeof data.truthfulFitNotice === 'string'
            ? data.truthfulFitNotice
            : '视觉生成仅供审美参考，松紧合身度请结合尺码卡片判断。',
      };
    }

    case 'SizeCard': {
      const recRaw = asRecord(data.recommendation ?? data);
      const deltas = Array.isArray(recRaw.deltas) ? recRaw.deltas : [];
      const sizeMatrix = Array.isArray(recRaw.sizeMatrix)
        ? recRaw.sizeMatrix
        : Array.isArray(recRaw.rows)
          ? recRaw.rows
          : [];
      return {
        ...data,
        recommendation: {
          ...recRaw,
          productId:
            typeof recRaw.productId === 'string' ? recRaw.productId : '',
          productTitle:
            typeof recRaw.productTitle === 'string'
              ? recRaw.productTitle
              : fallbackTitle,
          recommendedSize:
            typeof recRaw.recommendedSize === 'string'
              ? recRaw.recommendedSize
              : null,
          adjacentSizes: Array.isArray(recRaw.adjacentSizes)
            ? recRaw.adjacentSizes
            : [],
          sizeMatrix,
          referenceGarmentName:
            typeof recRaw.referenceGarmentName === 'string'
              ? recRaw.referenceGarmentName
              : null,
          deltas,
          expectedFitFeel:
            typeof recRaw.expectedFitFeel === 'string'
              ? recRaw.expectedFitFeel
              : '待核对',
          confidence:
            recRaw.confidence === 'high' ||
            recRaw.confidence === 'medium' ||
            recRaw.confidence === 'low' ||
            recRaw.confidence === 'insufficient_data'
              ? recRaw.confidence
              : 'medium',
          confidenceLabel:
            typeof recRaw.confidenceLabel === 'string'
              ? recRaw.confidenceLabel
              : '中等',
          missingFields: Array.isArray(recRaw.missingFields)
            ? recRaw.missingFields
            : [],
          caveat:
            typeof recRaw.caveat === 'string'
              ? recRaw.caveat
              : '跨品牌版型存在误差，请结合实际肩宽与穿着习惯判断。',
        },
      };
    }

    case 'ReportCard': {
      const samples = Array.isArray(data.communitySamples)
        ? data.communitySamples.map((s) => {
            const sample = asRecord(s);
            return {
              ...sample,
              title: typeof sample.title === 'string' ? sample.title : '',
              author:
                typeof sample.author === 'string'
                  ? sample.author
                  : typeof sample.authorName === 'string'
                    ? sample.authorName
                    : '社区作者',
              noteUrl:
                typeof sample.noteUrl === 'string'
                  ? sample.noteUrl
                  : typeof sample.url === 'string'
                    ? sample.url
                    : '',
            };
          })
        : undefined;
      const recommendedBuys = Array.isArray(data.recommendedBuys)
        ? data.recommendedBuys.map((p) => normalizeProductObject(p))
        : undefined;
      return {
        ...data,
        reportKind:
          data.reportKind === 'deep_research' ||
          data.reportKind === 'wardrobe_diagnosis' ||
          data.reportKind === 'seasonal_report' ||
          data.reportKind === 'trend_brief'
            ? data.reportKind
            : data.diagnosis
              ? 'wardrobe_diagnosis'
              : data.seasonal
                ? 'seasonal_report'
                : 'deep_research',
        timeframeLabel:
          typeof data.timeframeLabel === 'string' ? data.timeframeLabel : '近期采样',
        sampleCount: typeof data.sampleCount === 'number' ? data.sampleCount : 0,
        summary: typeof data.summary === 'string' ? data.summary : '',
        ...(samples ? { communitySamples: samples } : {}),
        ...(recommendedBuys ? { recommendedBuys } : {}),
        limitations: Array.isArray(data.limitations) ? data.limitations : [],
        nextSteps: Array.isArray(data.nextSteps) ? data.nextSteps : [],
      };
    }

    case 'MemoryCard': {
      const entries = Array.isArray(data.entries)
        ? data.entries
        : Array.isArray(data.memories)
          ? data.memories
          : [];
      return {
        ...data,
        headline:
          typeof data.headline === 'string'
            ? data.headline
            : fallbackTitle || '风格记忆',
        entries: entries.map((e) => {
          const item = asRecord(e);
          return {
            ...item,
            id: typeof item.id === 'string' ? item.id : `mem-${Math.random().toString(36).slice(2, 8)}`,
            layer: typeof item.layer === 'string' ? item.layer : 'explicit_preference',
            kind: item.kind === 'inferred' ? 'inferred' : 'explicit',
            scope:
              item.scope === 'session_only' ||
              item.scope === 'seasonal' ||
              item.scope === 'persistent'
                ? item.scope
                : 'persistent',
            status: typeof item.status === 'string' ? item.status : 'active',
            statement: typeof item.statement === 'string' ? item.statement : '',
            evidenceRefs: Array.isArray(item.evidenceRefs) ? item.evidenceRefs : [],
            confidence: typeof item.confidence === 'number' ? item.confidence : null,
            observedAt:
              typeof item.observedAt === 'string'
                ? item.observedAt
                : new Date().toISOString(),
          };
        }),
      };
    }

    case 'TaskCard': {
      let schedule = data.schedule ? asRecord(data.schedule) : null;
      if (
        !schedule &&
        (data.scheduleId || data.cadenceLabel || data.frequency || data.cronOrRule)
      ) {
        schedule = {
          id:
            typeof data.scheduleId === 'string'
              ? data.scheduleId
              : typeof data.id === 'string'
                ? data.id
                : 'schedule-1',
          kind: typeof data.kind === 'string' ? data.kind : 'long_term_delegation',
          title: typeof data.title === 'string' ? data.title : fallbackTitle,
          goal: typeof data.goal === 'string' ? data.goal : '',
          cadenceLabel:
            typeof data.cadenceLabel === 'string' && data.cadenceLabel.startsWith('daily') && typeof data.cronOrRule === 'string'
              ? '每天 ' + data.cronOrRule
              : typeof data.cadenceLabel === 'string'
                ? data.cadenceLabel
                : typeof data.frequency === 'string'
                  ? data.frequency
                  : '定时执行',
          cronOrRule: typeof data.cronOrRule === 'string' ? data.cronOrRule : '',
          timezone: typeof data.timezone === 'string' ? data.timezone : 'Asia/Shanghai',
          budgetCapFen:
            data.budgetCapFen === undefined ? null : data.budgetCapFen,
          constraints: Array.isArray(data.constraints) ? data.constraints : [],
          channel: data.channel === 'push_authorized' ? 'push_authorized' : 'in_app',
          paused: Boolean(data.paused),
          nextRunAt: typeof data.nextRunAt === 'string' ? data.nextRunAt : null,
          lastRunAt: typeof data.lastRunAt === 'string' ? data.lastRunAt : null,
          lastRunSummary:
            typeof data.lastRunSummary === 'string' ? data.lastRunSummary : null,
          matchedProductPreview: data.matchedProductPreview
            ? normalizeProductObject(data.matchedProductPreview)
            : null,
          revision: typeof data.revision === 'number' ? data.revision : 1,
        };
      } else if (schedule?.matchedProductPreview) {
        schedule = {
          ...schedule,
          matchedProductPreview: normalizeProductObject(
            schedule.matchedProductPreview,
          ),
        };
      }
      return {
        ...data,
        taskKind:
          data.taskKind === 'schedule' ||
          data.taskKind === 'delegation' ||
          data.taskKind === 'deep_research'
            ? data.taskKind
            : schedule
              ? ['long_term_delegation', 'price_drop'].includes(String(schedule.kind)) ? 'delegation' : 'schedule'
              : 'deep_research',
        ...(schedule ? { schedule } : {}),
      };
    }

    default:
      return data;
  }
}

export function sanitizeGenerativeAction(
  raw: unknown,
): GenerativeCardAction | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (
    typeof candidate.id !== 'string' ||
    !ALLOWED_ACTION_IDS.has(candidate.id as GenerativeCardActionId)
  ) {
    return null;
  }
  const label = sanitizePlainText(candidate.label, 48);
  if (!label) return null;
  const variant =
    candidate.variant === 'primary' ||
    candidate.variant === 'secondary' ||
    candidate.variant === 'ghost'
      ? candidate.variant
      : undefined;
  const rawTargetRef =
    typeof candidate.targetRef === 'string'
      ? candidate.targetRef
      : typeof candidate.target_ref === 'string'
        ? candidate.target_ref
        : '';
  return {
    id: candidate.id as GenerativeCardActionId,
    label,
    ...(variant ? { variant } : {}),
    ...(rawTargetRef.trim()
      ? { targetRef: sanitizePlainText(rawTargetRef, 120) }
      : {}),
    ...(candidate.payload &&
    typeof candidate.payload === 'object' &&
    !Array.isArray(candidate.payload)
      ? { payload: asRecord(deepCamelCase(candidate.payload)) }
      : {}),
  };
}

export type UnknownGenerativeCard = {
  kind: 'unknown_card';
  id: string;
  rawType: string;
  title: string;
  summary: string;
};

export type SafeReplyBlock = LumiReplyBlock | UnknownGenerativeCard;

export type SafeReplyEnvelope = {
  schemaVersion: 1;
  replyId: string;
  turnId: string;
  state: LumiReplyEnvelope['state'];
  blocks: SafeReplyBlock[];
};

/**
 * Strictly parse & sanitize a LumiReplyEnvelope from JSON string or object.
 * Supports BOTH frontend camelCase (`schemaVersion`, `replyId`, `turnId`, `entityRef`,
 * `evidenceRefs`, `updatedAt`) AND backend/OpenAPI snake_case (`schema_version`,
 * `reply_id`, `turn_id`, `entity_ref`, `evidence_refs`, `updated_at`, nested `card.data`).
 * - Rejects non-v1 envelopes.
 * - Preserves text blocks cleanly (without allowing raw HTML execution).
 * - Validates card status, rev, actions (allowlisted actionIds only), and type.
 * - Unrecognized card types are converted into a safe non-executable summary card
 *   per `docs/swarm/07-动态组件.md` ("旧客户端未知类型保留安全摘要").
 */
export function parseLumiReplyEnvelope(raw: unknown): SafeReplyEnvelope | null {
  let value = raw;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      value = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const env = value as Record<string, unknown>;
  const schemaVersion = env.schemaVersion ?? env.schema_version;
  if (schemaVersion !== 1 || !Array.isArray(env.blocks)) return null;

  const state: LumiReplyEnvelope['state'] =
    env.state === 'streaming' ||
    env.state === 'complete' ||
    env.state === 'partial' ||
    env.state === 'needs_input' ||
    env.state === 'failed'
      ? env.state
      : 'complete';

  const blocks: SafeReplyBlock[] = [];
  for (let i = 0; i < env.blocks.length; i += 1) {
    const item = env.blocks[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;

    if (rec.kind === 'text' && typeof rec.text === 'string') {
      const cleaned = rec.text.replace(/<script[\s\S]*?<\/script>/gi, '').trim();
      if (cleaned) {
        blocks.push({
          kind: 'text',
          id: typeof rec.id === 'string' ? rec.id : `txt-${i}`,
          text: cleaned,
        });
      }
      continue;
    }

    if (rec.kind === 'card' && typeof rec.type === 'string') {
      const id =
        typeof rec.id === 'string' && rec.id.trim()
          ? sanitizePlainText(rec.id, 80)
          : `card-${i}`;
      const title = sanitizePlainText(rec.title, 120) || 'Lumi 建议卡片';
      const rawRiskNotice = rec.riskNotice ?? rec.risk_notice;

      if (!isGenerativeCardType(rec.type)) {
        blocks.push({
          kind: 'unknown_card',
          id,
          rawType: sanitizePlainText(rec.type, 48) || 'UnknownCard',
          title,
          summary:
            sanitizePlainText(rec.subtitle || rawRiskNotice, 160) ||
            '当前客户端暂不支持该新卡片类型，已为你保留安全摘要。',
        });
        continue;
      }

      const status: CardStatus =
        typeof rec.status === 'string' &&
        ALLOWED_CARD_STATUSES.has(rec.status as CardStatus)
          ? (rec.status as CardStatus)
          : 'ready';
      const actions = Array.isArray(rec.actions)
        ? rec.actions
            .map(sanitizeGenerativeAction)
            .filter((a): a is GenerativeCardAction => a !== null)
        : [];
      const rawEntityRef = rec.entityRef ?? rec.entity_ref;
      const rawEvidenceRefs = rec.evidenceRefs ?? rec.evidence_refs;
      const rawSourceLabel = rec.sourceLabel ?? rec.source_label;
      const rawUpdatedAt = rec.updatedAt ?? rec.updated_at;
      const data = normalizeCardData(rec.type, rec.data, title);

      blocks.push({
        kind: 'card',
        id,
        type: rec.type,
        rev: typeof rec.rev === 'number' && Number.isFinite(rec.rev) ? rec.rev : 1,
        status,
        title,
        ...(typeof rec.subtitle === 'string'
          ? { subtitle: sanitizePlainText(rec.subtitle, 180) }
          : {}),
        ...(typeof rawEntityRef === 'string' && rawEntityRef.trim()
          ? { entityRef: sanitizePlainText(rawEntityRef, 120) }
          : {}),
        ...(Array.isArray(rawEvidenceRefs)
          ? {
              evidenceRefs: rawEvidenceRefs
                .filter((e): e is string => typeof e === 'string')
                .map((e) => sanitizePlainText(e, 80)),
            }
          : {}),
        ...(typeof rawSourceLabel === 'string'
          ? { sourceLabel: sanitizePlainText(rawSourceLabel, 80) }
          : {}),
        updatedAt:
          typeof rawUpdatedAt === 'string'
            ? rawUpdatedAt
            : new Date().toISOString(),
        ...(typeof rec.stale === 'boolean' ? { stale: rec.stale } : {}),
        ...(typeof rawRiskNotice === 'string'
          ? { riskNotice: sanitizePlainText(rawRiskNotice, 180) }
          : {}),
        actions,
        data,
      } as unknown as GenerativeCard);
    }
  }

  const rawReplyId = env.replyId ?? env.reply_id;
  const rawTurnId = env.turnId ?? env.turn_id;

  return {
    schemaVersion: 1,
    replyId:
      typeof rawReplyId === 'string' && rawReplyId.trim()
        ? sanitizePlainText(rawReplyId, 80)
        : 'reply-local',
    turnId:
      typeof rawTurnId === 'string' && rawTurnId.trim()
        ? sanitizePlainText(rawTurnId, 80)
        : 'turn-local',
    state,
    blocks,
  };
}

/**
 * Convert any structured GenerativeCardAction into a crisp Chinese follow-up prompt
 * for Lumi when the host routes the action into the conversation stream.
 */
export function formatActionFollowUp(action: GenerativeCardAction): string {
  const payload = action.payload || {};
  const name =
    typeof payload.itemName === 'string'
      ? payload.itemName
      : typeof payload.outfitTitle === 'string'
        ? payload.outfitTitle
        : typeof payload.title === 'string'
          ? payload.title
          : '';
  switch (action.id) {
    case 'try_on':
      return name ? `帮我试穿「${name}」的上身效果` : '帮我看看这套搭配的上身试穿效果';
    case 'after_buying':
      return name
        ? `展开「${name}」的买它之后搭配方案，看看和衣橱具体能搭哪几套`
        : '看看买这件单品之后能和我的衣橱解锁哪几套新搭配';
    case 'swap_item': {
      const slot =
        typeof payload.slot === 'string' && payload.slot in SLOT_LABELS
          ? SLOT_LABELS[payload.slot as GarmentCategory]
          : '';
      return slot
        ? `保留其他单品，帮我把${slot}换一个更合适的选择`
        : name
          ? `保留锁定单品，帮我把「${name}」换一件`
          : '帮我换一套或局部替换一件单品';
    }
    case 'replicate_wardrobe':
      return name
        ? `用我的衣橱复刻「${name}」的配色和比例，先出纯衣橱方案`
        : '用我的现有衣橱复刻这套穿搭灵感';
    case 'add_to_fitting_room':
      return name ? `把「${name}」加入虚拟试衣间待对比` : '把这件单品加入虚拟试衣间';
    case 'confirm_memory':
      return name ? `确认记住这条穿搭偏好：「${name}」` : '确认记住这条偏好';
    case 'dismiss_memory':
      return name ? `忽略这条推测偏好：「${name}」` : '这条偏好不太准确，先忽略';
    case 'correct_memory':
      return typeof payload.correctedStatement === 'string' && payload.correctedStatement.trim()
        ? `纠正我的穿搭偏好：${payload.correctedStatement.trim()}`
        : '我想修改一下这条穿搭偏好';
    case 'wear_outfit':
      return name ? `今天决定就穿「${name}」这套，帮我记录到今日穿搭` : '今天就穿这套搭配';
    case 'adopt_draft':
      return name ? `采纳「${name}」并同步到搭配草稿` : '采纳这套搭配到草稿';
    case 'check_size':
      return name ? `帮我分析「${name}」应该选什么尺码，并对比我的参考衣` : '帮我做这件商品的尺码推荐';
    case 'compare_items':
      return '帮我并排对比这几套方案的价格、衣橱增益与实穿场景';
    case 'toggle_schedule':
      return name ? `切换定时任务「${name}」的运行状态` : '切换这项主动任务的启用状态';
    case 'run_schedule_now':
      return name ? `立即试跑一次「${name}」` : '立即执行一次这项主动任务检查';
    case 'edit_schedule':
      return name ? `修改「${name}」的预算或触发条件` : '修改这项委托的执行条件';
    case 'start_dream':
      return '帮我启动「重新认识我」全历史记忆整理，更新我的风格档案';
    case 'submit_fit_feedback': {
      const tags = Array.isArray(payload.labels)
        ? payload.labels.join('、')
        : '';
      return tags
        ? `记录这件衣服的实穿合身反馈：${tags}`
        : '记录这件衣服的实穿合身反馈';
    }
    case 'start_deep_research':
      return name ? `围绕「${name}」启动时尚深度研究` : '启动当季风格的时尚深度研究';
    case 'open_diagnosis_plan':
      return '展开衣橱诊断的预算内最大化改造方案';
    case 'ask_lumi':
      return typeof payload.prompt === 'string' && payload.prompt.trim()
        ? payload.prompt.trim()
        : action.label;
    default:
      return action.label;
  }
}

export type ParsedShareLink = {
  platform: 'xiaohongshu' | 'taobao' | 'tmall' | 'unknown';
  url: string;
  canonicalUrl: string;
  itemId?: string;
  noteId?: string;
  extractedTitle?: string;
  extractedPriceFen?: number;
  suggestedIntent: MultimodalIntent;
  summary: string;
};

/**
 * Parse shared text or URL pasted from Xiaohongshu / Taobao / Tmall apps.
 * Handles clean URLs and Chinese app share copy (e.g. "【淘宝】... https://e.tb.cn/...").
 */
export function parseSharedInput(raw: string): ParsedShareLink | null {
  const input = raw.trim();
  if (!input) return null;

  const urlMatch = input.match(/https?:\/\/[^\s"'<>]+/i);
  const rawUrl = urlMatch ? urlMatch[0].replace(/[),.;!?，。；！？】」]+$/, '') : '';
  const safeUrl = rawUrl ? safeExternalUrl(rawUrl) : '';

  const bracketTitle =
    input.match(/「([^」]{2,60})」/)?.[1] ||
    input.match(/【(?:淘宝|天猫|小红书)?】?\s*([^https\n]{4,60})/)?.[1]?.trim();

  const priceMatch = input.match(/(?:¥|￥|RMB\s*)(\d{1,5}(?:\.\d{1,2})?)/i);
  const extractedPriceFen = priceMatch
    ? Math.round(Number(priceMatch[1]) * 100)
    : undefined;

  if (safeUrl) {
    try {
      const parsed = new URL(safeUrl);
      const host = parsed.hostname.toLowerCase();

      if (
        host === 'xiaohongshu.com' ||
        host.endsWith('.xiaohongshu.com') ||
        host === 'xhslink.com' ||
        host.endsWith('.xhslink.com')
      ) {
        const noteMatch = parsed.pathname.match(
          /\/(?:explore|discovery\/item|notes)\/([a-f0-9]{16,32})/i,
        );
        const noteId = noteMatch?.[1];
        const canonicalUrl = noteId
          ? `https://www.xiaohongshu.com/explore/${noteId}`
          : safeUrl;
        return {
          platform: 'xiaohongshu',
          url: safeUrl,
          canonicalUrl,
          noteId,
          extractedTitle: bracketTitle ? sanitizePlainText(bracketTitle, 60) : undefined,
          suggestedIntent: 'xhs_link_extract',
          summary: noteId
            ? `小红书笔记 #${noteId.slice(0, 8)} · 提取风格元素并匹配衣橱`
            : '小红书分享链接 · 提取穿搭灵感并复刻',
        };
      }

      if (
        host === 'taobao.com' ||
        host.endsWith('.taobao.com') ||
        host === 'tmall.com' ||
        host.endsWith('.tmall.com') ||
        host === 'tb.cn' ||
        host.endsWith('.tb.cn')
      ) {
        const isTmall = host.includes('tmall');
        const queryId = parsed.searchParams.get('id');
        const pathId = parsed.pathname.match(/(\d{6,20})/)?.[1];
        const itemId =
          queryId && /^\d{5,20}$/.test(queryId)
            ? queryId
            : pathId && /^\d{5,20}$/.test(pathId)
              ? pathId
              : undefined;
        const canonicalUrl = itemId
          ? isTmall
            ? `https://detail.tmall.com/item.htm?id=${itemId}`
            : `https://item.taobao.com/item.htm?id=${itemId}`
          : safeUrl;
        return {
          platform: isTmall ? 'tmall' : 'taobao',
          url: safeUrl,
          canonicalUrl,
          itemId,
          extractedTitle: bracketTitle ? sanitizePlainText(bracketTitle, 60) : undefined,
          extractedPriceFen,
          suggestedIntent: 'taobao_link_size_tryon',
          summary: itemId
            ? `${isTmall ? '天猫' : '淘宝'}商品 #${itemId} · 查尺码、买它之后与试穿`
            : `${isTmall ? '天猫' : '淘宝'}商品分享 · 评估值不值得买与尺码建议`,
        };
      }
    } catch {
      /* fall through */
    }
  }

  if (/【淘宝】|【天猫】|淘口令|￥[A-Za-z0-9]{8,14}￥|₴[A-Za-z0-9]{8,14}₴/.test(input)) {
    const isTmall = /【天猫】/.test(input);
    return {
      platform: isTmall ? 'tmall' : 'taobao',
      url: safeUrl,
      canonicalUrl: safeUrl,
      extractedTitle: bracketTitle ? sanitizePlainText(bracketTitle, 60) : undefined,
      extractedPriceFen,
      suggestedIntent: 'taobao_link_size_tryon',
      summary: `识别到${isTmall ? '天猫' : '淘宝'}分享口令 · 评估衣橱匹配、尺码与试穿`,
    };
  }

  if (/小红书|xhslink/i.test(input)) {
    return {
      platform: 'xiaohongshu',
      url: safeUrl,
      canonicalUrl: safeUrl,
      extractedTitle: bracketTitle ? sanitizePlainText(bracketTitle, 60) : undefined,
      suggestedIntent: 'xhs_link_extract',
      summary: '识别到小红书分享文案 · 提取风格配色与轮廓复刻',
    };
  }

  return null;
}
