import test from 'node:test';
import assert from 'node:assert/strict';
import { U1, U2, syntheticCatalog } from '../domain/fixtures-i0.mjs';
import { makeDb, sqlTest } from '../memory-a/test-db.mjs';
import { first, rows } from '../memory-a/sql.mjs';
import {
  readContext,
  confirmPreference,
  proposePreference,
} from '../memory-a/profile.mjs';
import {
  FakeClock,
  Scheduler,
  tomorrow,
  planWeek,
  changeDay,
  priceDrop,
  pickProducts,
  nextSlot,
  quiet,
  content,
} from './index.mjs';
const garments = [
  {
    owner: U1,
    id: 'narrow',
    category: 'coat',
    revision: 1,
    tags: ['narrow_shoulder'],
    availability: 'available',
  },
  ...syntheticCatalog().garments.values(),
  {
    owner: U2,
    id: 'foreign',
    category: 'coat',
    revision: 1,
    availability: 'available',
  },
  {
    owner: U1,
    id: 'lent',
    category: 'coat',
    revision: 1,
    availability: 'lent',
  },
];
const at = '2026-12-17T22:59:00Z';
const timezone = 'Asia/Shanghai';
const morning = { kind: 'morning', timezone, localTime: '07:00' };
const buyer = {
  ...morning,
  kind: 'buyer',
  daysOfWeek: [5],
  category: 'coat',
  hardAttributes: ['wool'],
  budgetCapMinor: 30000,
  currency: 'CNY',
  anchorGarmentIds: ['g-black'],
};
const snapshot = {
  id: 'p',
  itemId: 'same',
  platform: 'taobao',
  skuId: 'L',
  priceBasis: 'page',
  priceMinor: 28900,
  currency: 'CNY',
  fetchedAt: '2026-12-10T02:00:00Z',
  expiresAt: '2027-01-30T00:00:00Z',
};
const matches = Array.from({ length: 6 }, (_, i) => ({
  snapshot: { ...snapshot, id: 'p' + i, itemId: 'i' + i },
  category: 'coat',
  tags: ['wool'],
  matchIds: ['g-black', 'g-white', 'g-shoes'],
}));
function fixture(pool) {
  const clock = new FakeClock(at),
    sent = [],
    searches = [];
  const ports = {
    profile: (owner) => readContext(pool, owner),
    wardrobe: () => garments,
    weather: (_o, date) => ({
      date,
      low: 8,
      high: 14,
      rain: true,
      source: 'fixture',
    }),
    budget: () => ({ currency: 'CNY', budgetCapMinor: 30000 }),
    searchProducts: (args) => {
      searches.push(args);
      return matches.map((m) => m.snapshot);
    },
    match: () => matches,
    push: (owner, result, receipt) => {
      sent.push({ owner, result, receipt });
      return { delivered: true };
    },
  };
  const worker = () =>
    new Scheduler(pool, ports, { clock, vocabulary: ['coat', 'wool'] });
  return { worker, clock, ports, sent, searches };
}
test('M29 one-off only weather/wardrobe, M30 zero calendar reads without consent and Wednesday only', async () => {
  const { clock, ports, searches } = fixture(null);
  let calls = 0;
  ports.calendar = () => {
    calls++;
    return { scene: 'client_meeting', title: 'private text' };
  };
  const recommendation = await tomorrow(U1, timezone, clock.now(), ports);
  assert.equal(recommendation.weather.date, '2026-12-19');
  assert.equal(recommendation.main.newSpendMinor, 0);
  assert.equal(searches.length, 0);
  const week = await planWeek(U1, '2026-12-14', timezone, ports);
  assert.equal(calls, 0);
  const updated = await changeDay(U1, week, week.days[2].id, ports, true);
  assert.equal(calls, 1);
  assert.ok(!JSON.stringify(updated).includes('private'));
  assert.equal(updated.days[2].parentId, week.days[2].id);
  assert.notDeepEqual(updated.days[2].look, week.days[2].look);
  for (const i of [0, 1, 3, 4, 5, 6])
    assert.deepEqual(updated.days[i], week.days[i]);
  await assert.rejects(changeDay(U2, week, week.days[2].id, ports, true));
});
test('S10 DST gap, repeated time and midnight quiet window', () => {
  const gap = nextSlot(
    { timezone: 'America/New_York', localTime: '02:30' },
    Date.parse('2026-03-08T05:30Z'),
  );
  assert.equal(gap.ms, Date.parse('2026-03-08T07:00Z'));
  assert.equal(gap.dstAdjustment, 'spring_forward_shifted');
  const fold = { timezone: 'America/New_York', localTime: '01:30' };
  const first = nextSlot(fold, Date.parse('2026-11-01T04:30Z'));
  assert.equal(first.ms, Date.parse('2026-11-01T05:30Z'));
  assert.equal(nextSlot(fold, first.ms).ms, Date.parse('2026-11-02T06:30Z'));
  for (const time of ['23:00', '03:00', '07:00'])
    assert.equal(
      quiet(time, { start: '22:00', end: '07:00' }),
      time !== '07:00',
    );
});
test('S10 exact basis, SKU, timestamps and non-null prices', async () => {
  const after = { ...snapshot, fetchedAt: at, priceMinor: 24900 };
  assert.equal(priceDrop(snapshot, after).delta, 4000);
  for (const patch of [
    { priceBasis: 'promotion' },
    { skuId: 'S' },
    { skuId: null },
    { priceMinor: null },
    { priceMinor: 0 },
    { currency: 'USD' },
    { platform: 'other' },
    { itemId: 'other' },
    { fetchedAt: snapshot.fetchedAt },
  ])
    assert.equal(priceDrop(snapshot, { ...after, ...patch }), null);
  const ports = { price: () => ({ ...after, priceBasis: 'promotion' }) };
  assert.equal(
    (await content(U1, { kind: 'price', snapshot }, ports, { history: [] }))
      .status,
    'skipped_cross_basis',
  );
});
test(
  'M24 M31 S10 active morning picks up confirmed exclusion, two workers one inbox row',
  sqlTest,
  async (t) => {
    const pool = await makeDb(t),
      { worker, clock, searches } = fixture(pool);
    const a = worker(),
      b = worker(),
      draft = a.draft(morning);
    assert.equal((await rows(pool, 'SELECT * FROM style_schedules')).length, 0);
    await a.enable(U1, draft);
    const preference = proposePreference('以后通勤别推窄肩', { profileRev: 0 });
    assert.equal((await readContext(pool, U1)).rules.length, 0);
    await confirmPreference(pool, U1, preference);
    assert.deepEqual((await readContext(pool, U1)).excludes, [
      'narrow_shoulder',
    ]);
    assert.deepEqual((await readContext(pool, U2)).excludes, []);
    clock.advance(60000);
    await Promise.all([a.tick(), b.tick()]);
    const inbox = await a.inbox(U1);
    assert.equal(inbox.length, 1);
    assert.equal(inbox[0].status, 'sent');
    assert.equal(inbox[0].result.main.items.at(-1).garmentId, 'g-grey');
    assert.equal(inbox[0].result.backup, null);
    assert.equal(searches.length, 0);
    assert.equal((await a.inbox(U2)).length, 0);
    assert.equal((await rows(pool, 'SELECT * FROM style_outbox')).length, 1);
  },
);
test(
  'M32 runtime budget, owned matches and no duplicate or irrelevant alert',
  sqlTest,
  async (t) => {
    const pool = await makeDb(t),
      { worker, ports, clock, searches } = fixture(pool);
    const a = worker();
    await a.enable(U1, a.draft({ ...buyer, limit: 1 }));
    clock.advance(60000);
    await a.tick();
    const history = await a.inbox(U1);
    assert.equal(history[0].result.products.length, 1);
    assert.equal(history[0].result.products[0].match[0].revision, 3);
    assert.deepEqual(searches, [{ category: 'coat', attributes: ['wool'] }]);
    ports.match = () => matches.slice(0, 1);
    clock.advance(7 * 86400000);
    await a.tick();
    assert.equal((await a.inbox(U1))[0].status, 'silent_no_match');
    ports.budget = () => ({ currency: 'CNY', budgetCapMinor: 1000 });
    clock.advance(7 * 86400000);
    await a.tick();
    assert.equal((await a.inbox(U1))[0].status, 'silent_no_match');
    const catalog = { garments, currency: 'CNY', budgetCapMinor: 30000 };
    assert.equal(
      pickProducts(U1, buyer, catalog, matches, [], clock.now()).length,
      3,
    );
    assert.deepEqual(
      pickProducts(
        U1,
        buyer,
        { ...catalog, garments: garments.filter((g) => g.id !== 'g-black') },
        matches,
        [],
        clock.now(),
      ),
      [],
    );
    assert.deepEqual(
      pickProducts(
        U1,
        buyer,
        catalog,
        [{ ...matches[0], matchIds: ['g-black', 'foreign'] }],
        [],
        clock.now(),
      ),
      [],
    );
  },
);
test(
  'M33 pause, change zone or revoke while generating, quiet and stale mornings, unknown push',
  sqlTest,
  async (t) => {
    const pool = await makeDb(t);
    for (const patch of [
      { paused: true },
      { revoke: true },
      { spec: { timezone: 'America/New_York' } },
    ]) {
      const { worker, clock, ports, sent } = fixture(pool),
        a = worker();
      const s = await a.enable(U1, a.draft({ ...morning, channel: 'push' }));
      ports.weather = async () => {
        await a.change(U1, s.id, 1, patch);
        return { low: 8 };
      };
      clock.advance(60000);
      await a.tick();
      assert.equal(sent.length, 0);
      assert.equal(
        (await a.inbox(U1, s.id))[0].status,
        'aborted_revoked_or_paused',
      );
      if (patch.spec) {
        const updated = await first(
          pool,
          'SELECT * FROM style_schedules WHERE id=$1',
          [s.id],
        );
        assert.equal(
          +new Date(updated.next_at),
          Date.parse('2026-12-18T12:00Z'),
        );
        await a.change(U1, s.id, 2, { revoke: true });
      }
    }
    const { worker, clock, ports } = fixture(pool),
      a = worker();
    const q = await a.enable(
      U1,
      a.draft({ ...morning, quietHours: { start: '22:00', end: '08:00' } }),
    );
    const u = await a.enable(U1, a.draft({ ...morning, channel: 'push' }));
    let calls = 0;
    ports.push = () => {
      calls++;
      throw Error('timeout');
    };
    clock.advance(60000);
    await a.tick();
    await a.tick();
    assert.equal(calls, 1);
    assert.equal((await a.inbox(U1, q.id))[0].status, 'quiet_hours');
    assert.equal((await a.inbox(U1, u.id))[0].status, 'delivery_unconfirmed');
    clock.advance(30 * 3600000);
    await a.tick();
    assert.equal((await a.inbox(U1, u.id))[0].status, 'skipped_stale_window');
  },
);
test(
  'E-Schedule Forward replay, pending recovery and A20 reminder dedup',
  sqlTest,
  async (t) => {
    const pool = await makeDb(t),
      { worker, clock, ports, sent } = fixture(pool),
      a = worker(),
      b = worker();
    const s = await a.enable(
      U1,
      a.draft({ ...morning, driver: 'forward', channel: 'push' }),
    );
    const reminder = {
      ...morning,
      kind: 'return',
      recordId: 'loan',
      onceDate: '2026-12-18',
    };
    ports.lifecycle = () => ({
      owner: U1,
      availability: 'lent',
      dueDate: reminder.onceDate,
    });
    await a.enable(U1, a.draft(reminder));
    await a.enable(U1, a.draft(reminder));
    clock.advance(62000);
    await a.tick();
    assert.deepEqual((await a.inbox(U1)).map((r) => r.status).sort(), [
      'duplicate_reminder',
      'sent',
    ]);
    a.deliver = () => {};
    await Promise.all([
      a.run(U1, s.id, s.next_at, 'forward'),
      a.run(U1, s.id, s.next_at, 'forward'),
    ]);
    assert.equal(sent.length, 0);
    await Promise.all([b.recover(), worker().recover()]);
    assert.equal(sent.length, 1);
    assert.equal((await a.inbox(U1, s.id))[0].status, 'sent');
  },
);
test(
  'S10 sourcing limit, seasonal and weather change alerts, returned item silent',
  sqlTest,
  async (t) => {
    const pool = await makeDb(t),
      { worker, clock, ports, searches } = fixture(pool);
    const a = worker();
    const spec = {
      ...buyer,
      kind: 'sourcing',
      daysOfWeek: [5, 6, 7],
      expiresAt: '2026-12-20T07:00Z',
      maxSearchRunsPerWeek: 1,
    };
    const s = await a.enable(U1, a.draft(spec));
    const w = await a.enable(
      U1,
      a.draft({
        ...morning,
        kind: 'weather_change',
        baseline: { low: 20, rain: false },
      }),
    );
    const change = await a.enable(
      U1,
      a.draft({
        ...morning,
        kind: 'season',
        season: 'winter',
        onceDate: '2026-12-18',
      }),
    );
    ports.lifecycle = () => ({
      owner: U1,
      availability: 'available',
      dueDate: '2026-12-18',
    });
    const clean = await a.enable(
      U1,
      a.draft({
        ...morning,
        kind: 'laundry',
        recordId: 'wash',
        onceDate: '2026-12-18',
      }),
    );
    clock.advance(60000);
    await a.tick();
    for (const x of [s, w, change])
      assert.equal((await a.inbox(U1, x.id))[0].status, 'sent');
    assert.equal((await a.inbox(U1, clean.id))[0].status, 'silent_no_match');
    clock.advance(86400000);
    await a.tick();
    assert.equal(searches.length, 1);
    assert.equal((await a.inbox(U1, s.id))[0].status, 'weekly_limit');
    assert.equal((await a.inbox(U1, w.id))[0].status, 'silent_no_match');
  },
);

test(
  'E-Schedule controlled comparison of app and Forward skew, races, pause and restart',
  sqlTest,
  async (t) => {
    const pool = await makeDb(t);
    for (const driver of ['app', 'forward']) {
      const { worker, clock, ports, sent } = fixture(pool);
      const a = worker(),
        b = worker();
      const s = await a.enable(
        U1,
        a.draft({ ...morning, channel: 'push', driver }),
      );
      const trigger = async (w, due) =>
        driver === 'app' ? w.tick() : w.run(U1, s.id, due, driver);
      const delay = driver === 'app' ? 0 : 2000;
      clock.advance(60000 + delay);
      await Promise.all([trigger(a, s.next_at), trigger(b, s.next_at)]);
      const run = await first(
        pool,
        'SELECT * FROM schedule_runs WHERE schedule_id=$1',
        [s.id],
      );
      assert.equal(+new Date(run.started_at) - new Date(run.due_at), delay);
      assert.equal(sent.length, 1);
      clock.advance(86400000);
      a.deliver = () => {};
      a.recover = () => {};
      await trigger(a, new Date(+new Date(s.next_at) + 86400000));
      assert.equal(sent.length, 1);
      await b.recover();
      assert.equal(sent.length, 2);
      ports.weather = async () => {
        await b.change(U1, s.id, 1, { paused: true });
        return { low: 8 };
      };
      clock.advance(86400000);
      await trigger(b, new Date(+new Date(s.next_at) + 2 * 86400000));
      assert.equal(sent.length, 2);
      assert.equal(
        (await b.inbox(U1, s.id))[0].status,
        'aborted_revoked_or_paused',
      );
    }
  },
);
