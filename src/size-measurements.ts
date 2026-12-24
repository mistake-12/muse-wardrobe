import type { BodyMeasurements, ProductSizeRow } from './types/muse2.ts';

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
  key: Exclude<keyof ProductSizeRow, 'sizeLabel' | 'reviewFields'>;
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
  { key: 'inseamCm', label: '裤内长' },
];
const shoes: SizeColumn[] = [{ key: 'footLengthCm', label: '鞋内长' }];

export function sizeColumns(category?: string | null, rows: ProductSizeRow[] = []) {
  if (category === 'shoes' || rows.some((row) => row.footLengthCm != null)) return shoes;
  if (category === 'bottom' || (!category && rows.some((row) => row.waistCm != null || row.hipCm != null))) {
    return bottoms;
  }
  return tops;
}
