import type { ReferenceGarment } from './types/muse2';
export type MeasurementReview = {
  sourceUrl?: string;
  merchantOriginal?: { sizeLabel: string; values: Record<string, number>; units: Record<string, string>; methods: Record<string, string>; reviewChoice?: 'standard' | 'merchant' };
  sourceKind?: 'merchant' | 'measured';
  rawValues?: Record<string, number>;
  girthMethod?: 'full' | 'flat' | 'unknown';
  shoulderMethod?: 'total' | 'single' | 'unknown';
};
export function reviewedReference(ref: ReferenceGarment): ReferenceGarment {
  const measurements = { ...ref.measurementsCm };
  const review = ref.measurementReview;
  for (const key of ['chest', 'waist', 'hip'] as const) {
    const raw = review?.rawValues?.[key] ?? measurements[key];
    if (raw == null) continue;
    if (review?.girthMethod === 'flat') measurements[key] = raw * 2;
    else if (review?.girthMethod === 'unknown' || (!review && raw < 70)) delete measurements[key];
  }
  if (review?.shoulderMethod === 'single' || review?.shoulderMethod === 'unknown' ||
    (measurements.shoulder != null && (measurements.shoulder < 20 || measurements.shoulder > 90))) delete measurements.shoulder;
  return { ...ref, measurementsCm: measurements };
}
