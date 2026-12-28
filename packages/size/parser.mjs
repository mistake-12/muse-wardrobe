import { MEASUREMENT_TYPES, toCentimeters } from '../domain/muse2.mjs';

export const fallbackPrompt =
  '该商品未提供完整尺码表，请上传商家尺码表截图或粘贴尺寸参数，以便与你最合身的参考衣物做厘米级对比。';

const headers = {
  size: /尺码|码数|号型|^size(?:cm|mm|inch|inches|in|flat|body)?$/i,
  chest: /胸围|胸宽|chest|bust/i,
  waist: /腰围|腰宽|waist/i,
  hip: /臀围|臀宽|hips?/i,
  shoulder: /肩宽|shoulder/i,
  sleeve: /袖长|sleeve/i,
  foot_length: /鞋内长|footlength|innerlength/i,
  inseam: /裤长内侧|内长|内侧裤?长|inseam/i,
  length: /衣长|裙长|裤长|外长|outseam|length/i,
};
export const girths = ['chest', 'waist', 'hip'];

export function coreDimensions(category, keys = []) {
  if (category === 'bag') return [];
  if (category === 'shoes' || (!category && keys.includes('foot_length'))) return ['foot_length'];
  if (category === 'skirt') return ['waist', 'hip', 'length'];
  if (category === 'dress') return ['chest', 'waist', 'hip', 'length', 'shoulder', 'sleeve'];
  if (
    ['bottom', 'pants', 'trousers'].includes(category) ||
    (!category &&
      !keys.includes('chest') &&
      keys.some((k) => ['waist', 'hip', 'inseam'].includes(k)))
  ) {
    return ['waist', 'hip', 'length'];
  }
  return ['chest', ...['waist', 'hip'].filter(key => keys.includes(key)), 'length', 'shoulder', 'sleeve'];
}

export function primaryDimensions(category, keys = []) {
  const dimensions = coreDimensions(category, keys);
  if (dimensions.includes('foot_length')) return ['foot_length'];
  if (dimensions.includes('chest')) return category === 'dress' ? ['chest', 'waist', 'hip'] : ['chest'];
  return dimensions.filter(key => key === 'waist' || key === 'hip');
}

function unitIn(text) {
  if (/毫米|\bmm\b/i.test(text)) return 'mm';
  if (/英寸|英吋|inch(?:es)?\b|\bin\b|["″]/i.test(text)) return 'inch';
  if (/厘米|公分|cm\b/i.test(text)) return 'cm';
}

function typeIn(text) {
  if (/建议|推荐|适合|人体|净围|身体|body|recommended/i.test(text)) return 'body_circumference';
  if (/整围|全围|full/i.test(text)) return 'garment_circumference';
  if (/平铺|半|胸宽|腰宽|臀宽|half|flat/i.test(text)) return 'garment_half_width';
}

function column(label, context) {
  const clean = label.replace(/[\s_()]/g, '').toLowerCase();
  const key = Object.keys(headers).find((k) => headers[k].test(clean));
  if (!key) return {};
  const type = girths.includes(key)
    ? (typeIn(label) ?? context.type ?? 'garment_circumference')
    : 'length';
  return { key, type, unit: unitIn(label) };
}

function cells(line) {
  const prepared = line
    .trim()
    .replace(/^\||\|$/g, '')
    .replace(
      /(尺码|胸围|衣长|肩宽|袖长|腰围|臀围|裤内长|裤长|裙长)\s*\/\s*(?:size|chest|length|shoulder|sleeve|waist|hips?|inseam|outseam|(?:pants|skirt) length)\b/gi,
      '$1',
    )
    .replace(/\s*\(([^)]*)\)/g, '($1)')
    .replace(/(body|recommended|half|flat|full|建议|人体|平铺|半)\s+(?=[a-z胸腰臀])/gi, '$1')
    .replace(/(sleeve|skirt|pants|foot|shoulder)\s+(length|width)/gi, '$1$2')
    .replace(/(\d)\s*[-–—~至]\s*(?=\d)/g, '$1-')
    .replace(/(\d)\s+(?=cm\b|mm\b|in(?:ch(?:es)?)?\b|毫米|厘米|英寸)/gi, '$1');
  return /[|,\t]/.test(prepared)
    ? prepared.split(/[|,\t]/).map((s) => s.trim())
    : prepared.split(/[\s/]+/);
}

function textRows(input, context) {
  const rows = [];
  let columns;
  for (const raw of input.split(/\r?\n|[;；]/)) {
    const line = raw.normalize('NFKC').trim();
    if (!line) continue;
    const tokens = cells(line);
    const sizeHeader = tokens.find((t) => column(t, context).key === 'size');
    if (
      sizeHeader &&
      tokens.some((t) => {
        const { key } = column(t, context);
        return key && key !== 'size';
      })
    ) {
      // A single unit annotation on the table header applies to the whole table.
      const annotated = [...new Set(tokens.map(unitIn).filter(Boolean))];
      if (annotated.length === 1) context.unit = annotated[0];
      const type = typeIn(sizeHeader) ?? context.type;
      columns = tokens
        .filter((t) => !/^(?:单位[:：]?)?(?:cm|mm|毫米|inch|inches|英寸|厘米)$/i.test(t))
        .map((t) => column(t, { type }));
    } else if (!columns) {
      context.type = typeIn(line) ?? context.type;
      context.unit = unitIn(line) ?? context.unit;
    } else if (tokens.length <= columns.length && tokens.length > 1) {
      rows.push({
        raw,
        entries: columns.map((col, i) => [{ ...col, unit: col.unit ?? context.unit }, tokens[i]]),
      });
    }
  }
  return rows;
}

function structuredRows(input, context) {
  return input
    .filter((row) => row && typeof row === 'object')
    .map((raw) => ({
      raw,
      entries: Object.entries(raw.measurements ? { size: raw.size, ...raw.measurements } : raw)
        .filter(([label]) => label !== 'measurement_type_by_key' && label !== 'measurement_type')
        .map(([label, value]) => [column(label, context), value]),
    }));
}

function readValue(cell, unit, type, source) {
  const data = typeof cell === 'object' ? cell : {};
  const raw = data.value ?? data.value_cm ?? cell;
  const text = String(raw).normalize('NFKC').trim();
  const match =
    /^(\d+(?:\.\d+)?)\s*(?:[-–—~至]\s*(\d+(?:\.\d+)?))?\s*(cm|mm|毫米|厘米|公分|inch(?:es)?|in|英寸|英吋|["″])?$/i.exec(
      text,
    );
  if (!match || !MEASUREMENT_TYPES.includes(type)) return null;
  const from =
    unitIn(match[3]) ?? (data.value == null && data.value_cm != null ? 'cm' : (data.unit ?? unit));
  const a = Number(match[1]),
    b = Number(match[2] ?? match[1]);
  if (!(a > 0 && b >= a && Number.isFinite(b)) || !['cm', 'inch', 'mm'].includes(from)) return null;
  const inCm = (number) => from === 'mm' ? toCentimeters(number / 10, 'cm') : toCentimeters(number, from);
  const value = inCm((a + b) / 2);
  if (!value || !Number.isFinite(value)) return null;
  return {
    value,
    value_cm: value,
    unit: 'cm',
    measurement_type: type,
    source: data.source ?? source,
    ...(match[2] ? { range: [inCm(a), inCm(b)] } : {}),
  };
}

export function parseSizeChart(input, options = {}) {
  const context = { unit: options.unit ?? 'cm', type: options.measurement_type };
  const source = options.source ?? (Array.isArray(input) ? 'structured' : 'text');
  const records = Array.isArray(input)
    ? structuredRows(input, context)
    : typeof input === 'string'
      ? textRows(input, context)
      : [];
  const rows = [],
    warnings = new Set(),
    types = {};
  for (const { raw, entries } of records) {
    const size = String(entries.find(([col]) => col.key === 'size')?.[1] ?? '').trim();
    if (!size) continue;
    const measurements = {};
    for (const [col, cell] of entries) {
      const { key } = col;
      if (!key || key === 'size' || cell == null || cell === '') continue;
      const hints = [
        cell.measurement_type,
        raw.measurement_type_by_key?.[key],
        options.measurement_type_by_key?.[key],
        girths.includes(key) ? raw.measurement_type : null,
        col.type,
      ];
      // An explicit body label must survive even a conflicting chart-wide override.
      const type = hints.includes('body_circumference')
        ? 'body_circumference'
        : hints.find(Boolean);
      const m = readValue(cell, col.unit ?? raw.unit ?? context.unit, type, source);
      if (!m) {
        warnings.add(size + ' 的 ' + key + ' 数据无法识别，已忽略。');
        continue;
      }
      if (type === 'body_circumference') warnings.add('人体净围度已标记，不能直接与成衣对比。');
      // Prefer the actual garment column if the merchant also gives body guidance.
      if (measurements[key] && type === 'body_circumference') continue;
      measurements[key] = m;
    }
    if (!Object.keys(measurements).length) continue;
    for (const [key, m] of Object.entries(measurements)) {
      types[key] = types[key] && types[key] !== m.measurement_type ? 'mixed' : m.measurement_type;
    }
    rows.push({ size, measurements, raw_row: raw });
  }
  const expected = options.dimensions ?? coreDimensions(options.category, Object.keys(types));
  const missing = expected.filter((key) => !rows.length || rows.some((r) => !r.measurements[key]));
  return {
    available: rows.length > 0,
    unit: 'cm',
    measurement_type_by_key: types,
    rows,
    missing_dimensions: missing,
    warnings: [...warnings],
    source,
    ...(!rows.length ? { fallback_prompt: fallbackPrompt } : {}),
  };
}
