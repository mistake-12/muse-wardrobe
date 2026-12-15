import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDiscoverWeights,
  DISCOVER_BASE_WEIGHTS,
} from '../domain/index.mjs';
import {
  extractGarmentsFromNote,
  fuseInspirationWithWardrobeAndProducts,
  rankDiscoverFeed,
  aggregateTrends,
} from './discover.mjs';
const note = {
  id: 'abcdef0123456789abcdef01',
  author: '小禾',
  title: '秋日通勤 米白棉衬衫 + 深蓝直筒裤',
  desc: '卡其风衣搭黑色乐福鞋',
  tags: ['棕色托特包', '都市极简'],
  style_id: 'city',
  liked_count: 432,
};
const wardrobe = [
  { id: 'a', category: 'top', color: '米白' },
  { id: 'b', category: 'bottom', color: '深蓝' },
  { id: 'c', category: 'coat', lifecycle_state: 'care' },
  { id: 'd', category: 'bag', lifecycle_state: 'archived' },
];
test('garment parsing and fused hotspots separate owned, purchasable and missing items', () => {
  const slots = extractGarmentsFromNote(note);
  assert.equal(slots.length, 5);
  assert.equal(slots[0].material, '棉');
  assert.equal(slots[1].color, '深蓝');
  assert.ok(
    slots.every(
      (s) =>
        s.x >= 0 && s.x <= 100 && s.y >= 0 && s.y <= 100 && s.keywords.length,
    ),
  );
  const card = fuseInspirationWithWardrobeAndProducts({
    note,
    wardrobeGarments: wardrobe,
    candidateProducts: [
      { id: 'p', title: '风衣', price_fen: 19005 },
      { id: 'q', title: '乐福鞋', price: '12.09' },
      { id: 'r', title: '衬衫', price_fen: 10000 },
    ],
  });
  assert.equal(card.matched_owned_count, 2);
  assert.deepEqual(card.matched_slots, ['top', 'bottom']);
  assert.equal(card.candidate_count, 2);
  assert.equal(card.added_budget_fen, 20214);
  assert.deepEqual(card.missing_slots, ['bag']);
  assert.equal(card.hotspots[2].action.id, 'open_product');
  assert.equal(card.source_platform, 'xiaohongshu');
  assert.ok(card.source_url.endsWith(note.id));
  assert.ok(
    card.candidate_products.every(
      (p) => Number.isInteger(p.price_fen) && !p.owned,
    ),
  );
  const unknown = fuseInspirationWithWardrobeAndProducts({
    note,
    candidateProducts: [{ id: 'x', title: '风衣' }],
  });
  assert.equal(unknown.replica.added_budget_fen, null);
  assert.equal(unknown.replica.cost_complete, false);
});
test('weight slider moves ranking with transparent raw factors at 0, 0.5 and 1', () => {
  const items = [
    {
      id: 'familiar',
      signals: {
        style_match: 1,
        behavior_history: 1,
        exploration: 0,
        community_heat: 0,
      },
    },
    {
      id: 'fresh',
      signals: {
        style_match: 0.6,
        behavior_history: 0.4,
        exploration: 1,
        community_heat: 0.5,
      },
    },
  ];
  const winners = [];
  for (const explorationRatio of [0, 0.5, 1]) {
    const list = rankDiscoverFeed({ items, explorationRatio });
    winners.push(list[0].id);
    for (const item of list) {
      const weights = item.applied_weights;
      assert.deepEqual(
        weights,
        explorationRatio === 0.5
          ? DISCOVER_BASE_WEIGHTS
          : computeDiscoverWeights(explorationRatio),
      );
      assert.ok(
        Math.abs(Object.values(weights).reduce((a, b) => a + b) - 1) < 1e-8,
      );
      assert.equal(Object.keys(item.score_breakdown).length, 6);
      const expected = Object.entries(weights).reduce(
        (sum, [k, w]) => sum + w * item.score_breakdown[k],
        0,
      );
      assert.ok(Math.abs(item.score - expected) < 1e-6);
      assert.equal(item.exploration_ratio, explorationRatio);
    }
  }
  assert.deepEqual(winners, ['familiar', 'familiar', 'fresh']);
  assert.throws(() => rankDiscoverFeed({ explorationRatio: 2 }));
});
test('derive scores from real note metadata, weather, closet, style DNA and behavior; filter five tabs', () => {
  const items = [
    note,
    { id: 'j', style_id: 'sport', title: '夏日', saved: true },
    { id: 'p', platform: 'taobao' },
  ];
  const feed = (subTab) =>
    rankDiscoverFeed({
      items,
      subTab,
      wardrobe,
      styleProfile: { style_dna: [{ id: 'city', score: 95 }] },
      weather: { season: 'autumn' },
      behavior: { liked_ids: [note.id] },
    });
  const [first] = feed('for_you');
  assert.equal(first.id, note.id);
  assert.equal(first.score_breakdown.style_match, 0.95);
  assert.equal(first.score_breakdown.wardrobe_compatibility, 0.4);
  assert.equal(first.score_breakdown.behavior_history, 1);
  assert.equal(first.score_breakdown.season_weather, 1);
  assert.ok(first.score_breakdown.community_heat > 0);
  assert.deepEqual(
    feed('seasonal').map((n) => n.id),
    [note.id],
  );
  assert.deepEqual(
    feed('styles').map((n) => n.group_id),
    ['city', 'sport'],
  );
  assert.deepEqual(
    feed('shop').map((n) => n.id),
    ['p'],
  );
  assert.deepEqual(
    feed('saved').map((n) => n.id),
    ['j'],
  );
  assert.throws(() => feed('other'));
});
test('trend evidence respects style and season, preserves credit and yields wearable tips', () => {
  const result = aggregateTrends({
    styleId: 'city',
    notes: [note, { ...note, title: '夏日穿搭' }, { style_id: 'sport' }],
    hotSearches: [{ searchWord: '风衣叠穿' }],
  });
  assert.equal(result.sample_count, 1);
  assert.equal(result.trending_styles[0].id, 'city');
  assert.ok(result.hot_silhouettes.some((s) => s.name === '直筒'));
  assert.ok(
    result.palette_swatches.some(
      (c) => c.name === '米白' && c.hex.startsWith('#'),
    ),
  );
  assert.ok(result.rising_keywords.includes('风衣叠穿'));
  assert.equal(result.sample_notes[0].author, '小禾');
  assert.ok(result.adaptation_tips.length);
});
