import { all, digest, one } from '../db/index.mjs';

const day = (value) => new Date(value).toISOString().slice(0, 10);
const season = (value) => {
  const date = new Date(value);
  return Math.floor(((date.getUTCMonth() + 1) % 12) / 3);
};

export function summarizeStyleEvidence({
  kind,
  from,
  to,
  saved,
  adoptions,
  worn,
  closet,
}) {
  const counts = {
    saved: saved.length,
    adopted: adoptions.length,
    worn: worn.length,
  };
  const lookup = new Map(closet.map((g) => [g.id, g]));
  const signals = new Map();
  function record(type, label, event) {
    if (!label) return;
    const key = type + ':' + label;
    const signal = signals.get(key) ?? {
      key,
      type,
      label,
      evidence: new Map(),
    };
    signal.evidence.set(event.ref, { ref: event.ref, date: day(event.at) });
    signals.set(key, signal);
  }
  for (const row of worn) {
    const event = { ref: 'wear:' + row.id, at: row.local_day ?? row.created_at };
    record('scene', row.snapshot?.scene, event);
    for (const id of new Set(
      Object.values(row.snapshot?.slots ?? {})
        .filter(
          (slot) => slot?.source === 'wardrobe' || slot?.source === 'owned',
        )
        .map((slot) => slot.ref_id),
    )) {
      const garment = lookup.get(id);
      if (!garment) continue;
      record('garment', garment.name, event);
      record('color', garment.color, event);
      record('silhouette', garment.fit_notes ?? garment.garment_kind, event);
    }
  }
  const findings = [...signals.values()]
    .map(({ evidence, ...signal }) => {
      const refs = [...evidence.values()];
      return {
        ...signal,
        count: refs.length,
        evidence: refs,
        evidence_insufficient:
          refs.length < 2 ||
          (kind !== 'seasonal' &&
            new Set(refs.map((ref) => season(ref.date))).size < 2),
      };
    })
    .filter((entry) =>
      kind === 'seasonal'
        ? ['scene', 'garment'].includes(entry.type)
        : entry.type !== 'scene',
    )
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
    .slice(0, 12);
  return {
    report_kind: kind,
    from,
    to,
    counts,
    findings,
    evidence_insufficient: worn.length < 2,
    gaps:
      kind === 'seasonal'
        ? ['top', 'bottom', 'shoes'].filter(
            (category) => !closet.some((g) => g.category === category),
          )
        : [],
  };
}

export async function styleReport(
  db,
  owner,
  kind,
  from,
  to,
  start,
  end,
  timezone,
) {
  const bounds = [owner, start, end];
  const saved = await all(
    db,
    `
    SELECT id,created_at FROM saved_items WHERE owner_id=$1
      AND created_at >= $2 AND created_at < $3 ORDER BY created_at,id`,
    bounds,
  );
  const adoptions = await all(
    db,
    `
    SELECT id,created_at FROM style_adoptions WHERE owner_id=$1
      AND created_at >= $2 AND created_at < $3 ORDER BY created_at,id`,
    bounds,
  );
  const worn = await all(
    db,
    `
    SELECT DISTINCT ON (f.outfit_version_id,(f.created_at AT TIME ZONE $4)::date)
      f.id,f.created_at,to_char(f.created_at AT TIME ZONE $4,'YYYY-MM-DD') AS local_day,o.snapshot FROM wear_feedback f
    JOIN outfit_versions o ON o.id=f.outfit_version_id AND o.owner_id=f.owner_id
    WHERE f.owner_id=$1 AND f.deleted_at IS NULL AND f.actually_worn
      AND f.consent_to_memory AND f.created_at >= $2 AND f.created_at < $3
    ORDER BY f.outfit_version_id,(f.created_at AT TIME ZONE $4)::date,f.created_at DESC,f.id`,
    [...bounds, timezone],
  );
  const closet = await all(
    db,
    `
    SELECT id,name,category,color,fit_notes,garment_kind FROM garments
    WHERE owner_id=$1 AND deleted_at IS NULL ORDER BY id`,
    [owner],
  );
  const report = summarizeStyleEvidence({
    kind,
    from,
    to,
    saved,
    adoptions,
    worn,
    closet,
  });
  const decisions = await all(
    db,
    `
    SELECT id,statement,status,evidence_refs FROM memory_entries
    WHERE owner_id=$1 AND kind='explicit' AND status IN ('active','revoked')
    ORDER BY updated_at,id`,
    [owner],
  );
  const byFinding = new Map();
  for (const decision of decisions) {
    for (const ref of decision.evidence_refs) {
      if (ref.startsWith('report-finding:'))
        byFinding.set(ref.slice(15), decision);
    }
  }
  report.findings = report.findings
    .filter((finding) => byFinding.get(finding.key)?.status !== 'revoked')
    .map((finding) => {
      const confirmed = byFinding.get(finding.key);
      return confirmed
        ? { ...finding, profile_statement: confirmed.statement, profile_id: confirmed.id }
        : finding;
    });
  return { ...report, version: digest(report) };
}

export async function datedStyleReport(
  db,
  owner,
  timezone,
  kind,
  requestedYear,
) {
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: timezone,
    dateStyle: 'short',
  }).format(new Date());
  const year = requestedYear ?? Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const seasonStart = Math.floor((month % 12) / 3) * 3 - 1;
  const stamp = (y, m) =>
    new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const seasonYear = month === 12 ? year + 1 : year;
  const from =
    kind === 'style'
      ? '2000-01-01'
      : kind === 'seasonal'
        ? stamp(seasonYear, seasonStart)
        : stamp(year, 0);
  const to =
    kind === 'style'
      ? new Date(+new Date(today) + 86400000).toISOString().slice(0, 10)
      : kind === 'seasonal'
        ? stamp(seasonYear, seasonStart + 3)
        : stamp(year, 12);
  const bounds = await one(
    db,
    'SELECT $1::date::timestamp AT TIME ZONE $3 AS start, $2::date::timestamp AT TIME ZONE $3 AS end',
    [from, to, timezone],
  );
  return styleReport(
    db,
    owner,
    kind,
    from,
    to,
    bounds.start,
    bounds.end,
    timezone,
  );
}
