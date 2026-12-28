import assert from 'node:assert/strict';
import test from 'node:test';
import {
  demoStyling,
  hasStyling,
  ownedPieces,
  parseStylingNumbers,
  stylingOutfit,
  stylingWire,
} from './personalStyling.ts';

test('profile serialization preserves real zeros and never rounds invalid monetary input', () => {
  const values = parseStylingNumbers('0', '0.00');
  assert.deepEqual(values, { usualTempC: 0, budgetMaxFen: 0 });
  assert.equal(hasStyling({ budgetMaxFen: 0 }), true);
  assert.equal(hasStyling({ city: '  ', bodyFocus: [] }), false);
  assert.deepEqual(JSON.parse(JSON.stringify(stylingWire(values))), {
    usual_temp_c: 0,
    budget_max_fen: 0,
  });
  assert.equal(parseStylingNumbers('-10', '19.99').budgetMaxFen, 1999);
  for (const value of ['-1', '3.499', 'NaN', '1e3']) {
    assert.throws(() => parseStylingNumbers('', value));
  }
  assert.throws(() => parseStylingNumbers('61', '0'));
});

test('demo and live draft adoption reject unavailable items and preserve explicit locks', () => {
  const wardrobe = [
    { id: 'a', category: 'top', name: '羊毛衫', lifecycleState: 'active' },
    { id: 'b', category: 'top', name: '轻薄短袖', lifecycleState: 'active' },
    { id: 'c', category: 'bottom', name: '直筒裤', lifecycleState: 'idle' },
    { id: 'd', category: 'shoes', name: '鞋', lifecycleState: 'archived' },
  ];
  const warm = demoStyling({ usualTempC: 30 }, wardrobe);
  assert.deepEqual(warm.map((g) => g.id), ['b', 'c']);
  const look = { items: warm.map((g) => ({ refId: g.id, slot: g.category, source: 'owned' })) };
  const next = stylingOutfit(ownedPieces(look, wardrobe), { top: 'a', coat: 'old' }, ['top']);
  assert.equal(next.top, 'a');
  assert.equal(next.bottom, 'c');
  assert.equal(next.coat, '');
  for (const extra of [
    { refId: 'd', slot: 'shoes', source: 'owned' },
    { refId: 'a', slot: 'top', source: 'candidate_product' },
    { refId: 'a', slot: 'top', source: 'owned' },
  ]) {
    assert.deepEqual(ownedPieces({ items: [...look.items, extra] }, wardrobe), []);
  }
});
