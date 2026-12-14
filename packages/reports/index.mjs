import { local, plusDays } from '../schedules/time.mjs';

const types = [
  'saved',
  'generated',
  'adopted',
  'purchased',
  'owned',
  'wear_feedback',
];
const variables = [
  'value_contrast',
  'hemline_proportion',
  'texture_contrast',
  'collar_shoulder_line',
  'footwear_formality',
  'accent_focal_point',
];
function unique(owner, events) {
  const records = new Map();
  for (const e of events) {
    if (!owner || e.owner !== owner || !e.id || !types.includes(e.type))
      continue;
    const key = e.type + '/' + e.id,
      old = records.get(key);
    if (
      !old ||
      e.deletedAt ||
      e.revokedAt ||
      (!old.deletedAt &&
        !old.revokedAt &&
        (e.revision ?? 0) > (old.revision ?? 0))
    )
      records.set(key, e);
  }
  return [...records.values()]
    .filter((e) => !e.deletedAt && !e.revokedAt)
    .sort((a, b) => a.id.localeCompare(b.id));
}
function ranked(values) {
  const counts = new Map();
  for (const value of values.filter(Boolean))
    counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
    .map(([value, count]) => ({ value, count }));
}
export function styleReport({
  owner,
  events,
  garments,
  periodStart,
  periodEnd,
  timezone,
  previous,
  needs = [],
  nextSeason,
  profileRev,
}) {
  if (
    !owner ||
    !timezone ||
    periodStart > periodEnd ||
    [periodStart, periodEnd].some((d) => plusDays(d, 0) !== d)
  )
    throw Error('invalid_period');
  const day = (e) => e.wornDate ?? local(e.at, timezone).date;
  const all = unique(owner, events);
  const sample = all.filter(
    (e) => day(e) >= periodStart && day(e) <= periodEnd,
  );
  const pool = new Map(
    garments
      .filter(
        (g) =>
          g.owner === owner && !g.deletedAt && g.availability === 'available',
      )
      .map((g) => [g.id, g]),
  );
  const byType = (t) => sample.filter((e) => e.type === t);
  const confirmed = byType('wear_feedback').filter(
    (e) => e.actually_worn === true,
  );
  const ids = (e) => [...new Set(e.garmentIds ?? [])];
  const worn = ranked(confirmed.flatMap(ids).filter((id) => pool.has(id)));
  const used = new Set(worn.map((w) => w.value));
  const missing = [...pool.keys()].filter((id) => !used.has(id));
  const negative = new Set(
    byType('wear_feedback')
      .filter((e) => e.actually_worn === false)
      .flatMap(ids),
  );
  const unrecorded = missing.filter((id) => !negative.has(id));
  const idle = missing.filter((id) => negative.has(id));
  const purchased = new Set(byType('purchased').flatMap(ids));
  const prior = new Set(
    all
      .filter(
        (e) =>
          e.type === 'wear_feedback' &&
          e.actually_worn === true &&
          day(e) < periodStart,
      )
      .flatMap(ids),
  );
  const reuse = [...used].filter(
    (id) =>
      !pool.get(id).seasons?.length ||
      pool.get(id).seasons.includes(nextSeason),
  );
  const gaps = [...new Set(needs)].filter(
    (category) =>
      ![...pool.values()].some(
        (g) =>
          g.category === category &&
          (!g.seasons?.length || g.seasons.includes(nextSeason)),
      ),
  );
  const savedOnly = new Set(byType('saved').map((e) => e.itemId ?? e.id));
  for (const e of sample)
    if (['purchased', 'owned', 'wear_feedback'].includes(e.type) && e.itemId)
      savedOnly.delete(e.itemId);
  const metrics = {
    savedOnlyCount: savedOnly.size,
    events: Object.fromEntries(types.map((t) => [t, byType(t).length])),
    verifiedWearEventCount: confirmed.length,
    availableGarmentCount: pool.size,
    verifiedWornGarmentCount: used.size,
    coverage: pool.size ? used.size / pool.size : null,
    feedbackCoverage: pool.size
      ? (pool.size - unrecorded.length) / pool.size
      : null,
    highFrequency: worn.filter((w) => w.count >= 2),
    idle,
    unrecorded,
    purchasedWithoutWear: [...purchased].filter((id) => !used.has(id)),
    firstRecorded: [...used].filter((id) => !prior.has(id)),
    reuse,
    gaps,
  };
  const sameLastYear = (d, old) =>
    old?.slice(4) === d.slice(4) &&
    Number(d.slice(0, 4)) - Number(old.slice(0, 4)) === 1;
  const comparable =
    previous?.owner === owner &&
    previous.timezone === timezone &&
    previous.schema === 'wear-v1' &&
    sameLastYear(periodStart, previous.periodStart) &&
    sameLastYear(periodEnd, previous.periodEnd) &&
    pool.size > 0 &&
    previous.metrics.availableGarmentCount > 0 &&
    previous.metrics.verifiedWearEventCount > 0 &&
    confirmed.length > 0;
  const garmentValues = (key) =>
    ranked(
      confirmed.flatMap((e) => [
        ...new Set(ids(e).map((id) => pool.get(id)?.[key])),
      ]),
    );
  return {
    kind: 'ReportCard',
    owner,
    profileRev,
    schema: 'wear-v1',
    periodStart,
    periodEnd,
    timezone,
    metrics,
    profile: {
      colors: garmentValues('color'),
      fits: garmentValues('fit'),
      scenes: ranked(confirmed.map((e) => e.scene)),
      formulas: ranked(confirmed.map((e) => e.formula)),
    },
    evidenceRefs: sample.map((e) => e.type + '/' + e.id),
    sampleSize: sample.length,
    comparison: comparable
      ? {
          status: 'comparable',
          wearChange:
            confirmed.length / previous.metrics.verifiedWearEventCount - 1,
        }
      : { status: 'insufficient_baseline' },
    limitations:
      '未记录不能推断为没穿过。新尝试指可核实历史中的首次记录。复用和缺口仅为建议。',
  };
}

export function convertReport(report, action) {
  const { reuse, gaps } = report.metrics;
  if (action === 'checklist') return { reuse, gaps };
  if (action === 'sourcing')
    return gaps.map((category) => ({
      kind: 'sourcing',
      category,
      anchorGarmentIds: reuse,
      status: 'draft',
    }));
  if (action === 'challenge') return growthPlan(report.owner, reuse, []);
  throw Error('unknown_action');
}
export function growthPlan(
  owner,
  anchors,
  feedback,
  { blocked = [], experiment } = {},
) {
  const allowed = [...new Set([experiment, ...variables])].filter(
    (v) => variables.includes(v) && !blocked.includes(v),
  );
  if (!allowed.length) throw Error('no_safe_experiment');
  const actual = unique(owner, feedback).filter(
    (e) =>
      e.type === 'wear_feedback' &&
      e.actually_worn === true &&
      Number.isInteger(e.week) &&
      e.week >= 1 &&
      e.week <= 12,
  );
  let missing = 0,
    index = 0;
  const weeks = [];
  for (let week = 1; week <= 12; week++) {
    const last = actual.filter((e) => e.week === week - 1);
    let action = 'baseline';
    if (week > 1) {
      missing = last.length ? 0 : missing + 1;
      if (missing >= 2) {
        action = 'return_to_baseline';
        index = 0;
      } else if (missing) action = 'repeat';
      else if (
        last.some(
          (e) =>
            e.comfort === 'poor' ||
            e.walkable === false ||
            e.appropriate === false,
        )
      )
        action = 'reduce';
      else if (last.every((e) => e.comfort === 'good')) {
        action = 'advance';
        index = (index + 1) % allowed.length;
      } else action = 'adjust';
    }
    weeks.push({
      week,
      phase: Math.ceil(week / 4),
      action,
      change: allowed[index],
      lockedGarmentIds: anchors,
      newSpendMinor: 0,
      evidenceRefs: last.map((e) => e.id),
    });
  }
  return { owner, weeks };
}
