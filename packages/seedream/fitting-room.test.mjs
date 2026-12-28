import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  IkawnMirrorClient,
  IKAWN_API_BASE_URL,
  IKAWN_BROWSER_SDK_URL,
  RealtimeFittingSessionManager,
  planMixedPhotoTryon,
  compareTryonLooks,
  summarizeTryonHistory,
  SLOT_ORDER,
} from './index.mjs';
import { validateGenerativeBlock } from '../domain/muse2.mjs';

const person = { kind: 'person', asset_id: 'person-original' };
const shirt = {
  slot: 'top',
  source: 'owned',
  ref_id: 'shirt',
  asset_id: 'original-shirt',
};
const product = {
  slot: 'bag',
  source: 'candidate_product',
  ref_id: 'item123',
  image_url: 'https://img.alicdn.com/item.jpg',
  price_fen: 19999,
  unlocked_combinations_count: 3,
};
const items = [shirt, product];

test('photo plans preserve original person, enforce image references and state provenance and fit limitations', () => {
  const plan = planMixedPhotoTryon({ person, items });
  assert.equal(plan.original_person_asset_id, person.asset_id);
  assert.equal(plan.added_budget_fen, 19999);
  assert.match(plan.items[1].provenance, /未拥有/);
  assert.equal(
    plan.card.data.truthful_fit_notice,
    '视觉生成仅供审美参考，松紧合身度请结合尺码卡片判断',
  );
  assert.equal(
    planMixedPhotoTryon({ person, items, targetSlot: 'top' }).added_budget_fen,
    0,
  );
  assert.equal(
    planMixedPhotoTryon({ person, items: [{ ...product, price_fen: null }] })
      .added_budget_fen,
    null,
  );
  assert.throws(
    () =>
      planMixedPhotoTryon({
        person: { ...person, kind: 'tryon_result' },
        items,
      }),
    /original person/,
  );
  assert.throws(() =>
    planMixedPhotoTryon({
      person,
      items: [{ ...product, image_url: 'http://localhost/item' }],
    }),
  );
  assert.throws(() => planMixedPhotoTryon({ person, items: [shirt, shirt] }));
});
function offline(responses) {
  const apiKey = randomUUID(),
    calls = [];
  const client = new IkawnMirrorClient({
    apiKey,
    fetchImpl: async (url, init) => {
      assert.equal(init.redirect, 'error');
      assert.equal(init.headers.Authorization, 'Bearer ' + apiKey);
      calls.push({
        url,
        method: init.method,
        body: init.body && JSON.parse(init.body),
        key: init.headers['Idempotency-Key'],
      });
      const [status, data] = responses.shift();
      if (!status) throw new Error(apiKey);
      return Response.json(
        { ...data, api_key: apiKey, diagnostic: 'echo ' + apiKey },
        { status },
      );
    },
  });
  return { client, calls, apiKey };
}
const remote = { session_id: 'session_1', status: 'allocated' };
test('iKawn v1 REST uses authenticated idempotent create, queue, heartbeat, renewal and explicit end without key leakage', async () => {
  const { client, calls, apiKey } = offline([
    [201, remote],
    [200, remote],
    [200, remote],
    [202, { billable: true }],
    [200, {}],
    [200, {}],
    [202, {}],
    [200, { status: 'ended' }],
  ]);
  const idempotencyKey = randomUUID();
  const create = { model: 'mirror', resolution: '720p', idempotencyKey };
  const session = await client.createSession(create);
  assert.equal(session.status, 'allocated');
  assert.equal(session.http_status, 201);
  assert.equal((await client.createSession(create)).http_status, 200);
  assert.equal(calls[0].key, idempotencyKey);
  assert.equal(calls[1].key, idempotencyKey);
  assert.deepEqual(calls[0].body, {
    capability: 'tryon',
    queue: true,
    model: 'mirror',
    resolution: '720p',
  });
  const id = session.session_id;
  const responses = [
    session,
    await client.getSession(id),
    await client.pollQueue(id),
    await client.heartbeat(id),
    await client.renewConnection(id),
    await client.endSession(id),
    await client.endSession(id),
  ];
  assert.equal(responses[2].status, 'queued');
  assert.equal(responses[2].billable, false);
  assert.equal(responses[5].status, 'ending');
  assert.equal(responses[6].status, 'ended');
  assert.equal(JSON.stringify([responses, client]).includes(apiKey), false);
  assert.equal(IKAWN_API_BASE_URL, 'https://api.ikawn.com/v1');
  assert.deepEqual(
    calls.map((c) => c.url),
    [
      '',
      '',
      '/session_1',
      '/session_1/queue',
      '/session_1/heartbeat',
      '/session_1/connection',
      '/session_1/end',
      '/session_1/end',
    ].map((s) => IKAWN_API_BASE_URL + '/sessions' + s),
  );
  assert.equal(calls[2].method, 'GET');
  assert.ok(calls.filter((_, i) => i !== 2).every((c) => c.method === 'POST'));
  for (const c of calls.slice(3)) assert.deepEqual(c.body, {});
});
test('pending, queue full, rejected and unknown outcomes never leak diagnostics or retry', async () => {
  const { client, calls, apiKey } = offline([
    [409, {}],
    [429, {}],
    [403, {}],
    [0, {}],
  ]);
  for (const idempotencyKey of ['short', 'a'.repeat(129), 'invalid key'])
    await assert.rejects(client.createSession({ idempotencyKey }));
  assert.throws(() => client.getSession('../other'));
  assert.equal((await client.createSession()).status, 'pending');
  assert.equal((await client.createSession()).status, 'queue_full');
  for (let i = 0; i < 2; i++)
    await assert.rejects(
      client.createSession(),
      (e) =>
        e.code === 'ikawn_request_failed' &&
        !e.message.includes(apiKey) &&
        !JSON.stringify(e).includes(apiKey),
    );
  assert.equal(calls.length, 4);
});
test('safe preview is default even with a client, no connection or call, continuous local edits and prioritized cart', async () => {
  const { client, calls } = offline([]);
  const manager = new RealtimeFittingSessionManager({ ikawnClient: client });
  const start = await manager.createSession();
  assert.equal(start.mode, 'safe_preview');
  assert.equal(start.session.status, 'ready');
  const id = start.session.session_id;
  assert.equal(start.connection, undefined);
  assert.equal(manager.switchGarment(id, shirt).execute, false);
  const first = manager.captureSnapshot(id);
  const { session } = manager.switchGarment(id, {
    ...shirt,
    ref_id: 'other',
    asset_id: 'replacement',
  });
  assert.equal(session.snapshots[0].items[0].ref_id, shirt.ref_id);
  first.snapshot.items[0].ref_id = 'tamper';
  assert.equal(first.card.type, 'TryOnCard');
  manager.manageVirtualCart(id, { action: 'add', item: product });
  manager.manageVirtualCart(id, { action: 'add', item: product });
  const { review } = manager.manageVirtualCart(id, {
    action: 'add',
    item: {
      ...product,
      ref_id: 'alternative',
      unlocked_combinations_count: 0,
      price_fen: 101,
    },
  });
  assert.equal(review.total_fen, 20100);
  assert.equal(review.priority[0].ref_id, product.ref_id);
  assert.match(review.priority[1].critique, /同槽/);
  assert.throws(() =>
    manager.manageVirtualCart(id, { action: 'add', item: shirt }),
  );
  assert.equal(
    manager.manageVirtualCart(id, { action: 'remove', ref_id: product.ref_id })
      .review.total_fen,
    101,
  );
  assert.equal((await manager.closeSession(id)).session.status, 'ended');
  assert.throws(() => manager.switchGarment(id, shirt));
  assert.equal(calls.length, 0);
  const preview = await new RealtimeFittingSessionManager().createSession({
    liveInferenceConfirmed: true,
  });
  assert.equal(preview.configured, false);
  assert.equal(preview.mode, 'safe_preview');
  assert.equal(preview.connection, undefined);
});
test('explicit opt-in supports queue to allocation, live.set switching and ending to ended', async () => {
  const { client, calls, apiKey } = offline([
    [202, { session_id: 'session_1' }],
    [201, remote],
    [202, {}],
    [200, { status: 'ended' }],
  ]);
  const manager = new RealtimeFittingSessionManager({ ikawnClient: client });
  const start = await manager.createSession({ liveInferenceConfirmed: true });
  const id = start.session.session_id;
  assert.equal(start.session.provider, 'ikawn');
  assert.equal(start.session.sdk_url, IKAWN_BROWSER_SDK_URL);
  assert.equal(start.mode, 'live_ikawn');
  assert.equal(start.session.status, 'queued');
  assert.throws(() => manager.switchGarment(id, shirt));
  assert.equal((await manager.pollQueue(id)).session.status, 'active');
  manager.applyPromptAdjustment(id, '保持光线');
  for (const slot of SLOT_ORDER) {
    const next = manager.switchGarment(id, { ...product, slot, ref_id: slot });
    assert.equal(next.sdk_method, 'live.set');
    assert.equal(next.execute, true);
    assert.deepEqual(next.payload, {
      referenceImage: product.image_url,
      prompt: '保持光线',
    });
    assert.equal(next.session.session_id, id);
    assert.equal(JSON.stringify(next).includes(apiKey), false);
  }
  const { session } = manager.captureSnapshot(id);
  assert.deepEqual(Object.keys(session.active_garments), SLOT_ORDER);
  assert.equal(session.switch_history.length, 5);
  assert.equal((await manager.closeSession(id)).session.status, 'ending');
  assert.throws(() => manager.switchGarment(id, shirt));
  assert.equal((await manager.closeSession(id)).session.status, 'ended');
  assert.equal(calls.filter((c) => c.url.endsWith('/end')).length, 1);
});
test('comparison recomputes money and evidenced gains, history includes both sources', () => {
  const looks = [
    {
      id: 'one',
      mode: 'photo',
      scene: 'daily',
      items: [shirt],
      added_budget_fen: 100,
    },
    {
      id: 'two',
      mode: 'safe_preview',
      scene: 'meeting',
      items,
      unlocked_evidence: [{ garment_ids: ['coat'] }],
      added_budget_fen: 19999,
    },
  ];
  const comparison = compareTryonLooks({ looks, occasion: 'meeting' });
  assert.equal(comparison.entries[0].added_budget_fen, 0);
  assert.equal(comparison.entries[1].added_budget_fen, 19999);
  assert.equal(comparison.entries[1].wardrobe_gain_count, 1);
  assert.equal(comparison.entries[1].provenance_tags.length, 2);
  assert.match(comparison.entries[1].occasion_fit, /符合/);
  assert.equal(validateGenerativeBlock(comparison.card).type, 'ComparisonCard');
  const history = summarizeTryonHistory(looks);
  assert.equal(history.total, 2);
  assert.equal(validateGenerativeBlock(history.card).type, 'TryOnCard');
});

test('lost teardown reconciles with getSession before a second end and keeps edits frozen', async () => {
  const { client, calls } = offline([
    [201, remote],
    [0, {}],
    [200, { status: 'active' }],
    [200, { status: 'ended' }],
  ]);
  const manager = new RealtimeFittingSessionManager({ ikawnClient: client });
  const { session } = await manager.createSession({
    liveInferenceConfirmed: true,
  });
  await assert.rejects(manager.closeSession(session.session_id));
  assert.throws(() => manager.switchGarment(session.session_id, shirt));
  assert.equal(
    (await manager.closeSession(session.session_id)).session.status,
    'ended',
  );
  assert.deepEqual(
    calls.map((c) => c.method),
    ['POST', 'POST', 'GET', 'POST'],
  );
});


test('blank model is omitted so iKawn can choose its supported default', async () => {
  const { client, calls } = offline([[201, remote]]);
  await client.createSession({ model: '   ' });
  assert.equal(Object.hasOwn(calls[0].body, 'model'), false);
});

test('transport failures retain only a safe diagnostic classification', async () => {
  const key = randomUUID();
  const client = new IkawnMirrorClient({ apiKey: key, fetchImpl: async () => {
    throw Object.assign(new Error(key), { cause: { code: 'ENOTFOUND', detail: key } });
  }});
  await assert.rejects(client.createSession(), error => {
    assert.equal(error.reason, 'ENOTFOUND');
    assert.equal(JSON.stringify(error).includes(key), false);
    return true;
  });
});
