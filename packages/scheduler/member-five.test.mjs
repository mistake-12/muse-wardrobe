import assert from 'node:assert/strict';
import test from 'node:test';
import { nextMemberFiveRun } from './member-five.mjs';
import { summarizeStyleEvidence } from '../qoder/style-reports.mjs';

test('daily and Saturday subscriptions use their local wall time and expiry', () => {
  const friday = new Date('2026-03-06T16:30:00Z');
  const daily = {
    kind: 'daily_outfit',
    cron_or_rule: '07:30',
    timezone: 'Asia/Shanghai',
  };
  const weekly = {
    kind: 'weekly_buyer',
    cron_or_rule: 'SAT 10:00',
    timezone: 'America/New_York',
  };
  assert.equal(nextMemberFiveRun(daily, friday), '2026-03-06T23:30:00.000Z');
  assert.equal(nextMemberFiveRun(weekly, friday), '2026-03-07T15:00:00.000Z');
  assert.equal(nextMemberFiveRun({ ...daily, paused: true }, friday), null);
  assert.equal(
    nextMemberFiveRun({ ...weekly, ends_at: '2026-03-07T14:59:59Z' }, friday),
    null,
  );
});

test('style findings carry separate business counts and require cross-season evidence', () => {
  const snapshot = {
    scene: 'daily',
    slots: {
      top: { source: 'wardrobe', ref_id: 'white-shirt' },
      coat: { source: 'candidate_product', ref_id: 'suggested-coat' },
    },
  };
  const worn = [
    { id: 'one', created_at: '2026-04-04T08:00:00Z', snapshot },
    { id: 'two', created_at: '2026-04-06T08:00:00Z', snapshot },
  ];
  const input = {
    from: '2026-01-01',
    to: '2027-01-01',
    saved: [{}],
    adoptions: [{}, {}],
    worn,
    closet: [
      { id: 'white-shirt', name: '白衬衫', color: '白色', category: 'top' },
    ],
  };
  const style = summarizeStyleEvidence({ ...input, kind: 'annual' });
  assert.deepEqual(style.counts, { saved: 1, adopted: 2, worn: 2 });
  const color = style.findings.find((row) => row.type === 'color');
  assert.equal(color.evidence_insufficient, true);
  assert.deepEqual(
    color.evidence.map(({ ref }) => ref),
    ['wear:one', 'wear:two'],
  );
  worn[1].created_at = '2026-10-06T08:00:00Z';
  const acrossSeasons = summarizeStyleEvidence({ ...input, kind: 'annual' });
  assert.equal(
    acrossSeasons.findings.find((row) => row.type === 'color')
      .evidence_insufficient,
    false,
  );
  const seasonal = summarizeStyleEvidence({ ...input, kind: 'seasonal' });
  assert.ok(seasonal.findings.some((row) => row.type === 'scene'));
  assert.ok(seasonal.gaps.includes('shoes'));
});
