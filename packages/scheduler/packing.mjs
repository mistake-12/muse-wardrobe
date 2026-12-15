import { fail } from '../domain/index.mjs';
import {
  asDate,
  card,
  labels,
  rainRisk,
  slots,
  stylingScore,
  waterproof,
  wearable,
} from './shared.mjs';
import {
  calendarContext,
  normalizeWeatherContext,
  deriveWeatherGuardrails,
} from './weather.mjs';

export function planTravelPacking({
  destination,
  days = 5,
  maxItems = 7,
  wardrobe = [],
  dailyWeather = [],
  activities = [],
  now = new Date(),
} = {}) {
  if (
    !Number.isSafeInteger(days) ||
    days < 1 ||
    !Number.isSafeInteger(maxItems) ||
    maxItems < 0
  )
    fail(400, 'invalid_trip', '旅行天数和行李上限无效');
  const stamp = asDate(now);
  const start = asDate(dailyWeather[0]?.date ?? stamp);
  const owned = wearable(wardrobe);
  const itinerary = Array.from({ length: days }, (_, index) => {
    const forecast = dailyWeather[index];
    const activity = activities[index] ?? '自由行';
    const weather = normalizeWeatherContext({
      city: destination,
      date: new Date(start.getTime() + index * 86400000),
      ...forecast,
    });
    const rules = deriveWeatherGuardrails(weather);
    const context = calendarContext([activity], 'travel');
    return {
      day: index + 1,
      activity,
      weather,
      rules,
      context,
      forecast_available: !!forecast,
    };
  });
  const wetDay = (d) => d.rules.rain || d.weather.condition === 'snow';
  const wet = itinerary.some(wetDay);
  const needsCoat = (d) =>
    !d.rules.hot || d.rules.layering_required || wetDay(d);
  function score(g, d) {
    const protection = wetDay(d) && waterproof(g);
    return (
      stylingScore(g, d.rules, d.context.formality) + (protection ? 30 : 0)
    );
  }
  // Start with one versatile item per slot. Reserve room for rain gear before
  // rotating tops, then add a piece only if a particular day benefits from it.
  const packed = [];
  for (const slot of slots) {
    if (packed.length >= maxItems) break;
    if (slot === 'coat' && !itinerary.some(needsCoat)) continue;
    const options = owned.filter((g) => g.category === slot);
    const protectedOptions =
      wet && ['coat', 'shoes'].includes(slot) ? options.filter(waterproof) : [];
    const pool = protectedOptions.length ? protectedOptions : options;
    const value = (g) => itinerary.reduce((sum, d) => sum + score(g, d), 0);
    const best = pool
      .map((g) => ({ g, total: value(g) }))
      .sort((a, b) => b.total - a.total)[0];
    if (best) packed.push(best.g);
  }
  const reuse = new Map(packed.map((g) => [g.id, 0]));
  const matrix = itinerary.map((d) => {
    const garments = [];
    const missing = [];
    for (const slot of slots) {
      if (slot === 'coat' && !needsCoat(d)) continue;
      const current = packed.filter((g) => g.category === slot);
      if (!current.length) {
        missing.push(labels[slot]);
        continue;
      }
      const canAdd = packed.length < maxItems;
      const options = canAdd
        ? owned.filter((g) => g.category === slot)
        : current;
      const rating = (g) => {
        const rotate = slot === 'top' && current.length < 2 && days > 1;
        const worn = reuse.get(g.id) ?? 0;
        const bonus = !reuse.has(g.id) ? 0 : rotate && worn ? -2 : 1;
        return score(g, d) + bonus;
      };
      const pick = options.sort(
        (a, b) =>
          rating(b) - rating(a) ||
          (reuse.get(a.id) ?? 0) - (reuse.get(b.id) ?? 0),
      )[0];
      if (!reuse.has(pick.id)) packed.push(pick);
      reuse.set(pick.id, (reuse.get(pick.id) ?? 0) + 1);
      garments.push(pick);
    }
    if (wetDay(d)) {
      if (!garments.some((g) => g.category === 'shoes' && waterproof(g)))
        missing.push('防水鞋');
      if (!garments.some((g) => g.category === 'coat' && waterproof(g)))
        missing.push('轻便防水外套');
    }
    const rationale = [
      d.context.advice,
      ...d.rules.warnings,
      !d.forecast_available && '尚无预报，出发前请复查天气。',
      d.rules.rain && garments.some(rainRisk) && '现有单品怕水，需额外防护。',
      missing.length && '待补齐' + missing.join('、') + '。',
      '复用行李中的单品，减少携带件数。',
    ]
      .filter(Boolean)
      .join('');
    return {
      day: d.day,
      weather: d.weather,
      forecast_available: d.forecast_available,
      activity: d.activity,
      garment_ids: garments.map((g) => g.id),
      missing_essentials: missing,
      rationale,
    };
  });
  const capsule = packed.filter((g) => reuse.get(g.id));
  const missing = [...new Set(matrix.flatMap((d) => d.missing_essentials))];
  const plan = {
    destination,
    days,
    max_items: maxItems,
    capsule,
    packed_garment_ids: capsule.map((g) => g.id),
    day_by_day: matrix,
    reuse_counts: Object.fromEntries(
      capsule.map((g) => [g.id, reuse.get(g.id)]),
    ),
    missing_essentials: missing,
    rain_protection_required: wet,
  };
  const calendar = card(
    'CalendarCard',
    'trip-' + (destination ?? '') + '-' + itinerary[0].weather.date,
    (destination ?? '') + days + ' 日行李计划',
    plan,
    ['select_calendar_day'],
    stamp,
    !capsule.length ? 'empty' : missing.length ? 'partial' : 'ready',
  );
  return { ...plan, calendar_card: calendar, blocks: [calendar] };
}
