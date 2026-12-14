import test from 'node:test';
import assert from 'node:assert/strict';
import '../tryon-ikawn/offline-guard.mjs';
import { U1, U2, syntheticCatalog } from '../domain/fixtures-i0.mjs';
import { createStoreVisits, Shortlist } from './instore-visit.mjs';
import { createCirculation, compareGap } from './garment-circulation.mjs';

test('S15 in-store candidate, price and tag checks, movement and home preview', () => {
  const v = createStoreVisits();
  const g = syntheticCatalog().garments;
  const before = structuredClone(g);
  const item = {
    snapshotId: 'a',
    store: 'A',
    tagRef: 'tag',
    photoRef: 'photo',
    styleCode: 'grey',
    tagStyleCode: 'grey',
    priceMinor: 29000,
    tagPriceMinor: 29000,
    sizeLabel: 'L',
    movement: '抬手肩紧',
    comfort: '略扎',
    tightness: '偏紧',
  };
  v.record(U1, item);
  v.record(U1, {
    ...item,
    snapshotId: 'b',
    store: 'B',
    priceMinor: 22000,
    tagStyleCode: 'blue',
    movement: '蹲坐自如',
  });
  const card = v.compare(U1, ['a', 'b']);
  assert.equal(card.type, 'ComparisonCard');
  assert.deepEqual(
    card.items.map((i) => [
      i.styleCheck,
      i.priceCheck,
      i.priceMinor,
      i.movement,
    ]),
    [
      ['matched', 'matched', 29000, '抬手肩紧'],
      ['mismatch', 'mismatch', 22000, '蹲坐自如'],
    ],
  );
  assert.deepEqual(v.preview(U1, 'b', [g.get('g-black')]).items, [
    { kind: 'candidate', snapshotId: 'b' },
    { kind: 'owned', garmentId: 'g-black' },
  ]);
  assert.deepEqual(g, before);
  assert.throws(() => v.compare(U2, ['a', 'b']), /NOT_FOUND/);
});
test('S16 shortlist only supports add, remove and prioritize', () => {
  const s = new Shortlist();
  for (const id of ['a', 'b', 'a']) s.update(U1, 'add', id);
  assert.deepEqual(s.update(U1, 'prioritize', 'b', 1), ['b', 'a']);
  assert.deepEqual(s.update(U1, 'remove', 'b'), ['a']);
  assert.deepEqual(s.list(U2), []);
  assert.throws(
    () => s.update(U1, 'checkout', 'a'),
    /INVALID_SHORTLIST_ACTION/,
  );
});
test('S19 gap cost, availability, deduped reminder, late return and revocation', () => {
  const card = compareGap({
    gapId: 'coat',
    wears: 2,
    costs: { buy: 20000, borrow: 0, rent: 5000 },
  });
  assert.deepEqual(
    card.paths.map((p) => p.perWearMinor),
    [10000, 0, 2500, null],
  );
  let now = 1;
  const c = createCirculation({ now: () => now });
  c.register(syntheticCatalog().garments.get('g-grey'));
  const change = (availability, args) =>
    c.transition(U1, 'g-grey', {
      availability,
      revision: c.state(U1, 'g-grey').revision,
      ...args,
    });
  for (const state of ['in_laundry', 'altering']) {
    change(state);
    assert.deepEqual(c.today(U1), []);
    change('available');
    assert.deepEqual(c.today(U1), ['g-grey']);
  }
  change('lent', { loanId: 'l1', dueAt: 2, reminderConsent: true });
  assert.deepEqual(c.today(U1), []);
  assert.deepEqual(c.reminders(U1), []);
  now = 2;
  assert.equal(c.reminders(U1).length, 1);
  assert.deepEqual(c.reminders(U1), []);
  assert.throws(() => c.confirmReturn(U2, 'l1'), /NOT_FOUND/);
  assert.throws(() => change('available'), /INVALID_TRANSITION/);
  c.confirmReturn(U1, 'l1');
  assert.deepEqual(c.today(U1), ['g-grey']);
  assert.equal(c.isDue(U1, 'l1'), false);
  change('lent', { loanId: 'l2', dueAt: 3, reminderConsent: true });
  c.confirmReturn(U1, 'l1');
  assert.deepEqual(c.today(U1), []);
  c.revoke(U1, 'l2');
  now = 3;
  assert.deepEqual(c.reminders(U1), []);
  c.confirmReturn(U1, 'l2');
  change('resold');
  assert.deepEqual(c.today(U1), []);
  assert.throws(() => change('available'), /INVALID_TRANSITION/);
});
