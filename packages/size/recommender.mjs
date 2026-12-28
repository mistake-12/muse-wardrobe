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

// Only evidence shared by all candidates can distinguish their relative fit fairly.
function sharedKeys(keySets) {
  if (!keySets.length) return [];
  return keySets[0].filter(key => keySets.every(keys => keys.includes(key)));
}

export function compareSizesAgainstReference({
  referenceGarment,
  sizeChart,
  category,
  fitPreference = 'regular',
  calibration = {},
  styleAdjustments = {},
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
  for (const key of dimensions) offsets[key] = round(offsets[key] + (styleAdjustments[key] ?? 0));
  const comparisons = chart.rows.map((row) => {
    const candidate = comparable(row.measurements, dimensions);
    const comparison = compareGarmentToSizeRow(baseline, candidate, dimensions);
    const known = comparison.deltas.filter((d) => d.delta_cm != null);
    const main =
      known.find((d) => girths.includes(d.key)) ??
      known.find((d) => d.key === 'shoulder' || d.key === 'foot_length');
    return {
      size: row.size,
      ...comparison,
      matched_dimensions: known.length,
      target_offsets_cm: offsets,
      score: null,
      expected_fit_feel: fitFeel(main ? main.delta_cm - (styleAdjustments[main.key] ?? 0) : null),
    };
  });
  const common = sharedKeys(comparisons.filter(row => row.matched_dimensions)
    .map(row => row.deltas.filter(delta => delta.delta_cm != null).map(delta => delta.key)));
  for (const row of comparisons) {
    if (!row.matched_dimensions || !common.length) continue;
    const loss = row.deltas.filter(delta => common.includes(delta.key)).reduce((sum, { key, delta_cm }) =>
      sum + Math.abs(delta_cm - offsets[key]) / (girths.includes(key) ? 5 : key === 'foot_length' ? 0.5 : 4), 0);
    row.score = Number(loss.toFixed(4));
  }
  return comparisons;
}

// Different garment styles commonly have different ease and length.
function fitFamily(item = {}) {
  const category = item.category;
  if (['shoes', 'bag', 'skirt', 'dress'].includes(category)) return null;
  const material = [item.material, item.attributes?.material, item.attributes?.fabric].filter(Boolean).join(' ');
  const classify = text => {
    if (['bottom', 'pants', 'trousers'].includes(category)) {
      if (/短裤|shorts/i.test(text)) return 'shorts';
      if (/长裤|牛仔裤|西裤|pants|trousers|jeans/i.test(text)) return 'trousers';
      return null;
    }
    if (/羽绒|棉服|puffer/i.test(text)) return 'puffer';
    if (/卫衣|hoodie|sweatshirt/i.test(text)) return 'sweatshirt';
    if (/西装|西服|blazer/i.test(text)) return 'blazer';
    if (/大衣|风衣|trench|overcoat/i.test(text)) return 'long-coat';
    const tee = /T恤|t[- ]?shirt|\btee\b/i.test(text);
    const shirt = /衬衫|衬衣|\bshirt\b/i.test(text);
    // A shirt-shaped T-shirt is generally a tee; explicit woven fabric
    // can distinguish a mixed merchant label. Sleeve length is not a style.
    if (tee && shirt && /梭织|woven/i.test(material)) return 'shirt';
    if (tee) return 'tee';
    if (shirt) return 'shirt';
    if (/毛衣|针织衫|sweater|knitwear/i.test(text)) return 'knit';
    if (/短裤|shorts/i.test(text)) return 'shorts';
    if (/长裤|牛仔裤|西裤|pants|trousers|jeans/i.test(text)) return 'trousers';
    return null;
  };
  return classify([item.garment_kind, item.attributes?.garment_kind].filter(Boolean).join(' '))
    ?? classify([item.title, item.name].filter(Boolean).join(' '));
}

// Product heuristics in cm, independent of the wearer's additional fit preference.
const minimumEase = {
  top: { chest: 6, waist: 6, hip: 6, shoulder: 1 },
  coat: { chest: 10, waist: 10, hip: 10, shoulder: 2 },
  bottom: { waist: 2, hip: 4 },
  skirt: { waist: 2, hip: 4 },
  dress: { chest: 6, waist: 4, hip: 6, shoulder: 1 },
  shoes: { foot_length: 1 },
};

function productFitRules(category, product = {}) {
  const text = [product.garment_kind, product.title, product.name, product.fit, product.attributes?.fit, product.attributes?.cut].filter(Boolean).join(' ');
  const base = minimumEase[category] ?? (['pants', 'trousers'].includes(category) ? minimumEase.bottom : minimumEase.top);
  // Provisional category/cut allowances, in cm. Explicit merchant fit wording takes priority.
  const cut = /oversized|大廓形|超宽松/i.test(text) ? 6
    : /relaxed|loose|宽松|松弛/i.test(text) ? 2
    : /slim|skinny|修身|紧身/i.test(text) ? -2 : 0;
  const family = fitFamily({ ...product, category });
  const kind = family === 'sweatshirt' && category === 'top' ? 3
    : family === 'puffer' && category === 'coat' ? 4 : 0;
  const allowances = Object.fromEntries(Object.entries(base).map(([key, value]) =>
    [key, girths.includes(key) ? Math.max(0, value + cut + kind) : value]));
  let lengthRatio;
  if (['top','coat'].includes(category)) {
    lengthRatio = /短款|crop/i.test(text) ? 0.32 : /长款|大衣|风衣|longline/i.test(text) ? 0.50 : 0.402;
  } else if (['bottom','pants','trousers'].includes(category) && !/裙|skirt/i.test(text)) {
    lengthRatio = /短裤|shorts/i.test(text) ? 0.27 : /七分|九分|cropped/i.test(text) ? 0.53 : 0.58;
  }
  return { allowances, lengthRatio };
}

// Typical full-girth allowances for comparing garments of different styles.
const referenceEase = { shirt: 6, sweatshirt: 20, tee: 4, knit: 10, blazer: 10, puffer: 18, 'long-coat': 14, shorts: 4, trousers: 6 };
function referenceStyleAdjustments(ref, product, category) {
  const from = fitFamily(ref);
  const to = fitFamily(product);
  if (!from || !to || from === to) return {};
  const source = productFitRules(category, ref);
  const target = productFitRules(category, product);
  const values = comparable(ref.measurements, coreDimensions(category, Object.keys(ref.measurements)));
  const familyBonus = family => family === 'sweatshirt' && category === 'top' ? 3 : family === 'puffer' && category === 'coat' ? 4 : 0;
  const adjustments = {};
  for (const key of girths) {
    if (values[key] == null || source.allowances[key] == null || target.allowances[key] == null) continue;
    const change = referenceEase[to] - referenceEase[from] + target.allowances[key] - source.allowances[key] - familyBonus(to) + familyBonus(from);
    adjustments[key] = Math.max(-16, Math.min(16, change));
  }
  if (values.length != null && source.lengthRatio && target.lengthRatio && source.lengthRatio !== target.lengthRatio) {
    adjustments.length = round(numberOf(values.length) * (target.lengthRatio / source.lengthRatio - 1));
  }
  return adjustments;
}

function bodyTarget(body, category, shoeLengthBasis, product = {}) {
  const { allowances } = productFitRules(category, product);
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

// Fixed per-signal weights. Missing observations contribute nothing; no other
// signal receives the unused weight. Height/weight use merchant ranges first.
// When absent, rough garment-size proxies are estimates, never saved as body facts.
const bodySignalWeight = { height: 4, weight: 4, chest: 2, waist: 2, hip: 2, shoulder: 1 };
const weightProxyBase = { chest: 96, waist: 82, hip: 100 };
function rangeDistance(range, value) {
  if (!Array.isArray(range) || range.length !== 2 || !range.every(Number.isFinite) ||
    range[0] <= 0 || range[1] < range[0]) return null;
  return Math.max(range[0] - value, value - range[1], 0) / Math.max(range[1] - range[0], 1);
}
function numberOf(value) {
  return typeof value === 'number' ? value : value?.value;
}

function bodyCandidateScores(chart, input, archive, body, ref, category, product, preference, calibration) {
  if (category === 'shoes' || category === 'bag') return [];
  const { allowances, lengthRatio } = productFitRules(category, product);
  const guidance = new Map((Array.isArray(input?.rows) ? input.rows : Array.isArray(input) ? input : [])
    .filter(row => row.suggestedBody).map(row => [String(row.size ?? row.sizeLabel), row.suggestedBody]));
  const hasGuide = key => [...guidance.values()].some(item => rangeDistance(item[key], 1) != null);
  const dimensions = [...new Set(chart.rows.flatMap(row => Object.keys(row.measurements)))];
  const proxyKey = ['bottom','pants','trousers','skirt'].includes(category)
    ? (dimensions.includes('waist') ? 'waist' : 'hip') : 'chest';
  const referenceValues = ref ? comparable(ref.measurements, dimensions) : {};
  const actualDimensions = Object.keys(body.measurements);
  const shrinkage = normalizeReferenceGarment({ measurements: {}, wash_notes: product.wash_notes,
    shrinkage_cm: product.shrinkage_cm }).shrinkage_cm;
  const actualOffsets = targetOffsets(actualDimensions, preference, calibration, shrinkage);
  const uncalibratedOffsets = targetOffsets([...new Set([...actualDimensions, 'length', proxyKey])], preference, {}, shrinkage);
  const proxyOffsets = targetOffsets(['length', proxyKey], preference, calibration, shrinkage);
  const scores = chart.rows.map(row => {
    const candidate = comparable(row.measurements, dimensions);
    const signals = {}, baseTargets = {};
    let estimated = false, guided = false, actual = 0, tooSmall = false;
    for (const key of actualDimensions) {
      const value = numberOf(candidate[key]);
      if (value == null || !(key in bodySignalWeight)) continue;
      const base = body.measurements[key].value;
      if (girths.includes(key) && value < base) tooSmall = true;
      baseTargets[key + 'Cm'] = round(base + (uncalibratedOffsets[key] ?? 0));
      signals[key] = Math.abs(value - base - (actualOffsets[key] ?? 0)) / (girths.includes(key) ? 5 : 3);
      actual++;
    }
    for (const [key, field, value] of [['height','heightCm',archive.height_cm],['weight','weightKg',archive.weight_kg]]) {
      if (!value) continue;
      if (hasGuide(field)) {
        const distance = rangeDistance(guidance.get(row.size)?.[field], value);
        if (distance != null) { signals[key] = distance; guided = true; }
        continue;
      }
      if (key === 'height' && lengthRatio && numberOf(candidate.length) != null) {
        const estimate = value * lengthRatio;
        baseTargets.lengthCm = round(estimate + uncalibratedOffsets.length);
        signals.height = Math.abs(numberOf(candidate.length) - estimate - proxyOffsets.length) / 4;
        estimated = true;
      }
      // A measured primary circumference supersedes the weight-derived proxy.
      if (key === 'weight' && !body.measurements[proxyKey] && numberOf(candidate[proxyKey]) != null) {
        const estimate = weightProxyBase[proxyKey] * Math.sqrt(value / 75) + (allowances[proxyKey] ?? 0);
        baseTargets[proxyKey + 'Cm'] = round(estimate + uncalibratedOffsets[proxyKey]);
        signals.weight = Math.abs(numberOf(candidate[proxyKey]) - estimate - proxyOffsets[proxyKey]) / 8;
        estimated = true;
      }
    }
    // A different garment type earns only bounded, secondary evidence.
    const auxiliarySignals = Object.fromEntries(Object.entries(referenceValues)
      .filter(([key]) => numberOf(candidate[key]) != null)
      .map(([key, value]) => [key, 0.1 * Math.min(Math.abs(numberOf(candidate[key]) - numberOf(value)) / 6, 1)]));
    return { size: row.size, signals, auxiliarySignals, estimated, guided, actual, tooSmall, baseTargets };
  }).filter(row => Object.keys(row.signals).length > 0);
  const safe = scores.filter(row => !row.tooSmall);
  const rankingRows = safe.length ? safe : scores;
  const common = sharedKeys(rankingRows.map(row => Object.keys(row.signals)));
  const commonAuxiliary = sharedKeys(rankingRows.map(row => Object.keys(row.auxiliarySignals)));
  for (const row of scores) {
    row.score = common.length && common.every(key => key in row.signals)
      ? common.reduce((sum, key) => sum + bodySignalWeight[key] * row.signals[key], 0) : null;
    row.auxiliary = commonAuxiliary.reduce((sum, key) => sum + (row.auxiliarySignals[key] ?? 0), 0);
  }
  return scores.sort((a,b) => (a.score ?? Infinity) - (b.score ?? Infinity) || a.auxiliary - b.auxiliary);
}

// Only fill previously missing targets using newly available measured evidence.
export function completeFeedbackTargets(profile, now = new Date().toISOString()) {
  const archive = normalizeBodyArchive(profile.body_measurements);
  const fit_feedback = (profile.fit_feedback ?? []).map(entry => {
    if (entry.status === 'revoked' || !entry.category || !entry.purchased_measurements_cm ||
      (entry.category === 'shoes' && entry.shoe_length_basis !== 'inner_length')) return entry;
    const dimensions = coreDimensions(entry.category, Object.keys(entry.purchased_measurements_cm).map(key => key === 'footLengthCm' ? 'foot_length' : key.replace(/Cm$/, '')));
    const measurements = {};
    const before = entry.base_target_cm ?? {};
    for (const key of dimensions) {
      const field = key === 'foot_length' ? 'footLengthCm' : key + 'Cm';
      const value = entry.purchased_measurements_cm[field];
      if (Number.isFinite(value) && value > 0) measurements[key] = value;
    }
    if (!Object.keys(measurements).some(key => before[key === 'foot_length' ? 'footLengthCm' : key + 'Cm'] == null)) return entry;
    const targets = { ...before };
    const measuredBody = bodyTarget(archive, entry.category, entry.shoe_length_basis ?? 'inner_length',
      { title: entry.item_name });
    const preference = entry.fit_preference === 'unspecified' || !entry.fit_preference
      ? (profile.fit_preference === 'unspecified' || !profile.fit_preference ? 'regular' : profile.fit_preference)
      : entry.fit_preference;
    const offsets = targetOffsets(dimensions, preference, {}, 0);
    const hasMeasuredEvidence = Object.keys(measurements).some(key => measuredBody.measurements[key]);
    if (hasMeasuredEvidence || archive.height_cm || archive.weight_kg) {
      for (const key of dimensions) {
        const field = key === 'foot_length' ? 'footLengthCm' : key + 'Cm';
        if (targets[field] == null && measurements[key] != null && measuredBody.measurements[key]) {
          targets[field] = round(measuredBody.measurements[key].value + offsets[key]);
        }
      }
    } else {
      // With no personal sizing evidence, an independently recorded reference is a fallback.
      const result = recommendSize({
        fitProfile: { ...profile, reference_garments: (profile.reference_garments ?? []).filter(reference => !isFeedbackReference(reference)), fit_feedback: [], fit_preference: entry.fit_preference ?? profile.fit_preference },
        category: entry.category,
        shoeLengthBasis: entry.shoe_length_basis ?? 'inner_length',
        sizeChart: { rows: [{ size: entry.size_label ?? 'actual', measurements }] },
      });
      for (const [key, value] of Object.entries(result.base_target_cm ?? {})) {
        if (targets[key] == null && entry.purchased_measurements_cm[key] != null) targets[key] = value;
      }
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
  const chartInput = sizeChart ?? product.size_chart;
  const chart = { ...chartOf(chartInput, category) };
  const guidanceRows = (Array.isArray(chartInput?.rows) ? chartInput.rows : []).filter(row => row.suggestedBody && (row.size || row.sizeLabel));
  for (const row of guidanceRows) {
    const size = String(row.size ?? row.sizeLabel);
    if (!(chart.rows ?? []).some(item => item.size === size)) {
      chart.rows ??= [];
      chart.rows = [...chart.rows, { size, measurements: {} }];
    }
  }
  if (guidanceRows.length && chart.rows?.length) chart.available = true;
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
  const referenceOptions = { category, referenceGarmentId, preferredFit: preference, comparableDimensions };
  const productFamily = fitFamily(product);
  const sameFamily = productFamily && profile.reference_garments.filter(garment => fitFamily(garment) === productFamily);
  let ref = referenceGarmentId
    ? selectBestReferenceGarment(profile, referenceOptions)
    : (sameFamily?.length && selectBestReferenceGarment({ ...profile, reference_garments: sameFamily }, referenceOptions))
      || selectBestReferenceGarment(profile, referenceOptions);
  const keys = Object.keys(chart.measurement_type_by_key ?? {});
  const inferred =
    coreDimensions(category, keys)[0] === 'waist'
      ? 'bottom'
      : keys.includes('foot_length')
        ? 'shoes'
        : 'top';
  const archive = normalizeBodyArchive(profile.body_measurements);
  const body = bodyTarget(archive, category ?? inferred, shoeLengthBasis, product);
  const auxiliaryRef = ref;
  if (ref && !referenceGarmentId &&
    Object.keys(body.measurements).some(key => body.measurements[key] && comparableDimensions.includes(key) && (girths.includes(key) || key === 'foot_length'))) ref = null;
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
      : '根据人体测量值及品类放松量估算成衣目标尺寸，再与商家尺码表比较。';
  }
  const target = normalizeReferenceGarment({
    ...baseline,
    wash_notes: product.wash_notes ?? baseline.wash_notes,
    shrinkage_cm:
      product.shrinkage_cm ?? (product.wash_notes == null ? baseline.shrinkage_cm : undefined),
  });
  result.wash_notes = target.wash_notes;
  result.shrinkage_cm = target.shrinkage_cm;
  // Only exclude the source feedback when its own garment sets the baseline.
  // An auxiliary auto-reference must not suppress otherwise valid feedback.
  const bodyScoreArgs = [chart, chartInput, archive, body, auxiliaryRef, category ?? inferred, product, preference];
  let bodyScores = referenceGarmentId ? [] : bodyCandidateScores(...bodyScoreArgs, {});
  const calibration = calibrationFromHistory(completeFeedbackTargets(profile).fit_feedback.filter(entry =>
    bodyScores.length || entry.id !== referenceFeedbackId(ref)), {
    category: category ?? inferred, fitPreference: preference, shoeLengthBasis,
  });
  if (bodyScores.length && Object.values(calibration).some(value => value !== 0)) bodyScores = bodyCandidateScores(...bodyScoreArgs, calibration);
  const dimensions = coreDimensions(category ?? baseline.category, Object.keys(baseline.measurements));
  const referenceFamily = ref ? fitFamily(ref) : null;
  const crossStyle = Boolean(ref && productFamily && referenceFamily && productFamily !== referenceFamily);
  const styleAdjustments = ref && !bodyScores.length ? referenceStyleAdjustments(ref, product, category ?? inferred) : {};
  const referencePreference = ref && !bodyScores.length && productFamily && referenceFamily && profile.fit_preference === 'unspecified' ? 'fitted' : preference;
  const baseOffsets = targetOffsets(dimensions, referencePreference, {}, target.shrinkage_cm);
  for (const key of dimensions) baseOffsets[key] = round(baseOffsets[key] + (styleAdjustments[key] ?? 0));
  const fieldName = (key) => key === 'foot_length' ? 'footLengthCm' : key + 'Cm';
  result.feedback_adjustments_cm = Object.fromEntries(Object.entries(calibration)
    .filter(([, value]) => value !== 0).map(([key, value]) => [fieldName(key), value]));
  result.comparisons = compareSizesAgainstReference({
    referenceGarment: target,
    sizeChart: chart,
    category,
    fitPreference: referencePreference,
    calibration,
    styleAdjustments,
  });
  result.base_target_cm = Object.fromEntries((result.comparisons[0]?.deltas ?? [])
    .filter((delta) => delta.reference_cm != null)
    .map(({ key, reference_cm }) => [fieldName(key), round(reference_cm + (baseOffsets[key] ?? 0))]));
  // Body baselines already include the minimum girth or shoe-length allowance.
  const primaryCount = row => row.deltas.filter(delta => primary.includes(delta.key) && delta.delta_cm != null).length;
  if (bodyScores.length) {
    const eligibleBody = bodyScores.filter(row => !row.tooSmall && row.score != null);
    if (eligibleBody.length) {
      const chosen = eligibleBody[0];
      const comparison = result.comparisons.find(row => row.size === chosen.size);
      for (const row of result.comparisons) {
        const evidence = bodyScores.find(item => item.size === row.size);
        if (evidence) row.score = evidence.score == null ? null : Number(evidence.score.toFixed(4));
      }
      result.recommended_size = chosen.size;
      // Store the uncalibrated targets actually used to rank this size. Reference
      // dimensions are display evidence, never the baseline of body-led feedback.
      result.base_target_cm = chosen.baseTargets;
      result.basis = 'body_plus_ease';
      result.ease_allowance_cm = body.ease_cm;
      result.missing_primary_dimensions = primary.filter(key => !comparison?.deltas.some(delta => delta.key === key && delta.delta_cm != null));
      result.confidence = chosen.estimated || chosen.guided || chosen.actual < 2 ? 'low' : 'medium';
      result.expected_fit_feel = chosen.estimated ? '身高体重初步估算' : chosen.guided ? '商家建议区间匹配' : comparison?.expected_fit_feel;
      result.explanation = chosen.guided
        ? '主要根据商家身高体重区间匹配，结合已知人体尺寸及版型放松量，参考衣仅作辅助。'
        : chosen.estimated
          ? '缺少商家身高体重区间，按身高对应长度及体重对应成衣尺寸的经验估算，结合已知人体尺寸及版型放松量，建议核对上身效果。'
          : '主要根据人体测量值及品类、版型放松量估算成衣目标，参考衣仅作辅助。';
      return result;
    }
    result.base_target_cm = {};
    result.explanation = bodyScores.some(row => !row.tooSmall)
      ? '候选尺码缺少共同可比的身体尺寸，请核对商家尺码表。'
      : '根据人体测量值估算，所有可比尺码均低于该品类的最低放松量，建议确认更大尺码。';
    return result;
  }
  const candidates = result.comparisons.filter(row => row.score != null && (ref || primaryCount(row) > 0));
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
  // Every scored candidate uses the same dimensions. Coverage must not decide the winner.
  const best = eligible.sort((a, b) => a.score - b.score)[0];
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
  if (ref) {
    result.base_target_cm = Object.fromEntries(best.deltas.filter(delta => delta.delta_cm != null)
      .map(({ key, reference_cm }) => [fieldName(key), round(reference_cm + baseOffsets[key])]));
    if (crossStyle) {
      const labels = { chest: '胸围', waist: '腰围', hip: '臀围', length: '长度' };
      const adjustments = best.deltas.filter(({ key, delta_cm }) => delta_cm != null && styleAdjustments[key])
        .map(({ key, reference_cm }) => labels[key] + ' ' + reference_cm + '→' + round(reference_cm + styleAdjustments[key]) + ' cm');
      result.explanation = '参考衣与商品款式不同，已按版型经验调整目标尺寸' + (adjustments.length ? '（' + adjustments.join('、') + '）' : '') + '。结合其他可比尺寸估算，建议核对实际穿着效果。';
    }
  }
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
  if (ref && (crossStyle || !referenceGarmentId)) result.confidence = 'low';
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
