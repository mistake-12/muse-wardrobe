import { fail } from '../domain/primitives.mjs';
import { normalizeGarmentMeasurement, validateFitProfile } from '../domain/muse2.mjs';
import { coreDimensions, girths } from './parser.mjs';

export function normalizeBodyArchive(body = {}) {
  const result = { measurement_type_by_key: {}, measurements: {} };
  for (const key of [
    'height',
    'chest',
    'waist',
    'hip',
    'shoulder',
    'inseam',
    'arm_length',
    'foot_length',
    'weight',
    'shoe_size',
  ]) {
    const field =
      key === 'weight' ? 'weight_kg' : key === 'shoe_size' ? 'shoe_size_eu' : key + '_cm';
    const value = body[field];
    if (value == null) continue;
    if (!Number.isFinite(value) || value <= 0)
      fail(400, 'invalid_measurement', field + ' 必须为正数');
    result[field] = value;
    // Weight and EU shoe labels are not centimeter measurements.
    if (!field.endsWith('_cm')) continue;
    const type = girths.includes(key) ? 'body_circumference' : 'length';
    result.measurement_type_by_key[key] = type;
    result.measurements[key] = { value, unit: 'cm', measurement_type: type, source: 'body' };
  }
  return result;
}

function shrinkageFor(garment) {
  const value = garment.shrinkage_cm ?? garment.wash_notes?.shrinkage_cm;
  if (value == null) {
    const match = /(?:缩水|缩短|shrink(?:age|s)?)\s*(?:约)?\s*(\d+(?:\.\d+)?)\s*(?:cm|厘米)/i.exec(
      garment.wash_notes,
    );
    return match ? Number(match[1]) : 0;
  }
  const numbers =
    typeof value === 'object' && !Array.isArray(value) ? Object.values(value) : [value];
  if (numbers.some((n) => !Number.isFinite(n) || n < 0))
    fail(400, 'invalid_shrinkage', '缩水预留量必须为非负数');
  return value;
}

export function normalizeReferenceGarment(garment) {
  if (!garment || typeof garment !== 'object' || Array.isArray(garment))
    fail(400, 'invalid_reference_garment', '参考衣物无效');
  const measurements = {};
  for (const [key, raw] of Object.entries(garment.measurements ?? garment.measurements_cm ?? {})) {
    if (raw == null) continue;
    const review = garment.measurement_review;
    if (['chest','waist','hip'].includes(key) && review?.girthMethod === 'unknown') continue;
    if (key === 'shoulder' && ['single','unknown'].includes(review?.shoulderMethod)) continue;
    const data = typeof raw === 'number' ? { value: raw } : { ...raw };
    if (key === 'shoulder' && data.value != null && (data.value < 20 || data.value > 90)) continue;
    if (['chest','waist','hip'].includes(key) && !review && garment.measurements_cm && typeof raw === 'number' && raw < 70) continue;
    if (['chest','waist','hip'].includes(key) && review?.girthMethod === 'flat') {
      data.value = (review.rawValues?.[key] ?? data.value) * 2;
    }
    const declared = garment.measurement_type_by_key?.[key];
    if (data.measurement_type === 'body_circumference' || declared === 'body_circumference')
      fail(422, 'incompatible_measurement_type', '参考衣物不能使用人体净围度');
    const type =
      data.measurement_type ??
      declared ??
      (girths.includes(key) ? 'garment_circumference' : 'length');
    const inCm = data.value == null && data.value_cm != null;
    if (!inCm && data.value === undefined) fail(400, 'invalid_measurement', '参考衣物尺寸缺少数值');
    const m = normalizeGarmentMeasurement({
      value: inCm ? data.value_cm : data.value,
      unit: inCm ? 'cm' : (data.unit ?? garment.unit ?? 'cm'),
      measurement_type: type,
      source: data.source,
    });
    // The domain comparator reads value + unit, while normalization returns value_cm.
    if (m.value_cm != null) measurements[key] = { ...m, value: m.raw_value };
  }
  return {
    id: garment.id ?? garment.garment_id ?? null,
    garment_id: garment.garment_id ?? garment.id ?? null,
    name: garment.name ?? '',
    category: garment.category ?? null,
    brand: garment.brand ?? null,
    label_size: garment.label_size ?? null,
    fit_feel: garment.fit_feel ?? garment.wear_impression ?? null,
    wash_notes: garment.wash_notes ?? '',
    shrinkage_cm: shrinkageFor(garment),
    measurements,
  };
}

export function selectBestReferenceGarment(
  fitProfile,
  { category, referenceGarmentId, preferredFit } = {},
) {
  let best = null,
    bestScore = -1;
  for (const garment of fitProfile.reference_garments ?? []) {
    if (!garment || (category && garment.category !== category)) continue;
    const ref = normalizeReferenceGarment(garment);
    const dimensions = coreDimensions(category ?? ref.category, Object.keys(ref.measurements));
    const coverage = dimensions.filter((key) => ref.measurements[key]).length;
    if (!coverage) continue;
    if (referenceGarmentId != null && [ref.id, ref.garment_id].includes(referenceGarmentId))
      return ref;
    const score = coverage * 2 + Number(Boolean(preferredFit) && ref.fit_feel === preferredFit);
    if (score > bestScore) {
      bestScore = score;
      best = ref;
    }
  }
  return best;
}

const corrections = {
  too_tight: ['chest', 2],
  too_loose: ['chest', -2],
  shoulder_tight: ['shoulder', 1],
  shoulder_wide: ['shoulder', -1],
  sleeve_long: ['sleeve', -1],
  sleeve_short: ['sleeve', 1],
  length_long: ['length', -1],
  length_short: ['length', 1],
  waist_tight: ['waist', 2],
  waist_loose: ['waist', -2],
};

// Rebuild from validated history after a domain round-trip drops derived fields.
export function calibrationFromHistory(history) {
  const offsets = {};
  for (const entry of history) {
    for (const tag of new Set(entry.tags)) {
      if (tag === 'just_right') continue;
      const [key, change] = corrections[tag];
      offsets[key] = (offsets[key] ?? 0) + change;
    }
  }
  return offsets;
}

export function applyFitFeedback(fitProfile, feedback) {
  if (!Array.isArray(feedback?.tags) || !feedback.tags.length)
    fail(400, 'invalid_fit_feedback_tag', '请提供合身反馈标签');
  const profile = validateFitProfile(fitProfile);
  const date = new Date(feedback.recorded_at ?? Date.now());
  if (!Number.isFinite(date.getTime())) fail(400, 'invalid_feedback_time', '反馈时间无效');
  const recorded_at = date.toISOString();
  const entry = { ...feedback, tags: [...new Set(feedback.tags)], recorded_at };
  const next = validateFitProfile({
    ...profile,
    revision: profile.revision + 1,
    updated_at: recorded_at,
    fit_feedback: [...profile.fit_feedback, entry],
  });
  return { ...next, ease_adjustments_cm: calibrationFromHistory(next.fit_feedback) };
}
