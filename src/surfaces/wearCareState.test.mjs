import test from 'node:test';
import assert from 'node:assert/strict';
import { thresholdValue, wearCycle } from './wearCareState.ts';

const knit = {
  lifecycle_state: 'active',
  wear_count: 24,
  wear_since_care: 2,
  care_wear_threshold: 3,
  care_due: false,
};

test('threshold input only accepts whole wear counts from 1 to 100', () => {
  for (const value of ['1', '03', '100']) assert.equal(thresholdValue(value), Number(value));
  for (const value of ['', '0', '101', '-1', '2.5', '1e1', ' ', '3次'])
    assert.equal(thresholdValue(value), undefined);
});

test('the cycle uses the current wash period, not lifetime or seasonal stats', () => {
  const before = wearCycle(knit);
  assert.equal(before.count, 2);
  assert.equal(before.limit, 3);
  assert.equal(before.due, false);
  assert.equal(Math.round(before.progress), 67);
  assert.equal(wearCycle({ wear_count: 24 }), null);
});

test('a reminder appears only when due, and progress stays full until care', () => {
  assert.equal(wearCycle({ ...knit, wear_since_care: 3 }).due, false);
  const due = { ...knit, wear_since_care: 3, care_due: true };
  assert.equal(wearCycle(due).due, true);
  assert.equal(wearCycle({ ...due, wear_since_care: 4 }).progress, 100);
  assert.equal(wearCycle({ ...due, care_wear_threshold: null }).due, false);
  assert.equal(wearCycle({ ...due, lifecycle_state: 'archived' }), null);
  const washing = wearCycle({ ...due, lifecycle_state: 'care' });
  assert.equal(washing.due, false);
  assert.equal(washing.paused, true);
  const returned = wearCycle({ ...knit, wear_since_care: 0 });
  assert.equal(returned.count, 0);
  assert.equal(returned.progress, 0);
  assert.equal(returned.limit, 3);
  assert.equal(returned.due, false);
});
