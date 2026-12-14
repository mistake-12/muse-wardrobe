/**
 * MUSE-A Size & Fit Math Engine (A10 / D1)
 *
 * Strictly separates 3 measurement domains:
 * 1. Voluntary body net measurements (`BodyNetProfile`)
 * 2. Reference garment actual measurements (`ReferenceGarment`)
 * 3. Merchant SKU-bound size charts (`MerchantSizeChart`)
 *
 * UNBREAKABLE INVARIANTS:
 * - M19 / S08: Same-method garment comparison outputs exact signed cm deltas
 *   (e.g., ref 112/67/48 cm vs L 114/68/48 cm -> +2 / +1 / 0 cm) + adjacent size diff,
 *   while unknown parts (e.g., sleeve) are listed explicitly and separately.
 * - M20: Missing chart NEVER fabricates a definite recommended size (`recommendedSize: null`)
 *   and offers image upload / manual entry recovery.
 * - M21: Unknown measurement method (e.g., chest = 56 with method 'unknown') MUST REFUSE
 *   auto-doubling (`56 -> 112` is FORBIDDEN!).
 * - M22: Switching SKU / item immediately invalidates any chart bound to another item/SKU
 *   so old size conclusions can never carry over.
 */

export type GarmentCategory = 'coat' | 'top' | 'bottom';

export type MeasurementUnit = 'cm' | 'inch';

export type MeasurementMethodKind =
  | 'garment_circumference'
  | 'garment_half_flat'
  | 'garment_linear'
  | 'body_net'
  | 'unknown';

export type MeasurementPartKey =
  | 'chest'
  | 'length'
  | 'shoulder'
  | 'sleeve'
  | 'waist'
  | 'hip'
  | 'pantLength'
  | 'inseam'
  | 'hem';

export type FitPreference = 'fitted' | 'regular' | 'relaxed' | 'oversized';

export type FabricStretchLevel = 'none' | 'low' | 'medium' | 'high' | 'unknown';

export interface MeasurementField {
  value: number | null;
  unit: MeasurementUnit | null;
  method: MeasurementMethodKind;
}

export interface BodyNetProfile {
  consentGranted: boolean;
  heightCm: number | null;
  weightKg: number | null;
  chestNetCm: number | null;
  shoulderNetCm: number | null;
  waistNetCm: number | null;
  hipNetCm: number | null;
  inseamCm: number | null;
  fitPreference: FitPreference;
  updatedAt: string;
  revision: number;
}

export interface ReferenceGarment {
  id: string;
  name: string;
  category: GarmentCategory;
  brand?: string;
  styleCode?: string;
  sizeLabel?: string;
  measuredAt?: string;
  fabricStretch: FabricStretchLevel;
  fitCut: FitPreference | 'unknown';
  postWashNotes?: string;
  postWashDeltaCm?: Partial<Record<MeasurementPartKey, number>>;
  evidenceImageUrl?: string | null;
  measurements: Partial<Record<MeasurementPartKey, MeasurementField>>;
}

export interface FitSkuRef {
  itemId: string;
  skuId?: string | null;
  productTitle: string;
  category: GarmentCategory;
  brand?: string;
}

export interface MerchantSizeRow {
  sizeLabel: string;
  measurements: Partial<Record<MeasurementPartKey, MeasurementField>>;
  recommendedHeightRange?: string;
  recommendedWeightRange?: string;
}

export interface MerchantSizeChart {
  chartId: string;
  chartRevision: number;
  itemId: string;
  skuId?: string | null;
  productTitle: string;
  category: GarmentCategory;
  sourceKind: 'merchant_table' | 'ocr_desc_image' | 'user_uploaded_photo' | 'missing';
  sourceLabel: string;
  sourceRef?: string | null;
  evidenceImageUrl?: string | null;
  defaultUnit: MeasurementUnit | null;
  defaultCircumferenceMethod: MeasurementMethodKind;
  fabricStretch?: FabricStretchLevel;
  updatedAt: string;
  rows: MerchantSizeRow[];
}

export interface FitFeedbackRecord {
  id: string;
  itemId: string;
  skuId?: string | null;
  brand?: string;
  sizeLabel: string;
  part: MeasurementPartKey | 'overall';
  feeling: 'too_tight' | 'slightly_tight' | 'just_right' | 'slightly_loose' | 'too_loose';
  measurementConditions: string;
  postWash?: boolean;
  recordedAt: string;
}

export const CIRCUMFERENTIAL_PARTS: readonly MeasurementPartKey[] = [
  'chest',
  'waist',
  'hip',
  'hem',
] as const;

export const PART_LABELS: Record<MeasurementPartKey, string> = {
  chest: '胸围',
  length: '衣长',
  shoulder: '肩宽',
  sleeve: '袖长',
  waist: '腰围',
  hip: '臀围',
  pantLength: '裤长',
  inseam: '内长',
  hem: '下摆/脚口',
};

export const METHOD_LABELS: Record<MeasurementMethodKind, string> = {
  garment_circumference: '成衣整圈围度',
  garment_half_flat: '成衣平铺半围（单面）',
  garment_linear: '成衣直线实测',
  body_net: '人体净尺寸',
  unknown: '测法未标明',
};

export const KEY_PARTS_BY_CATEGORY: Record<GarmentCategory, readonly MeasurementPartKey[]> = {
  coat: ['chest', 'length', 'shoulder', 'sleeve'],
  top: ['chest', 'length', 'shoulder', 'sleeve'],
  bottom: ['waist', 'hip', 'pantLength', 'inseam'],
};

const PRIMARY_SCORING_PART: Record<GarmentCategory, MeasurementPartKey> = {
  coat: 'chest',
  top: 'chest',
  bottom: 'waist',
};

const TARGET_DELTA_BY_PREFERENCE: Record<FitPreference, number> = {
  fitted: -1,
  regular: 0,
  relaxed: 1,
  oversized: 3,
};

export function isCircumferentialPart(part: MeasurementPartKey): boolean {
  return CIRCUMFERENTIAL_PARTS.includes(part);
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function normalizeToCm(
  value: number | null | undefined,
  unit: MeasurementUnit | null | undefined,
): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  if (unit === 'cm') return round1(value);
  if (unit === 'inch') return round1(value * 2.54);
  return null;
}

export function formatSignedDeltaCm(deltaCm: number | null): string {
  if (deltaCm === null) return '不可比';
  if (deltaCm === 0) return '0 cm';
  return deltaCm > 0 ? `+${deltaCm} cm` : `${deltaCm} cm`;
}

/**
 * Checks if a numeric value on a circumferential part looks like a half-flat measurement
 * (e.g. chest 56 cm) when its measurement method was left unspecified (`unknown`).
 */
export function looksLikePossibleHalfFlat(
  part: MeasurementPartKey,
  valueCm: number,
): boolean {
  if (part === 'chest') return valueCm >= 35 && valueCm <= 72;
  if (part === 'waist') return valueCm >= 25 && valueCm <= 52;
  if (part === 'hip') return valueCm >= 35 && valueCm <= 65;
  if (part === 'hem') return valueCm >= 15 && valueCm <= 65;
  return false;
}

export type PartComparisonStatus =
  | 'comparable'
  | 'unknown_missing'
  | 'method_unknown_blocked'
  | 'body_net_separate_blocked'
  | 'unit_unknown_blocked'
  | 'method_mismatch_blocked';

export interface PartComparisonResult {
  part: MeasurementPartKey;
  partLabel: string;
  status: PartComparisonStatus;
  referenceValueCm: number | null;
  chartValueCm: number | null;
  deltaCm: number | null;
  referenceMethod: MeasurementMethodKind;
  chartMethod: MeasurementMethodKind;
  normalizedFromConfirmedHalfFlat: boolean;
  suspectedHalfFlat: boolean;
  explanation: string;
}

/**
 * Compares ONE measurement part between a Reference Garment and a Merchant Chart row.
 * Strictly enforces:
 * - Never auto-doubles when method is `'unknown'` (`M21`).
 * - Never directly subtracts `body_net` from garment measurements.
 * - Missing reference or chart value is marked `'unknown_missing'` (never coerced to 0).
 */
export function compareGarmentPart(
  part: MeasurementPartKey,
  refField: MeasurementField | undefined,
  chartField: MeasurementField | undefined,
): PartComparisonResult {
  const partLabel = PART_LABELS[part];
  const refMethod: MeasurementMethodKind = refField?.method ?? 'unknown';
  const chartMethod: MeasurementMethodKind = chartField?.method ?? 'unknown';

  const hasRefVal = refField != null && refField.value != null;
  const hasChartVal = chartField != null && chartField.value != null;

  if (!hasRefVal || !hasChartVal) {
    const missingSide =
      !hasRefVal && !hasChartVal
        ? '参考衣与商家表均未提供'
        : !hasRefVal
          ? '参考衣未实测该部位'
          : '商家尺码表未标示该部位';
    return {
      part,
      partLabel,
      status: 'unknown_missing',
      referenceValueCm: hasRefVal ? normalizeToCm(refField.value, refField.unit) : null,
      chartValueCm: hasChartVal ? normalizeToCm(chartField.value, chartField.unit) : null,
      deltaCm: null,
      referenceMethod: refMethod,
      chartMethod,
      normalizedFromConfirmedHalfFlat: false,
      suspectedHalfFlat: false,
      explanation: `${partLabel}未知（${missingSide}，已单列提醒，不作猜测）。`,
    };
  }

  const refCm = normalizeToCm(refField.value, refField.unit);
  const chartCm = normalizeToCm(chartField.value, chartField.unit);

  if (refCm === null || chartCm === null) {
    return {
      part,
      partLabel,
      status: 'unit_unknown_blocked',
      referenceValueCm: refCm,
      chartValueCm: chartCm,
      deltaCm: null,
      referenceMethod: refMethod,
      chartMethod,
      normalizedFromConfirmedHalfFlat: false,
      suspectedHalfFlat: false,
      explanation: `${partLabel}缺少明确单位（cm/inch），无法计算差值。`,
    };
  }

  // Strictly separate voluntary body net measurements from garment measurements.
  if (refMethod === 'body_net' || chartMethod === 'body_net') {
    return {
      part,
      partLabel,
      status: 'body_net_separate_blocked',
      referenceValueCm: refCm,
      chartValueCm: chartCm,
      deltaCm: null,
      referenceMethod: refMethod,
      chartMethod,
      normalizedFromConfirmedHalfFlat: false,
      suspectedHalfFlat: false,
      explanation: `${partLabel}存在人体净尺寸与成衣尺寸混用，不得直接相减；请改用同测法成衣实测或查看下方独立余量提示。`,
    };
  }

  const circumferential = isCircumferentialPart(part);

  // M21 HARD GUARD: Refuses auto-doubling whenever circumferential measurement method is unknown!
  if (circumferential && (chartMethod === 'unknown' || refMethod === 'unknown')) {
    const suspected =
      (chartMethod === 'unknown' && looksLikePossibleHalfFlat(part, chartCm)) ||
      (refMethod === 'unknown' && looksLikePossibleHalfFlat(part, refCm));
    return {
      part,
      partLabel,
      status: 'method_unknown_blocked',
      referenceValueCm: refCm,
      chartValueCm: chartCm,
      deltaCm: null,
      referenceMethod: refMethod,
      chartMethod,
      normalizedFromConfirmedHalfFlat: false,
      suspectedHalfFlat: suspected,
      explanation: suspected
        ? `${partLabel}数值为 ${chartCm} cm，但测法未标明“整圈围度”或“平铺半围”；系统严格拒绝自动翻倍推算，请核对原表测法说明或补图确认。`
        : `${partLabel}测法不明（未注明平铺半围或整圈围度），无法可靠换算或比较。`,
    };
  }

  // Linear parts (length, shoulder, sleeve, pantLength, inseam): allow garment_linear or exact same non-unknown method.
  if (!circumferential) {
    if (chartMethod === 'unknown' || refMethod === 'unknown') {
      return {
        part,
        partLabel,
        status: 'method_unknown_blocked',
        referenceValueCm: refCm,
        chartValueCm: chartCm,
        deltaCm: null,
        referenceMethod: refMethod,
        chartMethod,
        normalizedFromConfirmedHalfFlat: false,
        suspectedHalfFlat: false,
        explanation: `${partLabel}测法不明，无法确认起止量点是否一致。`,
      };
    }
    const delta = round1(chartCm - refCm);
    return {
      part,
      partLabel,
      status: 'comparable',
      referenceValueCm: refCm,
      chartValueCm: chartCm,
      deltaCm: delta,
      referenceMethod: refMethod,
      chartMethod,
      normalizedFromConfirmedHalfFlat: false,
      suspectedHalfFlat: false,
      explanation: `同测法直线比较：目标 ${chartCm} cm vs 参考衣 ${refCm} cm（${formatSignedDeltaCm(delta)}）。`,
    };
  }

  // Circumferential parts where BOTH methods are explicitly known:
  if (refMethod === chartMethod) {
    const delta = round1(chartCm - refCm);
    return {
      part,
      partLabel,
      status: 'comparable',
      referenceValueCm: refCm,
      chartValueCm: chartCm,
      deltaCm: delta,
      referenceMethod: refMethod,
      chartMethod,
      normalizedFromConfirmedHalfFlat: false,
      suspectedHalfFlat: false,
      explanation: `同量法（${METHOD_LABELS[chartMethod]}）：目标 ${chartCm} cm vs 参考衣 ${refCm} cm（${formatSignedDeltaCm(delta)}）。`,
    };
  }

  // Explicit verified half-flat <-> full circumference conversion ONLY when BOTH methods are explicitly confirmed.
  if (
    (refMethod === 'garment_circumference' && chartMethod === 'garment_half_flat') ||
    (refMethod === 'garment_half_flat' && chartMethod === 'garment_circumference')
  ) {
    const refFull = refMethod === 'garment_half_flat' ? round1(refCm * 2) : refCm;
    const chartFull = chartMethod === 'garment_half_flat' ? round1(chartCm * 2) : chartCm;
    const delta = round1(chartFull - refFull);
    return {
      part,
      partLabel,
      status: 'comparable',
      referenceValueCm: refFull,
      chartValueCm: chartFull,
      deltaCm: delta,
      referenceMethod: refMethod,
      chartMethod,
      normalizedFromConfirmedHalfFlat: true,
      suspectedHalfFlat: false,
      explanation: `已按明确标注的“平铺半围 × 2”折算整圈比较：目标 ${chartFull} cm vs 参考衣 ${refFull} cm（${formatSignedDeltaCm(delta)}）。`,
    };
  }

  return {
    part,
    partLabel,
    status: 'method_mismatch_blocked',
    referenceValueCm: refCm,
    chartValueCm: chartCm,
    deltaCm: null,
    referenceMethod: refMethod,
    chartMethod,
    normalizedFromConfirmedHalfFlat: false,
    suspectedHalfFlat: false,
    explanation: `${partLabel}测法不一致（参考衣：${METHOD_LABELS[refMethod]} vs 商家表：${METHOD_LABELS[chartMethod]}），暂不直接相减。`,
  };
}

export interface ChartBindingValidation {
  valid: boolean;
  reasonCode: 'OK' | 'MISSING_CHART' | 'STALE_SKU_MISMATCH';
  message: string;
}

/**
 * M22 Guard: Strictly validates that a MerchantSizeChart belongs to the current itemId/skuId.
 * When the user switches items/SKUs, any chart bound to an older SKU is invalidated immediately.
 */
export function validateChartSkuBinding(
  chart: MerchantSizeChart | null | undefined,
  currentSku: FitSkuRef,
): ChartBindingValidation {
  if (!chart || chart.sourceKind === 'missing' || chart.rows.length === 0) {
    return {
      valid: false,
      reasonCode: 'MISSING_CHART',
      message: '当前商品暂无可用商家尺码表，系统不输出确定尺码；可上传详情页尺码图或手动录入。',
    };
  }
  if (chart.itemId !== currentSku.itemId) {
    return {
      valid: false,
      reasonCode: 'STALE_SKU_MISMATCH',
      message: `已切换至「${currentSku.productTitle}」(${currentSku.itemId})，旧尺码表（绑定「${chart.productTitle}」${chart.itemId}）已失效，不得沿用原尺码结论。`,
    };
  }
  if (chart.skuId && currentSku.skuId && chart.skuId !== currentSku.skuId) {
    return {
      valid: false,
      reasonCode: 'STALE_SKU_MISMATCH',
      message: `已切换至新 SKU (${currentSku.skuId})，旧 SKU (${chart.skuId}) 的尺码表已失效，请重新获取或补传当前 SKU 尺码表。`,
    };
  }
  return {
    valid: true,
    reasonCode: 'OK',
    message: `尺码表与当前款式 ${currentSku.itemId} 核对一致（版本 rev.${chart.chartRevision}）。`,
  };
}

export interface BodyEaseNote {
  part: MeasurementPartKey;
  partLabel: string;
  bodyNetCm: number;
  garmentFullCm: number;
  easeCm: number;
  note: string;
}

/**
 * Computes separate body-net-to-garment ease guidance when voluntary body net
 * measurements exist. Kept strictly separate from garment-to-garment deltas!
 */
export function computeBodyNetEaseGuidance(
  body: BodyNetProfile | null | undefined,
  row: MerchantSizeRow | null | undefined,
  category: GarmentCategory,
): BodyEaseNote[] {
  if (!body || !body.consentGranted || !row) return [];
  const notes: BodyEaseNote[] = [];
  const pairs: Array<[MeasurementPartKey, number | null]> =
    category === 'bottom'
      ? [
          ['waist', body.waistNetCm],
          ['hip', body.hipNetCm],
        ]
      : [
          ['chest', body.chestNetCm],
          ['shoulder', body.shoulderNetCm],
        ];

  for (const [part, netVal] of pairs) {
    if (netVal == null || netVal <= 0) continue;
    const field = row.measurements[part];
    if (!field || field.value == null) continue;
    if (field.method === 'unknown' || field.method === 'body_net') continue;
    const cm = normalizeToCm(field.value, field.unit);
    if (cm == null) continue;
    const fullCm =
      isCircumferentialPart(part) && field.method === 'garment_half_flat'
        ? round1(cm * 2)
        : cm;
    const ease = round1(fullCm - netVal);
    notes.push({
      part,
      partLabel: PART_LABELS[part],
      bodyNetCm: netVal,
      garmentFullCm: fullCm,
      easeCm: ease,
      note:
        part === 'chest'
          ? `成衣胸围 ${fullCm} cm 较人体净胸围 ${netVal} cm 留出 ${formatSignedDeltaCm(ease)} 余量（人体净尺寸与成衣尺寸分开展示）。`
          : `成衣${PART_LABELS[part]} ${fullCm} cm vs 人体净${PART_LABELS[part]} ${netVal} cm（差值 ${formatSignedDeltaCm(ease)}）。`,
    });
  }
  return notes;
}

export interface ScopedFitFeedbackSummary {
  matchingRecords: FitFeedbackRecord[];
  otherBrandRecordsCount: number;
  crossBrandNotice: string | null;
}

/**
 * D1 rule: Wear/fit feedback (tight shoulder, short sleeve, etc.) applies ONLY to
 * the matching garment/condition; cross-brand transfer requires new evidence.
 */
export function scopeFitFeedbackToSku(
  records: readonly FitFeedbackRecord[],
  currentSku: FitSkuRef,
): ScopedFitFeedbackSummary {
  const matchingRecords = records.filter((r) => r.itemId === currentSku.itemId);
  const otherBrandRecordsCount = records.length - matchingRecords.length;
  return {
    matchingRecords,
    otherBrandRecordsCount,
    crossBrandNotice:
      otherBrandRecordsCount > 0
        ? `另有 ${otherBrandRecordsCount} 条其他款式的实穿松紧记录；按规则仅作用于原款及当时测量条件，跨品牌/跨款不自动迁移。`
        : null,
  };
}

export interface SizeRowEvaluation {
  sizeLabel: string;
  parts: PartComparisonResult[];
  comparableCount: number;
  blockedMethodUnknownParts: MeasurementPartKey[];
  unknownMissingParts: MeasurementPartKey[];
  primaryPartDeltaCm: number | null;
  fitScore: number;
}

export interface AdjacentSizeDiffItem {
  part: MeasurementPartKey;
  partLabel: string;
  recommendedValueCm: number | null;
  adjacentValueCm: number | null;
  stepDiffCm: number | null;
  summary: string;
}

export interface FitRecommendationResult {
  status:
    | 'ready'
    | 'missing_chart'
    | 'stale_sku_mismatch'
    | 'method_unknown'
    | 'insufficient_reference';
  skuRef: FitSkuRef;
  chartValidForCurrentSku: boolean;
  canReusePreviousConclusion: boolean;
  allowImageUploadRecovery: boolean;
  recommendedSize: string | null;
  adjacentSize: string | null;
  selectedSizeEvaluations: SizeRowEvaluation[];
  recommendedEvaluation: SizeRowEvaluation | null;
  adjacentEvaluation: SizeRowEvaluation | null;
  adjacentDiffs: AdjacentSizeDiffItem[];
  unknownParts: Array<{ part: MeasurementPartKey; partLabel: string; reason: string }>;
  blockedMethodParts: PartComparisonResult[];
  bodyEaseGuidance: BodyEaseNote[];
  scopedFeedback: ScopedFitFeedbackSummary;
  headlineConclusion: string;
  confidenceBasis: string;
  limitations: string[];
  missingRequirements: string[];
}

export interface EvaluateFitOptions {
  currentSku: FitSkuRef;
  chart: MerchantSizeChart | null | undefined;
  referenceGarment: ReferenceGarment | null | undefined;
  bodyProfile?: BodyNetProfile | null;
  fitPreference?: FitPreference;
  feedbackRecords?: readonly FitFeedbackRecord[];
}

/**
 * Full Fit Studio evaluation engine covering M19, M20, M21, M22 & S08.
 */
export function evaluateFitRecommendation(
  options: EvaluateFitOptions,
): FitRecommendationResult {
  const { currentSku, chart, referenceGarment, bodyProfile } = options;
  const preference: FitPreference =
    options.fitPreference ?? bodyProfile?.fitPreference ?? 'relaxed';
  const scopedFeedback = scopeFitFeedbackToSku(
    options.feedbackRecords ?? [],
    currentSku,
  );
  const keyParts = KEY_PARTS_BY_CATEGORY[currentSku.category];
  const primaryPart = PRIMARY_SCORING_PART[currentSku.category];

  // 1. Validate SKU binding & missing chart FIRST (M20 & M22)
  const binding = validateChartSkuBinding(chart, currentSku);
  if (!binding.valid) {
    const isStale = binding.reasonCode === 'STALE_SKU_MISMATCH';
    return {
      status: isStale ? 'stale_sku_mismatch' : 'missing_chart',
      skuRef: currentSku,
      chartValidForCurrentSku: false,
      canReusePreviousConclusion: false,
      allowImageUploadRecovery: true,
      recommendedSize: null,
      adjacentSize: null,
      selectedSizeEvaluations: [],
      recommendedEvaluation: null,
      adjacentEvaluation: null,
      adjacentDiffs: [],
      unknownParts: keyParts.map((part) => ({
        part,
        partLabel: PART_LABELS[part],
        reason: isStale ? '当前款尺码表未更新' : '缺少商家尺码表',
      })),
      blockedMethodParts: [],
      bodyEaseGuidance: [],
      scopedFeedback,
      headlineConclusion: binding.message,
      confidenceBasis: isStale
        ? '已阻止跨款沿用旧尺码表结论（M22 失效保护）'
        : '无商家尺码表，不做确定尺码猜测（M20 缺失保护）',
      limitations: [
        isStale
          ? '不同品牌/款式的版型与码段差异大，切换 SKU 后必须基于新表重新计算。'
          : '缺少结构化尺码表；请上传详情页尺码图或补录至少胸围/衣长/肩宽等关键部位。',
      ],
      missingRequirements: isStale
        ? [`「${currentSku.productTitle}」(${currentSku.itemId}) 的当前商家尺码表`]
        : ['当前商品商家尺码表（支持补传商品详情页尺码图或手动录入）'],
    };
  }

  const validChart = chart as MerchantSizeChart;

  // 2. Check if reference garment is missing
  if (!referenceGarment) {
    return {
      status: 'insufficient_reference',
      skuRef: currentSku,
      chartValidForCurrentSku: true,
      canReusePreviousConclusion: false,
      allowImageUploadRecovery: false,
      recommendedSize: null,
      adjacentSize: null,
      selectedSizeEvaluations: [],
      recommendedEvaluation: null,
      adjacentEvaluation: null,
      adjacentDiffs: [],
      unknownParts: keyParts.map((part) => ({
        part,
        partLabel: PART_LABELS[part],
        reason: '尚未录入同品类参考成衣实测',
      })),
      blockedMethodParts: [],
      bodyEaseGuidance: computeBodyNetEaseGuidance(
        bodyProfile,
        validChart.rows[0],
        currentSku.category,
      ),
      scopedFeedback,
      headlineConclusion:
        '已获取当前款尺码表，但缺少你的参考成衣实测，暂不输出确定推荐码；请先在左侧录入一件常穿同品类参考衣。',
      confidenceBasis: '仅有商家尺码表，缺少参考衣实测对照',
      limitations: ['人体净尺寸不能直接替代同品类参考成衣的版型实测。'],
      missingRequirements: ['一件同品类参考成衣实测（至少包含胸围/腰围等主部位与测法）'],
    };
  }

  // 3. Evaluate every size row against the reference garment
  const targetDelta = TARGET_DELTA_BY_PREFERENCE[preference];

  const rowEvals: SizeRowEvaluation[] = validChart.rows.map((row) => {
    const parts = keyParts.map((part) => {
      const refField = referenceGarment.measurements[part];
      const rawChartField = row.measurements[part];
      const chartField: MeasurementField | undefined = rawChartField
        ? {
            value: rawChartField.value,
            unit: rawChartField.unit ?? validChart.defaultUnit,
            method:
              rawChartField.method ??
              (isCircumferentialPart(part)
                ? validChart.defaultCircumferenceMethod
                : 'garment_linear'),
          }
        : undefined;
      return compareGarmentPart(part, refField, chartField);
    });

    const blockedMethodUnknownParts = parts
      .filter((p) => p.status === 'method_unknown_blocked')
      .map((p) => p.part);

    const unknownMissingParts = parts
      .filter((p) => p.status === 'unknown_missing')
      .map((p) => p.part);

    const primaryRes = parts.find((p) => p.part === primaryPart);
    const comparableParts = parts.filter((p) => p.status === 'comparable' && p.deltaCm !== null);

    // Lower score = closer fit to reference garment + preference; primary part weighted 2x.
    let score = Number.POSITIVE_INFINITY;
    if (primaryRes && primaryRes.status === 'comparable' && primaryRes.deltaCm !== null) {
      let weightedErr = Math.abs(primaryRes.deltaCm - targetDelta) * 2.0;
      // Gently break ties away from tighter-than-reference when user prefers relaxed/oversized
      if (
        (preference === 'relaxed' || preference === 'oversized') &&
        primaryRes.deltaCm < 0
      ) {
        weightedErr += Math.abs(primaryRes.deltaCm) * 0.35;
      }
      for (const p of comparableParts) {
        if (p.part === primaryPart || p.deltaCm === null) continue;
        weightedErr += Math.abs(p.deltaCm) * 0.6;
      }
      score = round1(weightedErr);
    }

    return {
      sizeLabel: row.sizeLabel,
      parts,
      comparableCount: comparableParts.length,
      blockedMethodUnknownParts,
      unknownMissingParts,
      primaryPartDeltaCm:
        primaryRes && primaryRes.status === 'comparable' ? primaryRes.deltaCm : null,
      fitScore: score,
    };
  });

  // 4. M21 Check: If the primary circumferential part (e.g. chest=56) is blocked due to unknown method,
  //    refuse to auto-double or output a definite recommendation!
  const blockedOnPrimary = rowEvals.flatMap((r) =>
    r.parts.filter(
      (p) => p.part === primaryPart && p.status === 'method_unknown_blocked',
    ),
  );
  if (blockedOnPrimary.length > 0) {
    const sample = blockedOnPrimary[0];
    return {
      status: 'method_unknown',
      skuRef: currentSku,
      chartValidForCurrentSku: true,
      canReusePreviousConclusion: false,
      allowImageUploadRecovery: true,
      recommendedSize: null,
      adjacentSize: null,
      selectedSizeEvaluations: rowEvals,
      recommendedEvaluation: null,
      adjacentEvaluation: null,
      adjacentDiffs: [],
      unknownParts: [],
      blockedMethodParts: blockedOnPrimary,
      bodyEaseGuidance: [],
      scopedFeedback,
      headlineConclusion: sample.explanation,
      confidenceBasis: '主部位测法未标明，系统严格禁止自动翻倍推算（M21 测法保护）',
      limitations: [
        '平铺半围与整圈围度相差一倍，未核对商家原表标注前不得假设 56 cm = 112 cm。',
      ],
      missingRequirements: [
        `请核对并选择「${PART_LABELS[primaryPart]}」的明确测法（平铺半围 或 整圈围度）`,
      ],
    };
  }

  // 5. Pick best recommended size and adjacent size
  const scoredRows = rowEvals.filter((r) => Number.isFinite(r.fitScore));
  if (scoredRows.length === 0) {
    return {
      status: 'insufficient_reference',
      skuRef: currentSku,
      chartValidForCurrentSku: true,
      canReusePreviousConclusion: false,
      allowImageUploadRecovery: true,
      recommendedSize: null,
      adjacentSize: null,
      selectedSizeEvaluations: rowEvals,
      recommendedEvaluation: null,
      adjacentEvaluation: null,
      adjacentDiffs: [],
      unknownParts: keyParts.map((part) => ({
        part,
        partLabel: PART_LABELS[part],
        reason: '缺少可比较的主部位同测法数值',
      })),
      blockedMethodParts: [],
      bodyEaseGuidance: [],
      scopedFeedback,
      headlineConclusion: `参考衣与商家表缺少可比的「${PART_LABELS[primaryPart]}」数值，无法给出确定尺码。`,
      confidenceBasis: '主部位无可比数据',
      limitations: ['请补充参考衣主部位实测或补传完整商家表。'],
      missingRequirements: [`参考衣与商家表的「${PART_LABELS[primaryPart]}」同测法数据`],
    };
  }

  const ranked = [...scoredRows].sort((a, b) => a.fitScore - b.fitScore);
  const recommendedEval = ranked[0];
  const recIndexInChart = rowEvals.findIndex(
    (r) => r.sizeLabel === recommendedEval.sizeLabel,
  );

  // Pick closest adjacent neighbor in chart ordering (e.g., M next to L)
  const neighborCandidates = [
    recIndexInChart > 0 ? rowEvals[recIndexInChart - 1] : null,
    recIndexInChart < rowEvals.length - 1 ? rowEvals[recIndexInChart + 1] : null,
  ].filter((x): x is SizeRowEvaluation => x !== null && Number.isFinite(x.fitScore));

  const adjacentEval =
    neighborCandidates.sort((a, b) => a.fitScore - b.fitScore)[0] ?? ranked[1] ?? null;

  // Build adjacent size differences (M19)
  const adjacentDiffs: AdjacentSizeDiffItem[] = [];
  if (adjacentEval) {
    for (const part of keyParts) {
      const recPart = recommendedEval.parts.find((p) => p.part === part);
      const adjPart = adjacentEval.parts.find((p) => p.part === part);
      const recVal = recPart?.chartValueCm ?? null;
      const adjVal = adjPart?.chartValueCm ?? null;
      const diff =
        recVal !== null && adjVal !== null ? round1(recVal - adjVal) : null;
      adjacentDiffs.push({
        part,
        partLabel: PART_LABELS[part],
        recommendedValueCm: recVal,
        adjacentValueCm: adjVal,
        stepDiffCm: diff,
        summary:
          diff !== null
            ? `${PART_LABELS[part]}：${recommendedEval.sizeLabel} 码 ${recVal} cm vs ${adjacentEval.sizeLabel} 码 ${adjVal} cm（相差 ${formatSignedDeltaCm(diff)}）`
            : `${PART_LABELS[part]}：相邻两码暂无完整可比数据`,
      });
    }
  }

  // Explicitly separate unknown/missing parts (S08: e.g. sleeve unknown listed separately)
  const unknownParts = recommendedEval.parts
    .filter((p) => p.status === 'unknown_missing')
    .map((p) => ({
      part: p.part,
      partLabel: p.partLabel,
      reason: p.explanation,
    }));

  const recommendedChartRow = validChart.rows.find(
    (r) => r.sizeLabel === recommendedEval.sizeLabel,
  );
  const bodyEaseGuidance = computeBodyNetEaseGuidance(
    bodyProfile,
    recommendedChartRow,
    currentSku.category,
  );

  const primaryDeltaText = formatSignedDeltaCm(recommendedEval.primaryPartDeltaCm);
  const headlineConclusion = `建议优先试选 ${recommendedEval.sizeLabel} 码：${PART_LABELS[primaryPart]}较参考衣「${referenceGarment.name}」${primaryDeltaText}${
    adjacentEval ? `；相邻备选 ${adjacentEval.sizeLabel} 码` : ''
  }。`;

  const limitations: string[] = [];
  if (unknownParts.length > 0) {
    limitations.push(
      `以下部位未知已单列：${unknownParts.map((u) => u.partLabel).join('、')}，无法据此判断合身度。`,
    );
  }
  if (referenceGarment.postWashNotes) {
    limitations.push(`参考衣洗后记录：${referenceGarment.postWashNotes}。`);
  }
  if (scopedFeedback.crossBrandNotice) {
    limitations.push(scopedFeedback.crossBrandNotice);
  }
  limitations.push('商家表通常存在 1–3 cm 手工测量误差，不同品牌剪裁与面料垂感会影响上身体感。');

  return {
    status: 'ready',
    skuRef: currentSku,
    chartValidForCurrentSku: true,
    canReusePreviousConclusion: true,
    allowImageUploadRecovery: false,
    recommendedSize: recommendedEval.sizeLabel,
    adjacentSize: adjacentEval?.sizeLabel ?? null,
    selectedSizeEvaluations: rowEvals,
    recommendedEvaluation: recommendedEval,
    adjacentEvaluation: adjacentEval,
    adjacentDiffs,
    unknownParts,
    blockedMethodParts: recommendedEval.parts.filter(
      (p) => p.status === 'method_unknown_blocked',
    ),
    bodyEaseGuidance,
    scopedFeedback,
    headlineConclusion,
    confidenceBasis: `基于参考衣「${referenceGarment.name}」与「${validChart.sourceLabel}」(rev.${validChart.chartRevision}) 同测法比对`,
    limitations,
    missingRequirements: [],
  };
}
