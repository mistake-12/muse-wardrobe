import {
  ref,
  selectionOf,
  bindingOf,
  matches,
  requireFit,
  cleanMeasurements,
  readChart,
} from './charts.mjs';
export { parseOCR, parseVisionJSON, readChart } from './charts.mjs';

const keys = {
  coat: ['chest', 'length', 'shoulder', 'sleeve'],
  top: ['chest', 'length', 'shoulder', 'sleeve'],
  bottom: ['waist', 'hip', 'pantLength', 'inseam'],
};
const advice = {
  chart_not_found: '缺少商家尺码表，只有尺码标签无法判断。',
  chart_stale: '已换款或换表，请核对新款。',
  method_unknown:
    '测法待确认，请核对原图或向客服确认平铺半围、整圈或直线量点。',
  method_mismatch: '两侧测法不同，请提供同测法数据。',
  unit_unknown: '请核实厘米或英寸。',
  row_mismatch: '尺码行不匹配，请核对原表。',
  ocr_failed: '识别失败，请上传清晰尺码图。',
  source_unavailable: '暂时无法读取描述图，请补图。',
  insufficient: '缺少同品类参考衣或关键部位实测。',
};
const cm = (f) => f.value * (f.unit === 'inch' ? 2.54 : 1);
function compare(part, a, b) {
  const reason =
    !a || !b
      ? 'missing'
      : !a.unit || !b.unit
        ? 'unit_unknown'
        : [a.method, b.method].includes('unknown')
          ? 'method_unknown'
          : a.method !== b.method
            ? 'method_mismatch'
            : null;
  const deltaCm = reason ? null : Number((cm(b) - cm(a)).toFixed(2));
  return {
    part,
    reference: a ?? null,
    merchant: b ?? null,
    deltaCm,
    status: reason ?? 'comparable',
    label: reason ? '未知' : (deltaCm > 0 ? '+' : '') + deltaCm + ' cm',
  };
}
export function recommendSize(target, chart, reference) {
  const b = bindingOf(target),
    parts = keys[b.category];
  const card = {
    type: 'SizeCard',
    ...b,
    recommendedSize: null,
    rows: [],
    unknownParts: parts.slice(),
    limitations: [
      '视觉试穿预览不能证明真实合身',
      '厚内搭会减少活动余量，弹性、版型、洗后变化与量点误差会影响判断。',
    ],
  };
  const refuse = (status) => ({
    ...card,
    status,
    message: advice[status] ?? advice.ocr_failed,
    actions: ['view_source', 'upload_size_chart_photo', 'manual_entry'],
  });
  if (!chart) return refuse('chart_not_found');
  if (!matches(chart, b)) return refuse('chart_stale');
  if (!chart.rows?.length)
    return refuse(
      chart.status === 'ok'
        ? 'chart_not_found'
        : (chart.status ?? 'chart_not_found'),
    );
  const measurements =
    reference?.category === b.category
      ? cleanMeasurements(reference.measurements)
      : {};
  card.referenceId = reference?.id ?? null;
  card.rows = chart.rows.map((row) => {
    const fields = cleanMeasurements(row.measurements);
    const deltas = parts.map((p) => compare(p, measurements[p], fields[p]));
    return {
      sizeLabel: row.sizeLabel,
      deltas,
      unknownParts: deltas.filter((d) => d.deltaCm == null).map((d) => d.part),
    };
  });
  card.unknownParts = [...new Set(card.rows.flatMap((r) => r.unknownParts))];
  if (chart.status && chart.status !== 'ok') return refuse(chart.status);
  const blocked = card.rows
    .flatMap((r) => r.deltas)
    .find((d) => !['missing', 'comparable'].includes(d.status));
  if (blocked) return refuse(blocked.status);
  // Compare identical evidence across rows. Do not favor a row merely because it lacks measurements.
  const common = parts.filter((p) => !card.unknownParts.includes(p));
  if (!common.includes(parts[0]) || common.length < 2)
    return refuse('insufficient');
  const score = (row) =>
    row.deltas.reduce(
      (n, d) => n + (common.includes(d.part) ? Math.abs(d.deltaCm) : 0),
      0,
    );
  const sorted = card.rows.toSorted((a, b) => score(a) - score(b));
  if (sorted.length > 1 && score(sorted[0]) === score(sorted[1]))
    return refuse('insufficient');
  return {
    ...card,
    status: 'ok',
    recommendedSize: sorted[0].sizeLabel,
    basis: '同量法可比部位与参考衣的绝对差之和最小',
    comparedParts: common,
  };
}

function cleanReference(r) {
  requireFit(Object.hasOwn(keys, r.category));
  const {
    name,
    category,
    brand,
    styleCode,
    sizeLabel,
    measuredAt,
    fabricStretch,
    fitCut,
    postWashNotes,
    postWashDeltaCm,
    evidenceRef,
  } = r;
  return structuredClone({
    id: ref(r.id),
    name,
    category,
    brand,
    styleCode,
    sizeLabel,
    measuredAt,
    fabricStretch,
    fitCut,
    postWashNotes,
    postWashDeltaCm,
    evidenceRef,
    measurements: cleanMeasurements(r.measurements),
  });
}
export function createFitService({
  getDescriptionImages,
  selectImage,
  recognize,
} = {}) {
  const profiles = new Map(),
    selections = new Map(),
    merchantSizeCharts = new Map(),
    pending = new Map();
  function saveProfile(
    owner,
    {
      confirmed,
      revision,
      bodyMeasurements,
      referenceGarments = [],
      feedback = [],
    },
  ) {
    requireFit(confirmed === true, 'CONSENT_REQUIRED', 403);
    requireFit(
      (profiles.get(ref(owner))?.revision ?? 0) === revision,
      'REVISION_CONFLICT',
      409,
    );
    requireFit(
      !bodyMeasurements || bodyMeasurements.consentGranted === true,
      'CONSENT_REQUIRED',
      403,
    );
    const profile = {
      revision: revision + 1,
      bodyMeasurements: structuredClone(bodyMeasurements ?? null),
      referenceGarments: referenceGarments.map(cleanReference),
      feedback: feedback.map((f) => {
        const {
          itemId,
          skuId,
          measurementConditions,
          part,
          feeling,
          postWash,
          recordedAt,
          sizeLabel,
        } = f;
        requireFit(
          typeof measurementConditions === 'string' &&
            measurementConditions.trim() &&
            typeof part === 'string' &&
            typeof feeling === 'string',
        );
        return {
          itemId: ref(itemId),
          skuId: ref(skuId),
          measurementConditions,
          part,
          feeling,
          postWash: postWash === true,
          recordedAt: typeof recordedAt === 'string' ? recordedAt : undefined,
          sizeLabel: typeof sizeLabel === 'string' ? sizeLabel : undefined,
        };
      }),
    };
    profiles.set(owner, profile);
    return { revision: profile.revision };
  }
  function privateProfile(owner, authorized) {
    requireFit(authorized === true, 'CONSENT_REQUIRED', 403);
    return structuredClone(profiles.get(ref(owner)));
  }
  function authorizedFeedback(owner, target, authorized) {
    const profile = privateProfile(owner, authorized);
    return (profile?.feedback ?? []).filter(
      (f) =>
        f.itemId === target.itemId &&
        f.skuId === target.skuId &&
        f.measurementConditions === target.measurementConditions &&
        f.measurementConditions,
    );
  }
  function select(owner, target) {
    const b = selectionOf(target);
    const chartRev = target.chartRev ?? target.chartRevision;
    const previous = selections.get(ref(owner));
    if (
      !matches(previous, b) ||
      previous.chartRev !== chartRev ||
      previous.sourceRef !== target.sourceRef
    ) {
      merchantSizeCharts.delete(owner);
      pending.delete(owner);
      selections.set(owner, { ...b, chartRev, sourceRef: target.sourceRef });
    }
    return { ...selections.get(owner) };
  }
  function active(owner, b) {
    const current = selections.get(ref(owner));
    return (
      !!current &&
      matches(current, selectionOf(b)) &&
      (current.chartRev == null || current.chartRev === b.chartRev) &&
      (current.sourceRef == null || current.sourceRef === b.sourceRef)
    );
  }
  function upload(owner, target, evidence) {
    const b = bindingOf(target);
    requireFit(active(owner, b), 'chart_stale', 409);
    pending.delete(owner);
    const chart = readChart(b, evidence);
    merchantSizeCharts.set(owner, chart);
    return structuredClone(chart);
  }
  async function getChart(owner, target, authorized) {
    const b = bindingOf(target);
    if (!active(owner, b)) return { ...b, status: 'chart_stale' };
    const cached = merchantSizeCharts.get(owner);
    if (matches(cached, b) && cached.status === 'ok')
      return structuredClone(cached);
    requireFit(authorized === true, 'CONSENT_REQUIRED', 403);
    const before = pending.get(owner);
    if (before && matches(before.binding, b))
      return structuredClone(await before.promise);
    const batch = { binding: b };
    pending.set(owner, batch);
    batch.promise = (async () => {
      let chart;
      try {
        const result = await getDescriptionImages(b.itemId);
        const images = Array.isArray(result)
          ? result
          : (result?.data?.detail_imgs ?? result?.images);
        if (!Array.isArray(images)) throw new Error();
        const image = images.length ? await selectImage(images, b) : null;
        if (pending.get(owner) !== batch)
          return { ...b, status: 'chart_stale' };
        if (!image) chart = readChart(b, null);
        else {
          requireFit(images.includes(image), 'ocr_failed');
          const evidence = await recognize(image, b);
          chart = evidence
            ? readChart(b, evidence)
            : { ...b, status: 'ocr_failed' };
        }
      } catch {
        chart = { ...b, status: 'source_unavailable' };
      }
      if (pending.get(owner) !== batch) return { ...b, status: 'chart_stale' };
      merchantSizeCharts.set(owner, chart);
      pending.delete(owner);
      return chart;
    })();
    return structuredClone(await batch.promise);
  }
  function recommend(owner, target, referenceId, authorized) {
    const b = bindingOf(target);
    if (!active(owner, b))
      return recommendSize(b, { ...b, status: 'chart_stale' });
    const r = referenceId
      ? privateProfile(owner, authorized)?.referenceGarments.find(
          (g) => g.id === referenceId,
        )
      : undefined;
    return recommendSize(b, merchantSizeCharts.get(owner), r);
  }
  return {
    saveProfile,
    // Only persisted, previously validated profiles from K's owner-scoped repository.
    restoreProfile(owner, profile) {
      if (profile) profiles.set(ref(owner), structuredClone(profile));
      else profiles.delete(ref(owner));
    },
    privateProfile,
    authorizedFeedback,
    select,
    getChart,
    upload,
    recommend,
  };
}
