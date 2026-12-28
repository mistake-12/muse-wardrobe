import { personalBudget, personalWeather, stylingRules } from '../domain/personal-style.mjs';
import { formatFenYuan } from '../domain/index.mjs';
import {
  calendarContext,
  normalizeWeatherContext,
  deriveWeatherGuardrails,
} from './weather.mjs';
import {
  asDate,
  card,
  ownedOutfit,
  rankProducts,
  requireFen,
  rainRisk,
  slots,
  stylingScore,
  suede,
  wearable,
} from './shared.mjs';

export function runDailyOutfitBriefing({
  wardrobe = [],
  weather,
  calendarEvents = [],
  styleProfile = null,
  scene = styleProfile?.base_profile?.default_scene ?? 'daily',
  date = weather?.date ?? new Date(),
} = {}) {
  const base = styleProfile?.base_profile;
  const context = normalizeWeatherContext({ ...personalWeather(base, weather), date });
  const rules = deriveWeatherGuardrails(context);
  const calendar = calendarContext(calendarEvents, scene);
  const personal = stylingRules(base, calendar.scene, weather);
  if (personal.warm) rules.layering_required = true;
  const owned = wearable(wardrobe);
  const warnings = [...rules.warnings];
  if (rules.rain && owned.some((g) => g.category === 'shoes' && suede(g)))
    warnings.push('衣橱里的麂皮鞋怕水，今天请换防水鞋。');

  const score = (g) =>
    stylingScore(g, rules, calendar.formality, styleProfile) + personal.score(g) + (g.cut_score ?? 0);
  const choices = slots.map((slot) =>
    owned
      .filter((g) => g.category === slot)
      .sort((a, b) => score(b) - score(a)),
  );
  const selected = choices
    .map((group) => group[0])
    .filter(Boolean)
    .filter(
      (g) =>
        g.category !== 'coat' ||
        rules.layering_required ||
        rules.rain ||
        !(rules.hot || personal.cool),
    );
  const missing = slots
    .slice(0, rules.layering_required ? 4 : 3)
    .filter((slot) => !selected.some((g) => g.category === slot));
  if (rules.rain && selected.some(rainRisk))
    warnings.push('衣橱中缺少合适的防雨替代品，出门前请确认防护。');
  const personalized = personal.advice.length > 0 && base && Object.keys(base).length > 0;
  const rationale = [
    calendar.scene === 'commute' && !calendar.agenda ? '' : calendar.advice,
    personalized && '优先考虑' + personal.advice.join('、') + '。',
    ...warnings,
    !selected.length ? '暂无可穿衣物。'
      : !personalized && '从可穿衣物中按天气、场合和常用配色挑选。',
  ]
    .filter(Boolean)
    .join('');
  const key = 'daily-' + context.date;
  const stamp = context.date + 'T07:00:00+08:00';
  const outfit = ownedOutfit(
    key,
    calendar.scene,
    selected,
    owned,
    rationale,
    stamp,
  );
  // Change one slot, keeping weather-sensitive fabrics out of the fallback.
  const swap = choices
    .map((group) => group[1])
    .find(
      (g) =>
        g &&
        selected.some((item) => item.category === g.category) &&
        !(rules.rain && rainRisk(g)),
    );
  const alternative = swap
    ? ownedOutfit(
        key + '-alt',
        calendar.scene,
        selected.map((g) => (g.category === swap.category ? swap : g)),
        owned,
        '备选换用' + (swap.name || swap.id) + '。' + rationale,
        stamp,
      )
    : null;
  const weatherCard = card(
    'WeatherCard',
    key + '-weather',
    '今日天气与面料提醒',
    { weather: context, guardrails: rules, warnings },
    ['ask_lumi'],
    stamp,
  );
  const outfitCard = card(
    'OutfitCard',
    key + '-look',
    '早间穿搭',
    { outfit, alternative, calendar, missing_categories: missing, rationale },
    missing.length ? ['ask_lumi'] : ['try_on', 'wear_outfit'],
    stamp,
    !outfit ? 'empty' : missing.length ? 'partial' : 'ready',
  );
  return {
    weather: context,
    guardrails: rules,
    calendar,
    outfit,
    alternative,
    rationale,
    warnings,
    missing_categories: missing,
    weather_card: weatherCard,
    outfit_card: outfitCard,
    blocks: [weatherCard, outfitCard],
  };
}

export function runWeeklyPersonalBuyer({
  wardrobe = [],
  styleProfile = null,
  candidateProducts = [],
  budgetFen,
  maxItems = 3,
  now = new Date(),
} = {}) {
  if (budgetFen !== undefined) requireFen(budgetFen);
  budgetFen = personalBudget(styleProfile, budgetFen) ?? 50000;
  const stamp = asDate(now).toISOString();
  const { gaps, ranked } = rankProducts(
    wearable(wardrobe),
    budgetFen === 0 ? [] : candidateProducts,
    budgetFen,
    styleProfile,
  );
  const shortlist = [];
  let subtotal = 0;
  for (const product of ranked) {
    if (
      product.price_fen > budgetFen - subtotal ||
      shortlist.some((p) => p.category === product.category)
    )
      continue;
    shortlist.push(product);
    subtotal += product.price_fen;
    if (shortlist.length === maxItems) break;
  }
  const key = 'buyer-' + stamp.slice(0, 10);
  const productCards = shortlist.map((product) =>
    card(
      'ProductCard',
      key + '-' + product.external_id,
      product.title ?? product.name,
      { product },
      ['open_product', 'check_size'],
      stamp,
    ),
  );
  const summary = {
    gaps,
    budget_fen: budgetFen,
    known_subtotal_fen: subtotal,
    shortlist,
  };
  const taskCard = card(
    'TaskCard',
    key,
    '本周精选 ' + shortlist.length + ' 件，合计 ' + formatFenYuan(subtotal),
    summary,
    ['edit_schedule'],
    stamp,
    shortlist.length ? 'ready' : 'empty',
  );
  return {
    ...summary,
    product_cards: productCards,
    task_card: taskCard,
    blocks: [taskCard, ...productCards],
  };
}
