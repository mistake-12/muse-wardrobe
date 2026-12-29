import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { createApp } from '../../apps/api/app.mjs';
import {
  JustOneApiService,
  createOfflineJustOneApiClient,
} from '../../packages/justoneapi/index.mjs';

const read = (path) =>
  readFileSync(new URL('../../' + path, import.meta.url), 'utf8');
const contract = JSON.parse(read('docs/contracts/openapi.json'));
const ajv = addFormats(new Ajv2020({ strict: false, allErrors: true }));
const validators = new Map();
function check(schema, value, label) {
  if (!schema) return;
  if (!validators.has(schema))
    validators.set(
      schema,
      ajv.compile({ ...schema, components: contract.components }),
    );
  const validator = validators.get(schema);
  assert.ok(
    validator(value),
    label +
      ' ' +
      ajv.errorsText(validator.errors) +
      ' ' +
      JSON.stringify(value).slice(0, 800),
  );
}

// Use real constraints, WHERE clauses and transaction rollback. Translate the small
// PostgreSQL dialect subset exercised by inject, without mocking route results.
function fakePool() {
  const db = new DatabaseSync(':memory:');
  const stamp = '2026-01-05T05:00:00.000Z';
  db.function('now', () => stamp);
  const migration = read('packages/db/schema.sql');
  const mediaCheck = migration
    .match(/CHECK \(kind IN \([^;]+\)\);/)[0]
    .slice(0, -1);
  const ddl = migration
    .replace(/DO \$\$[\s\S]*?END \$\$;/, '')
    .replace(
      /CHECK\(kind IN \('garment','person','tryon_result'\)\)/,
      mediaCheck,
    )
    .replace(
      /DEFAULT now\(\)(?:\+interval '24 hours')?/g,
      "DEFAULT '" + stamp + "'",
    )
    .replace(
      /ALTER TABLE (\w+)\s+ADD COLUMN IF NOT EXISTS ([^;]+);/g,
      (_, table, fields) =>
        fields
          .split(/,\s*ADD COLUMN IF NOT EXISTS /)
          .filter((f) => !f.startsWith('garment_kind '))
          .map((f) => 'ALTER TABLE ' + table + ' ADD COLUMN ' + f + ';')
          .join('\n'),
    );
  db.exec(ddl);
  return {
    async connect() {
      return this;
    },
    release() {},
    close() {
      db.close();
    },
    async query(sql, args = []) {
      if (sql.startsWith('SELECT pg_advisory_xact_lock')) return { rows: [] };
      const stmt = sql
        .replaceAll(' FOR UPDATE', '')
        .replace(/::(int|text|uuid)\b/g, '')
        .replace(/now\(\)\+interval '7 days'/g, "'2099-01-01'")
        .replace("date_trunc('day',now())", "'2026-01-05'");
      const statement = db.prepare(stmt);
      const params = Object.fromEntries(
        args.map((a, i) => [
          '$' + (i + 1),
          a == null
            ? null
            : typeof a === 'boolean'
              ? Number(a)
              : typeof a === 'object'
                ? JSON.stringify(a)
                : a,
        ]),
      );
      const rows = statement.all(params);
      for (const { name, type } of statement.columns()) {
        for (const row of rows) {
          if (row[name] == null) continue;
          if (type === 'jsonb') row[name] = JSON.parse(row[name]);
          if (type === 'boolean') row[name] = Boolean(row[name]);
          if (type === 'numeric') row[name] = String(row[name]);
        }
      }
      return { rows, rowCount: rows.length };
    },
  };
}

const operations = Object.entries(contract.paths).flatMap(([path, methods]) =>
  Object.keys(methods)
    .filter((m) => m !== 'parameters')
    .map((method) => ({
      path,
      method,
      pattern: new RegExp('^' + path.replace(/\{\w+\}/g, '[^/]+') + '$'),
      op: methods[method],
    })),
);
const origin = 'https://muse.test';
const uid = (i) => '10000000-0000-4000-8000-' + String(i).padStart(12, '0');
const cardType = 'application/vnd.muse.size-card+json';

test('MUSE 2.0 offline contract and persistence', async (t) => {
  const pool = fakePool();
  const calls = [],
    secret = randomUUID();
  const ikawnClient = {
    async createSession() {
      calls.push('create');
      return {
        id: 'mirror_1',
        status: 'active',
        transport_handshake: true,
        connection: { access_token: 'scoped-for-this-session-only' },
        api_key: secret,
        session_token: 'echo ' + secret,
      };
    },
    async heartbeat() {
      calls.push('heartbeat');
      return { status: 'live' };
    },
    async endSession() {
      calls.push('end');
    },
  };
  t.mock.method(globalThis, 'fetch', async () => assert.fail('External call'));
  const app = await createApp({
    pool,
    devAuth: true,
    allowTestIdentityHeader: true,
    sessionSecret: randomUUID(),
    appOrigin: origin,
    ikawnClient,
    ikawnApiKey: secret,
    ikawnEnabled: true,
    realtimeTryonEnabled: true,
    schedulerEnabled: true,
    deepResearchEnabled: true,
    justOneApiService: new JustOneApiService({
      client: createOfflineJustOneApiClient(),
    }),
    readSizeChart: async () => [
      { size: 'M', chest: 104, shoulder: 44, length: 65 },
      { size: 'L', chest: 110, shoulder: 46, length: 68 },
    ],
  });
  t.after(async () => {
    await app.close();
    pool.close();
  });
  const seen = new Set();
  let key = 0;
  async function login(owner, server = app) {
    const response = await server.inject({
      url: '/api/v1/me',
      headers: { 'x-test-user-id': owner },
    });
    assert.equal(response.statusCode, 200, response.body);
    const session = {
      cookie: response.headers['set-cookie'].split(';')[0],
      'x-csrf-token': response.json().csrf_token,
      origin,
    };
    return async function api(method, url, payload, status, extra = {}) {
      const opInfo = operations.find(
        (o) =>
          o.method === method.toLowerCase() &&
          o.pattern.test(url.split('?')[0]),
      );
      assert.ok(opInfo, url);
      const { path, op } = opInfo;
      const label = method + ' ' + path;
      const expected =
        status ??
        Number(Object.keys(op.responses).find((c) => c.startsWith('2')));
      if (expected < 400)
        check(
          op.requestBody?.content?.['application/json'].schema,
          payload,
          label,
        );
      const headers = {
        ...session,
        'idempotency-key': 'request-' + ++key,
        ...extra,
      };
      const res = await server.inject({
        method,
        url: '/api/v1' + url,
        headers,
        payload,
      });
      assert.equal(res.headers['cache-control'], 'no-store');
      assert.ok(!res.body.includes(secret), 'server credential leaked');
      assert.equal(
        res.statusCode,
        expected,
        label + ' ' + res.body.slice(0, 700),
      );
      if (expected < 400) seen.add(label);
      if (expected === 204) {
        assert.equal(res.body, '');
        return;
      }
      const json = res.json();
      const schema =
        expected >= 400
          ? contract.components.schemas.Error
          : headers.accept === cardType
            ? contract.components.schemas.GenerativeCard
            : op.responses[expected].content['application/json'].schema;
      check(schema, json, label);
      return json;
    };
  }
  const a = await login(uid(1)),
    other = await login(uid(2));
  for (const [i, kind] of [
    [3, 'garment'],
    [4, 'garment'],
    [5, 'size_chart'],
    [6, 'selfie'],
  ])
    await pool.query(
      "INSERT INTO media_assets(id,owner_id,kind,object_key,mime,bytes,status) VALUES($1,$2,$3,$1,'image/png',100,'ready')",
      [uid(i), uid(1), kind],
    );
  let top, bottom, product;
  const search = { keyword: '风衣', category: 'coat' };
  await t.test('capabilities, CSRF, origin and replay conflicts', async () => {
    const caps = await a('GET', '/capabilities');
    for (const k of [
      'ikawn_realtime_tryon',
      'justoneapi',
      'deep_research',
      'size_consultant',
      'scheduler',
    ])
      assert.equal(typeof caps[k], 'boolean');
    assert.equal(caps.realtime_tryon_provider, 'ikawn');
    assert.equal(caps.ikawn_realtime_tryon, true);
    const body = { destination: '北京', days_count: 4, max_items: 7 };
    await a('POST', '/travel-packing-tasks', body, 403, {
      origin: 'https://other.invalid',
    });
    await a('POST', '/travel-packing-tasks', body, 403, {
      'x-csrf-token': 'wrong',
    });
    const headers = { 'idempotency-key': 'trip-test' };
    const first = await a('POST', '/travel-packing-tasks', body, 202, headers);
    assert.equal(first.status, 'queued');
    assert.deepEqual(
      await a('POST', '/travel-packing-tasks', body, 202, headers),
      first,
    );
    assert.equal(
      (
        await a(
          'POST',
          '/travel-packing-tasks',
          { ...body, days_count: 2 },
          409,
          headers,
        )
      ).error.code,
      'idempotency_conflict',
    );
    assert.equal(
      (await a('GET', '/tasks/' + first.task_id)).type,
      'travel_packing',
    );
  });
  await t.test(
    'garment v2 fields, batch intake, briefing, calendar, diagnosis',
    async () => {
      top = await a('POST', '/garments', {
        category: 'top',
        name: '白衬衫',
        source: 'manual',
        image_asset_id: uid(3),
        brand: 'Sample',
        purchase_price_fen: 9900,
        label_size: 'M',
        tags: ['夏'],
        is_reference_garment: true,
      });
      bottom = await a('POST', '/garments', {
        category: 'bottom',
        name: '黑色直筒裤',
        source: 'manual',
        image_asset_id: uid(4),
      });
      top = await a('PATCH', '/garments/' + top.id, {
        expected_revision: 0,
        fit_notes: '合身',
        wash_notes: '冷水',
        tags: ['春'],
      });
      assert.equal(top.purchase_price_fen, 9900);
      assert.equal(top.is_reference_garment, true);
      assert.deepEqual(top.tags, ['春']);
      top = await a('PATCH', '/garments/' + top.id, {
        expected_revision: top.revision,
        is_reference_garment: false,
      });
      await other('GET', '/garments/' + top.id, undefined, 404);
      const intake = await a('POST', '/wardrobe/batch-intake', {
        asset_ids: [uid(3)],
      });
      const queued = (
        await pool.query('SELECT * FROM tasks WHERE id=$1', [intake.task_id])
      ).rows[0];
      assert.equal(queued.type, 'garment_extract');
      assert.equal(queued.confirmation_required, true);
      assert.equal((await a('GET', '/garments')).data.length, 2);
      assert.equal(
        (await a('GET', '/today/briefing?temp_c=20&city=London'))
          .recommended_look.owned_count,
        2,
      );
      assert.equal(
        (await a('GET', '/calendar?week_start=2026-01-05')).days.length,
        7,
      );
      assert.equal(
        (await a('GET', '/wardrobe/diagnosis?budget_cap_fen=30000'))
          .budget_upgrade_plan.budget_cap_fen,
        30000,
      );
      await a('GET', '/wardrobe/diagnosis?budget_cap_fen=1.2', undefined, 400);
    },
  );
  await t.test(
    'offline search, cents, concrete wardrobe gains and six-factor feed',
    async () => {
      const result = await a('POST', '/products/search', search);
      product = result.data[0];
      assert.equal(product.price_fen, 26990);
      assert.equal((await a('POST', '/products/search', search)).cached, true);
      const path = '/products/' + product.id;
      assert.deepEqual(await a('GET', path), product);
      await other('GET', path, undefined, 404);
      const gain = await a('POST', path + '/wardrobe-gain', {
        locked_garment_ids: [top.id],
        scene: 'daily',
      });
      assert.ok(gain.unlocked_outfit_count > 0);
      assert.deepEqual(
        gain.combinations[0].garment_ids.sort(),
        [top.id, bottom.id].sort(),
      );
      await a('POST', '/discover/saved', {
        bucket: 'wishlist_product',
        ref_id: product.id,
        snapshot: product,
      });
      assert.equal(
        (await a('GET', '/discover/saved?bucket=wishlist_product')).data.length,
        1,
      );
      assert.equal((await other('GET', '/discover/saved')).data.length, 0);
      const low = await a('GET', '/discover?exploration_ratio=0&limit=1');
      const high = await a('GET', '/discover?exploration_ratio=1');
      assert.ok(high.weights.exploration > low.weights.exploration);
      assert.equal(Object.keys(low.data[0].score_breakdown).length, 6);
      assert.deepEqual(low.data[0].applied_weights, low.weights);
      await a('GET', '/discover/trends');
      await a('GET', '/discover?exploration_ratio=2', undefined, 400);
      assert.equal((await a('GET', '/discover?sub_tab=saved')).data.length, 1);
    },
  );
  await t.test(
    'Lumi multimodal turns, sequence, card action, research',
    async () => {
      const path = '/conversations/' + uid(7) + '/turns';
      const input = {
        text: '通勤',
        expected_seq: 0,
        budget_cap_fen: 30000,
        locked_garment_ids: [top.id],
        attachments: [{ asset_id: uid(6), intent: 'selfie_critique' }],
        card_action: { id: 'ask_lumi', label: 'Lumi' },
      };
      await other('POST', path, input, 404);
      await a('POST', path, { ...input, budget_cap_fen: 5.5 }, 400);
      await a('POST', path, { ...input, attachments: [{}] }, 400);
      await a(
        'POST',
        path,
        { ...input, card_action: { id: 'bad', label: 'x' } },
        400,
      );
      const result = await a('POST', path, input);
      const task = await a('GET', '/tasks/' + result.task_id);
      const history = await a('GET', path);
      assert.equal(history.turns.length, 1);
      assert.deepEqual(history.turns[0].reply_envelope, task.result);
      assert.equal(task.result.blocks[0].type, 'OutfitCard');
      await a('POST', path, input, 409);
      await other('GET', path, undefined, 404);
      const research = await a('POST', '/deep-research-tasks', {
        topic: '通勤',
        budget_cap_fen: 50000,
      });
      assert.equal(
        (await a('GET', '/tasks/' + research.task_id)).type,
        'deep_research',
      );
    },
  );
  await t.test(
    'look history, slot locks, ownership and optimistic draft adoption',
    async () => {
      const owned = (g, locked = false) => ({
        source: 'owned',
        slot: g.category,
        ref_id: g.id,
        locked,
        name: g.name,
        currency: 'CNY',
        price_fen: 0,
      });
      const coat = {
        source: 'candidate_product',
        slot: 'coat',
        name: product.title,
        ref_id: product.id,
        currency: 'CNY',
        price_fen: product.price_fen,
        locked: false,
      };
      const body = { scene: 'daily', items: [owned(top, true), owned(bottom)] };
      await other('POST', '/looks', body, 422);
      const look = await a('POST', '/looks', body);
      const path = '/looks/' + look.id;
      const change = { expected_revision: 1, replace_items: [coat] };
      await other('POST', path + '/revisions', change, 404);
      await a(
        'POST',
        path + '/revisions',
        { ...change, replace_items: [{ ...coat, slot: 'top' }] },
        422,
      );
      const mixed = await a('POST', path + '/revisions', change);
      assert.equal(mixed.parent_revision, 1);
      assert.equal(mixed.known_subtotal_fen, 26990);
      assert.equal(mixed.added_budget_fen, 26990);
      assert.equal(mixed.owned_count, 2);
      await a('POST', path + '/revisions', change, 409);
      const adoption = {
        scene: 'daily',
        look_revision: 1,
        expected_draft_revision: 0,
      };
      await a(
        'POST',
        path + '/adoptions',
        { ...adoption, look_revision: 2 },
        422,
      );
      await other('POST', path + '/adoptions', adoption, 404);
      const draft = await a('POST', path + '/adoptions', adoption);
      assert.equal(draft.slots.top.locked, true);
      assert.equal(draft.revision, 1);
      await a('POST', path + '/adoptions', adoption, 409);
      const lifecycle = '/garments/' + top.id + '/lifecycle';
      const wear = {
        expected_revision: top.revision,
        increment_wear_count: true,
      };
      await other('POST', lifecycle, wear, 404);
      top = await a('POST', lifecycle, wear);
      assert.equal(top.wear_count, 1);
      assert.ok(top.last_worn_at);
      await a('POST', lifecycle, wear, 409);
      top = await a('POST', lifecycle, {
        expected_revision: top.revision,
        lifecycle_state: 'care',
        care_alert: '手洗',
      });
      assert.equal(top.care_alert, '手洗');
      await a(
        'POST',
        path + '/adoptions',
        { ...adoption, expected_draft_revision: 1 },
        422,
      );
    },
  );
  await t.test(
    'safe preview never contacts Mirror and live mode needs both consents',
    async () => {
      const base = '/realtime-tryon-sessions';
      const preview = await a('POST', base, {});
      assert.equal(preview.execution_mode, 'safe_preview');
      const path = base + '/' + preview.session_id;
      await other('PATCH', path, { item_id: 'x' }, 404);
      await other('POST', path + '/heartbeat', undefined, 404);
      await other('DELETE', path, undefined, 404);
      await a('PATCH', path, {
        slot: 'top',
        item_id: top.id,
        reference_asset_id: uid(3),
      });
      const switched = await a('PATCH', path, { voice_prompt: '自然光' });
      assert.equal(switched.active_item_id, top.id);
      assert.equal(switched.prompt, '自然光');
      const history = (
        await pool.query('SELECT data FROM tryon_sessions WHERE id=$1', [
          preview.session_id,
        ])
      ).rows[0].data.switch_history;
      assert.equal(history.length, 2);
      assert.equal(history[1].method, 'live.set');
      await a('POST', path + '/heartbeat');
      await a('DELETE', path);
      await a('POST', path + '/heartbeat', undefined, 404);
      const live = { execution_mode: 'live_inference' };
      assert.equal(
        (await a('POST', base, live, 422)).error.code,
        'live_quota_confirmation_required',
      );
      await a('POST', base, { ...live, live_quota_confirmed: true }, 422);
      assert.deepEqual(calls, []);
      const options = {
        ...live,
        live_quota_confirmed: true,
        camera_consent: true,
      };
      const key = { 'idempotency-key': 'live-test' };
      const session = await a('POST', base, options, 201, key);
      assert.deepEqual(await a('POST', base, options, 201, key), session);
      assert.equal(session.session_token, undefined);
      assert.equal(session.sdk_session.transport_handshake, true);
      assert.equal(session.sdk_session.connection.access_token, 'scoped-for-this-session-only');
      assert.equal(JSON.stringify(session).includes(secret), false);
      const stored = (await pool.query('SELECT data FROM tryon_sessions WHERE id=$1', [session.session_id])).rows[0].data;
      assert.equal(JSON.stringify(stored).includes('scoped-for-this-session-only'), false);
      await a('POST', base + '/' + session.session_id + '/heartbeat');
      await a('DELETE', base + '/' + session.session_id);
      assert.deepEqual(calls, ['create', 'heartbeat', 'end']);
      ikawnClient.createSession = async () => ({
        id: 'mirror_2', status: 'active', session_token: 'temporary',
        connection: { token: 'temporary', debug: secret }, api_key: secret,
      });
      const liveSession = await a('POST', base, options, 201, { 'idempotency-key': 'live-sdk-test' });
      assert.equal(liveSession.sdk_session.connection.token, 'temporary');
      assert.ok(!JSON.stringify(liveSession).includes(secret));
      await a('DELETE', base + '/' + liveSession.session_id);
    },
  );
  await t.test(
    'size archive, reference, cm comparison, SizeCard and feedback',
    async () => {
      assert.equal((await a('GET', '/fit-profile')).revision, 0);
      const body = {
        expected_revision: 0,
        body_measurements: { height_cm: 175, chest_cm: 94 },
        fit_preference: 'regular',
      };
      await a('PUT', '/fit-profile', body);
      await a('PUT', '/fit-profile', body, 409);
      const ref = {
        id: 'ref',
        name: '风衣',
        category: 'coat',
        label_size: 'M',
        measurements_cm: { chest: 104, shoulder: 44, length: 65 },
        wear_impression: '合身',
      };
      await a('POST', '/fit-profile/reference-garments', ref);
      const input = {
        product_id: product.id,
        reference_garment_id: 'ref',
        size_chart_asset_id: uid(5),
      };
      const size = await a('POST', '/size-recommendations', input);
      assert.equal(size.recommended_size, 'M');
      assert.equal(size.deltas.find((d) => d.key === 'chest').delta_cm, 0);
      assert.equal(
        (
          await a('POST', '/size-recommendations', input, 200, {
            accept: cardType,
          })
        ).type,
        'SizeCard',
      );
      assert.equal(
        (await a('POST', '/size-recommendations', { product_id: product.id }))
          .confidence,
        'insufficient_data',
      );
      const p = await a('POST', '/fit-feedback', {
        item_name: '风衣',
        garment_or_product_id: product.id,
        tags: ['too_tight'],
      });
      assert.equal(p.revision, 3);
      assert.deepEqual(await a('GET', '/fit-profile'), p);
      assert.equal((await other('GET', '/fit-profile')).revision, 0);
    },
  );
  await t.test(
    'style DNA, evidence, explicit promotion, revocation, reports and Dream',
    async () => {
      const path = '/style-profile';
      const initial = await a('GET', path);
      assert.equal(initial.style_dna.length, 5);
      assert.equal(initial.representative_palette.length, 5);
      assert.equal(initial.common_formulas.length, 2);
      assert.equal(initial.seasonal_report.outfits_worn_count, 34);
      assert.equal(initial.seasonal_report.wardrobe_utilization_rate, 0.78);
      assert.equal(initial.growth_plan.milestones.length, 4);
      assert.equal(initial.memories.filter(m => m.status === 'active').length, 12);
      assert.equal(initial.memories.filter(m => m.status === 'pending_confirmation').length, 2);
      const otherInitial = await other('GET', path);
      assert.deepEqual(otherInitial.memories.map(m => m.statement), initial.memories.map(m => m.statement));
      assert.ok(otherInitial.memories.every(m => !initial.memories.some(x => x.id === m.id)));
      const input = {
        layer: 'inferred_cognition',
        kind: 'inferred',
        statement: '喜欢极简',
        confidence: 0.7,
        evidence_refs: ['turn-1'],
      };
      const memory = await a('POST', path + '/memories', input);
      const url = path + '/memories/' + memory.id;
      await other('PATCH', url, { statement: 'other' }, 404);
      await other('DELETE', url, undefined, 404);
      assert.equal(memory.status, 'pending_confirmation');
      const promoted = await a('PATCH', url, { promote_to_explicit: true });
      assert.equal(promoted.kind, 'explicit');
      assert.equal(promoted.confidence, 1);
      await a('PATCH', url, { kind: 'inferred' }, 400);
      await a('DELETE', url);
      assert.deepEqual((await a('GET', path)).memories, initial.memories);
      const row = (
        await pool.query('SELECT * FROM memory_entries WHERE id=$1', [
          memory.id,
        ])
      ).rows[0];
      assert.equal(row.status, 'revoked');
      assert.ok(row.revoked_at);
      const quiz = await a('POST', path + '/quiz', {
        answers: [{ card_id: '1', style_tag: 'minimal', reaction: 'like' }],
      });
      assert.ok(quiz.style_dna.some((axis) => axis.score > 50));
      const plan = {
        id: 'p',
        title: '成长',
        from_style: 'a',
        target_style: 'b',
        duration_months: 3,
        current_phase_index: 0,
        milestones: [],
      };
      await a('PUT', path + '/growth-plan', plan);
      for (const kind of [
        'seasonal',
        'monthly',
        'dna',
        'style_dna',
        'growth_plan',
      ])
        await a('GET', path + '/reports/' + kind);
      await a(
        'POST',
        path + '/dream-reviews',
        { confirmed_by_user: false },
        400,
      );
      const dream = await a('POST', path + '/dream-reviews', {
        confirmed_by_user: true,
      });
      assert.equal(
        (await a('GET', '/tasks/' + dream.task_id)).type,
        'dream_review',
      );
    },
  );
  await t.test(
    'schedule confirmation, conflict, run history, isolation and deletion',
    async () => {
      const body = {
        kind: 'daily_outfit',
        title: 'Daily',
        goal: '通勤',
        cron_or_rule: '07:00',
        budget_cap_fen: 30000,
        confirmed_by_user: true,
      };
      await a('POST', '/schedules', { ...body, confirmed_by_user: false }, 400);
      await a('POST', '/schedules', { ...body, budget_cap_fen: 2.5 }, 400);
      const s = await a('POST', '/schedules', body);
      assert.ok(s.next_run_at);
      const path = '/schedules/' + s.id;
      const presets = (await a('GET', '/schedules')).data.filter(row => row.id !== s.id);
      assert.equal(presets.length, 6);
      assert.ok(presets.every(row => row.paused && !row.next_run_at && !row.last_run_at));
      const patch = { expected_revision: 0, paused: true };
      await other('PATCH', path, patch, 404);
      await other('GET', path + '/runs', undefined, 404);
      await other('POST', path + '/run-now', undefined, 404);
      await other('DELETE', path, undefined, 404);
      assert.equal((await a('PATCH', path, patch)).next_run_at, null);
      await a('PATCH', path, patch, 409);
      await a('PATCH', path, { expected_revision: 1, paused: false });
      const run = await a('POST', path + '/run-now');
      const history = await a('GET', path + '/runs');
      assert.equal(history.data[0].task_id, run.task_id);
      assert.equal(history.data[0].status, 'succeeded');
      await a('DELETE', path);
      assert.deepEqual((await a('GET', '/schedules')).data, presets);
    },
  );
  await t.test('Forward API queues native work only on confirmed reviews and active schedules', async () => {
    const local = await createApp({
      pool, devAuth: true, allowTestIdentityHeader: true,
      sessionSecret: randomUUID(), appOrigin: origin,
      qoderMode: 'forward', forwardTemplateId: 'tmpl_lumi',
      dreamEnabled: true, schedulerEnabled: true,
    });
    try {
      const api = await login(uid(9), local);
      const review = await api('POST', '/style-profile/dream-reviews', { confirmed_by_user: true });
      const query = 'SELECT * FROM tasks WHERE id=$1';
      const task = (await pool.query(query, [review.task_id])).rows[0];
      assert.equal(task.input_snapshot.forward_template, 'tmpl_lumi');
      assert.ok(task.confirmed_at);
      const schedule = await api('POST', '/schedules', {
        kind: 'daily_outfit', title: 'Daily', goal: '通勤', cron_or_rule: '07:00', confirmed_by_user: true,
      });
      const path = '/schedules/' + schedule.id;
      const run = await api('POST', path + '/run-now', {});
      assert.equal(run.status, 'queued');
      const manual = (await pool.query(query, [run.task_id])).rows[0];
      assert.equal(manual.input_snapshot.forward_manual, true);
      assert.equal(manual.input_snapshot.schedule_revision, schedule.revision);
      assert.equal((await api('GET', path + '/runs')).data.length, 0);
      await api('PATCH', path, { expected_revision: 0, paused: true });
      await api('POST', path + '/run-now', {}, 409);
      await api('DELETE', path);
    } finally {
      await local.close();
    }
  });
  await t.test(
    'merchant chart survives snapshot storage without image extraction',
    async () => {
      const client = createOfflineJustOneApiClient();
      const searchProducts = client.searchTaobaoProducts;
      client.searchTaobaoProducts = async (params) => {
        const response = await searchProducts(params);
        response.data.model.itemList[0].sizeChart = [
          { size: 'S', chest: 98, shoulder: 43, length: 64 },
          { size: 'M', chest: 104, shoulder: 44, length: 65 },
        ];
        return response;
      };
      const local = await createApp({
        pool,
        devAuth: true,
        allowTestIdentityHeader: true,
        sessionSecret: randomUUID(),
        appOrigin: origin,
        justOneApiService: new JustOneApiService({ client }),
      });
      try {
        const api = await login(uid(1), local);
        const { data } = await api('POST', '/products/search', search);
        const rec = await api('POST', '/size-recommendations', {
          product_id: data[0].id,
        });
        assert.equal(rec.recommended_size, 'M');
        assert.equal(rec.size_matrix.length, 2);
      } finally {
        await local.close();
      }
    },
  );
  await t.test(
    'unconfigured live inference fails closed and product search works offline',
    async () => {
      const local = await createApp({
        pool,
        devAuth: true,
        allowTestIdentityHeader: true,
        sessionSecret: randomUUID(),
        appOrigin: origin,
      });
      try {
        const client = await login(uid(8), local);
        const denied = await client(
          'POST',
          '/realtime-tryon-sessions',
          {
            execution_mode: 'live_inference',
            camera_consent: true,
            live_quota_confirmed: true,
          },
          503,
        );
        assert.equal(denied.error.code, 'realtime_unconfigured');
        const { data } = await client('POST', '/products/search', search);
        assert.ok(data.length);
        assert.deepEqual(
          (await client('POST', '/products/search', search)).data,
          data,
        );
        assert.equal(
          (await client('GET', '/today/briefing')).recommended_look,
          null,
        );
      } finally {
        await local.close();
      }
    },
  );
  await t.test(
    'non-daily schedules produce scoped history without any provider',
    async () => {
      for (const kind of contract.components.schemas.ProactiveSchedule.properties.kind.enum.filter(
        (k) => k !== 'daily_outfit',
      )) {
        const s = await a('POST', '/schedules', {
          kind,
          title: kind,
          goal: '上海',
          cron_or_rule: 'MON 08:00',
          confirmed_by_user: true,
        });
        const path = '/schedules/' + s.id;
        const task = await a('POST', path + '/run-now');
        assert.equal(
          (await a('GET', path + '/runs')).data[0].task_id,
          task.task_id,
        );
        await a('DELETE', path);
      }
    },
  );
  await t.test('care reminders use the current wash cycle, not imported lifetime wears', async () => {
    const user = await login(uid(15));
    await pool.query(
      "INSERT INTO media_assets(id,owner_id,kind,object_key,mime,bytes,status) VALUES($1,$2,'garment',$1,'image/png',100,'ready')",
      [uid(16), uid(15)],
    );
    const g = await user('POST', '/garments', {
      category: 'top', name: '针织衫', source: 'manual', image_asset_id: uid(16), wear_count: 24,
    });
    const path = '/garments/' + g.id + '/lifecycle';
    const change = (expected_revision, params) => user('POST', path, { expected_revision, ...params });
    assert.equal((await change(0, { care_wear_threshold: 2 })).care_due, false);
    const first = await change(1, { increment_wear_count: true });
    assert.deepEqual([first.wear_count, first.wear_since_care, first.care_due], [25, 1, false]);
    const second = await change(2, { increment_wear_count: true });
    assert.deepEqual([second.wear_count, second.wear_since_care, second.care_due], [26, 2, true]);
    assert.equal((await user('GET', '/garments')).data[0].care_due, true);
    const schedule = await user('POST', '/schedules', {
      kind: 'care_reminder', title: '保养提醒', goal: '检查衣物', cron_or_rule: 'MON 08:00',
      confirmed_by_user: true,
    });
    const job = '/schedules/' + schedule.id;
    await user('POST', job + '/run-now');
    assert.equal((await user('GET', job + '/runs')).data[0].summary, '保养提醒 · 1 件');
    await change(3, { care_action: 'wait' });
    const clean = await change(4, { care_action: 'return' });
    assert.deepEqual([clean.wear_count, clean.wear_since_care, clean.care_due], [26, 0, false]);
  });
  await t.test('first sign-in is durable, private and starts no jobs', async () => {
    const user = await login(uid(13));
    const profile = await user('GET', '/style-profile');
    const reminders = (await user('GET', '/schedules')).data;
    assert.equal(reminders.length, 6);
    const remove = profile.memories[0];
    const edit = profile.memories[1];
    await user('DELETE', '/style-profile/memories/' + remove.id);
    const pending = profile.memories.find(entry => entry.status === 'pending_confirmation');
    await user('DELETE', '/style-profile/memories/' + pending.id);
    await user('PATCH', '/style-profile/memories/' + edit.id, { statement: '喜欢深蓝色' });
    for (const row of reminders) {
      const path = '/schedules/' + row.id;
      const enabled = await user('PATCH', path, { expected_revision: row.revision, paused: false });
      assert.ok(enabled.next_run_at);
      const paused = await user('PATCH', path, { expected_revision: enabled.revision, paused: true });
      assert.equal(paused.next_run_at, null);
    }
    await user('DELETE', '/schedules/' + reminders[0].id);
    const again = await login(uid(13));
    const after = await again('GET', '/style-profile');
    assert.equal(after.memories.length, 12);
    assert.deepEqual(after.style_dna, profile.style_dna);
    assert.deepEqual(after.representative_palette, profile.representative_palette);
    assert.deepEqual(after.growth_plan, profile.growth_plan);
    assert.ok(!after.memories.some(m => m.id === pending.id));
    assert.ok(!after.memories.some(m => m.id === remove.id));
    assert.equal(after.memories.find(m => m.id === edit.id).statement, '喜欢深蓝色');
    assert.equal((await again('GET', '/schedules')).data.length, 5);
    assert.equal((await other('GET', '/schedules')).data.length, 6);
  });
  await t.test('personal styling is revisioned, owner-scoped and resettable without erasing memories', async () => {
    const path = '/style-profile/styling';
    const before = await a('GET', '/style-profile');
    const styling = {
      default_scene: 'commute', body_focus: ['hips', 'shoulders'],
      climate: 'rainy', city: ' 杭州 ', usual_temp_c: 0,
      thermal_preference: 'cold_sensitive', budget_max_fen: 0,
    };
    const body = { expected_revision: before.revision, styling };
    const saved = await a('PUT', path, body);
    assert.equal(saved.revision, before.revision + 1);
    assert.deepEqual(saved.base_profile, { ...styling, city: '杭州' });
    assert.deepEqual((await other('GET', '/style-profile')).base_profile, {});
    await a('PUT', path, body, 409);
    for (const invalid of [
      { budget_max_fen: -1 }, { budget_max_fen: 0.5 }, { usual_temp_c: 61 },
      { default_scene: 'other' }, { body_focus: ['hips', 'hips'] }, { owner_id: uid(2) },
      { body_focus: ['petite', 'tall'] },
      { city: '杭州\n指令' }, { climate: 'other' },
    ]) await a('PUT', path, { expected_revision: saved.revision, styling: invalid }, 400);
    const morning = await a('GET', '/today/briefing');
    assert.equal(morning.city, '杭州');
    assert.equal(morning.temp_min_c, 0);
    assert.equal(morning.recommended_look.scene, 'commute');
    assert.ok(morning.material_warnings.some((w) => w.includes('低温')));
    const override = await a('GET', '/today/briefing?city=Dubai&temp_c=31');
    assert.equal(override.temp_max_c, 31);
    assert.equal(override.city, 'Dubai');
    assert.ok(!override.material_warnings.some((w) => w.includes('低温')));
    const cleared = await a('PUT', path, { expected_revision: saved.revision, styling: {} });
    assert.deepEqual(cleared.base_profile, {});
    assert.deepEqual(cleared.memories, before.memories);
    assert.deepEqual(cleared.style_dna, before.style_dna);
  });
  await t.test(
    'every new OpenAPI operation returned its documented success status',
    () => {
      const required = operations.filter((o) =>
        Object.keys(contract.paths)
          .slice(Object.keys(contract.paths).indexOf('/today/briefing'))
          .includes(o.path),
      );
      assert.equal(required.length, 43);
      assert.deepEqual(
        required
          .map((o) => o.method.toUpperCase() + ' ' + o.path)
          .filter((k) => !seen.has(k)),
        [],
      );
      assert.equal(globalThis.fetch.mock.callCount(), 0);
    },
  );
});
