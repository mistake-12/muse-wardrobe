import { fail } from '../domain/primitives.mjs';
import {
  compareGarmentToSizeRow,
  toCentimeters,
  validateFitProfile,
  validateGenerativeBlock,
} from '../domain/muse2.mjs';
import {
  calibrationFromHistory,
  syncFeedbackReferences,
  isFeedbackReference,
  referenceFeedbackId,
  normalizeBodyArchive,
  normalizeReferenceGarment,
  selectBestReferenceGarment,
} from './archive.mjs';
import { coreDimensions, primaryDimensions, fallbackPrompt, girths, parseSizeChart } from './parser.mjs';

const ease = { slim: -1, fitted: 0, regular: 1.5, relaxed: 3.5, oversized: 6, unspecified: 1.5 };
const confidenceLabels = { high: '高', medium: '中', low: '低', insufficient_data: '资料不足' };
const disclaimer = '尺码建议基于实测厘米对比；虚拟试穿图仅作视觉审美参考，不替代松紧度判断';
const round = (value) => Math.round(value * 10) / 10;

function chartOf(input, category) {
  if (input?.available === false) return input;
  if (
    Array.isArray(input?.rows) &&
    input.rows.every(
      (row) =>
        row?.measurements &&
        Object.entries(row.measurements).every(
          ([key, m]) =>
            m?.measurement_type &&
            m.value_cm != null &&
            (input.measurement_type_by_key?.[key] !== 'body_circumference' ||
              m.measurement_type === 'body_circumference'),
        ),
    )
  )
    return input;
  return parseSizeChart(input?.rows ?? input, {
    category,
    unit: input?.unit,
    source: input?.source,
    measurement_type_by_key: input?.measurement_type_by_key,
  });
}

function fitFeel(delta) {
  if (delta == null) return null;
  if (delta < -1) return '偏紧需谨慎';
  if (delta < 0) return '修身贴合';
  if (delta < 3) return '正常合身';
  if (delta < 6) return '正常偏宽松';
  return '宽松廓形';
}

function comparable(measurements, dimensions) {
  const values = {};
  for (const key of dimensions) {
    const m = measurements[key];
    if (m == null || m.measurement_type === 'body_circumference') continue;
    if (typeof m === 'number') {
      values[key] = m;
      continue;
    }
    const type = m.measurement_type;
    if (girths.includes(key) ? type === 'length' : type !== 'length') continue;
    // Use full girths for scoring even when both archives are flat measurements.
    const cm = m.value_cm ?? toCentimeters(m.value, m.unit);
    if (cm == null) continue;
    values[key] =
      type === 'garment_half_width'
        ? { value: round(cm * 2), unit: 'cm', measurement_type: 'garment_circumference' }
        : { value: cm, unit: 'cm', measurement_type: type };
  }
  return values;
}

function targetOffsets(dimensions, fitPreference, calibration, shrinkage) {
  if (!Object.hasOwn(ease, fitPreference)) fail(400, 'invalid_fit_preference', '松紧偏好无效');
  const offsets = {};
  for (const key of dimensions) {
    const adjustment = calibration[key] ?? 0;
    if (!Number.isFinite(adjustment)) fail(400, 'invalid_calibration', '校准值必须为有限数值');
    // A scalar wash allowance denotes lost garment length. Other axes require explicit amounts.
    const allowance =
      typeof shrinkage === 'number'
        ? ['length', 'inseam'].includes(key)
          ? shrinkage
          : 0
        : (shrinkage[key] ?? 0);
    offsets[key] = round((girths.includes(key) ? ease[fitPreference] : 0) + adjustment + allowance);
  }
  return offsets;
}

export function compareSizesAgainstReference({
  referenceGarment,
  sizeChart,
  category,
  fitPreference = 'regular',
  calibration = {},
}) {
  const ref = normalizeReferenceGarment(referenceGarment);
  const chart = chartOf(sizeChart, category ?? ref.category);
  if (chart.available === false) return [];
  const dimensions = coreDimensions(category ?? ref.category, Object.keys(ref.measurements));
  const baseline = comparable(ref.measurements, dimensions);
  const offsets = targetOffsets(
    dimensions,
    fitPreference,
    calibration.ease_adjustments_cm ?? calibration,
    ref.shrinkage_cm,
  );
  return chart.rows.map((row) => {
    const candidate = comparable(row.measurements, dimensions);
    const comparison = compareGarmentToSizeRow(baseline, candidate, dimensions);
    const known = comparison.deltas.filter((d) => d.delta_cm != null);
    let loss = 0,
      totalWeight = 0;
    for (const { key, delta_cm } of known) {
      // Girth determines ease. Length, shoulder and sleeve track the reference unless calibrated.
      const weight = girths.includes(key) ? 3 : key === 'shoulder' ? 2 : 1;
      loss += weight * Math.abs(delta_cm - offsets[key]);
      totalWeight += weight;
    }
    const main =
      known.find((d) => girths.includes(d.key)) ??
      known.find((d) => d.key === 'shoulder' || d.key === 'foot_length');
    return {
      size: row.size,
      ...comparison,
      matched_dimensions: known.length,
      target_offsets_cm: offsets,
      score: totalWeight ? Number((loss / totalWeight).toFixed(4)) : null,
      expected_fit_feel: fitFeel(main?.delta_cm),
    };
  });
}

// Product heuristics in cm, independent of the wearer's additional fit preference.
const minimumEase = {
  top: { chest: 6, shoulder: 1 },
  coat: { chest: 10, shoulder: 2 },
  bottom: { waist: 2, hip: 4 },
  skirt: { waist: 2, hip: 4 },
  dress: { chest: 6, waist: 4, hip: 6, shoulder: 1 },
  shoes: { foot_length: 1 },
};

function bodyTarget(body, category, shoeLengthBasis) {
  const allowances =
    minimumEase[category] ??
    (['pants', 'trousers'].includes(category) ? minimumEase.bottom : minimumEase.top);
  const measurements = {},
    ease_cm = {};
  for (const [key, allowance] of Object.entries(allowances)) {
    const amount = key === 'foot_length' && shoeLengthBasis === 'recommended_foot' ? 0 : allowance;
    const measurement = body.measurements[key];
    if (!measurement) continue;
    measurements[key] = {
      value: round(measurement.value + amount),
      unit: 'cm',
      source: 'body_plus_ease',
      measurement_type: girths.includes(key) ? 'garment_circumference' : 'length',
    };
    ease_cm[key] = amount;
  }
  return { category, measurements, ease_cm };
}

// Only fill previously missing targets using newly available measured evidence.
export function completeFeedbackTargets(profile, now = new Date().toISOString()) {
  const fit_feedback = (profile.fit_feedback ?? []).map(entry => {
    if (entry.status === 'revoked' || !entry.category || !entry.purchased_measurements_cm ||
      (entry.category === 'shoes' && entry.shoe_length_basis !== 'inner_length')) return entry;
    const dimensions = coreDimensions(entry.category);
    const measurements = {};
    const before = entry.base_target_cm ?? {};
    for (const key of dimensions) {
      const field = key === 'foot_length' ? 'footLengthCm' : key + 'Cm';
      const value = entry.purchased_measurements_cm[field];
      if (Number.isFinite(value) && value > 0) measurements[key] = value;
    }
    if (!Object.keys(measurements).some(key => before[key === 'foot_length' ? 'footLengthCm' : key + 'Cm'] == null)) return entry;
    const result = recommendSize({
      fitProfile: { ...profile, reference_garments: (profile.reference_garments ?? []).filter(reference => !isFeedbackReference(reference)), fit_feedback: [], fit_preference: entry.fit_preference ?? profile.fit_preference },
      category: entry.category,
      shoeLengthBasis: entry.shoe_length_basis ?? 'inner_length',
      sizeChart: { rows: [{ size: entry.size_label ?? 'actual', measurements }] },
    });
    const targets = { ...before };
    for (const [key, value] of Object.entries(result.base_target_cm ?? {})) {
      if (targets[key] == null && entry.purchased_measurements_cm[key] != null) targets[key] = value;
    }
    if (Object.keys(targets).length === Object.keys(before).length) return entry;
    return { ...entry, base_target_cm: targets, updated_at: now };
  });
  return { ...profile, fit_feedback };
}

export function recommendSize({
  fitProfile = {},
  sizeChart,
  product = {},
  category = product.category,
  referenceGarmentId,
  shoeLengthBasis = 'inner_length',
  fitPreference = fitProfile.fit_preference,
} = {}) {
  const profile = syncFeedbackReferences(validateFitProfile({ ...fitProfile, fit_preference: fitPreference }));
  const preference = profile.fit_preference === 'unspecified' ? 'regular' : profile.fit_preference;
  const chart = chartOf(sizeChart ?? product.size_chart, category);
  const result = {
    product_id: product.id ?? product.product_id ?? product.external_id ?? null,
    product_title: product.title ?? '',
    category: category ?? null,
    fit_preference: preference,
    profile_revision: profile.revision,
    recommended_size: null,
    confidence: 'insufficient_data',
    expected_fit_feel: null,
    comparisons: [],
    reference_garment: null,
    basis: null,
    wash_notes: product.wash_notes ?? '',
    shrinkage_cm: product.shrinkage_cm ?? null,
    missing_dimensions: chart.missing_dimensions ?? [],
    warnings: chart.warnings ?? [],
    chart_source: chart.source ?? null,
    disclaimer,
  };
  if (chart.available === false || !chart.rows.length) {
    return { ...result, missing_chart_fallback: fallbackPrompt, explanation: fallbackPrompt };
  }

  const comparableDimensions = [...new Set(chart.rows.flatMap((row) =>
    Object.entries(row.measurements).filter(([, value]) => value.measurement_type !== 'body_circumference').map(([key]) => key),
  ))];
  const primary = primaryDimensions(category, Object.keys(chart.measurement_type_by_key ?? {}));
  let ref = selectBestReferenceGarment(profile, {
    category,
    referenceGarmentId,
    preferredFit: preference,
    comparableDimensions,
    requiredAny: primary,
  });
  const keys = Object.keys(chart.measurement_type_by_key ?? {});
  const inferred =
    coreDimensions(category, keys)[0] === 'waist'
      ? 'bottom'
      : keys.includes('foot_length')
        ? 'shoes'
        : 'top';
  const body = bodyTarget(normalizeBodyArchive(profile.body_measurements), category ?? inferred, shoeLengthBasis);
  if (ref && isFeedbackReference(ref) && !referenceGarmentId &&
    primary.some(key => body.measurements[key] && comparableDimensions.includes(key))) ref = null;
  const baseline = ref ?? body;
  if (ref) {
    const { id, garment_id, name, category, brand, label_size } = ref;
    result.reference_garment = { id, garment_id, name, category, brand, label_size };
    result.basis = 'reference_garment';
    result.explanation = isFeedbackReference(ref)
      ? '与实穿刚刚好的参考衣「' + (name || label_size || '已拥有的衣物') + '」的确认尺寸逐项对比。'
      : '与参考衣物「' + (name || label_size || '已拥有的衣物') + '」的实测尺寸逐项对比。';
  } else {
    result.basis = 'body_plus_ease';
    result.ease_allowance_cm = baseline.ease_cm;
    result.explanation = baseline.category === 'shoes'
      ? shoeLengthBasis === 'recommended_foot' ? '与商家建议脚长直接匹配，鞋型仍需核对。' : '按较长一只脚的脚长加上 1 cm 留量估算，鞋宽与鞋型会影响实际合脚度。'
      : '缺少同类参考衣物，已根据人体测量值加上品类放松量估算成衣目标尺寸，再与商家尺码表比较。';
  }
  const target = normalizeReferenceGarment({
    ...baseline,
    wash_notes: product.wash_notes ?? baseline.wash_notes,
    shrinkage_cm:
      product.shrinkage_cm ?? (product.wash_notes == null ? baseline.shrinkage_cm : undefined),
  });
  result.wash_notes = target.wash_notes;
  result.shrinkage_cm = target.shrinkage_cm;
  const calibration = calibrationFromHistory(completeFeedbackTargets(profile).fit_feedback.filter(entry => entry.id !== referenceFeedbackId(ref)), {
    category: category ?? inferred, fitPreference: preference, shoeLengthBasis,
  });
  const dimensions = coreDimensions(category ?? baseline.category, Object.keys(baseline.measurements));
  const baseOffsets = targetOffsets(dimensions, preference, {}, target.shrinkage_cm);
  const fieldName = (key) => key === 'foot_length' ? 'footLengthCm' : key + 'Cm';
  result.feedback_adjustments_cm = Object.fromEntries(Object.entries(calibration)
    .filter(([, value]) => value !== 0).map(([key, value]) => [fieldName(key), value]));
  result.comparisons = compareSizesAgainstReference({
    referenceGarment: target,
    sizeChart: chart,
    category,
    fitPreference: preference,
    calibration,
  });
  result.base_target_cm = Object.fromEntries((result.comparisons[0]?.deltas ?? [])
    .filter((delta) => delta.reference_cm != null)
    .map(({ key, reference_cm }) => [fieldName(key), round(reference_cm + (baseOffsets[key] ?? 0))]));
  // Body baselines already include the minimum girth or shoe-length allowance.
  const primaryCount = row => row.deltas.filter(delta => primary.includes(delta.key) && delta.delta_cm != null).length;
  const candidates = result.comparisons.filter(row => row.score != null && primaryCount(row) > 0);
  const primaryLabels = { chest: '胸围', waist: '腰围', hip: '臀围', foot_length: '脚长与商家鞋内长或建议脚长' };
  if (!candidates.length) {
    return { ...result, missing_primary_dimensions: primary, explanation: '关键尺寸不足，请补充' + primary.map(key => primaryLabels[key] ?? key).join('、') + '后再选码。' };
  }
  const eligible = ref
    ? candidates
    : candidates.filter(
        (row) =>
          !row.deltas.some(
            (d) => (girths.includes(d.key) || d.key === 'foot_length') && d.delta_cm < 0,
          ),
      );
  if (candidates.length && !eligible.length) {
    return {
      ...result,
      explanation: baseline.category === 'shoes'
        ? '商家尺码表中的长度均低于脚长比对目标，请查看更大尺码。'
        : '根据人体测量值估算，所有可比尺码均低于该品类的最低放松量，建议确认更大尺码。',
    };
  }
  // Prefer complete evidence. Within equal coverage lower mean error wins, then merchant order.
  const best = eligible.sort(
    (a, b) => primaryCount(b) - primaryCount(a) || b.matched_dimensions - a.matched_dimensions || a.score - b.score,
  )[0];
  if (!best) {
    return {
      ...result,
      explanation: baseline.category === 'shoes'
        ? '请核对身体档案中的脚长与商家提供的鞋内长。'
        : '缺少可比较的成衣尺寸，请补充同类参考衣物实测值、身体尺寸或商家成衣尺码表。',
    };
  }
  result.missing_primary_dimensions = primary.filter(key => !best.deltas.some(delta => delta.key === key && delta.delta_cm != null));
  result.recommended_size = best.size;
  result.expected_fit_feel = !ref && baseline.category === 'shoes'
    ? shoeLengthBasis === 'recommended_foot' ? '达到商家建议脚长' : '鞋内长达到估算留量'
    : best.expected_fit_feel;
  result.confidence = result.missing_primary_dimensions.length || best.matched_dimensions === 1 ? 'low' : ref
    ? best.matched_dimensions >= 3
      ? 'high'
      : 'medium'
    : best.matched_dimensions >= 2
      ? 'medium'
      : 'low';
  return result;
}

export function sizeRecommendationDetails(recommendation) {
  const { comparisons, recommended_size, reference_garment, category } = recommendation;
  const index = comparisons.findIndex((row) => row.size === recommended_size);
  const labels = {
    chest: '胸围', waist: '腰围', hip: '臀围', shoulder: '肩宽', sleeve: '袖长',
    length: category === 'bottom' ? '裤长' : '衣长', foot_length: '鞋内长',
  };
  return {
    size_matrix: comparisons.map(({ size, deltas }) => ({
      size_label: size,
      ...Object.fromEntries(deltas
        .filter((delta) => Object.hasOwn(labels, delta.key))
        .map((delta) => [delta.key + '_cm', delta.candidate_cm])),
    })),
    reference_garment_name: reference_garment?.name ?? null,
    adjacent_sizes: index < 0 ? [] : [comparisons[index - 1], comparisons[index + 1]]
      .filter(Boolean).map((row) => row.size),
    deltas: (comparisons[index]?.deltas ?? []).map(({ label, ...delta }) => ({
      ...delta,
      label_zh: labels[delta.key] ?? delta.key,
      delta_text: label,
    })),
  };
}

export function toSizeCardBlock(recommendation) {
  const { product_id, reference_garment, confidence, profile_revision, recommended_size } =
    recommendation;
  const refId = reference_garment?.garment_id;
  return validateGenerativeBlock({
    kind: 'card',
    type: 'SizeCard',
    id: 'size:' + (product_id ?? refId ?? 'preview'),
    rev: profile_revision + 1,
    status: recommended_size ? 'ready' : 'partial',
    title: '个人尺码顾问',
    entity_ref: product_id ? { type: 'product', id: product_id } : null,
    evidence_refs: refId ? [{ type: 'garment', id: refId }] : [],
    data: {
      ...recommendation,
      ...sizeRecommendationDetails(recommendation),
      missing_fields: recommendation.missing_chart_fallback ? ['尺码表'] : recommendation.missing_dimensions,
      confidence_label: confidenceLabels[confidence],
      caveat: recommendation.explanation || recommendation.disclaimer,
      confidence_pill: { level: confidence, label: confidenceLabels[confidence] },
    },
    actions: [
      {
        id: 'submit_fit_feedback',
        label: '反馈合身度',
        payload: { product_id, size_label: recommended_size },
      },
      { id: 'add_to_fitting_room', label: '加入试衣间', payload: { product_id } },
      { id: 'open_product', label: '查看商品', payload: { product_id } },
    ],
  });
}
