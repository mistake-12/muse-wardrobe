const labels = {
  胸围: 'chest',
  衣长: 'length',
  肩宽: 'shoulder',
  袖长: 'sleeve',
  腰围: 'waist',
  臀围: 'hip',
  裤长: 'pantLength',
  内长: 'inseam',
  下摆: 'hem',
};
const parts = Object.values(labels);
const circumferences = ['chest', 'waist', 'hip', 'hem'];
const methods = new Map([
  ['flat', 'flat'],
  ['garment_linear', 'flat'],
  ['flat_half', 'flat'],
  ['garment_half_flat', 'flat'],
  ['circumference', 'circumference'],
  ['garment_circumference', 'circumference'],
]);
export const method = (m) => methods.get(m) ?? 'unknown';
export const unit = (u) => (['cm', 'inch'].includes(u) ? u : null);
export function requireFit(ok, code = 'INVALID_FIT_INPUT', status = 422) {
  if (!ok) throw Object.assign(new Error(code), { code, status });
}
export function ref(x) {
  requireFit(typeof x === 'string' && /^[\w.-]{1,128}$/.test(x));
  return x;
}
export function selectionOf(x) {
  const category = x.category ?? 'coat';
  requireFit(['coat', 'top', 'bottom'].includes(category));
  return {
    itemId: ref(x.itemId),
    snapshotId: ref(x.snapshotId),
    variant: ref(x.variant ?? x.skuId),
    skuId: x.skuId == null ? null : ref(x.skuId),
    category,
  };
}
export function bindingOf(x) {
  const chartRev = x.chartRev ?? x.chartRevision;
  requireFit(Number.isSafeInteger(chartRev) && chartRev > 0);
  return { ...selectionOf(x), chartRev, sourceRef: ref(x.sourceRef) };
}
export function matches(a, b) {
  return Object.entries(b).every(([k, v]) => a?.[k] === v);
}
export function cleanMeasurements(fields) {
  const out = {};
  for (const part of parts) {
    const field = fields?.[part];
    if (field?.value == null) continue;
    requireFit(
      Number.isFinite(field.value) && field.value > 0 && field.value <= 500,
      'ocr_failed',
    );
    const m = field.method;
    requireFit(
      m !== 'body_net' &&
        !(circumferences.includes(part) && m === 'garment_linear') &&
        !(!circumferences.includes(part) && method(m) === 'circumference'),
      'method_mismatch',
    );
    out[part] = {
      value: field.value,
      method: method(m),
      unit: unit(field.unit),
    };
  }
  return out;
}
function parseRows(rows) {
  if (!rows?.length) return { status: 'chart_not_found' };
  requireFit(Array.isArray(rows) && rows.length <= 50, 'ocr_failed');
  const seen = new Set();
  const clean = rows.map(({ sizeLabel, measurements, sourceRowLabel }) => {
    requireFit(
      typeof sizeLabel === 'string' &&
        /^[\p{L}\d./+-]{1,20}$/u.test(sizeLabel) &&
        !seen.has(sizeLabel) &&
        (sourceRowLabel == null || sourceRowLabel === sizeLabel),
      'row_mismatch',
    );
    seen.add(sizeLabel);
    return { sizeLabel, measurements: cleanMeasurements(measurements) };
  });
  if (clean.every((r) => !Object.keys(r.measurements).length))
    return { status: 'chart_not_found' };
  if (clean.some((r) => !Object.keys(r.measurements).length))
    return { status: 'row_mismatch' };
  const fields = clean.flatMap((r) => Object.values(r.measurements));
  const status = fields.some((f) => !f.unit)
    ? 'unit_unknown'
    : fields.some((f) => f.method === 'unknown')
      ? 'method_unknown'
      : 'ok';
  return { status, rows: clean };
}
// OCR port supplies recognized lines. Only accept explicit units/methods and aligned rows.
export function parseOCR(text) {
  if (typeof text !== 'string' || text.length > 16000)
    return { status: 'ocr_failed' };
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
  const i = lines.findIndex((x) => /^尺码[\s|]/.test(x));
  if (i < 0)
    return {
      status: /尺码.*(胸围|肩宽|腰围|衣长)/.test(text)
        ? 'ocr_failed'
        : 'chart_not_found',
    };
  const split = (x) => x.split(/[\s|]+/);
  const header = split(lines[i])
    .slice(1)
    .map((x) => labels[x]);
  if (
    header.some((x) => !parts.includes(x)) ||
    new Set(header).size !== header.length
  )
    return { status: 'ocr_failed' };
  const notes = lines.slice(0, i).join(' ');
  const cm = /厘米|\bcm\b/i.test(notes),
    inch = /英寸|\binch\b/i.test(notes);
  const flat = /半围|平铺/.test(notes),
    full = /整围|整圈/.test(notes);
  const rows = [];
  for (const line of lines.slice(i + 1)) {
    const [sizeLabel, ...cells] = split(line);
    if (cells.length !== header.length) return { status: 'row_mismatch' };
    const measurements = {};
    for (const [j, part] of header.entries()) {
      if (['-', '—', '未知'].includes(cells[j])) continue;
      if (!/^\d+(\.\d+)?$/.test(cells[j])) return { status: 'ocr_failed' };
      measurements[part] = {
        value: Number(cells[j]),
        unit: cm === inch ? null : cm ? 'cm' : 'inch',
        method: !circumferences.includes(part)
          ? 'flat'
          : flat === full
            ? 'unknown'
            : full
              ? 'circumference'
              : 'flat',
      };
    }
    rows.push({ sizeLabel, measurements });
  }
  try {
    return parseRows(rows);
  } catch (e) {
    return { status: e.code ?? 'ocr_failed' };
  }
}
export function parseVisionJSON(input) {
  try {
    const obj = typeof input === 'string' ? JSON.parse(input) : input;
    if (obj?.kind !== 'garment' || !Array.isArray(obj.rows))
      return { status: 'chart_not_found' };
    return parseRows(obj.rows);
  } catch (e) {
    return { status: e.code ?? 'ocr_failed' };
  }
}
export function readChart(target, evidence) {
  const b = bindingOf(target);
  if (!evidence) return { status: 'chart_not_found', ...b };
  if (!matches({ ...evidence, skuId: evidence.skuId ?? null }, b))
    return { status: 'chart_stale', ...b };
  const parsed =
    evidence.text != null
      ? parseOCR(evidence.text)
      : parseVisionJSON(evidence.json);
  return { ...b, ...parsed, chartRevision: b.chartRev };
}
