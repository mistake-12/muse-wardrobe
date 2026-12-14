import { integrationFor } from '../../apps/integration.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv2020 from 'ajv/dist/2020.js';
import { museTools } from '../qoder/agent.mjs';
import {
  assertDTO,
  cardTypes,
  lookTools,
  replayReply,
  validateLook,
} from './contracts-i0.mjs';
import { syntheticCatalog, U1, U2 } from './fixtures-i0.mjs';
import { createApp } from '../../apps/api/app.mjs';
import { authCookie, csrfCookie, identity } from './isolation.mjs';

test('I0 tool statuses, pure wardrobe and self-contained mixed schemas', () => {
  const op = {
    provider: 'justoneapi',
    operation: 'search_products',
    operationId: 'op-1',
    adapterVersion: 'v2',
  };
  assertDTO('SearchOperation', op);
  assert.throws(() =>
    assertDTO('SearchOperation', { ...op, provider: 'everyinfra' }),
  );
  const envelope = {
    refs: [],
    data: null,
    evidence: [],
    freshness: null,
    warnings: [],
  };
  for (const status of [
    'ok',
    'empty',
    'pending',
    'needs_input',
    'unavailable',
    'unknown',
    'denied',
  ])
    assertDTO('ToolResult', { ...envelope, status });
  assert.throws(() =>
    assertDTO('ToolResult', { ...envelope, status: 'success' }),
  );
  const ajv = new Ajv2020();
  const old = ajv.compile(
    museTools.find((t) => t.name === 'propose_outfit').input_schema,
  );
  assert.ok(old({ garment_ids: ['g-black'], reason: 'owned' }));
  assert.ok(
    !old({ garment_ids: ['g-black'], reason: 'owned', snapshotId: 'a' }),
  );
  const { slots, scene, lockedSlots, constraints, evidenceRefs } =
    syntheticCatalog().first;
  const inputs = [
    { slots, scene, lockedSlots, constraints, evidenceRefs },
    { baseVersion: 'lv-1', patch: slots, evidenceRefs },
    { versions: ['lv-1', 'lv-2'] },
  ];
  for (const [i, t] of lookTools.entries()) {
    const validate = ajv.compile(t.input_schema);
    assert.ok(validate(inputs[i]));
    assert.ok(!validate({ ...inputs[i], owner: U2 }));
  }
});
test('locked black trousers v3, integer minor amounts, no unknown price as zero', () => {
  const c = syntheticCatalog(),
    { first, second } = c,
    ctx = { ...c, parent: first };
  assert.equal(validateLook(first, c).newSpendMinor, 28900);
  assert.equal(validateLook(second, ctx).newSpendMinor, 21900);
  for (const modify of [
    (x) => x.slots.bottom.revision++,
    (x) => x.lockedSlots.pop(),
    (x) => x.lockedSlots.push('bag'),
    (x) => (x.slots.coat.garmentId = 'g-grey'),
    (x) => (x.constraints.maxNewSpendMinor = 21900.1),
    (x) => (x.constraints.maxNewSpendMinor = 21899),
    (x) => (x.constraints.maxNewSpendMinor = 50000),
    (x) => x.revision++,
  ]) {
    const v = structuredClone(second);
    modify(v);
    assert.throws(() => validateLook(v, ctx));
  }
  assert.throws(() => validateLook(second, { ...ctx, owner: U2 }), {
    status: 404,
  });
  c.snapshots.get('p-navy-219').priceMinor = null;
  assert.throws(() => validateLook(second, ctx), { code: 'unknown_price' });
});
test('M35 M36 stable replay, unsupported card drops entity and actions', () => {
  assert.equal(cardTypes.length, 11);
  const blocks = cardTypes.map((type, i) => ({
    kind: 'card',
    id: 'c' + i,
    type,
    rev: 1,
    entityRef: 'e' + i,
    status: 'ready',
    evidenceRefs: [],
    actions: [],
    fallbackSummary: '摘要',
  }));
  const reply = {
    schemaVersion: 1,
    turnId: 't',
    replyId: 'r',
    state: 'complete',
    entities: Object.fromEntries(
      blocks.map((b) => [b.entityRef, { kind: b.type, title: b.type }]),
    ),
    blocks: [{ kind: 'text', text: '穿搭' }, ...blocks],
  };
  assert.deepEqual(replayReply(JSON.parse(JSON.stringify(reply))), reply);
  assert.equal(replayReply(reply, []).blocks[1].text, '摘要');
  const unsafe = structuredClone(reply);
  unsafe.blocks[1].actions = [{ id: 'run_script', targetRef: 'e0' }];
  assert.throws(() => replayReply(unsafe));
  unsafe.blocks[1].type = 'FutureCard';
  unsafe.blocks[1].fallbackSummary = '<script>run_script()</script>';
  const fallback = replayReply(unsafe);
  assert.equal(fallback.blocks[1].kind, 'text');
  assert.equal(fallback.blocks[2].id, 'c1');
  assert.ok(!Object.hasOwn(fallback.entities, 'e0'));
  assert.doesNotMatch(JSON.stringify(fallback), /run_script|<script>/);
});
test('A00 M34 health, isolated cookies, cross-owner look 404 before mock allocation; no requests', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('forbidden');
  });
  const origin = 'http://127.0.0.1:5279';

  const pool = {
    connect: async () => pool,
    release() {},
    async query(sql, args) {
      let rows = [];
      if (sql.includes('FROM auth_sessions'))
        rows = [{ owner_id: args[0], csrf_token: 'csrf' }];
      if (sql.includes('FROM users WHERE')) rows = [{ id: U1 }];
      if (sql.includes('AS count')) rows = [{ count: 0 }];
      if (sql.includes('FROM outfit_versions')) {
        assert.match(sql, /owner_id=\$2/);
        assert.equal(args[1], U2);
      }
      if (sql.includes('FROM look_versions')) {
        assert.match(sql, /owner_id=\$1/);
        if (args[0] === U1)
          rows = [
            {
              id: U1,
              created_at: new Date(),
              slots: syntheticCatalog().first.slots,
            },
          ];
      }

      return { rows };
    },
  };
  const app = await createApp({
    pool,
    ...identity,
    devAuth: true,
    appOrigin: origin,
    sessionSecret: 'synthetic-local-session-secret-32',
  });
  t.after(() => app.close());
  const health = await app.inject('/api/v1/health');
  assert.deepEqual(assertDTO('ArchIdentity', health.json()), identity);
  const me = await app.inject({
    url: '/api/v1/me',
    headers: { cookie: 'muse_session=foreign' },
  });
  assert.equal(me.statusCode, 200);
  assert.deepEqual(me.cookies.map((c) => c.name).sort(), [
    csrfCookie,
    authCookie,
  ]);
  const res = await app.inject({
    url: '/api/v1/outfits/' + U1,
    cookies: { [authCookie]: U2 },
  });
  assert.equal(res.statusCode, 404);
  const request = {
    method: 'POST',
    url: '/api/v1/realtime-sessions',
    headers: {
      origin,
      'x-csrf-token': 'csrf',
      'idempotency-key': 'test-arch-a',
    },
    payload: {
      lookVersionId: U1,
      capability: 'tryon',
      model: 'mirror-1',
      consentToken: 'mock',
      itemRef: {
        sourceKind: 'owned',
        itemId: 'g-black',
        referenceImage: 'local',
      },
    },
  };
  const denied = await app.inject({
    ...request,
    cookies: { [authCookie]: U2 },
  });
  assert.equal(denied.statusCode, 404);
  assert.equal(integrationFor(pool).transport.calls.length, 0);
  const deniedConsent = await app.inject({
    ...request,
    cookies: { [authCookie]: U1 },
  });
  assert.equal(deniedConsent.statusCode, 403);
  const grant = await app.inject({
    ...request,
    url: '/api/v1/tryon-consents',
    cookies: { [authCookie]: U1 },
    payload: {
      ...request.payload,
      accepted: {
        person: true,
        garments: true,
        processing: true,
        consumption: true,
      },
    },
  });
  assert.equal(grant.statusCode, 200);
  request.payload.consentToken = grant.json().consentToken;
  const accepted = await app.inject({
    ...request,
    cookies: { [authCookie]: U1 },
  });
  assert.equal(accepted.statusCode, 201);
  assertDTO('RealtimeSession', accepted.json());
  assert.equal(integrationFor(pool).transport.calls.length, 1);
  assert.equal(fetch.mock.callCount(), 0);
});
