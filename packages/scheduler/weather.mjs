import { fail } from '../domain/index.mjs';

const conditions = ['sunny', 'cloudy', 'rain', 'heavy_rain', 'snow', 'windy'];
function bounded(value, fallback, min, max) {
  if (value == null) return fallback;
  if (!Number.isFinite(value)) fail(400, 'invalid_weather', '天气数值无效');
  return Math.min(max, Math.max(min, value));
}

export function normalizeWeatherContext(weather = {}) {
  const {
    city,
    date = new Date(),
    temp_min_c,
    temp_max_c,
    condition,
    rain_probability,
    humidity,
    wind_kph,
    source,
  } = weather ?? {};
  const day =
    date instanceof Date
      ? date.toISOString().slice(0, 10)
      : String(date).slice(0, 10);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !Number.isFinite(Date.parse(day)) ||
    new Date(day).toISOString().slice(0, 10) !== day
  )
    fail(400, 'invalid_weather_date', '天气日期无效');
  const low = bounded(temp_min_c, Math.min(18, temp_max_c ?? 18), -100, 70);
  const high = bounded(temp_max_c, Math.max(24, low), -100, 70);
  if (low > high) fail(400, 'invalid_weather', '最低温度不能高于最高温度');
  return {
    city: String(city ?? '').trim(),
    date: day,
    temp_min_c: low,
    temp_max_c: high,
    condition: conditions.includes(condition) ? condition : 'cloudy',
    rain_probability: bounded(rain_probability, 0, 0, 100),
    humidity: bounded(humidity, 50, 0, 100),
    wind_kph: bounded(wind_kph, 0, 0, 500),
    source: source === 'provider' ? 'provider' : 'manual',
  };
}

export function deriveWeatherGuardrails(weather) {
  const w = normalizeWeatherContext(weather);
  const rain =
    ['rain', 'heavy_rain'].includes(w.condition) || w.rain_probability >= 40;
  const cold = w.temp_min_c <= 10;
  const hot = w.temp_max_c >= 27;
  const swing = w.temp_max_c - w.temp_min_c >= 8;
  const warnings = [];
  if (rain)
    warnings.push(
      '今日有雨，避免麂皮、绒面鞋、真丝和易吸水的浅色长裤，优先防水鞋。',
    );
  if (swing) warnings.push('早晚温差大，建议搭配可穿脱外套。');
  if (cold) warnings.push('低温时加保暖内搭和防风外套。');
  if (hot) warnings.push('高温时选轻薄透气面料，避免厚重叠穿。');
  if (w.condition === 'snow') warnings.push('雪天注意保暖，选择防滑防水鞋。');
  return {
    rain,
    cold,
    hot,
    layering_required: swing || cold,
    avoid_materials: rain ? ['suede', '麂皮', 'silk', '真丝'] : [],
    warnings,
  };
}

// The host supplies the provider transport and endpoint mapping. Never issue
// implicit requests or forward provider errors (they may contain credentials).
export function createWeatherAdapter({
  provider = 'manual',
  apiKey,
  fetchImpl,
} = {}) {
  return {
    async getWeather(input = {}) {
      const fallback = normalizeWeatherContext({ ...input, source: 'manual' });
      if (provider === 'manual' || !fetchImpl) return fallback;
      try {
        const response = await fetchImpl({
          provider,
          apiKey,
          city: fallback.city,
          date: fallback.date,
        });
        if (!response || response.ok === false) return fallback;
        const data =
          typeof response.json === 'function'
            ? await response.json()
            : response;
        if (
          !conditions.includes(data?.condition) ||
          !Number.isFinite(data.temp_min_c) ||
          !Number.isFinite(data.temp_max_c)
        )
          return fallback;
        return normalizeWeatherContext({
          ...data,
          city: fallback.city || data.city,
          date: fallback.date,
          source: 'provider',
        });
      } catch {
        return fallback;
      }
    },
  };
}

export function calendarContext(events, scene = 'daily') {
  const agenda = events
    .map((e) => (typeof e === 'string' ? e : (e?.title ?? e?.summary ?? '')))
    .join('、');
  const smart =
    ['meeting', 'formal', 'commute'].includes(scene) ||
    /汇报|会议|客户|面试|商务|meeting|client|presentation/i.test(agenda);
  const dinner = /聚餐|晚宴|晚餐|约会|dinner|date night/i.test(agenda);
  return {
    agenda,
    scene: smart && scene === 'daily' ? 'meeting' : scene,
    formality: smart ? 'smart' : dinner ? 'relaxed_polished' : 'casual',
    advice: [
      smart && '会议场合优先利落剪裁和通勤单品。',
      dinner && '聚餐时可放松领口，保留精致配饰。',
    ]
      .filter(Boolean)
      .join(''),
  };
}
