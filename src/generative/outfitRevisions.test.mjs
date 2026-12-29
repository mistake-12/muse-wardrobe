import assert from 'node:assert/strict';
import test from 'node:test';
import { collectLatestOutfit } from './outfitRevisions.ts';

test('Lumi replaces the top on the original tab and ignores stale replies', () => {
  const tabs = new Map();
  const a = {id: 'a', revision: 1, items: [{slot: 'top', refId: 'tee'}]};
  const b = {...a, id: 'b'};
  const revised = {...a, revision: 2, items: [{slot: 'top', refId: 'knit'}]};
  for (const look of [a, b, revised, a]) collectLatestOutfit(tabs, look);
  assert.deepEqual([...tabs.values()], [revised, b]);
});

test('cards without IDs remain separated by tier and title', () => {
  const tabs = new Map();
  const a = {tier: 'safe', title: 'A', revision: 1};
  const b = {...a, tier: 'breakthrough'};
  const c = {...a, title: 'C'};
  for (const look of [a, b, c, a]) collectLatestOutfit(tabs, look);
  assert.deepEqual([...tabs.values()], [a, b, c]);
});
