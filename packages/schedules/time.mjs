const formats = new Map();
export class FakeClock {
  constructor(at) {
    this.set(at);
  }
  set(at) {
    this.value = new Date(at).getTime();
  }
  advance(ms) {
    this.value += ms;
  }
  now = () => this.value;
}
export function local(at, timezone) {
  if (!timezone) throw Error('timezone_required');
  if (!formats.has(timezone))
    formats.set(
      timezone,
      new Intl.DateTimeFormat('sv-SE', {
        timeZone: timezone,
        dateStyle: 'short',
        timeStyle: 'short',
        hourCycle: 'h23',
      }),
    );
  const [date, time] = formats.get(timezone).format(new Date(at)).split(' ');
  return { date, time };
}
export function plusDays(date, n) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + n);
  return value.toISOString().slice(0, 10);
}
export const weekday = (date) => new Date(date + 'T00:00:00Z').getUTCDay() || 7;
export const validTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
export function quiet(time, window) {
  if (!window) return false;
  const { start, end } = window;
  return start <= end
    ? time >= start && time < end
    : time >= start || time < end;
}
// Search UTC offsets on each side of a transition. A fold chooses the
// earliest match. A gap advances to the first real minute on this date.
export function slot(date, time, zone) {
  if (!validTime(time)) throw Error('invalid_time');
  const target = Date.parse(date + 'T' + time + ':00Z');
  const offsets = new Set();
  for (const delta of [-86400000, 0, 86400000]) {
    const t = target + delta,
      l = local(t, zone);
    offsets.add(Date.parse(l.date + 'T' + l.time + ':00Z') - t);
  }
  const choices = [...offsets].map((o) => target - o).sort((a, b) => a - b);
  for (const ms of choices) {
    const l = local(ms, zone);
    if (l.date === date && l.time === time) return { ms, date, time };
  }
  for (let ms = choices[0]; ms <= choices.at(-1); ms += 60000) {
    const l = local(ms, zone);
    if (l.date === date && l.time > time)
      return { ms, date, time, dstAdjustment: 'spring_forward_shifted' };
  }
  return null;
}
export function nextSlot(rule, after) {
  const { timezone, localTime, daysOfWeek, onceDate } = rule;
  const today = local(after, timezone).date;
  for (let d = 0; d <= 14; d++) {
    const date = onceDate ?? plusDays(today, d);
    if (!daysOfWeek || daysOfWeek.includes(weekday(date))) {
      const candidate = slot(date, localTime, timezone);
      if (candidate && candidate.ms > after) return candidate;
    }
    if (onceDate) break;
  }
  return null;
}
