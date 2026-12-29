import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { AppError, validateProduct } from '../domain/index.mjs';
import {
  JustOneApiClient,
  JustOneApiService,
  createOfflineJustOneApiClient,
  createJustOneInspirationProvider,
  normalizeXhsSearch,
  normalizeXhsNoteDetail,
  normalizeXhsUserNotes,
  normalizeTaobaoSearch,
  normalizeTaobaoItemDetail,
  normalizeTaobaoSearchV1,
} from './index.mjs';
const id = 'abcdef0123456789abcdef01';
const url = 'https://www.xiaohongshu.com/explore/' + id;
const keyword = '米色 & 白衬衫 + 包';
const key = randomUUID() + '&+/';
const fixture = (fetchImpl) => new JustOneApiClient({ apiKey: key, fetchImpl });
test('all endpoint paths, query names, defaults, escaping and redirect policy', async () => {
  const calls = [];
  const api = fixture(async (url, options) => {
    assert.equal(options.method, 'GET');
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
    const u = new URL(url);
    assert.equal(u.origin, 'https://api.justoneapi.com');
    assert.deepEqual(u.searchParams.getAll('token'), [key]);
    u.searchParams.delete('token');
    calls.push([u.pathname, Object.fromEntries(u.searchParams)]);
    if (u.pathname === '/api/taobao/search-item-list/v1')
      return Response.json({
        code: 0,
        data: { model: { success: true, itemList: [] } },
      });
    return Response.json({ code: 0, data: {} });
  });
  assert.equal((await api.searchNotes({ keyword })).code, 0);
  await api.getNoteDetail({ noteId: url });
  await api.getNoteDetail({ noteId: id });
  await api.getUserNotes({ userId: id, lastCursor: 'cursor +' });
  await api.getHotSearch();
  await api.getHotSearch({
    searchWord: keyword,
    pageNum: 2,
    orderBy: 'hot',
    noteContentCategory: 'fashion',
  });
  await api.resolveShareUrl({ shareUrl: url });
  await api.searchTaobaoProducts({ keyword });
  for (const version of [undefined, 'v12'])
    await api.getTaobaoItemDetail({ itemId: 123456, version });
  assert.deepEqual(calls, [
    [
      '/api/xiaohongshu/search-note/v4',
      {
        keyword,
        page: '1',
        sortType: 'general',
        noteType: 'NORMAL_NOTE',
        timeFilter: 'ALL',
      },
    ],
    ...Array(2).fill(['/api/xiaohongshu/get-note-detail/v1', { noteId: id }]),
    [
      '/api/xiaohongshu/get-user-note-list/v4',
      { userId: id, lastCursor: 'cursor +' },
    ],
    ['/api/xiaohongshu/hot-search/v1', { pageNum: '1' }],
    [
      '/api/xiaohongshu/hot-search/v1',
      {
        searchWord: keyword,
        pageNum: '2',
        orderBy: 'hot',
        noteContentCategory: 'fashion',
      },
    ],
    ['/api/xiaohongshu/share-url-transfer/v1', { shareUrl: url }],
    ['/api/taobao/search-item-list/v1', { keyword, page: '1' }],
    ['/api/taobao/get-item-detail/v6', { itemId: '123456' }],
    ['/api/taobao/get-item-detail/v12', { itemId: '123456' }],
  ]);
  const validCalls = calls.length;
  await assert.rejects(
    api.getNoteDetail({ noteId: 'https://evil.example/explore/' + id }),
    { status: 400 },
  );
  await assert.rejects(
    api.getTaobaoItemDetail({ itemId: 123456, version: 'v9' }),
    { status: 400 },
  );
  assert.throws(() => new JustOneApiClient({ baseUrl: 'http://evil.example' }));
  assert.equal(calls.length, validCalls);
  assert.ok(!JSON.stringify(api).includes(key));
});
function safe(e) {
  assert.ok(e instanceof AppError);
  const text = [e.stack, JSON.stringify(e)].join(' ');
  for (const secret of [
    key,
    encodeURIComponent(key),
    'token=',
    'vendor detail',
  ])
    assert.ok(!text.includes(secret));
  return true;
}
test('only numeric zero succeeds; business failures never expose vendor text', async () => {
  for (const [code, status, retryable] of [
    [100, 503, false],
    [301, 502, true],
    [302, 429, true],
    [303, 429, false],
    [400, 400, false],
    [500, 502, true],
    [600, 403, false],
    [601, 503, false],
    [602, 429, false],
  ]) {
    const api = fixture(async () =>
      Response.json({ code, message: 'vendor detail ' + key }),
    );
    await assert.rejects(
      api.searchNotes({ keyword }),
      (e) =>
        safe(e) &&
        e.providerCode === code &&
        e.status === status &&
        e.retryable === retryable &&
        !e.uncertain,
    );
  }
});
test('URL-bearing network errors, oversized bodies and malformed success stay uncertain', async () => {
  for (const fetchImpl of [
    async (url) => {
      throw new Error(url);
    },
    async () => new Response('vendor detail ' + key),
    async () => Response.json({ code: '0' }),
    async () => Response.json({ code: 0, data: ' '.repeat(8 * 1024 * 1024) }),
  ]) {
    await assert.rejects(
      fixture(fetchImpl).getHotSearch(),
      (e) => safe(e) && e.uncertain && !e.safeRetry && !e.retryable,
    );
  }
});
test('dedup canonical requests before cache reads, clone responses, serve fresh hits without a key, expire exactly on TTL', async () => {
  let time = 0,
    calls = 0;
  const cacheStore = new Map();
  const service = new JustOneApiService({
    clock: () => time,
    ttlMs: 100,
    cacheStore,
    client: fixture(async () => {
      calls++;
      return Response.json({ code: 0, data: { notes: [{ id }] } });
    }),
  });
  const [first, second] = await Promise.all([
    service.searchNotes({ keyword }),
    service.searchNotes({ page: 1, keyword, sortType: 'general' }),
  ]);
  assert.equal(calls, 1);
  assert.equal(service.stats.deduplicated, 1);
  first.data.notes.pop();
  assert.equal(second.data.notes.length, 1);
  assert.equal(second.cost_units, 0);
  const disabled = new JustOneApiService({
    clock: () => time,
    cacheStore,
    client: new JustOneApiClient(),
  });
  time = 99;
  assert.equal((await disabled.searchNotes({ keyword })).data.notes.length, 1);
  time = 100;
  await assert.rejects(disabled.searchNotes({ keyword }), {
    status: 503,
    code: 'justoneapi_unconfigured',
  });
  assert.equal((await service.searchNotes({ keyword })).cached, false);
  assert.equal(service.stats.cost_units, 2);
  assert.ok(!JSON.stringify([...cacheStore.keys()]).includes(keyword));
});
test('per-owner days and global months use Shanghai midnight, including concurrent misses', async () => {
  let time = '2026-03-30T15:59:59Z';
  const s = new JustOneApiService({
    clock: () => new Date(time),
    dailyLimit: 1,
    monthlyLimit: 3,
    client: createOfflineJustOneApiClient(),
  });
  const call = (keyword, userId) => s.searchNotes({ keyword }, { userId });
  const results = await Promise.allSettled([call('A', 'a'), call('B', 'a')]);
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[1].reason.code, 'justoneapi_daily_limit');
  assert.equal((await call('A', 'b')).cached, true);
  await call('B', 'b');
  time = '2026-03-30T16:00:00Z';
  await call('C', 'a');
  await assert.rejects(call('D', 'c'), { code: 'justoneapi_monthly_limit' });
  time = '2026-03-31T16:00:00Z';
  await call('D', 'c');
  assert.equal(s.stats.upstream_calls, 4);
});
test('uncertain attempts consume quota and block replays', async () => {
  const client = fixture(async () => {
    throw new Error(key);
  });
  const s = new JustOneApiService({ client, dailyLimit: 1 });
  await assert.rejects(s.getHotSearch(), safe);
  await assert.rejects(s.getHotSearch(), { code: 'source_cooldown' });
  await assert.rejects(s.getHotSearch({ searchWord: 'next' }), {
    code: 'justoneapi_daily_limit',
  });
  assert.equal(s.stats.uncertain_calls, 1);
});
test('XHS search/detail/user lists preserve attribution, metrics, tags and CDN policy', async () => {
  const api = createOfflineJustOneApiClient();
  const raw = await api.searchNotes({ keyword });
  Object.assign(raw.data.notes[0], {
    liked_count: '1.2万',
    images_list: undefined,
  });
  raw.data.notes[0].image_list.push({
    url: 'https://xhscdn.com.evil.example/tracker',
  });
  const { data } = normalizeXhsSearch(raw);
  assert.equal(data[0].liked_count, 12000);
  assert.equal(data[0].collected_count, 218);
  assert.equal(data[0].comments_count, 36);
  assert.equal(data[0].sponsored, false);
  assert.equal(data[1].sponsored, true);
  assert.deepEqual(data[0].tags, ['都市极简']);
  assert.equal(data[0].images.length, 1);
  assert.match(data[0].images[0], /format\/webp/);
  assert.equal(data[0].author, '小禾的日常');
  const detail = normalizeXhsNoteDetail(
    await api.getNoteDetail({ noteId: id }),
  );
  assert.equal(detail.data[0].url, url);
  assert.equal(detail.data[0].is_summary, false);
  assert.equal(
    normalizeXhsUserNotes(await api.getUserNotes({ userId: id })).kind,
    'inspiration_result',
  );
  assert.throws(() => normalizeXhsSearch({ data: {} }), { status: 502 });
});
test('Taobao search and detail retain integer fen, SKU, delivery, safe images and v1 budget', async () => {
  const api = createOfflineJustOneApiClient();
  const search = await api.searchTaobaoProducts({ keyword });
  const p = normalizeTaobaoSearch(search)[0];
  assert.equal(p.price_fen, 26990);
  assert.equal(p.original_price_fen, 39900);
  assert.equal(p.owned, false);
  assert.equal(validateProduct(p).currency, 'CNY');
  const legacy = normalizeTaobaoSearchV1(search, {
    params: { keyword, max_price: 200 },
  });
  assert.equal(legacy.kind, 'product_search_result');
  assert.equal(legacy.data[0].price, 269.9);
  assert.equal(legacy.data[0].listed_price_in_range, false);
  const { data } = await api.getTaobaoItemDetail({ itemId: p.external_id });
  delete data.item.price;
  data.item.url = 'https://evil.example';
  data.item.couponPrice = '199.09';
  data.detailImages = ['//img.alicdn.com/a.jpg', 'https://evil.example/a'];
  data.attributes = { color: '卡其' };
  for (const value of [{ data }, { data: { data } }]) {
    const detail = normalizeTaobaoItemDetail(value);
    assert.equal(detail.price_fen, 26990);
    assert.equal(detail.coupon_price_fen, 19909);
    assert.equal(detail.price_basis, 'sku');
    assert.equal(detail.delivery.from, '杭州');
    assert.equal(detail.attributes.color, '卡其');
    assert.equal(detail.sku_summary.props[0].values.length, 3);
    assert.match(detail.url, /^https:\/\/item.taobao.com/);
    assert.deepEqual(detail.detail_images, ['https://img.alicdn.com/a.jpg']);
  }
});
test('offline adapter supports short links, owner isolation and synchronous legacy results', async () => {
  const s = new JustOneApiService({ client: createOfflineJustOneApiClient() });
  const p = createJustOneInspirationProvider(s);
  const note = await p.submit('note', { url: 'https://xhslink.com/a/demo' });
  assert.equal(note.result.data[0].is_summary, false);
  assert.equal(s.stats.upstream_calls, 2);
  for (const ownerId of ['a', 'b'])
    assert.equal(
      (await p.submit('search', { keyword }, 'taobao', { ownerId })).result
        .cached,
      false,
    );
  assert.equal(
    (await p.submit('search', { keyword }, 'taobao', { ownerId: 'a' })).result
      .cached,
    true,
  );
  assert.equal(
    (await p.submit('search', { keyword })).result.kind,
    'inspiration_result',
  );
  assert.equal(s.stats.cost_units, 0);
});

test('V1 Taobao search converts budget to yuan and keeps all filters in cache identity', async () => {
  const calls = [];
  const service = new JustOneApiService({
    client: fixture(async (url) => {
      const u = new URL(url);
      assert.equal(u.pathname, '/api/taobao/search-item-list/v1');
      u.searchParams.delete('token');
      calls.push(Object.fromEntries(u.searchParams));
      return Response.json({
        code: 0,
        data: { model: { success: true, itemList: [] } },
      });
    }),
  });
  const args = {
    keyword,
    min_price_fen: 1,
    max_price_fen: 26990,
    page: 2,
    tmall_only: true,
    sort: 'price_desc',
  };
  const empty = await service.searchTaobaoProducts(args);
  assert.deepEqual(normalizeTaobaoSearch(empty), []);
  assert.deepEqual(calls[0], {
    keyword,
    page: '2',
    sort: '_bid',
    tmall: 'true',
    startPrice: '0.01',
    endPrice: '269.90',
  });
  assert.ok(
    (
      await service.searchTaobaoProducts({
        keyword,
        page: 2,
        tmall: true,
        sort: '_bid',
        startPrice: '0.01',
        endPrice: '269.90',
      })
    ).cached,
  );
  await service.searchTaobaoProducts({ ...args, max_price_fen: 27000 });
  await service.searchTaobaoProducts({
    keyword,
    sort: 'popular',
    max_price: 250,
  });
  await service.searchTaobaoProducts({ keyword, sort: 'relevance' });
  await service.searchTaobaoProducts({ keyword, sort: 'bid' });
  assert.deepEqual(
    calls.map((c) => c.sort),
    ['_bid', '_bid', '_sale', '_coefp', 'bid'],
  );
  assert.equal(calls[2].endPrice, '250.00');
  for (const invalid of [
    { sort: 'bad' },
    { tmall: 'false' },
    { min_price_fen: 2.55 },
    { startPrice: '50', endPrice: '10' },
    { max_price: -1 },
    { page: 0 },
  ]) {
    await assert.rejects(
      service.searchTaobaoProducts({ keyword, ...invalid }),
      { status: 400 },
    );
  }
  assert.equal(calls.length, 5);
});
test('V1 resolves search host paths and relative product photos on the HTTPS Ali CDN', () => {
  const path = 'i2/123456/ABC_!!123456.jpg';
  const [item] = normalizeTaobaoSearch({
    code: 0,
    data: {
      model: {
        success: true,
        itemList: [
          {
            itemId: 12345678,
            itemName: '针织开衫',
            picUrlFull: 'http://g.search2.alicdn.com/img/bao/uploaded/' + path,
            picUrl: path,
            picUrlList: [
              path,
              'i1/123456/back.png',
              'i2/123456/../../bad.jpg',
              'https://g.search.alicdn.com.example.com/' + path,
              'i2/123456/bad.svg',
            ],
          },
        ],
      },
    },
  });
  assert.deepEqual(item.image_urls, [
    'https://img.alicdn.com/imgextra/' + path,
    'https://img.alicdn.com/imgextra/i1/123456/back.png',
  ]);
});
test('V1 Taobao item list retains discounted fen, original price, sale text, safe images and missing prices', () => {
  const first = {
    itemId: 123456789,
    itemName: '<b>卡其风衣</b>',
    priceFen: 39900,
    priceZKFen: 26990,
    priceZKYuanDouble: 269.9,
    orderPayUV: '500+',
    shopName: '示例店',
    picUrlFull: '//img.alicdn.com/coat.jpg',
    picUrl: '//img.alicdn.com/coat.jpg',
    picUrlList: [
      'https://evil.example/pixel',
      'http://img.alicdn.com/back.jpg',
    ],
  };
  const payload = {
    code: 0,
    data: {
      code: '200',
      model: {
        success: true,
        itemList: [
          first,
          first,
          null,
          {
            itemId: 123456790,
            itemName: '针织',
            priceYuanDouble: 249.99,
            discntPriceYuan: 149.99,
          },
          { itemId: '123456791', itemName: '裤子', priceZKYuanDouble: 118.5 },
          { itemId: 123456792, itemName: '无标价' },
          {
            itemId: 123456793,
            itemName: '开衫',
            priceFen: 7800,
            priceZKFen: 0,
          },
        ],
      },
    },
  };
  const rows = normalizeTaobaoSearch(payload);
  assert.deepEqual(
    rows.map((x) => x.price_fen),
    [26990, 14999, 11850, null, 7800],
  );
  assert.equal(rows[0].original_price_fen, 39900);
  assert.equal(rows[1].original_price_fen, 24999);
  assert.equal(rows[0].price_basis, 'promotion');
  assert.equal(rows[3].price_basis, 'unknown');
  assert.equal(rows[0].title, '卡其风衣');
  assert.deepEqual(rows[0].image_urls, [
    'https://img.alicdn.com/coat.jpg',
    'https://img.alicdn.com/back.jpg',
  ]);
  assert.equal(rows[0].shop.sales_text, '500+');
  assert.equal(rows[0].shop.name, '示例店');
  assert.equal(rows[0].shop.is_tmall, null);
  assert.equal(
    normalizeTaobaoSearchV1(payload, { keyword, tmall_only: true }).data.length,
    5,
  );
});
test('V1 search rejects business errors, nested failures and invalid lists without retry, fallback or caching invalid search results', async () => {
  for (const response of [
    { code: 601, message: 'vendor detail ' + key },
    { code: 0, data: { model: { success: false, itemList: [] } } },
    { code: 0, data: { model: { success: true, itemList: null } } },
    { code: 0, data: { itemsArray: [] } },
  ]) {
    const cacheStore = new Map();
    let calls = 0;
    const service = new JustOneApiService({
      cacheStore,
      client: fixture(async () => {
        calls++;
        return Response.json(response);
      }),
    });
    await assert.rejects(
      service.searchTaobaoProducts({ keyword }),
      (e) =>
        safe(e) &&
        (response.code === 601
          ? e.code === 'justoneapi_insufficient_balance'
          : e.uncertain),
    );
    assert.equal(calls, 1);
    assert.ok(
      [...cacheStore.values()].every((entry) => entry.payload.blocked === true),
    );
    assert.throws(() => normalizeTaobaoSearch(response), { status: 502 });
  }
});
