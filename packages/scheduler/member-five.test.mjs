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
test('report groups confirmed wears by local calendar day at a season boundary', () => {
  const snapshot = { slots: { top: { source: 'owned', ref_id: 'top' } } };
  const report = summarizeStyleEvidence({
    kind: 'annual',
    saved: [],
    adoptions: [],
    closet: [{ id: 'top', name: '开衫', color: '丁香紫' }],
    worn: [
      {
        id: 'a',
        created_at: '2026-02-01T09:00:00Z',
        local_day: '2026-02-01',
        snapshot,
      },
      {
        id: 'b',
        created_at: '2026-02-28T17:00:00Z',
        local_day: '2026-03-01',
        snapshot,
      },
    ],
  });
  const result = report.findings.find((f) => f.type === 'color');
  assert.equal(result.evidence_insufficient, false);
  assert.equal(result.evidence[1].date, '2026-03-01');
});

test('confirmed style boosts a match only while active', async () => {
  const { profileScore } = await import('./shared.mjs');
  const score = (status, kind) =>
    profileScore(
      { color: '丁香紫' },
      { memories: [{ kind, status, statement: '常穿色系 · 丁香紫' }] },
    );
  assert.equal(score('active', 'explicit'), 5);
  assert.equal(score('revoked', 'explicit'), 0);
  assert.equal(score('active', 'inferred'), 0);
});
import {
  inspectSession,
  advanceDreamHistory,
} from '../qoder/dream-history.mjs';
import { chooseWeeklyGap } from './weekly-plan.mjs';
import { provisionForward, dispatchVerifiedForward } from './forward.mjs';
test('history respects cutoff, cursors, duplicate events and access states', async () => {
  const cutoff = new Date('2026-02-01');
  const row = {
    status: 'succeeded',
    session_id: 'sess_a',
    event_watermark: 'evt_0',
  };
  const event = (n, date = '2026-01-01') => ({
    id: 'evt_' + n,
    created_at: date,
  });
  const client = {
    listEvents: async (id, { afterId }) =>
      afterId === 'evt_0'
        ? { data: [event(0), event(1)], has_more: true, last_id: 'evt_1' }
        : { data: [event(1), event(2), event(3, '2026-02-02')] },
  };
  const result = await inspectSession(client, row, cutoff);
  assert.equal(result.event_watermark, 'evt_2');
  assert.equal(result.events.length, 2);
  for (const [changes, expected] of [
    [{ consent: false }, 'unauthorized'],
    [{ status: 'running' }, 'in_progress'],
    [{ status: 'cancelled' }, 'deleted'],
  ])
    assert.equal(
      (await inspectSession({}, { ...row, ...changes }, cutoff)).status,
      expected,
    );
  assert.equal(
    (
      await inspectSession(
        { listEvents: async () => ({ data: [] }) },
        { ...row, event_watermark: null },
        cutoff,
      )
    ).status,
    'empty',
  );
  assert.equal(
    (
      await advanceDreamHistory({
        config: { dreamEnabled: true, memoryEnabled: true },
      })
    ).status,
    'awaiting_isolation',
  );
});
test('weekly plan uses in-season topics and saved gaps with two distinct garments', () => {
  const owned = [
    { id: 'a', category: 'top', color: '黑色' },
    { id: 'b', category: 'bottom', color: '白色' },
  ];
  const topics = [
    { season: 'winter', category: 'coat' },
    { season: 'summer', category: 'bag' },
  ];
  assert.equal(
    chooseWeeklyGap(owned, '2026-12-01', [], topics).category,
    'coat',
  );
  assert.equal(
    chooseWeeklyGap(owned, '2026-12-01', [{ category: 'shoes' }], topics)
      .category,
    'shoes',
  );
  assert.equal(
    chooseWeeklyGap([owned[0], owned[0]], '2026-12-01', [], topics),
    null,
  );
});
test('Forward cron binds separate resources and rejects malformed triggers', async () => {
  const db = {
    query: async () => ({
      rows: [
        {
          kind: 'weekly_buyer',
          cron_or_rule: 'SAT 10:00',
          timezone: 'Asia/Shanghai',
        },
      ],
    }),
  };
  await provisionForward(
    db,
    'owner',
    'schedule',
    {
      token: 'test',
      identityId: 'idn_x',
      templateId: 'tmpl_x',
      environmentId: 'env_x',
    },
    async (url, params) => {
      const body = JSON.parse(params.body);
      assert.equal(body.trigger_policy.expression, '0 10 * * 6');
      assert.ok(url.endsWith('/forward/schedules'));
      return { ok: true, json: async () => ({ ...body, id: 'sched_x' }) };
    },
  );
  assert.throws(() => dispatchVerifiedForward(db, {}));
});
