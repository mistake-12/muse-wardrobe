import test from 'node:test';
import assert from 'node:assert/strict';
import f from './fixtures/justoneapi.json' with { type: 'json' };
import {
  createUnifiedServices,
  dispatchSourceTool,
  cardReply,
  taskResult,
} from './integration-manifest.mjs';
import { memoryLedger } from './source-ledger.mjs';
import { sourceIntent } from './source-intent.mjs';
import { productInput } from './domain.mjs';
import { inspirationInput } from '../inspiration/domain.mjs';
import { runInspirationTask } from '../inspiration/service.mjs';
import { agentInspirationResult } from '../inspiration/tools.mjs';
import { assertDTO, replayReply } from '../domain/contracts-i0.mjs';

const ctx = { owner: 'a' },
  query = { keyword: '冬季通勤穿搭' },
  product = { keyword: '外套', maxMinor: 30000 };
function setup(results, options = {}) {
  const calls = [],
    events = [],
    ledger = options.ledger ?? memoryLedger(),
    delays = [];
  const services = createUnifiedServices({
    ledger,
    log: (e) => events.push(e),
    delay: async (ms) => delays.push(ms),
    offlineFetch: async (url, params) => {
      const u = new URL(url);
      const authenticated = u.searchParams.has('token');
      u.searchParams.delete('token');
      calls.push({
        origin: u.origin,
        path: u.pathname,
        params: Object.fromEntries(u.searchParams),
        method: params.method,
        redirect: params.redirect,
        authenticated,
      });
      const next = results[calls.length - 1];
      if (!next) throw Error('unexpected network call');
      return typeof next === 'function' ? next(url) : Response.json(next);
    },
    ...options,
  });
  return { services, calls, events, ledger, delays };
}
test('M08 creator reference, last raw cursor, cycle, end and empty guard', async () => {
  for (const [first, count] of [
    [f.creator_v4, 2],
    [{ code: 0, data: { notes: [], has_more: true } }, 1],
    [{ code: 0, data: { ...f.creator_v4.data, has_more: false } }, 1],
  ]) {
    const { services, calls } = setup([first, f.creator_next]);
    const r = await services.list_creator_notes(
      {
        userId: 'https://www.xiaohongshu.com/user/profile/authorA',
        maxPages: 3,
      },
      ctx,
    );
    assert.equal(r.status, 'ok');
    assert.equal(calls.length, count);
    assert.equal(calls[0].path, '/api/xiaohongshu/get-user-note-list/v4');
    assert.deepEqual(calls[0].params, { userId: 'authorA' });
    if (count === 2)
      assert.deepEqual(calls[1].params, {
        userId: 'authorA',
        lastCursor: 'last',
      });
  }
});
test('M09 search scope, attribution, exact query and I0 DTO', async () => {
  const { services, calls } = setup([f.xhs_v6]);
  const args = {
    ...query,
    timeFilter: 'ONE_WEEK',
    sortType: 'popularity_descending',
  };
  const r = await services.search_inspirations(args, ctx);
  assertDTO('SearchOperation', r.operation);
  assert.deepEqual(calls[0], {
    origin: 'https://api.justoneapi.com',
    path: '/api/xiaohongshu/search-note/v6',
    method: 'GET',
    redirect: 'error',
    authenticated: true,
    params: { ...args, page: '1', noteType: 'NORMAL_NOTE' },
  });
  assert.equal(r.data.cards.length, 2);
  const c = r.data.cards[0];
  assert.equal(c.analysisBasis, 'text_only');
  assert.equal(c.interactions.collections, '12');
  assert.equal(c.scope.timeWindow, 'ONE_WEEK');
  assert.equal(c.authorRef, 'authorA');
  assert.equal(c.images.length, 1);
  const reply = replayReply(cardReply(r.data.cards));
  assert.equal(reply.blocks.length, 2);
  const ui = reply.entities[reply.blocks[0].entityRef];
  assert.equal(ui.authorRef.userId, 'authorA');
  assert.equal(ui.imageRights, 'link_only_no_repost');
  assert.equal(ui.coverImageUrl, null);
  assert.equal(
    Object.values(cardReply([c], { canPreview: () => true }).entities)[0]
      .coverImageUrl,
    c.cover,
  );
  assert.doesNotMatch(JSON.stringify(r), /全站最火|全网最火/);
  for (const invalid of [
    { page: 0 },
    { sortType: 'popular' },
    { noteType: 'image' },
    { timeFilter: 'week' },
    { keyword: '我在上海 165cm 55kg' },
    { keyword: '私人记忆' },
    { keyword: 'authorA' },
  ])
    await assert.rejects(
      services.search_inspirations({ ...query, ...invalid }, ctx),
    );
  assert.equal(calls.length, 1);
});
test('M10 detail identity, hostile content is display-only, strict Task projection', async () => {
  const { services, calls } = setup([f.hostile_note, f.hostile_note]);
  const args = {
    url: 'https://www.xiaohongshu.com/explore/001?xsec_token=discard',
  };
  const r = await services.read_inspiration_note(args, ctx);
  assert.equal(calls[0].path, '/api/xiaohongshu/get-note-detail/v6');
  assert.deepEqual(calls[0].params, { noteId: '001' });
  assert.equal(r.data.cards.length, 1);
  assert.match(r.data.cards[0].untrusted.text, /delete_user/);
  const projection = await dispatchSourceTool(
    services,
    'read_inspiration_note',
    args,
    ctx,
  );
  const input = inspirationInput({ action: 'note', ...args }, ctx.owner);
  const dto = assertDTO('InspirationResult', taskResult(r, input));
  assert.doesNotMatch(
    JSON.stringify([input, projection, agentInspirationResult(dto, input)]),
    /delete_user|私密|discard/,
  );
  assert.equal(projection.cards[0].noteRef, '001');
  assert.equal(
    (await services.read_inspiration_note({ noteId: '888' }, ctx)).status,
    'schema_error',
  );
});
test('M11 exact cents, ranges, uncertain promo, dedup and isolated local budgets on shared public cache', async () => {
  const { services, calls } = setup([f.taobao_v2]);
  const shared = { ...ctx, publicQuery: true };
  const [a, b] = await Promise.all([
    services.search_products(product, shared),
    services.search_products(
      { ...product, maxMinor: 20000 },
      { ...shared, owner: 'b' },
    ),
  ]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/api/taobao/search-item-list/v2');
  assert.deepEqual(calls[0].params, { keyword: '外套', page: '1' });
  assert.deepEqual(
    a.data.cards.map((n) => n.budgetStatus),
    [
      'strict_match',
      'range_exceeds_budget',
      'unknown_price',
      'over_budget',
      'unknown_price',
    ],
  );
  assert.equal(a.data.cards[2].priceMinor, null);
  assert.equal(a.data.cards[0].priceMinor, 28990);
  assert.equal(a.data.cards[0].promotion, true);
  assert.equal(a.data.cards[0].realSales, '100+人付款');
  assert.equal(
    a.data.cards[0].sourceRef,
    'https://item.taobao.com/item.htm?id=12345',
  );
  assert.equal(b.data.strictMatches.length, 0);
  assert.equal(a.data.strictMatches.length, 1);
  const input = productInput({ keyword: '外套', max_price: 300 }, ctx.owner);
  assert.equal(input.local.maxMinor, 30000);
  assertDTO('ProductSearchResult', taskResult(a, input));
  const cards = Object.values(replayReply(cardReply(a.data.cards)).entities);
  assert.equal(cards[0].isSponsored, true);
  assert.equal(cards[1].inBudgetRange, false);
});
test('lossless large integer and unsafe URLs disabled', async () => {
  const { services } = setup([
    () =>
      new Response(
        '{"code":0,"data":{"itemsArray":[{"item_id":98765432109876543219,"title":"衣服","pic_path":"https://img.alicdn.com.evil.example/a.jpg","auctionURL":"https://detail.tmall.com/item.htm?id=1"}]}}',
        { headers: { 'content-type': 'application/json' } },
      ),
  ]);
  const c = (await services.search_products(product, ctx)).data.cards[0];
  assert.equal(c.id, '98765432109876543219');
  assert.equal(c.sourceRef, null);
  assert.deepEqual(c.images, []);
});
test('SKU immutable verified V12 snapshot, isolated ItemInfo and no cross-item substitution', async () => {
  const { services, calls } = setup([f.detail_v12, f.detail_v12]);
  const args = { itemId: '12345', skuId: '0001' };
  const r = await services.get_product_detail(args, ctx);
  assert.equal(calls[0].path, '/api/taobao/get-item-detail/v12');
  assert.deepEqual(calls[0].params, { itemId: args.itemId });
  assertDTO('ProductSnapshot', r.snapshot);
  assert.equal(r.snapshot.priceMinor, 29900);
  assert.equal(r.data.itemInfo.title, '商品级单独分支');
  assert.equal(r.snapshot.title, '示例外套');
  assert.throws(() => {
    r.snapshot.priceMinor = 0;
  });
  assert.equal(
    (await services.get_product_detail({ ...args, skuId: 'missing' }, ctx))
      .snapshot,
    null,
  );
  assert.equal(
    (await services.get_product_detail({ ...args, itemId: '99999' }, ctx))
      .status,
    'schema_error',
  );
});
test('T size grant is owner/item bound, checked before cache, never exposes HTML', async () => {
  const { services, calls } = setup([f.description_v1]);
  const args = { itemId: '12345' },
    sizeGrant = { ...ctx, ...args, explicit: true, hasValidChart: false };
  const r = await services.get_product_description_images(args, {
    ...ctx,
    sizeGrant,
  });
  assertDTO('SearchOperation', r.operation);
  assert.equal(calls[0].path, '/api/taobao/get-item-description/v1');
  assert.deepEqual(r.data, ['https://img.alicdn.com/size_chart.jpg']);
  for (const change of [
    { explicit: false },
    { owner: 'b' },
    { itemId: '22222' },
    { hasValidChart: true },
  ])
    assert.equal(
      (
        await services.get_product_description_images(args, {
          ...ctx,
          sizeGrant: { ...sizeGrant, ...change },
        })
      ).status,
      'denied',
    );
  assert.doesNotMatch(JSON.stringify(r), /detail_html|promo|evil/);
  assert.equal(calls.length, 1);
});
test('M12 provider circuit and old timestamp, Worker has zero automatic legacy submissions', async () => {
  for (const code of [303, 601, 602]) {
    let ms = Date.UTC(2026, 10, 1),
      legacy = 0;
    const { services, calls } = setup([f.xhs_v6, { code }, f.xhs_v6], {
      now: () => ms,
    });
    const old = await services.search_inspirations(query, ctx);
    ms += 86401000;
    const worker = {
      pool: {},
      config: {},
      unifiedServices: services,
      inspiration: {
        submit() {
          legacy++;
        },
      },
    };
    await assert.rejects(
      runInspirationTask(worker, {
        owner_id: ctx.owner,
        input_snapshot: sourceIntent('search_inspirations', query, ctx.owner),
      }),
      { code: 'source_blocked' },
    );
    const blocked = await services.search_inspirations(query, ctx);
    assert.equal(blocked.lastUpdated, old.fetchedAt);
    assert.equal(
      (await services.search_products(product, ctx)).status,
      'blocked',
    );
    assert.equal(legacy, 0);
    ms += 86400000;
    await services.search_inspirations(query, ctx);
    assert.equal(calls.length, code === 303 ? 3 : 2);
  }
});
test('M13 timeout after send, concurrent and restarted client retain a single reservation, sentinel safe', async () => {
  const secret = 'fake' + '-sentinel+42%';
  const { services, events, ledger, calls } = setup(
    [
      (url) => {
        throw Error('timeout ' + url + secret);
      },
    ],
    { fixtureSecret: secret },
  );
  const results = await Promise.all(
    Array.from({ length: 10 }, () => services.search_inspirations(query, ctx)),
  );
  const restarted = setup([f.xhs_v6], { ledger });
  results.push(await restarted.services.search_inspirations(query, ctx));
  assert.ok(results.every((x) => x.status === 'unknown'));
  assert.equal(calls.length, 1);
  assert.equal(restarted.calls.length, 0);
  assert.equal(ledger.entries.length, 1);
  assert.equal(ledger.entries[0].billing, 'reserved');
  const echoed = structuredClone(f.xhs_v6);
  echoed.data.items[0].note.desc = secret + ' ' + encodeURIComponent(secret);
  const echo = setup([echoed], { fixtureSecret: secret });
  const r = await echo.services.search_inspirations(query, ctx);
  const serialized = JSON.stringify([
    events,
    ledger.entries,
    ...ledger.cache,
    results,
    echo.ledger.entries,
    ...echo.ledger.cache,
    r,
  ]);
  for (const value of [secret, encodeURIComponent(secret)])
    assert.ok(!serialized.includes(value));
});
test('business codes, Retry-After, drift, empty and HTTP/type uncertainty', async () => {
  for (const code of [100, 101, 600, 202, 300, 400, 404]) {
    const { services, calls } = setup([{ code }, f.xhs_v6]);
    const disabled = [100, 101, 600].includes(code);
    assert.equal(
      (await services.search_inspirations(query, ctx)).status,
      disabled ? 'disabled' : 'invalid_request',
    );
    await services.search_inspirations(query, ctx);
    assert.equal(calls.length, disabled ? 1 : 2);
  }
  for (const code of [301, 302, 500, 503]) {
    const free = () =>
      Response.json(
        { code, billing: { charged: false } },
        { headers: { 'Retry-After': '2' } },
      );
    const { services, calls, delays } = setup([free, free, f.xhs_v6]);
    assert.equal(
      (await services.search_inspirations(query, ctx)).status,
      'busy',
    );
    assert.equal(calls.length, 2);
    assert.deepEqual(delays, [2000]);
    const uncertain = setup([{ code }]);
    assert.equal(
      (await uncertain.services.search_inspirations(query, ctx)).status,
      'unknown',
    );
    assert.equal(uncertain.calls.length, 1);
  }
  for (const response of [
    () => new Response('html'),
    () => Response.json(f.xhs_v6, { status: 500 }),
    () =>
      new Response('{', { headers: { 'content-type': 'application/json' } }),
  ]) {
    const { services } = setup([response]);
    assert.equal(
      (await services.search_inspirations(query, ctx)).status,
      'unknown',
    );
  }
  const { services, ledger, calls } = setup([
    f.taobao_empty,
    { code: 0, data: { wrong: [] } },
  ]);
  assert.equal(
    (await services.search_products(product, ctx)).data.cards.length,
    0,
  );
  assert.equal(
    (await services.search_inspirations(query, ctx)).status,
    'schema_error',
  );
  assert.equal(
    (await services.search_inspirations(query, ctx)).status,
    'blocked',
  );
  assert.deepEqual(
    ledger.entries.map((e) => [e.billing, e.parse]),
    [
      ['settled', 'ok'],
      ['settled', 'schema_error'],
    ],
  );
  assert.equal(calls.length, 2);
});
test('M14 / S12 distinct authors, price cohort, hot seed stop, bounded cancellation', async () => {
  const { services, calls } = setup([
    f.xhs_v6,
    f.taobao_v2,
    f.feed_v1,
    f.feed_v1,
  ]);
  const r = await services.get_trends(
    { keyword: '山系穿搭', maxCalls: 2, productKeyword: '外套' },
    ctx,
  );
  assert.deepEqual(r.data.sampleSummary, {
    rawCount: 3,
    dedupNotesCount: 2,
    uniqueAuthorCount: 1,
    sponsoredCount: 1,
    uniqueProductCount: 5,
    promotedCount: 1,
    unknownPriceCount: 3,
  });
  assert.equal(r.data.priceBand.minMinor, 28990);
  assert.equal(r.data.limitationsAndBias.length, 4);
  assert.deepEqual(r.data.commonFormula, []);
  assert.equal(r.data.nextStep.durationDays, 7);
  assert.equal(r.data.topAuthorShare, 1);
  assert.equal(r.data.confidence, '小样本个案观察');
  assert.equal(
    Object.values(replayReply(cardReply([r.data])).entities)[0].sampleSize,
    2,
  );
  const topics = await services.hotTopics({ maxPages: 3 }, ctx);
  assert.deepEqual(
    topics.data.cards.map((x) => x.title),
    ['冬季穿搭'],
  );
  assert.equal(
    calls[2].path,
    '/api/xiaohongshu/get-creator-hot-inspiration-feed/v1',
  );
  assert.deepEqual(calls[2].params, {});
  assert.deepEqual(calls[3].params, { cursor: 'next' });
  assert.equal(
    (await services.get_trends(query, { ...ctx, signal: AbortSignal.abort() }))
      .status,
    'cancelled',
  );
  assert.equal(calls.length, 4);
});
test('research remains bounded on partial failure, empty results use topic seeds only', async () => {
  const empty = setup([{ code: 0, data: { items: [] } }, f.feed_v1]);
  const r = await empty.services.get_trends(
    { ...query, maxCalls: 2, includeTopics: true, productKeyword: '外套' },
    ctx,
  );
  assert.equal(r.data.topicSeeds.length, 1);
  assert.equal(r.data.sampleSummary.uniqueAuthorCount, 0);
  assert.equal(empty.calls.length, 2);
  const partial = setup([f.xhs_v6, { code: 503, charged: false }]);
  const page = await partial.services.get_trends(
    { ...query, maxCalls: 2, productKeyword: '外套' },
    ctx,
  );
  assert.equal(page.data.priceBand, 'unavailable');
  assert.equal(partial.calls.length, 2);
});
test('independent ItemInfo, no automatic SKU or ambiguous prices', async () => {
  const { services } = setup([
    { code: 0, data: { ItemInfo: f.detail_v12.data.ItemInfo } },
    {
      code: 0,
      data: {
        itemsArray: [
          '0',
          '300.00',
          '300.01',
          '299.99~300.00',
          '100.111',
          '-1',
          'USD 3',
        ].map((price, i) => ({
          item_id: String(20000 + i),
          title: '衣服',
          price,
        })),
      },
    },
  ]);
  const d = await services.get_product_detail(
    { itemId: '12345', skuId: '0001' },
    ctx,
  );
  assert.equal(d.snapshot, null);
  assert.deepEqual(d.data.skus, []);
  assert.equal(d.data.itemInfo.priceMinor, null);
  const p = await services.search_products(product, ctx);
  assert.deepEqual(
    p.data.cards.map((x) => x.budgetStatus),
    [
      'strict_match',
      'strict_match',
      'over_budget',
      'strict_match',
      'unknown_price',
      'unknown_price',
      'unknown_price',
    ],
  );
});
test('limits, private keys, live disabled by default', async () => {
  const { services, calls } = setup([f.xhs_v6, f.xhs_v6], {
    config: { inspirationSearchLimit: 2 },
  });
  await services.search_inspirations(query, ctx);
  await services.search_inspirations(query, { owner: 'b' });
  assert.equal(
    (await services.search_inspirations({ ...query, page: 2 }, ctx)).status,
    'blocked',
  );
  assert.equal(calls.length, 2);
  assert.equal(
    (await createUnifiedServices().search_inspirations(query, ctx)).status,
    'unconfigured',
  );
});
