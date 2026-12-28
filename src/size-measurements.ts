import { reviewedReference } from './reference-measurements.ts';
import type { BodyMeasurements, ChartMeasureKey, ChartMeasureMethod, ChartUnit, ProductSizeChart, ProductSizeRow, ReferenceGarment } from './types/muse2.ts';

export const BODY_MEASUREMENT_FIELDS = [
  { key: 'heightCm', wire: 'height_cm', label: '身高 (cm)', min: 80, max: 250 },
  { key: 'weightKg', wire: 'weight_kg', label: '体重 (kg)', min: 25, max: 250 },
  { key: 'shoulderCm', wire: 'shoulder_cm', label: '肩宽 (cm)', min: 25, max: 80 },
  { key: 'chestCm', wire: 'chest_cm', label: '胸围 (cm)', min: 50, max: 180 },
  { key: 'waistCm', wire: 'waist_cm', label: '腰围 (cm)', min: 40, max: 170 },
  { key: 'hipCm', wire: 'hip_cm', label: '臀围 (cm)', min: 50, max: 180 },
  { key: 'inseamCm', wire: 'inseam_cm', label: '内腿长 (cm)', min: 40, max: 120 },
  { key: 'armLengthCm', wire: 'arm_length_cm', label: '臂长 (cm)', min: 35, max: 100 },
  { key: 'footLengthCm', wire: 'foot_length_cm', label: '脚长 (cm)', min: 0 },
  { key: 'shoeSizeEu', wire: 'shoe_size_eu', label: '常穿欧码', min: 0 },
] as const;

export function bodyMeasurementsPayload(measurements: BodyMeasurements) {
  return Object.fromEntries(BODY_MEASUREMENT_FIELDS.map(({ wire, key }) => [
    wire, measurements[key] ?? null,
  ]));
}

export type SizeColumn = {
  key: ChartMeasureKey;
  label: string;
};

const tops: SizeColumn[] = [
  { key: 'chestCm', label: '胸围' },
  { key: 'lengthCm', label: '衣长' },
  { key: 'shoulderCm', label: '肩宽' },
  { key: 'sleeveCm', label: '袖长' },
];
const bottoms: SizeColumn[] = [
  { key: 'waistCm', label: '腰围' },
  { key: 'hipCm', label: '臀围' },
  { key: 'lengthCm', label: '裤长' },
];
const shoes: SizeColumn[] = [{ key: 'footLengthCm', label: '鞋内长' }];

export function sizeColumns(category?: string | null, rows: ProductSizeRow[] = []) {
  if (category === 'shoes' || rows.some((row) => row.footLengthCm != null)) return shoes;
  if (category === 'bottom' || (!category && rows.some((row) => row.waistCm != null || row.hipCm != null))) {
    return bottoms;
  }
  return [...tops.slice(0,1), ...bottoms.slice(0,2).filter(column => rows.some(row => row[column.key] != null)), ...tops.slice(1)];
}

export const GIRTH_KEYS: ChartMeasureKey[] = ['chestCm', 'waistCm', 'hipCm'];

export function chartUnit(chart: ProductSizeChart, key: ChartMeasureKey): ChartUnit {
  const declared = chart.fieldUnits?.[key] ?? chart.unit ?? 'unknown';
  if (key === 'footLengthCm') return declared === 'unknown' ? 'cm' : declared;
  if (chart.source === 'ocr_image') {
    const values = chart.rows.flatMap(row => row[key] == null ? [] : [row[key]!]);
    const plausible = (v: number) => !suspiciousDimension(key, v);
    if (declared === 'unknown') return 'cm';
    if (declared === 'mm' && values.length && values.every(v => plausible(v)) && values.every(v => !plausible(v / 10))) return 'cm';
  }
  return declared === 'unknown' ? 'cm' : declared;
}

export function chartMethod(chart: ProductSizeChart, key: ChartMeasureKey): ChartMeasureMethod {
  if (chart.ambiguousFields?.includes(key)) return 'unknown';
  const explicit = chart.fieldMethods?.[key];
  if (explicit && explicit !== 'unknown') return explicit;
  const values = chart.rows.flatMap(row => row[key] == null ? [] : [convertedValue(row[key]!, chartUnit(chart, key), 'length') ?? 0]);
  if (key === 'shoulderCm') return values.length && values.every(value => value >= 20 && value <= 90) ? 'total' : 'unknown';
  if (GIRTH_KEYS.includes(key) && chart.measurementMethod === 'mixed') {
    const threshold = key === 'waistCm' ? 60 : 70;
    if (values.length && values.every(value => value >= threshold && value <= 300)) return 'full';
    return 'unknown';
  }
  if (GIRTH_KEYS.includes(key)) {
    return chart.measurementMethod === 'garment_half_width' ? 'flat'
      : chart.measurementMethod === 'garment_circumference' ? 'full' : 'unknown';
  }
  return 'length';
}

export function convertedValue(value: number, unit: ChartUnit, method: ChartMeasureMethod): number | null {
  if (!Number.isFinite(value) || value <= 0 || unit === 'unknown' ||
      ['unknown', 'omit', 'body', 'single'].includes(method)) return null;
  const cm = value * (unit === 'inch' ? 2.54 : unit === 'mm' ? 0.1 : 1) * (method === 'flat' ? 2 : 1);
  return Number(cm.toFixed(1));
}

export function suspiciousDimension(key: ChartMeasureKey, cm: number): boolean {
  if (key === 'shoulderCm') return cm < 20 || cm > 90;
  if (key === 'footLengthCm') return cm <= 0 || cm > 50;
  if (key === 'sleeveCm') return cm < 10 || cm > 100;
  if (key === 'lengthCm') return cm < 15 || cm > 160;
  return cm < 25 || cm > 300;
}

export function normalizeMerchantChart(chart: ProductSizeChart, category?: string | null) {
  const columns = sizeColumns(category, chart.rows);
  const pending = new Set<string>();
  const conversions = new Set<string>();
  const rows = chart.rows.map((raw) => {
    const row: ProductSizeRow = { sizeLabel: raw.sizeLabel, ...(raw.suggestedBody ? { suggestedBody: raw.suggestedBody } : {}) };
    for (const { key, label } of columns) {
      const value = raw[key];
      if (value == null) continue;
      const method = chartMethod(chart, key);
      if (method === 'single' && !chart.reviewChoice) pending.add(label + '可能是单肩长');
      if (['omit', 'body', 'single'].includes(method)) continue;
      const unit = chartUnit(chart, key);
      if (method === 'unknown' && !chart.reviewChoice) pending.add(label + '尺寸量法不明确');
      if (unit === 'unknown' && !chart.reviewChoice) pending.add(label + '单位');

      let cm = convertedValue(value, unit, method);
      // OCR occasionally drops a decimal point. Correct only a tenfold outlier
      // whose corrected value falls inside the field's plausible range.
      const recovered = chart.source === 'ocr_image' && cm != null && suspiciousDimension(key, cm) &&
        cm >= 300 && !suspiciousDimension(key, cm / 10);
      if (recovered && cm != null) cm = Math.round(cm) / 10;
      if (cm == null || (raw.reviewFields?.includes(key) && !recovered)) {
        if (!chart.reviewChoice && raw.reviewFields?.includes(key)) pending.add(raw.sizeLabel + '码' + label + '数值');
        continue;
      }
      if (suspiciousDimension(key, cm)) {
        if (!chart.reviewChoice) pending.add(raw.sizeLabel + '码' + label + '数值');
        continue;
      }
      if (unit !== 'cm' || method === 'flat') conversions.add(label + (method === 'flat' ? ' × 2（整圈）' : ' → cm'));
      row[key] = cm;
    }
    return row;
  });
  return {
    rows, pending: [...pending], conversions: [...conversions],
    footGuidance: chartMethod(chart, 'footLengthCm') === 'recommended_foot',
  };
}

// A consistent, garment-sized flat width is a candidate conversion, requiring the user's confirmation.
export function reviewMerchantChart(chart: ProductSizeChart, choice: 'standard' | 'merchant'): ProductSizeChart {
  const fieldMethods = { ...chart.fieldMethods };
  if (choice === 'standard') {
    for (const key of GIRTH_KEYS) {
      if (chartMethod(chart, key) !== 'unknown' || chart.ambiguousFields?.includes(key)) continue;
      const unit = chartUnit(chart, key);
      if (unit === 'unknown') continue;
      const values = chart.rows.flatMap(row => row[key] != null && !row.reviewFields?.includes(key)
        ? [convertedValue(row[key]!, unit, 'length')] : []);
      const threshold = key === 'waistCm' ? 60 : 70;
      if (values.length >= 2 && values.every(value => value != null && value >= 25 && value < threshold)) {
        fieldMethods[key] = 'flat';
      }
    }
  }
  return { ...chart, original: originalChart(chart), fieldMethods, reviewChoice: choice, chartRev: chart.chartRev + 1 };
}

export function originalChart(chart: ProductSizeChart) {
  return chart.original ?? {
    unit: chart.unit,
    fieldUnits: chart.fieldUnits,
    fieldMethods: chart.fieldMethods,
    rows: chart.rows,
  };
}

type MeasurementPresentation = {
  value: string;
  note?: string;
};

function presentMeasurement({
  valueCm,
  raw,
  rawUnit = 'cm',
  showOriginal = false,
  canCompare = valueCm != null,
  displayUnit = 'cm',
  appendUnit = false,
}: {
  valueCm?: number | null;
  raw?: number | null;
  rawUnit?: string;
  showOriginal?: boolean;
  canCompare?: boolean;
  displayUnit?: 'cm' | 'mm';
  appendUnit?: boolean;
}): MeasurementPresentation {
  const rawLabel = raw == null ? undefined : `${raw}${rawUnit === 'unknown' ? '（单位待核对）' : ' ' + rawUnit}`;
  if (valueCm == null) {
    return showOriginal && rawLabel
      ? { value: rawLabel, note: '原值 · 不参与计算' }
      : { value: '—' };
  }
  const value = displayUnit === 'mm' ? Number((valueCm * 10).toFixed(1)) : valueCm;
  const valueLabel = appendUnit ? `${value} ${displayUnit}` : String(value);
  const changed = raw != null && (rawUnit !== displayUnit || raw !== value);
  if (!showOriginal && !changed) return { value: valueLabel };
  const status = canCompare ? '可参与计算' : '暂不参与计算';
  return {
    value: valueLabel,
    note: rawLabel && changed ? `原值 ${rawLabel} · ${status}` : rawLabel ? `原值 · ${status}` : status,
  };
}

export function displayedChartValue(
  chart: ProductSizeChart | undefined,
  row: ProductSizeRow,
  key: ChartMeasureKey,
  options: { displayUnit?: 'cm' | 'mm'; canCompare?: boolean } = {},
): MeasurementPresentation {
  const original = chart ? originalChart(chart) : undefined;
  const raw = original?.rows.find(item => item.sizeLabel === row.sizeLabel)?.[key];
  return presentMeasurement({
    valueCm: row[key],
    raw,
    rawUnit: original?.fieldUnits?.[key] ?? original?.unit,
    showOriginal: chart?.reviewChoice === 'merchant' || (chart?.reviewChoice === 'standard' && row[key] == null && raw != null),
    ...options,
  });
}

export function referenceMeasurementDisplays(ref: ReferenceGarment) {
  const normalized = reviewedReference(ref).measurementsCm;
  const original = ref.measurementReview?.merchantOriginal;
  const legacyRaw = ref.measurementReview?.rawValues ?? ref.measurementsCm;
  return sizeColumns(ref.category).flatMap(({ key, label }) => {
    const dimension = key.slice(0, -2) as keyof ReferenceGarment['measurementsCm'];
    const valueCm = normalized[dimension];
    const raw = original?.values[key] ?? legacyRaw[dimension];
    const showOriginal = original?.reviewChoice === 'merchant' ||
      (valueCm == null && raw != null && original?.reviewChoice !== 'standard');
    if (valueCm == null && !showOriginal) return [];
    const display = presentMeasurement({
      valueCm, raw, rawUnit: original?.units[key] ?? 'cm',
      showOriginal, appendUnit: true,
    });
    return [{ key, label, ...display }];
  });
}
