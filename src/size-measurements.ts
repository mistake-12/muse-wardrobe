import type { BodyMeasurements, ChartMeasureKey, ChartMeasureMethod, ChartUnit, ProductSizeChart, ProductSizeRow } from './types/muse2.ts';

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
  return tops;
}

export const GIRTH_KEYS: ChartMeasureKey[] = ['chestCm', 'waistCm', 'hipCm'];

export function chartUnit(chart: ProductSizeChart, key: ChartMeasureKey): ChartUnit {
  const unit = chart.fieldUnits?.[key] ?? chart.unit;
  return !unit || unit === 'unknown' ? 'cm' : unit;
}

export function chartMethod(chart: ProductSizeChart, key: ChartMeasureKey): ChartMeasureMethod {
  const explicit = chart.fieldMethods?.[key];
  if (explicit && explicit !== 'unknown') return explicit;
  if (chart.reviewChoice === 'merchant') return GIRTH_KEYS.includes(key) ? 'full' : key === 'shoulderCm' ? 'total' : 'length';
  const values = chart.rows.flatMap(row => row[key] == null ? [] : [convertedValue(row[key]!, chartUnit(chart, key), 'length') ?? 0]);
  if (key === 'shoulderCm') return values.length && values.every(value => value >= 20 && value <= 90) ? 'total' : 'unknown';
  if (GIRTH_KEYS.includes(key) && chart.measurementMethod === 'mixed') {
    const threshold = key === 'waistCm' ? 60 : 70;
    if (values.length && values.every(value => value >= threshold && value <= 300)) return 'full';
    if (chart.reviewChoice === 'standard' && values.length && values.every(value => value >= 25 && value < threshold)) return 'flat';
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
  return cm <= 0 || (key === 'shoulderCm' ? cm < 20 || cm > 90 : key === 'footLengthCm' ? cm > 50 : cm > 300);
}

export function normalizeMerchantChart(chart: ProductSizeChart, category?: string | null) {
  const columns = sizeColumns(category, chart.rows);
  const pending = new Set<string>();
  const conversions = new Set<string>();
  const rows = chart.rows.map((raw) => {
    const row: ProductSizeRow = { sizeLabel: raw.sizeLabel };
    for (const { key, label } of columns) {
      const value = raw[key];
      if (value == null) continue;
      const method = chartMethod(chart, key);
      if (method === 'single' && !chart.reviewChoice) pending.add(label + '可能是单肩长');
      if (['omit', 'body', 'single'].includes(method)) continue;
      const unit = chartUnit(chart, key);
      if (method === 'unknown' && !chart.reviewChoice) pending.add(label + '尺寸量法不明确');
      if (unit === 'unknown') pending.add(label + '单位');
      if (!chart.reviewChoice && raw.reviewFields?.includes(key)) pending.add(raw.sizeLabel + '码' + label + '数值');
      const cm = convertedValue(value, unit, method);
      if (cm == null || raw.reviewFields?.includes(key)) continue;
      if (chart.reviewChoice === 'merchant' && GIRTH_KEYS.includes(key) && chart.fieldMethods?.[key] !== 'full' &&
          (chart.fieldMethods?.[key] === 'flat' || cm < (key === 'waistCm' ? 60 : 70))) continue;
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

export function originalChart(chart: ProductSizeChart) {
  return chart.original ?? {
    unit: chart.unit,
    fieldUnits: chart.fieldUnits,
    fieldMethods: chart.fieldMethods,
    rows: chart.rows,
  };
}

export function displayedChartValue(chart: ProductSizeChart | undefined, row: ProductSizeRow, key: ChartMeasureKey) {
  const value = row[key];
  if (value != null) return value;
  if (chart?.reviewChoice === 'merchant') {
    const raw = originalChart(chart).rows.find(item => item.sizeLabel === row.sizeLabel)?.[key];
    if (raw != null) return `${raw} ${originalChart(chart).fieldUnits?.[key] ?? originalChart(chart).unit}（原值）`;
  }
  return '—';
}
