import { attempts } from '../packages/tryon-ikawn/offline-guard.mjs';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createApp } from '../apps/api/app.mjs';
import { Worker } from '../apps/worker/runtime.mjs';
import { integrationFor } from '../apps/integration.mjs';
import pg from 'pg';
import { databaseTarget } from '../packages/domain/isolation.mjs';
import { migrate, one, all, verifyDatabase } from '../packages/db/index.mjs';
import { embeddedPool } from './embedded-arch-a.mjs';
import { U1, U2 } from '../packages/domain/fixtures-i0.mjs';
import {
  identity,
  resourceNames,
  assertResource,
} from '../packages/domain/isolation.mjs';
import { postgresLedger } from '../packages/products/source-ledger.mjs';
import { endpoints } from '../packages/products/source-intent.mjs';
import {
  checkSkillTools,
  routeTool,
  declarations,
} from '../packages/qoder/tool-registry.mjs';
import fixtures from '../packages/products/fixtures/justoneapi.json' with { type: 'json' };
import { FakeClock, local, weekday } from '../packages/schedules/time.mjs';
process.env.IKAWN_LIVE_CALLS_ENABLED = 'false';
process.env.JUSTONEAPI_LIVE_ENABLED = 'false';
const url =
  process.env.WO08_ISOLATED_PG === '1'
    ? databaseTarget(process.env, true)
    : null;
const schema = 'wo08_' + randomUUID().replaceAll('-', '');
const pool = url
  ? new pg.Pool({
      connectionString: url.href,
      options: '-c search_path=' + schema,
      onConnect: (c) => verifyDatabase(c, url.pathname.slice(1)),
    })
  : embeddedPool({ nested: true });
const origin = 'http://127.0.0.1:5279',
  timezone = 'Asia/Shanghai';
const today = local(Date.now(), timezone).date;
const clock = new FakeClock(today + 'T07:00:00+08:00');
const calls = [],
  hits = [],
  ledger = postgresLedger(pool);
const catalog = [
  ['12345', '燕麦短外套', '289'],
  ['22345', '藏蓝外套', '219'],
  ['32345', '焦糖长大衣', '359'],
];
const data = {
  search_inspirations: fixtures.xhs_v6,
  read_inspiration_note: {
    code: 0,
    data: [fixtures.xhs_v6.data.items[0].note],
  },
  list_creator_notes: fixtures.creator_v4,
  search_products: {
    code: 0,
    data: {
      itemsArray: catalog.map(([item_id, title, price]) => ({
        item_id,
        title,
        price,
        auctionURL: 'https://item.taobao.com/item.htm?id=' + item_id,
      })),
    },
  },
  get_product_description_images: fixtures.description_v1,
  get_product_detail: fixtures.detail_v12,
};
const config = {
  ...identity,
  appOrigin: origin,
  devAuth: true,
  allowTestIdentityHeader: true,
  inspirationEnabled: true,
  memoryEnabled: true,
  dreamEnabled: true,
  tryonEnabled: true,
  arkModel: 'doubao-seedream-5-5-261028',
  productSearchLimit: 4,
  clock,
  offlineSources: {
    now: clock.now,
    ledger: {
      ...ledger,
      async reserve(q) {
        const r = await ledger.reserve(q);
        if (r.cached) hits.push(q.intent.operation);
        return r;
      },
    },
    offlineFetch: async (url) => {
      const u = new URL(url);
      const name = Object.keys(endpoints).find(
        (n) => endpoints[n] === u.pathname,
      );
      calls.push(name);
      if (u.origin !== 'https://api.justoneapi.com' || !data[name])
        throw Error('unexpected source');
      return Response.json(data[name]);
    },
  },
  studioPorts: {
    recognize: (_image, b) => ({
      ...b,
      text: '单位 cm 整围\n尺码 胸围 衣长 肩宽\nM 110 66 47\nL 114 68 48\nXL 118 70 49',
    }),
  },
};
let app,
  legacy = 0;
try {
  if (url) await pool.query('CREATE SCHEMA ' + schema);
  await migrate(pool);
  await migrate(pool);
  app = await createApp({ pool, ...config, media: {} });
  const k = integrationFor(pool, config);
  let toolResult;
  const worker = new Worker({
    pool,
    config,
    inspiration: {
      submit() {
        legacy++;
        throw Error('legacy');
      },
    },
    qoder: {
      async sendToolResult(s, id, r, error) {
        assert.equal(error, false);
        toolResult = r;
        return { id };
      },
    },
  });
  assert.equal(worker.unifiedServices, k.sources);
  assert.deepEqual((await app.inject('/api/v1/health')).json(), identity);
  for (const name of Object.values(resourceNames())) assertResource(name, name);
  assert.throws(() => resourceNames({ QODER_AGENT_NAME: 'muse-stylist-v1' }));
  const root = 'packages/qoder/skills-a',
    names = new Set(),
    skills = readdirSync(root, { withFileTypes: true }).filter((x) =>
      x.isDirectory(),
    );
  assert.equal(skills.length, 9);
  for (const { name } of skills) {
    const read = (f) => readFileSync(root + '/' + name + '/' + f, 'utf8');
    const manifest = JSON.parse(read('manifest.json'));
    assertResource(
      manifest.resourceName ?? manifest.cloudResourceName,
      'muse-arch-a-' + name,
    );
    for (const tool of checkSkillTools(manifest, read('SKILL.md')))
      names.add(tool);
  }
  const tools = declarations();
  for (const name of names)
    assert.equal(tools.filter((t) => t.name === name).length, 1, name);
  for (const t of tools) {
    const r = routeTool(t.name);
    if (['style', 'studio'].includes(r))
      assert.equal(
        typeof (r === 'style' ? k.styleTools : k.studio.tools)[t.name],
        'function',
      );
    if (r === 'source' && t.name !== 'get_style_definition')
      assert.equal(typeof k.sources[t.name], 'function');
  }
  async function client(user) {
    const me = await app.inject({
      url: '/api/v1/me',
      headers: { 'x-test-user-id': user },
    });
    assert.equal(me.statusCode, 200);
    const cookie = me.cookies.map((c) => c.name + '=' + c.value).join('; ');
    return async (
      path,
      payload,
      status = 200,
      method = payload ? 'POST' : 'GET',
      key = randomUUID(),
      csrf = true,
    ) => {
      const res = await app.inject({
        url: '/api/v1' + path,
        method,
        payload,
        headers: {
          cookie,
          origin,
          'x-csrf-token': csrf ? me.json().csrf_token : 'invalid',
          'idempotency-key': key,
        },
      });
      assert.equal(
        res.statusCode,
        status,
        path + ' ' + res.json()?.error?.code,
      );
      return res.json();
    };
  }
  const u = await client(U1),
    other = await client(U2);
  async function asset(kind = 'garment') {
    const id = randomUUID();
    await pool.query(
      "INSERT INTO media_assets(id,owner_id,kind,object_key,mime,bytes,status) VALUES($1,$2,$3,$4,'image/jpeg',1,'ready')",
      [id, U1, kind, id],
    );
    return id;
  }
  await pool.query(
    "INSERT INTO memory_bindings(owner_id,active_store_id) VALUES($1,'store-wo08')",
    [U1],
  );
  const g = {};
  for (const [category, name] of [
    ['coat', '灰夹克'],
    ['bottom', '黑裤'],
    ['top', '白衫'],
    ['shoes', '乐福鞋'],
  ]) {
    const id = randomUUID();
    await pool.query(
      "INSERT INTO garments(id,owner_id,category,name,image_asset_id,source,revision) VALUES($1,$2,$3,$4,$5,'manual',3)",
      [id, U1, category, name, await asset()],
    );
    g[category] = id;
  }
  const story = await u(
    '/wear-stories',
    {
      confirmed: true,
      imageKind: 'real_wear',
      mediaRef: await asset('person'),
      wearConfirmed: true,
      audience: [U2],
    },
    201,
  );
  assert.equal((await other('/wear-stories')).length, 1);
  await other('/wear-stories/' + story.storyRef, undefined, 404, 'DELETE');
  await u('/wear-stories/' + story.storyRef, undefined, 200, 'DELETE');
  assert.equal((await other('/wear-stories')).length, 0);
  const discovery = await u('/discovery?season=冬季');
  assert.equal(discovery.data.cards.length, 2);
  const source = (operation, args) => u('/source-tasks', { operation, args });
  await source('search_inspirations', {
    keyword: '冬季 通勤 穿搭',
    timeFilter: 'ONE_WEEK',
  });
  assert.deepEqual(hits, ['search_inspirations']);
  const note = await source('read_inspiration_note', { noteId: '001' });
  assert.equal(note.cards[0].noteRef, '001');
  const agent = await one(
    pool,
    "INSERT INTO tasks(id,owner_id,type,status,input_snapshot,lease_token,lease_until) VALUES($1,$2,'styling','running',$3,$4,now()+interval '5 minutes') RETURNING *",
    [randomUUID(), U1, { message: '找外套' }, randomUUID()],
  );
  const session = { qoder_session_id: randomUUID() };
  async function invoke(name, input) {
    const call = { id: randomUUID(), name, input };
    toolResult = null;
    if ((await worker.tool(agent, session, call)) === false) {
      assert.equal(await worker.runOnce(), true);
      await worker.tool(agent, session, call);
    }
    return toolResult;
  }
  assert.equal(
    (
      await invoke('search_inspirations', {
        keyword: '冬季 通勤 穿搭',
        timeFilter: 'ONE_WEEK',
      })
    ).data.length,
    2,
  );
  assert.equal(
    (await invoke('search_products', { keyword: '外套', max_price: 300 })).data
      .length,
    3,
  );
  const conversation = await u('/conversations', { sample: false }),
    path = '/conversations/' + conversation.id + '/turns';
  const turn = (prompt, extra = {}) => u(path, { prompt, ...extra });
  const first = await turn('明天通勤，围绕黑裤搭，想买件外套，300 以内', {
    noteId: note.noteId,
  });
  const { owned, head } = first.context;
  const cards = first.reply.entities;
  assert.equal(cards[owned].newSpendMinor, 0);
  assert.equal(cards[head].newSpendMinor, 28900);
  assert.match(JSON.stringify(cards), /灰夹克/);
  assert.match(JSON.stringify(cards), /燕麦短外套/);
  assert.doesNotMatch(JSON.stringify(cards), /焦糖长大衣/);
  const n = calls.length;
  await turn('为什么推荐短款？');
  const changed = await turn('裤子不动，换便宜的', { baseVersion: head });
  const id = changed.context.head,
    look = await u('/looks/' + id),
    snapshotId = look.slots.coat.snapshotId;
  assert.ok(look.evidenceRefs.includes(note.noteId));
  assert.equal(look.revision, 2);
  assert.equal(look.slots.bottom.garmentId, g.bottom);
  assert.equal(look.parentId, head);
  assert.equal(changed.reply.entities[id].deltaFromParentMinor, -7000);
  assert.equal(changed.reply.entities[id].newSpendMinor, 21900);
  assert.match(JSON.stringify(changed.reply), /藏蓝外套/);
  assert.equal(calls.length, n);
  // M06b: two authenticated clients share a look chain, never a request key.
  const second = await client(U1);
  const base = await u('/looks/' + owned);
  const revisions = '/looks/' + base.lookId + '/revisions';
  const adoptions = '/looks/' + base.lookId + '/adoptions';
  const revise = { baseVersion: owned, patch: { coat: look.slots.coat } };
  const adopt = { version: owned, draftRevision: 0 };
  for (const [url, body] of [
    [revisions, revise],
    [adoptions, adopt],
  ]) {
    await other(url, body, 404);
    await u(url, body, 403, 'POST', randomUUID(), false);
    await u(url, body, 400, 'POST', '');
  }
  await u('/looks/' + look.lookId + '/revisions', revise, 404);
  await u(revisions, { ...revise, patch: { bottom: base.slots.top } }, 422);
  const revisionKey = randomUUID();
  const mixed = await u(revisions, revise, 200, 'POST', revisionKey);
  assert.equal(mixed.parentId, owned);
  assert.deepEqual(await u(revisions, revise, 200, 'POST', revisionKey), mixed);
  for (const [url, body] of [
    [revisions, revise],
    [adoptions, adopt],
  ]) {
    const stale = await second(url, body, 409);
    assert.equal(stale.error.details.head.id, mixed.id);
  }
  await u(adoptions, { ...adopt, version: mixed.id }, 422);
  const ready = await u(revisions, {
    baseVersion: mixed.id,
    patch: { coat: base.slots.coat },
  });
  const selection = { ...adopt, version: ready.id };
  await pool.query("UPDATE garments SET availability='laundry' WHERE id=$1", [
    g.top,
  ]);
  await u(adoptions, selection, 422);
  await pool.query("UPDATE garments SET availability='available' WHERE id=$1", [
    g.top,
  ]);
  assert.equal((await u('/outfit-drafts/daily')).revision, 0);
  const adoptionKey = randomUUID();
  const saved = await u(adoptions, selection, 200, 'POST', adoptionKey);
  assert.equal(saved.snapshot.slots.bottom.ref_id, g.bottom);
  assert.equal(saved.snapshot.slots.bottom.locked, true);
  assert.equal(saved.source_revision, 1);
  assert.deepEqual(
    await u(adoptions, selection, 200, 'POST', adoptionKey),
    saved,
  );
  assert.equal(
    (await second(adoptions, selection, 409)).error.details.current_revision,
    1,
  );
  assert.deepEqual(await u('/outfit-drafts/daily'), saved.snapshot);
  assert.equal((await u('/outfits')).data.length, 1);
  const binding = {
    lookVersionId: id,
    model: 'mirror-1',
    capability: 'tryon',
    itemRef: {
      itemId: snapshotId,
      sourceKind: 'candidate',
      referenceImage: 'local',
    },
  };
  const grant = await u('/tryon-consents', {
    ...binding,
    accepted: {
      person: true,
      garments: true,
      processing: true,
      consumption: true,
    },
  });
  const start = { ...binding, consentToken: grant.consentToken },
    key = randomUUID();
  const mirror = await u('/realtime-sessions', start, 201, 'POST', key);
  assert.equal(mirror.mode, 'mock');
  assert.deepEqual(
    await u('/realtime-sessions', start, 201, 'POST', key),
    mirror,
  );
  const live = '/realtime-sessions/' + mirror.sessionId;
  await u(live + '/heartbeat', {});
  await other(live, undefined, 404);
  await other(live, {}, 404, 'DELETE');
  await u(live, {}, 200, 'DELETE');
  assert.equal(k.transport.active, 0);
  const field = (value, method = 'flat') => ({ method, value, unit: 'cm' });
  const profile = {
    revision: 0,
    confirmed: true,
    referenceGarments: [
      {
        id: g.coat,
        category: 'coat',
        name: '灰夹克',
        measurements: {
          chest: field(112, 'circumference'),
          length: field(67),
          shoulder: field(48),
        },
      },
    ],
  };
  await u('/fit-profile', profile, 200, 'PUT');
  const fit = {
    snapshotId,
    referenceId: g.coat,
    descriptionAuthorized: true,
    fitAuthorized: true,
  };
  const foreign = randomUUID(),
    foreignImage = randomUUID();
  await pool.query(
    "INSERT INTO media_assets(id,owner_id,kind,object_key,mime,bytes,status) VALUES($1,$2,'garment',$3,'image/jpeg',1,'ready')",
    [foreignImage, U2, foreignImage],
  );
  await pool.query(
    "INSERT INTO garments(id,owner_id,category,name,image_asset_id,source) VALUES($1,$2,'coat','other',$3,'manual')",
    [foreign, U2, foreignImage],
  );
  await u('/fit-tasks', { ...fit, referenceId: foreign }, 404);
  assert.ok(!calls.includes('get_product_description_images'));
  const size = await u('/fit-tasks', fit);
  assert.equal(size.recommendedSize, 'L');
  assert.equal(size.rows[1].deltas[0].deltaCm, 2);
  const oat = cards[head].slots.find((s) => s.slot === 'coat').itemId;
  await u('/discovery/saves', { snapshotId: oat });
  await u('/instore-visits', { snapshotId: oat, tagRef: await asset() }, 201);
  await u('/fit-tasks', { snapshotId: oat }, 403);
  assert.equal((await u('/fit-tasks', fit)).recommendedSize, 'L');
  assert.ok(hits.includes('get_product_description_images'));
  const outfit = await u(
    '/looks/' + id + '/ownership',
    { confirmed: true, images: { [snapshotId]: await asset() } },
    201,
  );
  const photo = {
    mode: 'single',
    personRef: await asset('person'),
    itemRef: { itemId: snapshotId, sourceKind: 'candidate' },
    lookVersionId: id,
  };
  const photoGrant = await u('/tryon-consents', {
    ...photo,
    accepted: {
      person: true,
      garments: true,
      processing: true,
      consumption: true,
    },
  });
  const queued = await u(
    '/tryon-tasks',
    { ...photo, consentToken: photoGrant.consentToken },
    202,
  );
  assert.equal((await u('/tasks/' + queued.task_id)).status, 'queued');
  await other('/tasks/' + queued.task_id, undefined, 404);
  const feedback = await u(
    '/wear-feedback',
    {
      outfit_version_id: outfit.id,
      actually_worn: true,
      consent_to_memory: true,
    },
    201,
  );
  const draft = await u('/profile/proposals', {
    statement: '以后通勤别推窄肩外套',
  });
  await u('/profile/preferences', { confirmation: draft.confirmation });
  assert.deepEqual((await u('/profile')).excludes, ['narrow_shoulder']);
  const month = 1 + 3 * Math.floor((+today.slice(5, 7) - 1) / 3);
  const period = {
    periodStart: today.slice(0, 5) + String(month).padStart(2, '0') + '-01',
    periodEnd: today,
  };
  const reportKey = randomUUID(),
    report = await u('/reports', period, 200, 'POST', reportKey);
  const metrics = (await u('/reports/' + report.id)).metrics;
  assert.equal(metrics.verifiedWearEventCount, 1);
  assert.equal(metrics.savedOnlyCount, 1);
  assert.equal(metrics.verifiedWornGarmentCount, 4);
  async function schedule(spec) {
    const proposal = await u('/schedules/preview', {
      spec: { timezone, ...spec },
    });
    return u('/schedules', { confirmation: proposal.confirmation });
  }
  const morning = await schedule({ kind: 'morning', localTime: '07:05' });
  const buyer = await schedule({
    kind: 'buyer',
    localTime: '07:10',
    daysOfWeek: [weekday(today)],
    category: 'coat',
    anchorGarmentIds: [g.bottom],
    currency: 'CNY',
    budgetCapMinor: 30000,
  });
  const review = await u('/memory-reviews/preview', {
    from: '2020-01-01',
    cutoffAt: new Date(Date.now() - 1000).toISOString(),
  });
  await u('/memory-reviews/' + review.id);
  await other('/memory-reviews/' + review.id, undefined, 404);
  const before = calls.length,
    reads = hits.length;
  clock.advance(300000);
  await worker.integration.scheduler.tick();
  const runs = (id) => '/schedules/' + id + '/runs';
  const m = await u(runs(morning.id));
  assert.equal(m[0].result.main.newSpendMinor, 0);
  assert.equal(calls.length, before);
  assert.equal(hits.length, reads);
  clock.advance(300000);
  await worker.integration.scheduler.tick();
  await worker.integration.scheduler.tick();
  const r = await u(runs(buyer.id));
  assert.equal(r.length, 1);
  assert.deepEqual(
    r[0].result.products.map((p) => p.snapshot.itemId),
    ['12345'],
  );
  assert.equal(calls.length, before);
  assert.equal(hits.at(-1), 'search_products');
  assert.equal((await u('/inbox')).length, 2);
  const detail = await invoke('get_product_detail', {
    itemId: '12345',
    skuId: '0001',
  });
  assert.equal(detail.snapshot.skuId, '0001');
  assert.equal((await k.ports.price(U1, detail.snapshot.id)).skuId, '0001');
  const alert = await schedule({
    kind: 'price',
    snapshotId: detail.snapshot.id,
    localTime: '14:10',
    minDropMinor: 1000,
  });
  data.get_product_detail = structuredClone(fixtures.detail_v12);
  data.get_product_detail.data.data.skus[0].price = '269.00';
  clock.advance(7 * 3600000);
  await k.scheduler.tick();
  const priceRun = (await u(runs(alert.id)))[0];
  assert.equal(priceRun.result.drop.delta, 3000);
  assert.equal(priceRun.result.drop.after.skuId, '0001');
  const blocked = await source('search_products', { keyword: '衬衫' });
  assert.equal(blocked.status, 'blocked');
  assert.equal(blocked.reason, 'local_limit');
  assert.equal(
    (
      await u('/lifecycle', {
        garmentId: g.coat,
        availability: 'in_laundry',
        revision: 0,
      })
    ).availability,
    'in_laundry',
  );
  assert.equal(
    (
      await u('/lifecycle', {
        garmentId: g.coat,
        availability: 'available',
        revision: 1,
      })
    ).revision,
    2,
  );
  const count = calls.length;
  const previousHits = hits.length;
  const mockCalls = k.transport.calls.length;
  await other(path, { prompt: '找外套' }, 404);
  await other('/looks/' + id, undefined, 404);
  await other('/fit-tasks', fit, 404);
  await other('/realtime-sessions', start, 404);
  await other('/lifecycle', { garmentId: g.coat }, 404);
  await other('/reports/' + report.id, undefined, 404);
  await other(
    '/evidence/' + feedback.id,
    { confirmation: true },
    404,
    'DELETE',
  );
  await other(runs(buyer.id), undefined, 404);
  await other('/schedules/' + buyer.id, { confirmation: true }, 404, 'PATCH');
  await u(
    '/source-tasks',
    { operation: 'search_products', args: { keyword: '外套' } },
    403,
    'POST',
    randomUUID(),
    false,
  );
  await u('/evidence/' + feedback.id, { confirmation: true }, 200, 'DELETE');
  await u('/reports/' + report.id, undefined, 404);
  await u('/reports', period, 410, 'POST', reportKey);
  assert.equal((await u('/reports', period)).metrics.verifiedWearEventCount, 0);
  assert.deepEqual((await u('/profile')).feedback, []);
  assert.equal((await u('/memory-reviews/' + review.id)).state, 'withdrawn');
  assert.ok((await u('/inbox')).every((row) => row.result === null));
  assert.equal(calls.length, count);
  assert.equal(hits.length, previousHits);
  assert.equal(k.transport.calls.length, mockCalls);
  assert.equal(names.size, tools.length);
  assert.equal(legacy, 0);
  const usage = await all(
    pool,
    "SELECT state,provider FROM usage_ledger WHERE provider='justoneapi'",
  );
  assert.equal(usage.length, calls.length);
  assert.ok(usage.every((row) => row.state === 'settled'));
  assert.equal(calls.filter((n) => n === 'search_products').length, 1);
  assert.deepEqual(attempts, { ikawn: 0, network: 0 });
  console.log(
    JSON.stringify({
      skills: skills.length,
      declared: tools.length,
      skillNames: names.size,
      calls,
      hits,
      settled: usage.length,
      blocked: blocked.reason,
      legacy,
      attempts,
      revision: look.revision,
      savingMinor: 7000,
      size: size.recommendedSize,
      chestDeltaCm: 2,
      verifiedWear: 1,
      afterDeletion: 0,
      inbox: 3,
      skuDropMinor: priceRun.result.drop.delta,
    }),
  );
} finally {
  await app?.close();
  if (url) await pool.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
  await pool.end();
}
