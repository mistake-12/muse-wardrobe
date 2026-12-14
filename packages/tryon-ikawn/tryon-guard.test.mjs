import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { attempts } from './offline-guard.mjs';
import { syntheticCatalog, U1, U2 } from '../domain/fixtures-i0.mjs';
import { createIntegration } from './integration-manifest.mjs';
import {
  createIkawnClient,
  LiveIkawnTransport,
  MockIkawnTransport,
} from './index.mjs';
import contract from '../../docs/contracts/openapi.json' with { type: 'json' };

const { first, second } = syntheticCatalog();
const accepted = {
  person: true,
  garments: true,
  processing: true,
  consumption: true,
};
const live = (look) => ({
  capability: 'tryon',
  model: 'mirror-1',
  lookVersionId: look.id,
  itemRef: {
    itemId: look.slots.coat.snapshotId,
    sourceKind: 'candidate',
    referenceImage: 'media-' + look.id,
  },
});
const oat = live(first),
  navy = live(second);
const photo = { ...oat, mode: 'single', personRef: 'person' };
const loadLook = async (owner, id) =>
  [first, second].find((l) => l.id === id && l.owner === owner);
function setup(extra = {}) {
  const transport = new MockIkawnTransport();
  const api = createIntegration({
    loadLook,
    client: createIkawnClient(transport),
    ...extra,
  });
  const { tryon: t } = api;
  async function authorize(p = oat) {
    return { ...p, ...(await t.confirm(U1, p, accepted)) };
  }
  async function open(p = oat, k = 'test-key') {
    return (await t.start(U1, await authorize(p), k)).data.session_id;
  }
  return { ...api, t, transport, open, authorize };
}
test('M15_view_image_only_zero_tryon_or_camera', async () => {
  let generated = 0;
  const { t, tools, transport } = setup({ runPhoto: () => generated++ });
  const text = '看看链接里的图片，不要生成';
  assert.deepEqual(
    (await tools.request_tryon({ owner: U1, text }, oat)).operations,
    [],
  );
  for (const p of [oat, photo])
    assert.equal((await t.start(U1, { ...p, text })).startCamera, false);
  assert.equal(generated, 0);
  assert.deepEqual(transport.calls, []);
});
test('M16 denied returns photo entry with same version and no bill', async () => {
  const { t, transport } = setup();
  const card = await t.request(U1, oat);
  assert.ok(
    card.personRef &&
      card.itemRefs.length &&
      card.processing &&
      card.estimatedConsumption,
  );
  const fallback = await t.start(U1, {
    ...oat,
    cameraError: 'NotAllowedError',
  });
  assert.equal(fallback.provider, 'seedream');
  assert.equal(fallback.lookVersionId, 'lv-1');
  assert.equal(fallback.requiresConsent, true);
  assert.equal(transport.calls.length, 0);
});
test('consent binds exact owner, key, version, garment, person, model and expiry', async () => {
  let now = 0;
  const { t, authorize, transport } = setup({ now: () => now });
  for (const k of Object.keys(accepted))
    await assert.rejects(
      t.confirm(U1, oat, { ...accepted, [k]: false }),
      /CONSENT_REQUIRED/,
    );
  const p = await authorize();
  for (const q of [
    oat,
    { ...p, ...navy },
    { ...p, model: 'mirror-pro-1' },
    { ...p, itemRef: { ...p.itemRef, skuId: 'changed' } },
    { ...p, ...photo },
  ]) {
    await assert.rejects(t.start(U1, q, 'test-key'), /CONSENT_REQUIRED/);
  }
  await assert.rejects(t.start(U2, p, 'test-key'), /NOT_FOUND/);
  await assert.rejects(t.start(U1, p, 'short'), /INVALID_IDEMPOTENCY/);
  assert.equal(transport.calls.length, 0);
  const [a, b] = await Promise.all([
    t.start(U1, p, 'test-key'),
    t.start(U1, p, 'test-key'),
  ]);
  assert.deepEqual(a, b);
  assert.equal(transport.calls.length, 1);
  await assert.rejects(t.start(U1, p, 'test-key2'), /KEY_CONFLICT/);
  await assert.rejects(
    t.start(U1, await authorize(), 'test-key'),
    /KEY_CONFLICT/,
  );
  now = 300000;
  await assert.rejects(t.start(U1, p, 'test-key'), /CONSENT_REQUIRED/);
});
test('M17 S16 same session voice swap, busy lock, late frames and leave/offline', async () => {
  for (const cause of ['offline', 'pagehide']) {
    const { t, transport, open } = setup();
    const sessionId = await open();
    const old = { sessionId, swapSeq: 1 };
    assert.equal(t.frame(U1, old), true);
    let stopped = 0,
      disconnected = 0;
    const gate = Promise.withResolvers();
    const sdk = {
      set: async ({ referenceImage }) => {
        assert.equal(referenceImage, navy.itemRef.referenceImage);
        await gate.promise;
      },
      disconnect: () => disconnected++,
    };
    const change = t.swap(U1, sessionId, { ...navy, origin: 'voice' }, sdk);
    await assert.rejects(t.swap(U1, sessionId, oat, sdk), /SWAP_BUSY/);
    assert.equal(t.frame(U1, old), false);
    gate.resolve();
    const frame = await change;
    assert.equal(frame.swapSeq, 2);
    assert.equal(t.frame(U1, frame), true);
    assert.equal(t.frame(U1, old), false);
    assert.equal(transport.active, 1);
    const resources = {
      cause,
      live: sdk,
      tracks: [{ stop: () => stopped++ }, { stop: () => stopped++ }],
    };
    const [closed] = await Promise.all([
      t.end(U1, sessionId, resources),
      t.end(U1, sessionId, resources),
    ]);
    assert.equal(closed.restored.lookVersionId, 'lv-1');
    assert.equal(t.frame(U1, frame), false);
    assert.equal(stopped, 2);
    assert.equal(disconnected, 1);
    assert.equal(transport.active, 0);
    assert.equal(
      transport.calls.filter((c) => c.path.endsWith('/end')).length,
      1,
    );
    assert.equal(transport.ledger.length, 1);
  }
});
test('close while set pending and provider 202 does not report release prematurely', async () => {
  const transport = new MockIkawnTransport();
  const client = createIkawnClient(transport);
  const finish = client.end;
  let i = 0;
  client.end = (id) =>
    ++i === 1
      ? Promise.resolve({ status: 202, data: { status: 'ending' } })
      : finish(id);
  const { t, open } = setup({ client });
  const sessionId = await open();
  const gate = Promise.withResolvers(),
    started = Promise.withResolvers();
  const pending = t.swap(U1, sessionId, navy, {
    set: () => {
      started.resolve();
      return gate.promise;
    },
  });
  await started.promise;
  assert.equal((await t.end(U1, sessionId)).status, 'ending');
  gate.resolve();
  await assert.rejects(pending, /SESSION_CLOSED/);
  assert.equal((await t.end(U1, sessionId)).status, 'closed');
  assert.equal(transport.active, 0);
});
test('queue, heartbeat, credential renewal, cancel, settlement, expiry and ownership', async () => {
  const { t, transport, open } = setup();
  const a = await open(),
    b = await open(navy, 'test-key2'),
    c = await open(oat, 'test-key3');
  await assert.rejects(t.operation(U2, a, 'heartbeat'), /NOT_FOUND/);
  await assert.rejects(t.end(U2, a), /NOT_FOUND/);
  assert.equal((await t.operation(U1, b, 'queue')).data.billable, false);
  await t.end(U1, c);
  assert.equal(transport.ledger[0].usage_seconds, 0);
  transport.advance(3000);
  assert.equal((await t.operation(U1, a, 'heartbeat')).data.usage_seconds, 3);
  await t.end(U1, a);
  const admitted = await t.operation(U1, b, 'queue');
  const renewed = await t.operation(U1, b, 'connection');
  assert.notEqual(admitted.data.session_token, renewed.data.session_token);
  assert.equal(admitted.data.session_id, renewed.data.session_id);
  transport.advance(30000);
  assert.equal((await t.operation(U1, b, 'get')).data.status, 'expired');
  assert.equal(
    (await createIkawnClient(transport).usage()).data.used_seconds,
    33,
  );
  assert.equal(transport.active, 0);
  assert.equal(
    transport.ledger.every((x) => x.chargedUnits === 0),
    true,
  );
});
test('I0 mock descriptor, no-store, ack and model tool boundaries', async () => {
  const { actions, tools, authorize } = setup();
  const ctx = { owner: U1, idempotencyKey: 'test-key' };
  const result = await actions['POST /api/v1/realtime-sessions'](
    ctx,
    await authorize(),
  );
  assert.equal(result.status, 201);
  assert.equal(result.headers['Cache-Control'], 'no-store');
  assert.deepEqual(
    Object.keys(result.body).sort(),
    contract.components.schemas.RealtimeSession.required.toSorted(),
  );
  ctx.id = result.body.sessionId;
  assert.deepEqual(
    await actions['POST /api/v1/realtime-sessions/:id/connection'](ctx, {
      state: 'connected',
    }),
    { ok: true },
  );
  assert.deepEqual(await actions['DELETE /api/v1/realtime-sessions/:id'](ctx), {
    ok: true,
  });
  assert.deepEqual(Object.keys(tools), [
    'request_tryon',
    'get_tryon_result',
    'get_size_chart',
    'recommend_size',
    'compare_fit',
  ]);
});
test('M18 Seedream original photo, checkpoint, owner-version history and no regeneration', async () => {
  const calls = [];
  const image = { mime: 'image/png', bytes: Buffer.of(1) };
  const selected = { ref_id: oat.itemRef.itemId, asset_id: 'asset' };
  let kind = 'person';
  const { t, authorize } = setup({
    photo: {
      loadPhoto: async () => ({
        mode: 'single',
        target_slot: 'coat',
        snapshot: {
          draft_id: 'lv-1',
          draft_revision: 1,
          slots: { coat: selected },
        },
        person: { ...image, asset_id: 'person', kind },
        garments: [{ ...image, ...selected, slot: 'coat' }],
      }),
      adapter: {
        generate: async () => {
          calls.push('generate');
          return { url: 'private' };
        },
        downloadResult: async () => calls.push('download'),
      },
      checkpoint: async () => calls.push('checkpoint'),
      storeResult: async () => {
        calls.push('store');
        return 'asset-result';
      },
    },
  });
  const p = await authorize(photo);
  await assert.rejects(
    t.start(U1, { ...p, personRef: 'someone' }, 'test-key'),
    /CONSENT_REQUIRED/,
  );
  const results = await Promise.all([
    t.start(U1, p, 'test-key'),
    t.start(U1, p, 'test-key'),
  ]);
  assert.deepEqual(results[0], results[1]);
  const q = { lookVersionId: 'lv-1', currentVersionId: 'lv-2' };
  assert.equal(t.history(U1, q).badge, 'historical_version');
  assert.equal(t.history(U1, q).resultRef, 'asset-result');
  assert.ok(!JSON.stringify(t.history(U1, q)).includes('private'));
  assert.throws(
    () => t.history(U1, { ...q, lookVersionId: 'lv-2' }),
    /NOT_FOUND/,
  );
  assert.throws(() => t.history(U2, q), /NOT_FOUND/);
  t.invalidate(U1, 'person');
  assert.throws(() => t.history(U1, q), /NOT_FOUND/);
  kind = 'tryon_result';
  await assert.rejects(
    t.start(U1, await authorize(photo), 'test-key3'),
    /PHOTO_UNAVAILABLE/,
  );
  assert.deepEqual(calls, ['generate', 'checkpoint', 'download', 'store']);
});
test('hard gate blocks all live paths before fetch and defaults to mock', async () => {
  const original = process.env.IKAWN_LIVE_CALLS_ENABLED;
  try {
    for (const flag of [undefined, 'false', '1', 'TRUE', ' true ']) {
      if (flag === undefined) delete process.env.IKAWN_LIVE_CALLS_ENABLED;
      else process.env.IKAWN_LIVE_CALLS_ENABLED = flag;
      assert.equal(createIkawnClient().mock, true);
      const client = createIkawnClient(new LiveIkawnTransport());
      for (const op of [
        'create',
        'get',
        'heartbeat',
        'queue',
        'connection',
        'end',
        'usage',
      ])
        await assert.rejects(client[op]('test-key'), /IKAWN_LIVE_DISABLED/);
    }
  } finally {
    if (original === undefined) delete process.env.IKAWN_LIVE_CALLS_ENABLED;
    else process.env.IKAWN_LIVE_CALLS_ENABLED = original;
  }
});
after(() => assert.deepEqual(attempts, { ikawn: 0, network: 0 }));
