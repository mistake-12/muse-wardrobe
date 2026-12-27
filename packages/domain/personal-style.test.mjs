import test from 'node:test';
import assert from 'node:assert/strict';
import { runDailyOutfitBriefing, runWeeklyPersonalBuyer } from '../scheduler/daily.mjs';
import { generateThreeTierOutfits } from '../qoder/lumi-engine.mjs';
import { replaceStyling, stylistHints } from './personal-style.mjs';

const item = (id, category, name) => ({ id, category, name });
const wardrobe = [
  item('short', 'top', '短袖亚麻上衣'),
  item('knit', 'top', '羊毛针织衫'),
  item('work', 'top', '通勤衬衫'),
  item('slim', 'bottom', '修身裤'),
  item('wide', 'bottom', '直筒长裤'),
  item('light', 'shoes', '休闲鞋'),
  item('rain', 'shoes', '防水鞋'),
  item('layer', 'coat', '防风外套'),
];
const candidateProducts = [
  {
    ...item('bag', 'bag', '黑色手提包'),
    title: '黑色手提包',
    external_id: 'bag',
    currency: 'CNY',
    price_fen: 9901,
  },
];
const profile = (base_profile) => ({ base_profile });
const pick = (outfit, slot) => outfit.items.find((i) => i.slot === slot)?.ref_id;

test('daily and three-tier looks use declared scene, fit, climate and temperature', () => {
  const styleProfile = profile({
    default_scene: 'commute',
    body_focus: ['hips'],
    climate: 'rainy',
    usual_temp_c: 20,
  });
  const input = { wardrobe, styleProfile };
  for (const look of [
    runDailyOutfitBriefing(input).outfit,
    generateThreeTierOutfits(input).outfits[0],
  ]) {
    assert.equal(look.scene, 'commute');
    assert.equal(pick(look, 'top'), 'work');
    assert.equal(pick(look, 'bottom'), 'wide');
    assert.equal(pick(look, 'shoes'), 'rain');
  }
  const summer = { ...input, weather: { city: '厦门', temp_max_c: 30, temp_min_c: 28 } };
  const look = runDailyOutfitBriefing(summer).outfit;
  assert.equal(pick(look, 'top'), 'short');
  assert.equal(pick(look, 'coat'), undefined);
  assert.equal(pick(look, 'shoes'), 'light');
  const locked = generateThreeTierOutfits({ ...summer, lockedSlots: { coat: 'layer' } });
  assert.ok(locked.outfits.every((o) => pick(o, 'coat') === 'layer'));
});

test('temperature sensitivity affects selection without changing the displayed reading', () => {
  const result = runDailyOutfitBriefing({
    wardrobe,
    styleProfile: profile({ usual_temp_c: 16, thermal_preference: 'cold_sensitive' }),
  });
  assert.equal(result.weather.temp_min_c, 16);
  assert.equal(pick(result.outfit, 'top'), 'knit');
  assert.ok(result.guardrails.layering_required);
  const warm = runDailyOutfitBriefing({
    wardrobe,
    styleProfile: profile({ usual_temp_c: 24, thermal_preference: 'heat_sensitive' }),
  });
  assert.equal(pick(warm.outfit, 'coat'), undefined);
  assert.equal(warm.weather.temp_max_c, 24);
});

test('every purchase respects the stricter cap in fen, zero disables new items', () => {
  for (const [personal, requested, buy] of [
    [9901, 10000, true],
    [9900, 10000, false],
    [12000, 9900, false],
    [0, 10000, false],
  ]) {
    const input = {
      wardrobe,
      candidateProducts,
      styleProfile: profile({ budget_max_fen: personal }),
    };
    const result = generateThreeTierOutfits({ ...input, maxAddedBudgetFen: requested });
    assert.equal(
      result.outfits.some((o) => o.candidate_count),
      buy,
    );
    const weekly = runWeeklyPersonalBuyer({ ...input, budgetFen: requested });
    assert.equal(weekly.budget_fen, Math.min(personal, requested));
    assert.equal(Boolean(weekly.shortlist.length), buy);
  }
});

test('clearing the model leaves other profile fields and excludes raw identifiers from stylist hints', () => {
  const original = {
    commute_style: '轻松',
    city: '北京',
    body_focus: ['waist'],
    budget_max_fen: 0,
  };
  const hints = stylistHints(original);
  assert.equal(hints.max_added_budget_fen, 0);
  assert.equal(hints.city, undefined);
  assert.equal(hints.body_focus, undefined);
  assert.deepEqual(replaceStyling(original, {}), { commute_style: '轻松' });
  assert.equal(original.city, '北京');
});
