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
  { category, referenceGarmentId, preferredFit, comparableDimensions } = {},
) {
  let best = null,
    bestScore = -1;
  for (const garment of fitProfile.reference_garments ?? []) {
    if (!garment || (category && garment.category !== category)) continue;
    const ref = normalizeReferenceGarment(garment);
    const dimensions = coreDimensions(category ?? ref.category, Object.keys(ref.measurements));
    const coverage = dimensions.filter((key) => ref.measurements[key] && (!comparableDimensions || comparableDimensions.includes(key))).length;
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
  shoulder_tight: ['shoulderCm', 1],
  shoulder_wide: ['shoulderCm', -1],
  sleeve_long: ['sleeveCm', -1],
  sleeve_short: ['sleeveCm', 1],
  length_long: ['lengthCm', -1],
  length_short: ['lengthCm', 1],
  waist_tight: ['waistCm', 2],
  waist_loose: ['waistCm', -2],
  hip_tight: ['hipCm', 2],
  hip_loose: ['hipCm', -2],
};

const dimensionKeys = {
  chestCm: 'chest', waistCm: 'waist', hipCm: 'hip', shoulderCm: 'shoulder',
  lengthCm: 'length', sleeveCm: 'sleeve', footLengthCm: 'foot_length',
};

// Dampen isolated feedback with three baseline observations and age old observations.
export function calibrationFromHistory(history = [], { category, fitPreference, shoeLengthBasis = 'inner_length', now = Date.now() } = {}) {
  const sum = {}, weights = {};
  for (const entry of history) {
    if (entry.status === 'revoked' || !category || entry.category !== category) continue;
    if (category === 'shoes' && (shoeLengthBasis !== 'inner_length' || entry.shoe_length_basis !== 'inner_length')) continue;
    const before = entry.base_target_cm ?? {}, worn = entry.purchased_measurements_cm ?? {};
    const correctionsByKey = {};
    const validDimensions = coreDimensions(category);
    for (const tag of new Set(entry.tags)) {
      if (tag === 'just_right') {
        for (const key of Object.keys(worn)) correctionsByKey[key] = 0;
        continue;
      }
      const main = category === 'bottom' ? 'waistCm' : category === 'shoes' ? null : 'chestCm';
      const pair = tag === 'too_tight' || tag === 'too_loose' ? [main, tag === 'too_tight' ? 2 : -2]
        : category === 'shoes' && ['length_short','length_long'].includes(tag)
          ? ['footLengthCm', tag === 'length_short' ? 0.3 : -0.3] : corrections[tag];
      if (!pair?.[0]) continue;
      const [key, change] = pair;
      if (correctionsByKey[key] !== undefined && correctionsByKey[key] !== 0 && correctionsByKey[key] !== change) correctionsByKey[key] = null;
      else if (correctionsByKey[key] !== null) correctionsByKey[key] = change;
    }
    const elapsed = Math.max(0, now - new Date(entry.recorded_at).getTime());
    if (!Number.isFinite(elapsed)) continue;
    const contextWeight = fitPreference && entry.fit_preference && entry.fit_preference !== fitPreference ? 0.35 : 1;
    const weight = contextWeight * 2 ** (-elapsed / (180 * 86400000));
    for (const [key, change] of Object.entries(correctionsByKey)) {
      const dimension = dimensionKeys[key];
      if (change == null || !validDimensions.includes(dimension) || !Number.isFinite(before[key]) || !Number.isFinite(worn[key])) continue;
      sum[dimension] = (sum[dimension] ?? 0) + weight * (worn[key] + change - before[key]);
      weights[dimension] = (weights[dimension] ?? 0) + weight;
    }
  }
  return Object.fromEntries(Object.entries(sum).map(([key, value]) => {
    const limit = key === 'foot_length' ? 0.5 : girths.includes(key) ? 4 : 2;
    return [key, Math.round(Math.max(-limit, Math.min(limit, value / (3 + weights[key]))) * 10) / 10];
  }));
}

export function applyFitFeedback(fitProfile, feedback) {
  if (!Array.isArray(feedback?.tags) || (!feedback.tags.length && !feedback.revoke))
    fail(400, 'invalid_fit_feedback_tag', '请提供合身反馈标签');
  const profile = validateFitProfile(fitProfile);
  const date = new Date(feedback.recorded_at ?? Date.now());
  if (!Number.isFinite(date.getTime())) fail(400, 'invalid_feedback_time', '反馈时间无效');
  const recorded_at = date.toISOString();
  const existing = feedback.feedback_id
    ? profile.fit_feedback.find((item) => item.id === feedback.feedback_id && item.garment_or_product_id === feedback.garment_or_product_id)
    : feedback.category ? profile.fit_feedback.find((item) =>
        item.garment_or_product_id === feedback.garment_or_product_id && item.size_label === feedback.size_label &&
        item.category === feedback.category && item.status !== 'revoked') : undefined;
  if ((feedback.feedback_id || feedback.revoke) && !existing)
    fail(404, 'feedback_not_found', '找不到这条反馈');
  const tags = [...new Set(feedback.tags)];
  if (tags.includes('just_right') && tags.length > 1) fail(400, 'conflicting_feedback', '刚刚好请单独选择');
  const entry = feedback.revoke
    ? { ...existing, status: 'revoked', updated_at: recorded_at }
    : { ...feedback, id: existing?.id ?? feedback.id, tags, recorded_at: existing?.recorded_at ?? recorded_at, updated_at: recorded_at, status: 'active' };
  const history = existing ? profile.fit_feedback.map((item) => item.id === existing.id ? entry : item)
    : [...profile.fit_feedback, entry];
  return validateFitProfile({
    ...profile, revision: profile.revision + 1, updated_at: recorded_at, fit_feedback: history,
  });
}
