/**
 * MUSE-A Action Whitelist, URL Sanitizer, Price-Basis Guard & M36 Fallback
 *
 * Security invariants (07-动态组件.md / 06-JustOneAPI.md / cases.jsonl M10, M36):
 * 1. Only registered card types and registered actionIds mapped to that card type may render or fire.
 * 2. Arbitrary HTML, JS, raw model tool names, or unvalidated URLs are rejected.
 * 3. External links MUST use `https:`, carry no credentials/ports/tokens, and match approved domains.
 *    Missing or invalid `sourceRef` disables outbound navigation.
 * 4. `api.ikawn.com` and `api.justoneapi.com` are strictly blocked from client-side URLs.
 * 5. Unknown card types (`M36`) degrade to a plain, script-free readable text summary with 0 actions.
 * 6. `ComparisonCard` refuses to compute price deltas across mismatched or unknown `priceBasis`.
 */

import {
  CARD_LIFECYCLE_STATUSES,
  REGISTERED_CARD_TYPES,
  type CardActionDescriptor,
  type CardLifecycleStatus,
  type CurrencyCode,
  type ProductPriceBasis,
  type RegisteredActionId,
  type RegisteredCardType,
  type UnknownWireCardReplyBlock,
} from './types.ts';

export interface ActionRegistrationMeta {
  id: RegisteredActionId;
  allowedCardTypes: readonly RegisteredCardType[];
  defaultLabel: string;
  kind:
    | 'read'
    | 'mutate_confirm'
    | 'external_link'
    | 'workspace_nav'
    | 'session_control';
  requiresExplicitConfirm: boolean;
}

export const ACTION_REGISTRY: Readonly<
  Record<RegisteredActionId, ActionRegistrationMeta>
> = {
  lock_slot: {
    id: 'lock_slot',
    allowedCardTypes: ['OutfitCard'],
    defaultLabel: '锁定单品',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  swap_slot_item: {
    id: 'swap_slot_item',
    allowedCardTypes: ['OutfitCard'],
    defaultLabel: '局部换款',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  revise_cheaper: {
    id: 'revise_cheaper',
    allowedCardTypes: ['OutfitCard'],
    defaultLabel: '保留锁定项换更省方案',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  revert_version: {
    id: 'revert_version',
    allowedCardTypes: ['OutfitCard', 'ComparisonCard'],
    defaultLabel: '切回历史版本',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  adopt_outfit: {
    id: 'adopt_outfit',
    allowedCardTypes: ['OutfitCard'],
    defaultLabel: '采纳为今日穿搭',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  expand_after_purchase: {
    id: 'expand_after_purchase',
    allowedCardTypes: ['OutfitCard', 'ProductCard'],
    defaultLabel: '买它之后还能怎么搭',
    kind: 'read',
    requiresExplicitConfirm: false,
  },
  schedule_tomorrow_owned: {
    id: 'schedule_tomorrow_owned',
    allowedCardTypes: ['OutfitCard', 'CalendarCard'],
    defaultLabel: '排入明日（不改今日）',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  compare: {
    id: 'compare',
    allowedCardTypes: ['OutfitCard', 'ProductCard', 'TryOnCard'],
    defaultLabel: '并排比较',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  request_tryon: {
    id: 'request_tryon',
    allowedCardTypes: ['OutfitCard', 'ProductCard'],
    defaultLabel: '虚拟试衣',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  recommend_size: {
    id: 'recommend_size',
    allowedCardTypes: ['OutfitCard', 'ProductCard'],
    defaultLabel: '查看尺码建议',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  open_source: {
    id: 'open_source',
    allowedCardTypes: ['ProductCard', 'InspirationCard', 'ReportCard'],
    defaultLabel: '前往原平台核对',
    kind: 'external_link',
    requiresExplicitConfirm: false,
  },
  view_creator_more: {
    id: 'view_creator_more',
    allowedCardTypes: ['InspirationCard'],
    defaultLabel: '看这位博主更多穿搭',
    kind: 'read',
    requiresExplicitConfirm: false,
  },
  replicate_inspiration: {
    id: 'replicate_inspiration',
    allowedCardTypes: ['InspirationCard'],
    defaultLabel: '用我的衣橱复刻比例',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  find_similar_products: {
    id: 'find_similar_products',
    allowedCardTypes: ['InspirationCard', 'OutfitCard'],
    defaultLabel: '找相似待购候选',
    kind: 'read',
    requiresExplicitConfirm: false,
  },
  switch_comparison_target: {
    id: 'switch_comparison_target',
    allowedCardTypes: ['ComparisonCard'],
    defaultLabel: '切换采纳目标版本',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  confirm_tryon_consent: {
    id: 'confirm_tryon_consent',
    allowedCardTypes: ['TryOnCard'],
    defaultLabel: '确认授权并开启试穿预览',
    kind: 'session_control',
    requiresExplicitConfirm: true,
  },
  switch_tryon_garment: {
    id: 'switch_tryon_garment',
    allowedCardTypes: ['TryOnCard'],
    defaultLabel: '同会话切换试穿上装',
    kind: 'session_control',
    requiresExplicitConfirm: false,
  },
  switch_tryon_photo_mode: {
    id: 'switch_tryon_photo_mode',
    allowedCardTypes: ['TryOnCard'],
    defaultLabel: '改用静态照片试衣 (Seedream)',
    kind: 'session_control',
    requiresExplicitConfirm: false,
  },
  save_tryon_result: {
    id: 'save_tryon_result',
    allowedCardTypes: ['TryOnCard'],
    defaultLabel: '仅保存本次预览图',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  close_tryon_session: {
    id: 'close_tryon_session',
    allowedCardTypes: ['TryOnCard'],
    defaultLabel: '关闭试衣间并释放相机',
    kind: 'session_control',
    requiresExplicitConfirm: false,
  },
  view_size_chart: {
    id: 'view_size_chart',
    allowedCardTypes: ['SizeCard'],
    defaultLabel: '查看原始尺码表出处',
    kind: 'read',
    requiresExplicitConfirm: false,
  },
  upload_size_chart_image: {
    id: 'upload_size_chart_image',
    allowedCardTypes: ['SizeCard'],
    defaultLabel: '补充尺码表截图',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  submit_fit_feedback: {
    id: 'submit_fit_feedback',
    allowedCardTypes: ['SizeCard'],
    defaultLabel: '反馈实际穿着松紧',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  override_weather_city: {
    id: 'override_weather_city',
    allowedCardTypes: ['WeatherCard'],
    defaultLabel: '手动修改城市',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  override_weather_temp: {
    id: 'override_weather_temp',
    allowedCardTypes: ['WeatherCard'],
    defaultLabel: '手动设定温度区间',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  refresh_weather: {
    id: 'refresh_weather',
    allowedCardTypes: ['WeatherCard'],
    defaultLabel: '刷新天气预报',
    kind: 'read',
    requiresExplicitConfirm: false,
  },
  edit_calendar_day: {
    id: 'edit_calendar_day',
    allowedCardTypes: ['CalendarCard'],
    defaultLabel: '单独调整当日方案',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  verify_week_plan: {
    id: 'verify_week_plan',
    allowedCardTypes: ['CalendarCard'],
    defaultLabel: '核对整周衣物可用性',
    kind: 'read',
    requiresExplicitConfirm: false,
  },
  adopt_week_plan: {
    id: 'adopt_week_plan',
    allowedCardTypes: ['CalendarCard'],
    defaultLabel: '确认采纳周计划',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  grant_calendar_access: {
    id: 'grant_calendar_access',
    allowedCardTypes: ['CalendarCard'],
    defaultLabel: '授权读取日程场合',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  inspect_report_sources: {
    id: 'inspect_report_sources',
    allowedCardTypes: ['ReportCard'],
    defaultLabel: '核查样本与证据来源',
    kind: 'read',
    requiresExplicitConfirm: false,
  },
  correct_report_inference: {
    id: 'correct_report_inference',
    allowedCardTypes: ['ReportCard'],
    defaultLabel: '纠正报告推断',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  create_growth_plan: {
    id: 'create_growth_plan',
    allowedCardTypes: ['ReportCard'],
    defaultLabel: '转为可执行衣橱计划',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  confirm_memory: {
    id: 'confirm_memory',
    allowedCardTypes: ['MemoryCard'],
    defaultLabel: '确认写入长期偏好',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  edit_memory: {
    id: 'edit_memory',
    allowedCardTypes: ['MemoryCard'],
    defaultLabel: '修改偏好表述',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  forget_memory: {
    id: 'forget_memory',
    allowedCardTypes: ['MemoryCard'],
    defaultLabel: '彻底忘记并撤回证据',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  ignore_memory_once: {
    id: 'ignore_memory_once',
    allowedCardTypes: ['MemoryCard'],
    defaultLabel: '仅本次忽略',
    kind: 'workspace_nav',
    requiresExplicitConfirm: false,
  },
  confirm_enable_task: {
    id: 'confirm_enable_task',
    allowedCardTypes: ['TaskCard'],
    defaultLabel: '确认消耗并启用任务',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  dry_run_task: {
    id: 'dry_run_task',
    allowedCardTypes: ['TaskCard'],
    defaultLabel: '立即试跑一次',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  pause_task: {
    id: 'pause_task',
    allowedCardTypes: ['TaskCard'],
    defaultLabel: '暂停委托',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  reschedule_task: {
    id: 'reschedule_task',
    allowedCardTypes: ['TaskCard'],
    defaultLabel: '调整时间与频率',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  cancel_task: {
    id: 'cancel_task',
    allowedCardTypes: ['TaskCard'],
    defaultLabel: '撤销并停发',
    kind: 'mutate_confirm',
    requiresExplicitConfirm: true,
  },
  view_task_failure: {
    id: 'view_task_failure',
    allowedCardTypes: ['TaskCard'],
    defaultLabel: '查看中断/失败详情',
    kind: 'read',
    requiresExplicitConfirm: false,
  },
  retry_card: {
    id: 'retry_card',
    allowedCardTypes: REGISTERED_CARD_TYPES,
    defaultLabel: '重新加载当前卡片',
    kind: 'read',
    requiresExplicitConfirm: false,
  },
};

export type ExternalUrlDomainScope =
  | 'product'
  | 'inspiration'
  | 'media'
  | 'any_approved';

const APPROVED_PRODUCT_DOMAINS = [
  'item.taobao.com',
  'detail.tmall.com',
  'taobao.com',
  'tmall.com',
] as const;

const APPROVED_INSPIRATION_DOMAINS = [
  'www.xiaohongshu.com',
  'xiaohongshu.com',
  'xhslink.com',
] as const;

const APPROVED_MEDIA_DOMAINS = [
  'alicdn.com',
  'taobaocdn.com',
  'xhscdn.com',
  'xiaohongshu.com',
] as const;

/** Backend-only provider endpoints that must NEVER appear in browser links or image tags. */
const FORBIDDEN_PROVIDER_HOSTS = [
  'api.ikawn.com',
  'platform.ikawn.com',
  'api.justoneapi.com',
] as const;

const SECRET_QUERY_PARAM_PATTERN =
  /(?:^|[?&])(token|access_token|api_key|apikey|secret|session_secret|qoder_access_token|ikawn_api_key)=/i;

const DANGEROUS_IDENTIFIER_PATTERN =
  /(?:<script|javascript:|vbscript:|data:text\/html|onerror=|onload=|eval\(|Function\()/i;

export function isRegisteredCardType(
  value: unknown,
): value is RegisteredCardType {
  return (
    typeof value === 'string' &&
    (REGISTERED_CARD_TYPES as readonly string[]).includes(value)
  );
}

export function isValidCardLifecycleStatus(
  value: unknown,
): value is CardLifecycleStatus {
  return (
    typeof value === 'string' &&
    (CARD_LIFECYCLE_STATUSES as readonly string[]).includes(value)
  );
}

export function isRegisteredActionId(
  value: unknown,
): value is RegisteredActionId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(ACTION_REGISTRY, value)
  );
}

function hostMatchesList(
  hostname: string,
  allowedDomains: readonly string[],
): boolean {
  const lower = hostname.toLowerCase();
  return allowedDomains.some(
    (domain) => lower === domain || lower.endsWith(`.${domain}`),
  );
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower === '[::1]' ||
    lower === '0.0.0.0'
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 192 && b === 168) ||
      (a === 172 && b >= 16 && b <= 31)
    ) {
      return true;
    }
  }
  return false;
}

export interface SafeUrlValidationResult {
  valid: boolean;
  href: string;
  reason?: string;
}

/**
 * Validates outbound `sourceRef` or remote CDN media URLs.
 * Enforces HTTPS-only, zero credentials, zero custom ports, zero leaked token params,
 * zero direct calls to `api.ikawn.com` / `api.justoneapi.com`, and domain allowlist.
 */
export function validateSafeExternalUrl(
  rawUrl: unknown,
  scope: ExternalUrlDomainScope = 'any_approved',
): SafeUrlValidationResult {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { valid: false, href: '', reason: 'missing_source_ref' };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('//') || DANGEROUS_IDENTIFIER_PATTERN.test(trimmed)) {
    return { valid: false, href: '', reason: 'dangerous_scheme_or_payload' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, href: '', reason: 'malformed_url' };
  }

  if (parsed.protocol !== 'https:') {
    return { valid: false, href: '', reason: 'https_required' };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, href: '', reason: 'credentials_forbidden' };
  }
  if (parsed.port) {
    return { valid: false, href: '', reason: 'custom_port_forbidden' };
  }
  if (isPrivateOrLoopbackHost(parsed.hostname)) {
    return { valid: false, href: '', reason: 'private_host_forbidden' };
  }
  if (hostMatchesList(parsed.hostname, FORBIDDEN_PROVIDER_HOSTS)) {
    return {
      valid: false,
      href: '',
      reason: 'direct_provider_endpoint_forbidden',
    };
  }
  if (SECRET_QUERY_PARAM_PATTERN.test(parsed.search)) {
    return { valid: false, href: '', reason: 'secret_query_param_forbidden' };
  }

  const allowedByScope: Record<ExternalUrlDomainScope, readonly string[]> = {
    product: APPROVED_PRODUCT_DOMAINS,
    inspiration: APPROVED_INSPIRATION_DOMAINS,
    media: APPROVED_MEDIA_DOMAINS,
    any_approved: [
      ...APPROVED_PRODUCT_DOMAINS,
      ...APPROVED_INSPIRATION_DOMAINS,
      ...APPROVED_MEDIA_DOMAINS,
    ],
  };

  if (!hostMatchesList(parsed.hostname, allowedByScope[scope])) {
    return { valid: false, href: '', reason: 'unapproved_domain' };
  }

  let normalizedHref = parsed.href;
  if (hostMatchesList(parsed.hostname, ['xhscdn.com'])) {
    normalizedHref = normalizedHref.replace(
      /\/format\/(?:heif|heic)(?=\/|[&|]|$)/gi,
      '/format/webp',
    );
  }

  return { valid: true, href: normalizedHref };
}

/**
 * Validates image sources used in `<img>`: accepts either approved HTTPS CDN media
 * URLs or clean first-party static asset paths (`/assets/...` or `/images/...`).
 */
export function validateSafeMediaUrl(rawSrc: unknown): string {
  if (typeof rawSrc !== 'string' || !rawSrc.trim()) return '';
  const trimmed = rawSrc.trim();
  if (
    /^\/(?:assets|images)\/[a-zA-Z0-9._/-]+\.(?:png|jpg|jpeg|webp|svg)$/i.test(
      trimmed,
    ) &&
    !trimmed.includes('..') &&
    !trimmed.includes('//')
  ) {
    return trimmed;
  }
  const external = validateSafeExternalUrl(trimmed, 'media');
  return external.valid ? external.href : '';
}

/**
 * Sanitizes untrusted display strings (such as Xiaohongshu note excerpts `M10` or
 * unknown card titles `M36`) by stripping control chars and truncating safely.
 */
export function sanitizePlainText(input: unknown, maxLength = 600): string {
  if (typeof input !== 'string') return '';
  const withoutControls = input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  if (withoutControls.length <= maxLength) return withoutControls;
  return `${withoutControls.slice(0, maxLength - 1)}…`;
}

export interface ValidatedCardAction {
  allowed: boolean;
  actionId?: RegisteredActionId;
  meta?: ActionRegistrationMeta;
  label: string;
  targetRef: string;
  disabled: boolean;
  disabledReason?: string;
  safeExternalUrl?: string;
  rejectionReason?: string;
}

/**
 * Validates a `CardActionDescriptor` against the strict whitelist for `cardType`.
 * Unregistered actions, cross-card action mismatches, script-like targetRefs, or
 * missing `sourceRef` on outbound links are neutralized safely.
 */
export function validateCardAction(
  cardType: RegisteredCardType,
  descriptor: CardActionDescriptor,
  fallbackSourceRef?: string | null,
): ValidatedCardAction {
  if (!descriptor || typeof descriptor !== 'object') {
    return {
      allowed: false,
      label: '',
      targetRef: '',
      disabled: true,
      rejectionReason: 'invalid_descriptor',
    };
  }

  if (!isRegisteredActionId(descriptor.id)) {
    return {
      allowed: false,
      label: '',
      targetRef: '',
      disabled: true,
      rejectionReason: `unregistered_action:${String(descriptor.id)}`,
    };
  }

  const meta = ACTION_REGISTRY[descriptor.id];
  if (!meta.allowedCardTypes.includes(cardType)) {
    return {
      allowed: false,
      label: '',
      targetRef: '',
      disabled: true,
      rejectionReason: `action_not_allowed_for_card:${descriptor.id}@${cardType}`,
    };
  }

  const rawTarget =
    typeof descriptor.targetRef === 'string' ? descriptor.targetRef.trim() : '';
  if (!rawTarget || DANGEROUS_IDENTIFIER_PATTERN.test(rawTarget)) {
    return {
      allowed: false,
      label: '',
      targetRef: '',
      disabled: true,
      rejectionReason: 'missing_or_unsafe_target_ref',
    };
  }

  const label =
    sanitizePlainText(descriptor.label, 48) || meta.defaultLabel;

  if (meta.kind === 'external_link') {
    const candidateUrl = descriptor.externalUrl ?? fallbackSourceRef ?? '';
    const urlScope: ExternalUrlDomainScope =
      cardType === 'ProductCard'
        ? 'product'
        : cardType === 'InspirationCard'
          ? 'inspiration'
          : 'any_approved';
    const validatedUrl = validateSafeExternalUrl(candidateUrl, urlScope);
    if (!validatedUrl.valid) {
      return {
        allowed: true,
        actionId: meta.id,
        meta,
        label,
        targetRef: rawTarget,
        disabled: true,
        disabledReason: '缺少经核验的合规来源链接，已禁止外部跳转',
      };
    }
    return {
      allowed: true,
      actionId: meta.id,
      meta,
      label,
      targetRef: rawTarget,
      disabled: Boolean(descriptor.disabled),
      disabledReason: descriptor.disabledReason,
      safeExternalUrl: validatedUrl.href,
    };
  }

  return {
    allowed: true,
    actionId: meta.id,
    meta,
    label,
    targetRef: rawTarget,
    disabled: Boolean(descriptor.disabled),
    disabledReason: descriptor.disabledReason,
  };
}

/**
 * Formats integer minor currency units (fen) into human-readable CNY text.
 * Never coerces `null` or `undefined` to `¥0` (02-技术.md: 未知价不会变为零).
 */
export function formatMinorPrice(
  priceMinor: number | null | undefined,
  currency: CurrencyCode = 'CNY',
  unknownLabel = '价格未返回',
): string {
  if (
    typeof priceMinor !== 'number' ||
    !Number.isFinite(priceMinor) ||
    !Number.isInteger(priceMinor) ||
    priceMinor < 0
  ) {
    return unknownLabel;
  }
  const symbol = currency === 'CNY' ? '¥' : `${currency} `;
  if (priceMinor % 100 === 0) {
    return `${symbol}${priceMinor / 100}`;
  }
  return `${symbol}${(priceMinor / 100).toFixed(2)}`;
}

export interface PriceDeltaComputation {
  comparable: boolean;
  deltaMinor: number | null;
  displayText: string;
  reason?: string;
}

const COMPARABLE_PRICE_BASES: ReadonlySet<ProductPriceBasis> = new Set([
  'page',
  'sku_verified',
]);

/**
 * Enforces `07-动态组件.md` ComparisonCard rule: "价格口径不同不计算差价"
 * and `02-技术.md`: "未知价不会变为零 / 跨口径不比较降价".
 */
export function computeSafePriceDelta(
  left: {
    priceMinor?: number | null;
    priceBasis?: ProductPriceBasis;
    currency?: CurrencyCode;
  },
  right: {
    priceMinor?: number | null;
    priceBasis?: ProductPriceBasis;
    currency?: CurrencyCode;
  },
): PriceDeltaComputation {
  if (
    typeof left.priceMinor !== 'number' ||
    !Number.isInteger(left.priceMinor) ||
    typeof right.priceMinor !== 'number' ||
    !Number.isInteger(right.priceMinor)
  ) {
    return {
      comparable: false,
      deltaMinor: null,
      displayText: '价格未完整返回，不计算差价',
      reason: 'missing_price',
    };
  }

  const leftCurrency = left.currency ?? 'CNY';
  const rightCurrency = right.currency ?? 'CNY';
  if (leftCurrency !== rightCurrency) {
    return {
      comparable: false,
      deltaMinor: null,
      displayText: '币种不同，不计算差价',
      reason: 'currency_mismatch',
    };
  }

  const leftBasis = left.priceBasis ?? 'unknown';
  const rightBasis = right.priceBasis ?? 'unknown';
  if (
    leftBasis !== rightBasis ||
    !COMPARABLE_PRICE_BASES.has(leftBasis) ||
    !COMPARABLE_PRICE_BASES.has(rightBasis)
  ) {
    return {
      comparable: false,
      deltaMinor: null,
      displayText: '价格口径不同，不计算差价',
      reason: 'price_basis_mismatch',
    };
  }

  const deltaMinor = right.priceMinor - left.priceMinor;
  if (deltaMinor === 0) {
    return {
      comparable: true,
      deltaMinor: 0,
      displayText: '持平 (¥0)',
    };
  }
  const absFormatted = formatMinorPrice(Math.abs(deltaMinor), leftCurrency);
  return {
    comparable: true,
    deltaMinor,
    displayText:
      deltaMinor < 0
        ? `省 ${absFormatted} (-${absFormatted})`
        : `增加 ${absFormatted} (+${absFormatted})`,
  };
}

export interface UnknownCardFallbackSummary {
  cardId: string;
  unrecognizedType: string;
  safeTitle: string;
  safeSummary: string;
  suppressedActionCount: number;
}

/**
 * `M36` Old-client / unrecognized card type degradation:
 * Converts any unknown `card.type` into a readable text-only summary and drops
 * all actions so zero unverified handlers can execute.
 */
export function buildUnknownCardFallback(
  block: UnknownWireCardReplyBlock,
  rawEntity?: Record<string, unknown> | null,
): UnknownCardFallbackSummary {
  const unrecognizedType =
    sanitizePlainText(block.type, 64) || 'UnknownCard';
  const entityTitle =
    rawEntity && typeof rawEntity.title === 'string'
      ? sanitizePlainText(rawEntity.title, 120)
      : '';
  const blockTitle =
    typeof block.title === 'string' ? sanitizePlainText(block.title, 120) : '';
  const safeTitle =
    entityTitle || blockTitle || `暂不支持的卡片类型 (${unrecognizedType})`;

  const entityConclusion =
    rawEntity && typeof rawEntity.conclusion === 'string'
      ? sanitizePlainText(rawEntity.conclusion, 240)
      : '';
  const fallbackText =
    typeof block.fallbackSummary === 'string'
      ? sanitizePlainText(block.fallbackSummary, 240)
      : '';

  const safeSummary =
    fallbackText ||
    entityConclusion ||
    `当前客户端尚未注册「${unrecognizedType}」组件，已安全降级为纯文本摘要并拦截未注册动作，不影响继续当前对话。`;

  const suppressedActionCount = Array.isArray(block.actions)
    ? block.actions.length
    : 0;

  return {
    cardId: sanitizePlainText(block.id, 64) || 'unknown-card',
    unrecognizedType,
    safeTitle,
    safeSummary,
    suppressedActionCount,
  };
}

/**
 * `S05` Visual-Order Reference Binding Solver:
 * Resolves ordinal user references ("看第二件的尺码" -> `oneBasedIndex = 2`)
 * strictly against the frozen display order originally rendered to the user,
 * NEVER against a later backend popularity or price re-sort.
 */
export function resolveCandidateByVisualOrder(
  frozenDisplayItemIds: readonly string[],
  _backendResortedItemIds: readonly string[],
  oneBasedIndex: number,
): { resolvedItemId: string | null; ambiguous: boolean } {
  if (
    !Number.isInteger(oneBasedIndex) ||
    oneBasedIndex < 1 ||
    oneBasedIndex > frozenDisplayItemIds.length
  ) {
    return { resolvedItemId: null, ambiguous: true };
  }
  return {
    resolvedItemId: frozenDisplayItemIds[oneBasedIndex - 1] ?? null,
    ambiguous: false,
  };
}
