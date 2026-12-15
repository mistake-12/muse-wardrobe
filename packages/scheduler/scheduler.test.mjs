import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SCHEDULE_KINDS,
  validateGenerativeBlock,
  validateOutfit,
} from '../domain/index.mjs';
import {
  createWeatherAdapter,
  normalizeWeatherContext,
  deriveWeatherGuardrails,
  runDailyOutfitBriefing,
  runWeeklyPersonalBuyer,
  validateScheduleConfig,
  computeNextRunAt,
  evaluateDelegationWatch,
  evaluateDueSchedules,
  planTravelPacking,
  diagnoseWardrobe,
  buildIdleActivationPlan,
  transitionGarmentLifecycle,
} from './index.mjs';

const now = new Date('2026-12-15T00:00:00Z');
const rain = {
  city: '上海',
  date: '2026-12-15',
  condition: 'rain',
  temp_min_c: 10,
  temp_max_c: 18,
};
const garment = (id, category, name, color, extras = {}) =>
  Object.freeze({ id, category, name, color, wear_count: 3, ...extras });
const shirt = garment('shirt', 'top', '棉衬衫', '白色', { wear_count: 18 });
const trousers = garment('pants', 'bottom', '黑色西裤', '黑', {
  wear_count: 30,
});
const shoes = garment('loafers', 'shoes', '防水乐福鞋', 'black');
const suede = garment('suede', 'shoes', '麂皮鞋', '棕', { material: 'suede' });
const silk = garment('silk', 'top', '真丝衬衫', 'white');
const shell = garment('shell', 'coat', '防水外套', 'navy');
const tee = garment('tee', 'top', '棉短袖', '蓝');
const bag = garment('bag', 'bag', '托特包', 'black');
const idle = garment('idle', 'top', '闲置针织', '米色', {
  lifecycle_state: 'idle',
});
const unavailable = [
  { ...shirt, id: 'deleted', deleted_at: now },
  { ...shoes, id: 'archived', lifecycle_state: 'archived' },
  { ...shell, id: 'care', lifecycle_state: 'care' },
];
const wardrobe = Object.freeze([
  ...unavailable,
  silk,
  suede,
  tee,
  trousers,
  shirt,
  shoes,
  bag,
  shell,
]);
const product = (external_id, category, price_fen, color = 'black') => ({
  external_id,
  category,
  price_fen,
  color,
  title: external_id,
});
const assertCard = (card, type) => {
  assert.equal(card.type, type);
  assert.deepEqual(validateGenerativeBlock(card), card);
};
const daily = { kind: 'daily_outfit', cron_or_time: '07:00' };
const watch = {
  kind: 'long_term_delegation',
  cron_or_time: 'every_6h',
  conditions: {
    max_price_fen: 50000,
    keywords: ['皮衣'],
    color: '深棕色',
    category: 'coat',
    match_garment_ids: ['pants'],
  },
};
const jacket = { ...product('p1', 'coat', 50000, '深棕'), title: '深棕色皮衣' };

test('weather thresholds, clipping, dates and fabric constraints', () => {
  const w = normalizeWeatherContext({
    ...rain,
    humidity: 120,
    wind_kph: -1,
    condition: 'unknown',
  });
  assert.equal(w.humidity, 100);
  assert.equal(w.wind_kph, 0);
  assert.equal(w.condition, 'cloudy');
  assert.equal(
    deriveWeatherGuardrails({ ...w, rain_probability: 39 }).rain,
    false,
  );
  const guard = deriveWeatherGuardrails({ ...w, rain_probability: 40 });
  assert.deepEqual(guard.avoid_materials, ['suede', '麂皮', 'silk', '真丝']);
  assert.ok(guard.cold && guard.layering_required);
  assert.equal(
    deriveWeatherGuardrails({ temp_min_c: 19, temp_max_c: 27 })
      .layering_required,
    true,
  );
  const hot = deriveWeatherGuardrails({ temp_min_c: 20, temp_max_c: 27 });
  assert.equal(hot.hot, true);
  assert.equal(hot.layering_required, false);
  assert.ok(deriveWeatherGuardrails({ condition: 'heavy_rain' }).rain);
  assert.throws(() => normalizeWeatherContext({ date: '2026-02-29' }));
  assert.throws(() =>
    normalizeWeatherContext({ temp_min_c: 25, temp_max_c: 21 }),
  );
});

test('manual adapter never invokes transport, provider failure falls back locally', async () => {
  let calls = 0;
  const fetchImpl = async () => {
    calls++;
    throw Error('unavailable');
  };
  const expected = normalizeWeatherContext(rain);
  assert.deepEqual(
    await createWeatherAdapter({ fetchImpl }).getWeather(rain),
    expected,
  );
  assert.equal(calls, 0);
  assert.deepEqual(
    await createWeatherAdapter({ provider: 'test', fetchImpl }).getWeather(
      rain,
    ),
    expected,
  );
  assert.equal(calls, 1);
  const live = createWeatherAdapter({
    provider: 'test',
    fetchImpl: async (request) => ({
      json: async () => ({ ...rain, city: request.city, condition: 'sunny' }),
    }),
  });
  const result = await live.getWeather(rain);
  assert.equal(result.source, 'provider');
  assert.equal(result.condition, 'sunny');
});

test('07:00 briefing recognizes client meeting, avoids suede and silk, offers owned alternative', () => {
  const input = {
    wardrobe,
    weather: rain,
    calendarEvents: [{ title: '下午客户项目汇报' }, '晚间聚餐'],
  };
  const result = runDailyOutfitBriefing(input);
  assert.deepEqual(runDailyOutfitBriefing(input), result);
  assert.equal(result.calendar.formality, 'smart');
  assert.equal(result.outfit.scene, 'meeting');
  assert.match(result.rationale, /聚餐/);
  assert.ok(result.warnings.some((w) => /衣橱.*麂皮鞋/.test(w)));
  assert.match(result.weather_card.updated_at, /07:00/);
  assertCard(result.weather_card, 'WeatherCard');
  assertCard(result.outfit_card, 'OutfitCard');
  const ownedGarmentIds = ['tee', 'shirt', 'pants', 'loafers', 'shell', 'bag'];
  for (const outfit of [result.outfit, result.alternative]) {
    assert.equal(validateOutfit(outfit, { ownedGarmentIds }).owned_count, 5);
    assert.ok(outfit.items.every((g) => g.source === 'owned'));
  }
  assert.equal(
    result.outfit.items.find((g) => g.slot === 'top').ref_id,
    'shirt',
  );
  assert.notDeepEqual(result.outfit.items, result.alternative.items);
});

test('empty and partial wardrobes avoid invented pieces and false alternatives', () => {
  const empty = runDailyOutfitBriefing({
    wardrobe: unavailable,
    weather: rain,
  });
  assert.equal(empty.outfit, null);
  assert.equal(empty.outfit_card.status, 'empty');
  const partial = runDailyOutfitBriefing({
    wardrobe: [shirt],
    weather: rain,
    calendarEvents: ['晚间聚餐'],
  });
  assert.equal(partial.calendar.formality, 'relaxed_polished');
  assert.equal(partial.outfit_card.status, 'partial');
  assert.equal(partial.alternative, null);
});

test('buyer filters invalid and over-cap prices, prioritizes gaps, validates cards and total', () => {
  const invalid = [null, -1, 1.5, '100', 50001, Infinity].map((p, i) =>
    product('bad' + i, 'coat', p),
  );
  const result = runWeeklyPersonalBuyer({
    now,
    wardrobe: [tee, trousers],
    budgetFen: 50000,
    candidateProducts: [
      ...invalid,
      product('duplicate', 'bottom', 1),
      product('loafers', 'shoes', 30000),
      product('shoe', 'shoes', 32000),
      product('bag', 'bag', 20000),
      product('white', 'top', 24000, 'white'),
    ],
  });
  assert.deepEqual(
    result.shortlist.map((p) => p.external_id),
    ['loafers', 'bag'],
  );
  assert.ok(
    result.gaps.some(
      (g) => g.category === 'top' && g.reason === 'missing_neutral',
    ),
  );
  assert.equal(result.known_subtotal_fen, 50000);
  assert.equal(result.product_cards.length, 2);
  result.product_cards.forEach((c) => assertCard(c, 'ProductCard'));
  assertCard(result.task_card, 'TaskCard');
});

test('unsafe budgets, non-fen money and malformed schedules are rejected', () => {
  for (const budgetFen of [
    -1,
    0.1,
    null,
    '50000',
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    for (const fn of [diagnoseWardrobe, runWeeklyPersonalBuyer])
      assert.throws(() => fn({ budgetFen }), { code: 'invalid_money_fen' });
    assert.throws(() =>
      validateScheduleConfig({
        ...watch,
        conditions: { max_price_fen: budgetFen },
      }),
    );
  }
  for (const patch of [
    { kind: 'other' },
    { enabled: 1 },
    { cron_or_time: '24:00' },
    { cron_or_time: 'every_0h' },
    { timezone: 'Mars/Olympus' },
    { conditions: { price: 10 } },
    { conditions: { filters: { budget_fen: 1.75 } } },
    { conditions: { match_garment_ids: 'pants' } },
    { conditions: [] },
  ])
    assert.throws(() => validateScheduleConfig({ ...daily, ...patch }));
  for (const kind of SCHEDULE_KINDS)
    assert.equal(
      validateScheduleConfig({ ...daily, kind }).timezone,
      'Asia/Shanghai',
    );
});

test('daily, weekly, cron, interval and due schedules use exact instants', () => {
  assert.equal(
    computeNextRunAt(daily, '2026-12-14T22:59:59Z'),
    '2026-12-14T23:00:00.000Z',
  );
  assert.equal(
    computeNextRunAt(daily, '2026-12-14T23:00:00Z'),
    '2026-12-15T23:00:00.000Z',
  );
  for (const cron_or_time of ['FRI 19:00', '0 19 * * 5'])
    assert.equal(
      computeNextRunAt({ ...daily, cron_or_time }, now),
      '2026-12-18T11:00:00.000Z',
    );
  assert.equal(computeNextRunAt(watch, now), '2026-12-15T06:00:00.000Z');
  assert.equal(computeNextRunAt({ ...daily, enabled: false }, now), null);
  const due = { ...daily, enabled: true, next_run_at: now };
  assert.deepEqual(
    evaluateDueSchedules(
      [
        due,
        { ...due, enabled: false },
        { ...due, next_run_at: null },
        { ...due, next_run_at: 'invalid' },
        { ...due, next_run_at: computeNextRunAt(daily, now) },
      ],
      now,
    ),
    [due],
  );
});

test('zone transitions skip a nonexistent clock time and find the second repeated time', () => {
  const zone = {
    ...daily,
    timezone: 'America/New_York',
    cron_or_time: '02:30',
  };
  assert.equal(
    computeNextRunAt(zone, '2026-03-08T05:30Z'),
    '2026-03-09T06:30:00.000Z',
  );
  assert.equal(
    computeNextRunAt({ ...zone, cron_or_time: '01:30' }, '2026-11-01T05:45Z'),
    '2026-11-01T06:30:00.000Z',
  );
});

test('delegation matches a ¥500 dark brown leather jacket with black trousers only once', () => {
  const candidates = [
    jacket,
    jacket,
    ...[
      { price_fen: 50001 },
      { price_fen: '50000' },
      { price_fen: 49999.5 },
      { price_fen: null },
      { color: 'black' },
      { category: 'bottom' },
      { title: '深棕色风衣' },
      { currency: 'USD' },
    ].map((patch, i) => ({ ...jacket, external_id: 'x' + i, ...patch })),
  ];
  const args = {
    schedule: watch,
    wardrobe: [trousers],
    candidateProducts: candidates,
    now,
  };
  const match = evaluateDelegationWatch(args);
  assert.equal(match.triggered, true);
  assert.deepEqual(match.matched_products, [jacket]);
  assert.match(match.notification_summary, /¥500/);
  assertCard(match.task_card, 'TaskCard');
  for (const patch of [
    { seenExternalIds: ['p1'] },
    { wardrobe: [] },
    { wardrobe: [{ ...trousers, lifecycle_state: 'care' }] },
    { wardrobe: [{ ...trousers, category: 'coat' }] },
    { schedule: { ...watch, enabled: false } },
  ]) {
    const miss = evaluateDelegationWatch({ ...args, ...patch });
    assert.equal(miss.triggered, false);
    assertCard(miss.task_card, 'TaskCard');
  }
});

test('watch honors the tightest cap and infers category from a normalized product title', () => {
  const snapshot = {
    external_id: 'listing',
    title: '深棕色皮衣',
    price_fen: 50000,
  };
  const args = {
    schedule: watch,
    wardrobe: [trousers],
    candidateProducts: [snapshot],
    now,
  };
  assert.ok(evaluateDelegationWatch(args).triggered);
  const schedule = {
    ...watch,
    conditions: { ...watch.conditions, budget_fen: 49999 },
  };
  assert.equal(evaluateDelegationWatch({ ...args, schedule }).triggered, false);
  assert.throws(() =>
    validateScheduleConfig({ ...watch, conditions: { maxPriceFen: 50000 } }),
  );
});

test('hot days without rain skip a coat, and tight luggage limits preserve rain gear', () => {
  const hot = { temp_min_c: 27, temp_max_c: 32, condition: 'sunny' };
  const plan = planTravelPacking({
    days: 1,
    wardrobe,
    dailyWeather: [hot],
    now,
  });
  assert.ok(!plan.capsule.some((g) => g.category === 'coat'));
  assert.deepEqual(plan.missing_essentials, []);
  const mixed = planTravelPacking({
    days: 2,
    wardrobe,
    maxItems: 5,
    dailyWeather: [hot, rain],
    now,
  });
  assert.equal(mixed.reuse_counts.shell, 1);
  assert.deepEqual(mixed.missing_essentials, []);
});

test('Tokyo capsule covers five days within seven items with accurate reuse counts', () => {
  const plan = planTravelPacking({
    destination: '东京',
    days: 5,
    maxItems: 7,
    wardrobe,
    dailyWeather: [
      rain,
      { condition: 'sunny', temp_min_c: 20, temp_max_c: 28 },
    ],
    activities: ['客户会议', '观光'],
    now,
  });
  assertCard(plan.calendar_card, 'CalendarCard');
  assert.equal(plan.day_by_day.length, 5);
  assert.ok(plan.capsule.length <= 7);
  assert.deepEqual(plan.missing_essentials, []);
  const counts = {};
  for (const [i, day] of plan.day_by_day.entries()) {
    assert.equal(day.day, i + 1);
    assert.equal(day.garment_ids.length, 5);
    for (const id of day.garment_ids) {
      assert.ok(plan.packed_garment_ids.includes(id));
      assert.ok(!unavailable.some((g) => g.id === id));
      counts[id] = (counts[id] ?? 0) + 1;
    }
  }
  assert.equal(counts.loafers, 5);
  assert.deepEqual(plan.reuse_counts, counts);
  assert.ok(!plan.day_by_day[0].garment_ids.includes('silk'));
});

test('packing flags unavailable rain gear without adding fictional items', () => {
  const plan = planTravelPacking({
    destination: '东京',
    wardrobe: [shirt, trousers, suede, ...unavailable],
    maxItems: 3,
    dailyWeather: [rain],
    now,
  });
  assert.ok(plan.missing_essentials.includes('防水鞋'));
  assert.ok(plan.missing_essentials.includes('轻便防水外套'));
  assert.deepEqual(plan.packed_garment_ids, ['shirt', 'pants', 'suede']);
  assert.equal(plan.calendar_card.status, 'partial');
  assert.throws(() => planTravelPacking({ days: 0 }));
});

test('diagnosis detects duplicates, hard-to-style and idle items, and optimizes a ¥300 basket', () => {
  const second = { ...shirt, id: 'second', color: 'white', wear_count: 0 };
  const input = {
    now,
    wardrobe: [shirt, second, trousers, ...unavailable],
    wearFeedback: [{ garment_id: 'second', rating: 1 }],
    candidateProducts: [
      product('expensive', 'shoes', 30000),
      product('boots', 'shoes', 18000),
      product('other', 'shoes', 20000),
      product('jacket', 'coat', 12000),
      product('bag', 'bag', 30001),
      product('unknown', 'bag', null),
      product('pants', 'bottom', 1),
    ],
  };
  const result = diagnoseWardrobe(input);
  assert.deepEqual(result.category_balance.counts, {
    top: 2,
    bottom: 1,
    coat: 0,
    shoes: 0,
    bag: 0,
  });
  assert.equal(result.category_balance.ratios.top, 2 / 3);
  assert.equal(result.palette.concentration, 2 / 3);
  assert.ok(result.palette.missing_accents);
  assert.deepEqual(result.duplicate_clusters[0].garment_ids, [
    'shirt',
    'second',
  ]);
  assert.deepEqual(result.idle_garment_ids, ['second']);
  assert.equal(result.hard_to_style[0].garment_id, 'second');
  assert.ok(result.missing_basics.some((g) => g.category === 'shoes'));
  assert.equal(result.upgrade_plan.known_subtotal_fen, 30000);
  assert.deepEqual(
    result.upgrade_plan.recommendations.map((p) => p.external_id),
    ['boots', 'jacket'],
  );
  assert.equal(result.upgrade_plan.estimated_new_outfit_count, 4);
  assertCard(result.report_card, 'ReportCard');
  const limited = diagnoseWardrobe({ ...input, budgetFen: 29999 });
  assert.ok(limited.upgrade_plan.known_subtotal_fen <= 29999);
  assert.equal(limited.upgrade_plan.recommendations.length, 1);
});

test('optimizer prioritizes missing footwear over a coat and bag that unlock no outfits', () => {
  const result = diagnoseWardrobe({
    now,
    wardrobe: [shirt, trousers],
    candidateProducts: [
      product('shoes', 'shoes', 30000),
      product('coat', 'coat', 15000),
      product('bag', 'bag', 15000),
    ],
  });
  assert.deepEqual(
    result.upgrade_plan.recommendations.map((p) => p.category),
    ['shoes'],
  );
  assert.equal(result.upgrade_plan.estimated_new_outfit_count, 1);
});

test('optimizer can trade a single high score for two complementary purchases', () => {
  const result = diagnoseWardrobe({
    now,
    wardrobe: [shirt, trousers],
    candidateProducts: [
      product('expensive', 'shoes', 30000),
      product('red', 'shoes', 15000, 'red'),
      product('bag', 'bag', 15000),
    ],
  });
  assert.deepEqual(
    result.upgrade_plan.recommendations.map((p) => p.external_id),
    ['red', 'bag'],
  );
  assert.equal(result.upgrade_plan.estimated_new_outfit_count, 2);
});

test('idle detection handles exact 90-day boundary, wear counts and high-wear favorites', () => {
  const old = { ...tee, last_worn_at: new Date(+now - 90 * 86400000 - 1) };
  const recent = { ...shirt, last_worn_at: new Date(+now - 90 * 86400000) };
  const closet = [
    idle,
    old,
    recent,
    { ...trousers, id: 'less', wear_count: 2 },
    trousers,
    shoes,
    ...unavailable,
  ];
  assert.deepEqual(
    diagnoseWardrobe({ wardrobe: closet, now }).idle_garment_ids,
    ['idle', 'tee'],
  );
  const plans = buildIdleActivationPlan({ wardrobe: closet, limit: 1, now });
  assert.equal(plans.length, 1);
  assert.deepEqual(plans[0].favorite_garment_ids, ['pants', 'loafers']);
  assert.equal(validateOutfit(plans[0].outfit).owned_count, 3);
});

test('wear revives an idle item and care emits an alert without mutating input', () => {
  const active = transitionGarmentLifecycle(idle, { wornAt: now });
  assert.equal(active.lifecycle_state, 'active');
  assert.equal(active.wear_count, 4);
  assert.equal(active.last_worn_at, now.toISOString());
  const care = transitionGarmentLifecycle(active, {
    nextState: 'care',
    careNote: '送洗',
  });
  assert.equal(care.care_alert, '送洗');
  assert.equal(care.lifecycle_state, 'care');
  assert.equal(
    transitionGarmentLifecycle(care, { nextState: 'active' }).care_alert,
    null,
  );
  assert.throws(() => transitionGarmentLifecycle(care, { wornAt: now }));
  assert.throws(() =>
    transitionGarmentLifecycle(active, { nextState: 'lost' }),
  );
  assert.throws(() =>
    transitionGarmentLifecycle(active, { wornAt: 'bad date' }),
  );
});
