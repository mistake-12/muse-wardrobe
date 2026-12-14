import test from 'node:test';
import assert from 'node:assert/strict';
import { styleReport, convertReport, growthPlan } from './index.mjs';
import { U1, U2 } from '../domain/fixtures-i0.mjs';
const garments = Array.from({ length: 12 }, (_, i) => ({
  id: 'g' + i,
  owner: U1,
  availability: 'available',
  color: '黑',
  category: 'top',
}));
const event = (type, id, n, actually_worn = true) => ({
  type,
  id,
  owner: U1,
  at: '2026-09-10T00:00Z',
  garmentIds: ['g' + n],
  actually_worn,
});
const base = {
  owner: U1,
  garments,
  periodStart: '2026-09-01',
  periodEnd: '2026-11-30',
  timezone: 'Asia/Shanghai',
  needs: ['coat', 'top'],
};
test('S09 M28 distinct event classes, tombstones, owner and period isolation, missing vs idle', () => {
  const wear = [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 4].map((n, i) =>
    event('wear_feedback', 'wear' + i, n),
  );
  const events = [
    ...wear,
    ...wear,
    ...['purchased', 'generated', 'saved', 'adopted', 'owned'].map((type) =>
      event(type, 'same', 7),
    ),
    event('wear_feedback', 'no1', 5, false),
    event('wear_feedback', 'no2', 6, false),
    { ...event('wear_feedback', 'foreign', 7), owner: U2 },
    event('wear_feedback', 'deleted', 7),
    { ...event('wear_feedback', 'deleted', 7), deletedAt: 'today' },
    { ...event('wear_feedback', 'future', 7), at: '2026-11-30T16:00:00Z' },
  ];
  const report = styleReport({ ...base, events });
  const m = report.metrics;
  assert.equal(m.verifiedWearEventCount, 14);
  assert.equal(m.coverage, 5 / 12);
  assert.deepEqual(m.idle, ['g5', 'g6']);
  assert.equal(m.unrecorded.length, 5);
  assert.equal(m.highFrequency[0].count, 6);
  assert.deepEqual(m.purchasedWithoutWear, ['g7']);
  assert.deepEqual(m.gaps, ['coat']);
  assert.equal(report.comparison.status, 'insufficient_baseline');
  assert.equal(convertReport(report, 'challenge').weeks.length, 12);
  assert.equal(convertReport(report, 'sourcing')[0].category, 'coat');
  assert.deepEqual(convertReport(report, 'checklist').reuse, m.reuse);
  const previous = styleReport({
    ...base,
    periodStart: '2025-09-01',
    periodEnd: '2025-11-30',
    events: [{ ...wear[0], at: '2025-09-09' }],
  });
  assert.equal(
    styleReport({ ...base, events, previous }).comparison.wearChange,
    13,
  );
  assert.equal(
    styleReport({ ...base, events, previous: { ...previous, timezone: 'UTC' } })
      .comparison.status,
    'insufficient_baseline',
  );
});
test('S12 only one variable each week, real feedback adjusts and missing weeks reduce load', () => {
  const feedback = ['good', 'poor', 'good', 'good'].map((comfort, i) => ({
    ...event(i === 3 ? 'saved' : 'wear_feedback', 'e' + i, 1, i !== 2),
    week: i + 1,
    comfort,
  }));
  const { weeks } = growthPlan(U1, ['g1'], feedback, {
    experiment: 'texture_contrast',
    blocked: ['collar_shoulder_line'],
  });
  assert.equal(weeks.length, 12);
  assert.ok(
    weeks.every(
      (w) =>
        typeof w.change === 'string' &&
        w.change !== 'collar_shoulder_line' &&
        w.newSpendMinor === 0,
    ),
  );
  assert.equal(weeks[0].change, 'texture_contrast');
  assert.deepEqual(
    weeks.slice(1, 5).map((w) => w.action),
    ['advance', 'reduce', 'repeat', 'return_to_baseline'],
  );
});
