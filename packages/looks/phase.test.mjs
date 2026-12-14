import { Worker } from '../../apps/worker/runtime.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { embeddedPool } from '../../scripts/embedded-arch-a.mjs';
import { createApp } from '../../apps/api/app.mjs';
import { migrate, one, all } from '../db/index.mjs';
import { verifyDatabase } from '../db/index.mjs';
import { databaseTarget } from '../domain/isolation.mjs';
import { U1, U2 } from '../domain/fixtures-i0.mjs';
import { sampleCatalog } from './store.mjs';
import {
  createLook,
  ownedSlot,
  candidateSlot,
  analyzeWardrobe,
  resolveVisual,
  visualIndexMap,
} from './engine.mjs';
import { executeReadOnlyTool } from '../../server/reference/muse-tools.mjs';
import { paths, importDraft, reviewRules } from '../community-a/service.mjs';
import {
  declarations,
  routeTool,
  checkSkillTools,
} from '../qoder/tool-registry.mjs';
import {
  archPackages,
  archiveMatches,
  skillForm,
} from '../qoder/skill-publisher.mjs';
import { agentDefinition } from '../qoder/agent.mjs';
import { zipSync } from 'fflate';
test('S01 S02 S05 S11 owner, availability, pricing, lock, visual ambiguity and travel', async () => {
  const { garments, products } = sampleCatalog(U1);
  const ctx = {
    owner: U1,
    garments: new Map(garments.map((g) => [g.id, g])),
    snapshots: new Map(products.map((g) => [g.id, g])),
  };
  const input = {
    scene: 'commute',
    constraints: { currency: 'CNY', maxNewSpendMinor: 30000 },
    slots: { bottom: ownedSlot(garments[0]), coat: candidateSlot(products[0]) },
    lockedSlots: ['bottom'],
    evidenceRefs: [],
  };
  const { look } = createLook(ctx, input);
  for (const availability of ['laundry', 'loaned', 'resale']) {
    garments[0].availability = availability;
    assert.throws(() => createLook(ctx, input), {
      code: 'garment_unavailable',
    });
  }
  garments[0].availability = 'available';
  assert.throws(() => createLook({ ...ctx, owner: U2 }, input), {
    status: 404,
  });
  assert.throws(
    () =>
      createLook(
        ctx,
        {
          baseVersion: look.id,
          patch: { bottom: ownedSlot(garments[1]) },
          evidenceRefs: [],
        },
        look,
      ),
    { code: 'locked_slot' },
  );
  for (const priceMinor of [null, 35900]) {
    products[2].priceMinor = priceMinor;
    assert.throws(
      () =>
        createLook(ctx, {
          ...input,
          slots: { coat: candidateSlot(products[2]) },
          lockedSlots: [],
        }),
      { status: 422 },
    );
  }
  const display = visualIndexMap(
    products.map((p) => ({ type: 'ProductCard', entityRef: p.id })),
  );
  products.unshift(products.pop());
  assert.notEqual(products[1].id, 'p-navy-219');
  assert.equal(resolveVisual(display, 2, 'products'), 'p-navy-219');
  display.outfits.push({ visualIndex: 2, entityRef: 'B' });
  assert.equal(resolveVisual(display, 2), null);
  const d = analyzeWardrobe(ctx);
  assert.equal(d.itinerary.length, 5);
  assert.ok(d.packingList.length <= 7);
  assert.deepEqual([d.noBuy.added, d.one.added, d.budget.added], [0, 1, 1]);
  await assert.rejects(
    executeReadOnlyTool(
      {
        name: 'propose_outfit',
        input: { garment_ids: ['g-black', 'p-oat-289'], reason: 'mix' },
      },
      { userId: U1, taskId: 't' },
      { getGarments: async () => [garments[0]] },
    ),
    /unavailable/,
  );
});
test('S06 S20 eight unconfirmed paths and structured-only rules', () => {
  for (const path of paths) {
    const sourceRef =
      path === 'note_link'
        ? 'https://xhslink.com/a'
        : path === 'product_link'
          ? 'https://item.taobao.com/a'
          : 'asset';
    const draft = importDraft({
      path,
      sourceRef,
      date: '2026-12-15',
      occasion: '婚礼',
      extractConsent: true,
    });
    assert.equal(draft.confirmed, false);
    assert.equal(draft.sourceRef, sourceRef);
  }
  assert.throws(() => importDraft({ path: 'calendar_image', sourceRef: 'a' }), {
    status: 403,
  });
  assert.throws(() =>
    reviewRules({ scope: 'personal', tools: ['Bash'], slots: [] }),
  );
});
test('S21 single vs multi package, LF and exact names', async () => {
  const binding = { type: 'custom', skill_id: 'skill_arch_a', version: '1' };
  const declared = agentDefinition('auto', {
    skillBinding: binding,
    phase1: true,
  }).tools.slice(1);
  assert.deepEqual(declared, declarations());
  for (const t of declared) assert.ok(routeTool(t.name));
  for (const name of [
    'Bash',
    'WebFetch',
    'functions.compose_look',
    'revise_looks',
    '__proto__',
  ])
    assert.throws(() => routeTool(name));
  assert.throws(() =>
    checkSkillTools({ toolPermissions: { allowed: ['compose_looks'] } }, ''),
  );
  const multi = await archPackages('multi'),
    single = await archPackages();
  assert.equal(multi.length, 9);
  assert.equal(single.length, 1);
  for (const p of [...multi, ...single]) {
    assert.equal(skillForm(p, true).getAll('files').length, p.files.length);
    assert.ok(
      archiveMatches(
        zipSync(
          Object.fromEntries(
            p.files.map((f) => [
              f.path,
              Buffer.from(f.bytes.toString().replaceAll('\n', '\r\n')),
            ]),
          ),
        ),
        p,
      ),
    );
  }
});

test(
  'PostgreSQL / Fastify seven-turn replay and authorization',
  {},
  async (t) => {
    const url =
        process.env.TEST_DATABASE_URL && databaseTarget(process.env, true),
      schema = 'wo04_' + randomUUID().replaceAll('-', '');
    const pool = !url
      ? embeddedPool()
      : new pg.Pool({
          connectionString: url.href,
          options: '-c search_path=' + schema,
          onConnect: (c) => verifyDatabase(c, url.pathname.slice(1)),
        });
    if (url) await pool.query('CREATE SCHEMA ' + schema);
    const policy = { channels: ['subscription', 'affiliate'], reviewers: [U1] };
    let calls = 0,
      fault = false;
    const origin = 'http://127.0.0.1:5279',
      origins = [origin],
      app = await createApp({
        appOrigins: origins,
        pool,
        media: {},
        devAuth: true,
        allowTestIdentityHeader: true,
        appOrigin: origin,
        communityPolicy: policy,
        phaseSearch: ({ owner }) => {
          calls++;
          if (fault) throw Error(fault);
          return sampleCatalog(owner).products;
        },
      });
    t.after(async () => {
      await app.close();
      if (url) await pool.query('DROP SCHEMA ' + schema + ' CASCADE');
      await pool.end();
    });
    await migrate(pool);
    await migrate(pool);
    if (process.env.WO04_BROWSER)
      return (await import('./browser.mjs')).replayBrowser(app, origins, t);
    async function client(user) {
      const me = await app.inject({
        url: '/api/v1/me',
        headers: { 'x-test-user-id': user },
      });
      assert.equal(me.statusCode, 200, me.body);
      const cookie = me.cookies.map((x) => x.name + '=' + x.value).join('; ');
      return async (path, payload, status = 200, key = randomUUID()) => {
        const r = await app.inject({
          url: '/api/v1' + path,
          method: payload ? 'POST' : 'GET',
          headers: {
            cookie,
            origin,
            'x-csrf-token': me.json().csrf_token,
            'idempotency-key': key,
          },
          payload,
        });
        if (status === 0) assert.ok([200, 409].includes(r.statusCode), r.body);
        else
          assert.equal(r.statusCode, status, path + ' ' + r.body.slice(0, 320));
        return r.json();
      };
    }
    const u = await client(U1),
      other = await client(U2);
    const { id } = await u('/conversations', { sample: true }),
      path = '/conversations/' + id + '/turns';
    const turn = (prompt, extra = {}, status, key) =>
      u(path, { prompt, ...extra }, status, key);
    const before = async () =>
      one(
        pool,
        'SELECT (SELECT count(*) FROM garments) AS garments,(SELECT count(*) FROM wear_feedback) AS wear,(SELECT jsonb_agg(d ORDER BY id) FROM outfit_drafts d) AS drafts',
      );
    const initial = await before();
    assert.equal((await u(path)).garments.length, 4);
    assert.equal(
      (await turn('只讲讲低饱和通勤怎么配色')).reply.blocks.length,
      1,
    );
    assert.equal(calls, 0);
    const key = randomUUID(),
      prompt = '明天通勤，围绕黑裤搭，想买件外套，300 以内';
    const first = await turn(prompt, {}, 200, key);
    assert.deepEqual(await turn(prompt, {}, 200, key), first);
    const { owned, head: baseVersion, visibleTurnId } = first.context;
    assert.deepEqual(
      first.reply.blocks.map((x) => x.type),
      [undefined, 'OutfitCard', 'OutfitCard', 'ProductCard', 'ProductCard'],
    );
    assert.deepEqual(
      [owned, baseVersion].map((k) => first.reply.entities[k].newSpendMinor),
      [0, 28900],
    );
    assert.ok(!first.reply.entities['p-coat-359']);
    await other(path, undefined, 404);
    await other('/looks/' + baseVersion, undefined, 404);
    await turn('为什么推荐短款？');
    assert.equal(calls, 1);
    const snapshot = () =>
      one(
        pool,
        'SELECT (SELECT count(*) FROM look_versions) AS looks,(SELECT count(*) FROM idempotency_records) AS keys,(SELECT count(*) FROM turn_replies) AS replies',
      );
    const counts = await snapshot();
    assert.ok((await turn('先别换，看看这套')).held);
    assert.deepEqual(await snapshot(), counts);
    const simultaneous = await Promise.all(
      [0, 1].map(() => turn('裤子不动，换便宜的', { baseVersion }, 0)),
    );
    const v = simultaneous.find((x) => x.context),
      latest = v.context.head;
    assert.equal(
      simultaneous.find((x) => x.error).error.details.currentHead,
      latest,
    );
    assert.equal(v.reply.entities[latest].deltaFromParentMinor, -7000);
    const revised = await u('/looks/' + latest);
    assert.equal(revised.parentId, baseVersion);
    assert.equal(revised.slots.bottom.revision, 3);
    assert.equal((await turn('看第二个')).reply.state, 'needs_input');
    const size = await turn('看第二件的尺码', { visibleTurnId });
    assert.equal(size.reply.entities['p-navy-219'].recommendedSize, null);
    assert.match(
      JSON.stringify((await turn('买它之后还能怎么穿？')).reply),
      /g-cream-knit/,
    );
    const plan = await turn('先不买，明天穿 A');
    assert.equal(plan.context.plan.versionId, owned);
    assert.deepEqual(await before(), initial);
    assert.equal(
      (
        await one(
          pool,
          "SELECT count(*)::int AS n FROM a_plans WHERE day=(now() AT TIME ZONE 'Asia/Shanghai')::date+1",
        )
      ).n,
      1,
    );
    const fresh = await client(U1);
    const history = await fresh(path);
    assert.deepEqual(
      history.turns.map((t) => t.reply.seq),
      Array.from({ length: history.seq }, (_, i) => i + 1),
    );
    assert.deepEqual(
      (await fresh(path + '?after=3')).turns,
      history.turns.slice(3),
    );
    assert.equal(
      (await turn('这两套哪个好')).reply.blocks[0].type,
      'ComparisonCard',
    );
    await turn('切回 v1', { versionId: baseVersion });
    assert.equal((await fresh(path)).context.active, baseVersion);
    await turn('明天灰夹克配黑裤要不要把针织衫塞进去？');
    assert.equal(calls, 1);
    const unknown = {
      ...first.reply,
      blocks: [
        {
          kind: 'card',
          id: 'x',
          type: 'Future Runway3DCard',
          actions: [{ id: 'exec_raw_script' }],
          fallbackSummary: '未来卡',
        },
      ],
    };
    await pool.query('UPDATE turn_replies SET reply=$1 WHERE id=$2', [
      unknown,
      first.reply.replyId,
    ]);
    assert.deepEqual((await fresh(path)).turns[1].reply.blocks, [
      { kind: 'text', id: 'x', text: '未来卡' },
    ]);
    t.diagnostic(
      JSON.stringify({
        id,
        baseVersion,
        latest,
        seq: history.seq,
        day: plan.context.plan.day,
        searches: calls,
      }),
    );
    for (fault of ['503', '602', 'unknown']) {
      const fallback = await turn(prompt);
      assert.equal(fallback.reply.blocks.length, 2);
      assert.equal(
        fallback.reply.entities[fallback.context.owned].newSpendMinor,
        0,
      );
    }
    const api = (fn, a, b, status) => fn('/community/' + a, b, status);
    const signal = {
      signals: { one: 'pretty_not_for_me' },
      explorationRatio: 35,
    };
    await api(u, 'signal-save', signal);
    assert.deepEqual(await api(u, 'signals', {}), signal);
    await api(u, 'aggregate', {}, 403);
    const cohort = [
      u,
      other,
      ...(await Promise.all(
        Array.from({ length: 3 }, () => client(randomUUID())),
      )),
    ];
    for (const member of cohort) {
      await api(member, 'aggregate-consent', { allow: true });
      const receipt = await api(member, 'attribution', {
        channel: 'affiliate',
        event: 'clickout',
        ref: randomUUID(),
      });
      assert.match(receipt.disclosure, /佣金/);
    }
    policy.exporters = [U1];
    await api(u, 'aggregate', {}, 403);
    policy.riskReviewed = true;
    assert.deepEqual((await api(u, 'aggregate', {})).rows, [
      { kind: 'clickout', participants: 5 },
    ]);
    await api(other, 'aggregate-consent', { allow: false });
    await api(u, 'aggregate', {}, 403);
    const ref = randomUUID();
    await api(u, 'subscribe', { channel: 'subscription', ref, confirm: true });
    assert.equal(
      (await api(u, 'consume', { channel: 'subscription', ref, confirm: true }))
        .remaining,
      6,
    );
    const asset = randomUUID();
    await pool.query(
      "INSERT INTO media_assets(id,owner_id,kind,object_key,mime,bytes,status) VALUES($1,$2,'garment','test','image/jpeg',1,'ready')",
      [asset, U1],
    );
    const draft = await api(u, 'import-draft', {
      path: 'closet_batch',
      sourceRef: asset,
      items: [{ name: '灰夹克', category: 'coat', assetId: asset }],
    });
    const item = (await api(u, 'import-view', draft)).items[0];
    await api(other, 'import-view', draft, 404);
    assert.equal((await before()).garments, '0');
    await api(u, 'import-confirm', {
      ...draft,
      selected: [item.id],
      confirm: true,
    });
    const garment = (await api(u, 'import-view', draft)).items[0].garmentId;
    const real = await u('/looks/tools', {
      name: 'compose_look',
      input: {
        scene: 'daily',
        slots: { coat: { kind: 'owned', garmentId: garment, revision: 1 } },
        constraints: { currency: 'CNY' },
        lockedSlots: [],
        evidenceRefs: [],
      },
    });
    const task = await one(
      pool,
      "INSERT INTO tasks(id,owner_id,type,input_snapshot,lease_token,lease_until) VALUES($1,$2,'styling','{}',$3,now()+interval '1 minute') RETURNING *",
      [randomUUID(), U1, randomUUID()],
    );
    let returns = 0;
    const worker = new Worker({
      pool,
      qoder: {
        sendToolResult: async (s, id, result, error) => {
          assert.equal(error, false);
          assert.equal(result.status, 'ok');
          returns++;
          return { id };
        },
      },
    });
    const session = { qoder_session_id: randomUUID() };
    const call = {
      id: randomUUID(),
      name: 'compose_look',
      input: {
        scene: 'daily',
        slots: real.data.look.slots,
        constraints: { currency: 'CNY' },
        lockedSlots: [],
        evidenceRefs: [],
      },
    };
    const old = await snapshot();
    await worker.tool(task, session, call);
    await worker.tool(task, session, call);
    assert.equal(returns, 1);
    assert.equal(Number((await snapshot()).looks), Number(old.looks) + 1);
    const room = await api(u, 'room-create', { theme: '婚礼', invited: [U2] });
    await api(other, 'room-view', room, 404);
    await api(other, 'room-join', room);
    await api(u, 'room-share', {
      ...room,
      approved: true,
      versionId: real.data.look.id,
      palette: '灰',
    });
    const share = (await api(other, 'room-view', room)).shares[0];
    assert.ok(!JSON.stringify(share).includes(garment));
    await api(other, 'room-vote', {
      ...room,
      share: share.id,
      support: true,
      suggestion: '亮色',
    });
    await api(
      other,
      'room-confirm',
      { ...room, share: share.id, confirm: true },
      403,
    );
    await api(u, 'room-confirm', { ...room, share: share.id, confirm: true });
    await api(u, 'room-leave', room);
    assert.equal((await api(other, 'room-view', room)).shares.length, 0);
    const creator = await api(other, 'creator-submit', {
      scope: 'personal',
      slots: [{ category: 'coat', alternatives: ['夹克'] }],
    });
    await api(u, 'creator-review', { ...creator, approve: true });
    await api(other, 'creator-grant', { ...creator, target: U1 });
    await api(u, 'creator-buy', { ...creator, confirm: true });
    assert.equal(
      (await api(u, 'creator-adapt', creator)).slots[0].garmentId,
      garment,
    );
    await api(u, 'creator-adjust', creator);
    await api(other, 'creator-revoke', creator);
    await api(u, 'creator-adapt', creator, 403);
    await api(u, 'creator-refund', creator);
    await api(u, 'availability', {
      id: garment,
      status: 'laundry',
      revision: 1,
    });
    await u('/looks/tools', { name: 'compose_look', input: call.input }, 422);
    await other(
      '/looks/tools',
      { name: 'compose_look', input: call.input },
      404,
    );
    assert.equal(
      (
        await one(
          pool,
          "SELECT sum(amount_minor)::int AS total FROM a_ledger WHERE kind NOT LIKE 'subscription%'",
        )
      ).total,
      0,
    );
  },
);
