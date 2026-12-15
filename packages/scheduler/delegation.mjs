import { SCHEDULE_KINDS, fail, formatFenYuan } from '../domain/index.mjs';
import {
  asDate,
  card,
  compatible,
  describe,
  pricedProducts,
  requireFen,
  wearable,
} from './shared.mjs';

const weekdays = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const dayMs = 86400000;

function parseTime(value) {
  const interval = /^every_([1-9]\d{0,3})h$/.exec(value);
  if (interval) return { interval: Number(interval[1]) * 3600000 };
  const time =
    /^(?:(SUN|MON|TUE|WED|THU|FRI|SAT) )?([01]\d|2[0-3]):([0-5]\d)$/.exec(
      value,
    );
  if (time)
    return {
      weekday: weekdays.indexOf(time[1]),
      hour: Number(time[2]),
      minute: Number(time[3]),
    };
  // Daily and weekly five-field cron expressions.
  const cron =
    /^([0-5]?\d) ([01]?\d|2[0-3]) \* \* (\*|[0-7]|SUN|MON|TUE|WED|THU|FRI|SAT)$/.exec(
      value,
    );
  if (cron)
    return {
      minute: Number(cron[1]),
      hour: Number(cron[2]),
      weekday: /^\d$/.test(cron[3])
        ? Number(cron[3]) % 7
        : weekdays.indexOf(cron[3]),
    };
  fail(
    400,
    'invalid_schedule_time',
    '请使用 HH:mm、FRI HH:mm、每日或每周 cron 或 every_Nh',
  );
}

function validateConditions(conditions) {
  if (
    !conditions ||
    typeof conditions !== 'object' ||
    Array.isArray(conditions)
  )
    fail(400, 'invalid_conditions', '委托条件须为对象');
  for (const [key, value] of Object.entries(conditions)) {
    if (key.endsWith('_fen')) requireFen(value);
    else if (/price|budget|amount|cost|subtotal|yuan/i.test(key))
      fail(400, 'invalid_money_fen', '价格条件必须使用整数分字段');
    else if (value && typeof value === 'object') {
      for (const child of Array.isArray(value) ? value : [value]) {
        if (child && typeof child === 'object') validateConditions(child);
      }
    }
  }
  for (const key of ['keywords', 'colors', 'match_garment_ids']) {
    const values = conditions[key];
    if (
      values !== undefined &&
      (!Array.isArray(values) ||
        values.some((v) => typeof v !== 'string' || !v.trim()))
    )
      fail(400, 'invalid_conditions', '委托条件列表无效');
  }
  for (const key of ['keyword', 'color', 'category', 'query']) {
    if (
      conditions[key] !== undefined &&
      (typeof conditions[key] !== 'string' || !conditions[key].trim())
    )
      fail(400, 'invalid_conditions', '委托条件文本无效');
  }
}

function formatter(timezone) {
  try {
    if (typeof timezone !== 'string') throw new TypeError();
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    fail(400, 'invalid_timezone', '时区无效');
  }
}

export function validateScheduleConfig(input) {
  if (!SCHEDULE_KINDS.includes(input?.kind))
    fail(400, 'invalid_schedule_kind', '未知计划类型');
  const {
    timezone = 'Asia/Shanghai',
    enabled = true,
    conditions = {},
    cron_or_time: time,
  } = input;
  if (typeof enabled !== 'boolean')
    fail(400, 'invalid_enabled', '启用状态必须为布尔值');
  if (typeof time !== 'string')
    fail(400, 'invalid_schedule_time', '计划时间无效');
  parseTime(time);
  formatter(timezone);
  validateConditions(conditions);
  if (input.next_run_at != null) asDate(input.next_run_at);
  return { ...input, timezone, enabled, conditions };
}

export function computeNextRunAt(schedule, now = new Date()) {
  const config = validateScheduleConfig(schedule);
  if (!config.enabled) return null;
  const current = asDate(now).getTime();
  const { interval, weekday, hour, minute } = parseTime(config.cron_or_time);
  if (interval) return new Date(current + interval).toISOString();
  const format = formatter(config.timezone);
  // Represent local wall-clock fields on a UTC axis. Try offsets on both sides
  // of DST changes and round-trip to skip missing times and handle repeats.
  function wall(ms) {
    const parts = Object.fromEntries(
      format.formatToParts(ms).map((p) => [p.type, Number(p.value)]),
    );
    return Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
    );
  }
  const today = Math.floor(wall(current) / dayMs) * dayMs;
  for (let i = 0; i <= 14; i++) {
    const target = today + i * dayMs + (hour * 60 + minute) * 60000;
    if (weekday !== -1 && new Date(target).getUTCDay() !== weekday) continue;
    const offsets = [-dayMs, 0, dayMs].map(
      (delta) => wall(target + delta) - (target + delta),
    );
    const valid = offsets
      .map((offset) => target - offset)
      .filter((t) => t > current && wall(t) === target);
    if (valid.length) return new Date(Math.min(...valid)).toISOString();
  }
  fail(400, 'invalid_schedule_time', '未找到可执行时间');
}

export function evaluateDueSchedules(schedules = [], now = new Date()) {
  const current = asDate(now).getTime();
  return schedules.filter(
    (s) =>
      s?.enabled === true &&
      s.next_run_at != null &&
      new Date(s.next_run_at).getTime() <= current,
  );
}

function compact(text) {
  return text
    .toLowerCase()
    .replace(/[\s_-]|色/g, '')
    .replace(/darkbrown/g, '深棕')
    .replace(/leatherjacket|皮夹克/g, '皮衣');
}

export function evaluateDelegationWatch({
  schedule,
  candidateProducts = [],
  wardrobe = [],
  seenExternalIds = [],
  now = new Date(),
} = {}) {
  const config = validateScheduleConfig(schedule);
  const c = config.conditions;
  const cap = Math.min(
    c.max_price_fen ?? Number.MAX_SAFE_INTEGER,
    c.budget_fen ?? Number.MAX_SAFE_INTEGER,
    c.max_budget_fen ?? Number.MAX_SAFE_INTEGER,
  );
  const owned = wearable(wardrobe);
  const required = (c.match_garment_ids ?? []).map((id) =>
    owned.find((g) => g.id === id),
  );
  const seen = new Set(seenExternalIds.map(String));
  const keywords = [...(c.keywords ?? []), c.keyword, c.query]
    .filter(Boolean)
    .map(compact);
  const colors = (c.colors ?? (c.color ? [c.color] : [])).map(compact);
  const matches = !config.enabled
    ? []
    : pricedProducts(candidateProducts, cap)
        .filter((p) => {
          if (
            seen.has(p.external_id) ||
            (c.category && p.category !== c.category)
          )
            return false;
          const text = compact(describe(p));
          if (!keywords.every((word) => text.includes(word))) return false;
          if (
            colors.length &&
            !colors.some((value) => compact(p.color || text).includes(value))
          )
            return false;
          if (c.min_price_fen != null && p.price_fen < c.min_price_fen)
            return false;
          return required.every((g) => g && p.category && compatible(p, g));
        })
        .sort((a, b) => a.price_fen - b.price_fen);
  const first = matches[0];
  const summary = first
    ? '发现 ' +
      matches.length +
      ' 件符合委托的商品，' +
      (first.title ?? first.name ?? first.external_id) +
      ' ' +
      formatFenYuan(first.price_fen)
    : '暂无符合委托的新商品';
  const data = {
    triggered: !!first,
    matched_products: matches,
    notification_summary: summary,
  };
  const task = card(
    'TaskCard',
    'watch-' + (config.id ?? config.kind),
    summary,
    { ...data, schedule_id: config.id ?? null },
    ['edit_schedule', 'toggle_schedule'],
    asDate(now).toISOString(),
    first ? 'ready' : 'empty',
  );
  return { ...data, task_card: task };
}
