import { AppError } from '../domain/index.mjs';
import { noteURL } from '../inspiration/domain.mjs';

const errors = new Map([
  [100, [503, 'invalid_credentials', '来源凭据无效']],
  [301, [502, 'scrape_failed', '来源采集失败', true]],
  [302, [429, 'rate_limit', '来源请求过于频繁', true]],
  [303, [429, 'daily_quota', '来源今日额度已用完']],
  [400, [400, 'bad_param', '来源参数无效']],
  [500, [502, 'upstream_error', '来源暂时不可用', true]],
  [600, [403, 'unauthorized', '来源接口未授权']],
  [601, [503, 'insufficient_balance', '来源账户余额不足']],
  [602, [429, 'budget_cap', '来源预算已达上限']],
]);

function failure(
  [status, code, message, retryable = false],
  uncertain = false,
  providerCode = null,
) {
  return Object.assign(
    new AppError(status, 'justoneapi_' + code, message, undefined, retryable),
    { uncertain, safeRetry: retryable && !uncertain, providerCode },
  );
}
export function unconfigured() {
  return failure([503, 'unconfigured', 'JustOneAPI 尚未配置']);
}
function invalid() {
  throw failure([400, 'bad_param', '来源参数无效']);
}
function required(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2000)
    invalid();
  return value.trim();
}
function pageNumber(value = 1) {
  if (!Number.isSafeInteger(value) || value < 1) invalid();
  return value;
}
function priceFilter(yuan, fen) {
  if (fen != null) {
    if (!Number.isSafeInteger(fen) || fen < 0) invalid();
    return (fen / 100).toFixed(2);
  }
  if (yuan == null) return undefined;
  if (
    !['number', 'string'].includes(typeof yuan) ||
    !/^\d{1,10}(?:\.\d{1,2})?$/.test(String(yuan))
  )
    invalid();
  return Number(yuan).toFixed(2);
}
function taobaoFilters(p) {
  const sorts = new Map([
    ['popular', '_sale'],
    ['price_desc', '_bid'],
    ['price_asc', 'bid'],
    ['relevance', '_coefp'],
  ]);
  const sort = sorts.get(p.sort) ?? p.sort;
  const tmall = p.tmall ?? p.tmall_only;
  const startPrice = priceFilter(p.startPrice ?? p.min_price, p.min_price_fen);
  const endPrice = priceFilter(p.endPrice ?? p.max_price, p.max_price_fen);
  if (sort != null && !['_sale', '_bid', 'bid', '_coefp'].includes(sort))
    invalid();
  if (tmall != null && typeof tmall !== 'boolean') invalid();
  if (Number(startPrice) > Number(endPrice)) invalid();
  return {
    keyword: required(p.keyword),
    page: pageNumber(p.page),
    ...(sort != null && { sort }),
    ...(tmall != null && { tmall }),
    ...(startPrice != null && { startPrice }),
    ...(endPrice != null && { endPrice }),
  };
}
function noteIdOf(value) {
  const ref = noteURL(value);
  if (/^[a-f0-9]{24}$/i.test(ref)) return ref;
  const id = new URL(ref).pathname.match(
    /^\/(?:explore|discovery\/item)\/([a-f0-9]{24})\/?$/i,
  )?.[1];
  if (!id) invalid();
  return id;
}
const xhs = '/api/xiaohongshu/',
  tb = '/api/taobao/';
// Single allowlist for both the wire query and the canonical cache key.
export function justOneRequest(method, p = {}) {
  switch (method) {
    case 'searchNotes':
      return [
        xhs + 'search-note/v4',
        {
          keyword: required(p.keyword),
          page: pageNumber(p.page),
          sortType: p.sortType ?? 'general',
          noteType: p.noteType ?? 'NORMAL_NOTE',
          timeFilter: p.timeFilter ?? 'ALL',
        },
      ];
    case 'getNoteDetail':
      return [xhs + 'get-note-detail/v1', { noteId: noteIdOf(p.noteId) }];
    case 'getUserNotes':
      return [
        xhs + 'get-user-note-list/v4',
        { userId: required(p.userId), lastCursor: p.lastCursor },
      ];
    case 'getHotSearch':
      return [
        xhs + 'hot-search/v1',
        {
          searchWord: p.searchWord,
          pageNum: pageNumber(p.pageNum),
          orderBy: p.orderBy,
          noteContentCategory: p.noteContentCategory,
        },
      ];
    case 'resolveShareUrl': {
      const shareUrl = noteURL(p.shareUrl);
      if (!shareUrl.startsWith('https://')) invalid();
      return [xhs + 'share-url-transfer/v1', { shareUrl }];
    }
    case 'searchTaobaoProducts':
      return [tb + 'search-item-list/v1', taobaoFilters(p)];
    case 'getTaobaoItemDetail': {
      const version = p.version ?? 'v6',
        itemId = String(p.itemId);
      if (
        !['v6', 'v12'].includes(version) ||
        !/^\d{1,20}$/.test(itemId) ||
        (typeof p.itemId === 'number' && !Number.isSafeInteger(p.itemId))
      )
        invalid();
      return [tb + 'get-item-detail/' + version, { itemId }];
    }
    default:
      invalid();
  }
}

async function readJson(response) {
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 8 * 1024 * 1024) {
      void reader.cancel().catch(() => {});
      throw new Error();
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

export class JustOneApiClient {
  #key;
  #base;
  #fetch;
  #timeout;
  constructor({
    apiKey,
    baseUrl = 'https://api.justoneapi.com',
    timeoutMs = 120000,
    fetchImpl = globalThis.fetch,
  } = {}) {
    let base;
    try {
      base = new URL(baseUrl);
    } catch {
      invalid();
    }
    const local =
      base.protocol === 'http:' &&
      ['localhost', '127.0.0.1'].includes(base.hostname);
    if (
      (!local && base.protocol !== 'https:') ||
      base.username ||
      base.password ||
      base.search ||
      base.hash
    )
      invalid();
    this.#base = base.href.replace(/\/+$/, '');
    this.#key = typeof apiKey === 'string' ? apiKey.trim() : '';
    this.#fetch = fetchImpl;
    this.#timeout = timeoutMs;
  }
  get configured() {
    return Boolean(this.#key);
  }
  async #get(method, params) {
    if (!this.configured) throw unconfigured();
    const [path, query] = justOneRequest(method, params);
    let response, body;
    try {
      const search = new URLSearchParams();
      for (const [key, value] of Object.entries(query))
        if (value != null) search.set(key, value);
      search.set('token', this.#key);
      response = await this.#fetch(this.#base + path + '?' + search, {
        method: 'GET',
        redirect: 'error',
        headers: { Accept: 'application/json', Connection: 'close' },
        signal: AbortSignal.timeout(this.#timeout),
      });
      body = await readJson(response);
    } catch {
      // Neither fetch exceptions (which can include the full URL) nor vendor text escape.
      if (response?.status === 429) throw failure(errors.get(302));
      throw failure([502, 'unconfirmed', '来源响应未确认，请勿重复提交'], true);
    }
    if (errors.has(body?.code))
      throw failure(errors.get(body.code), false, body.code);
    if (response.status === 429) throw failure(errors.get(302));
    if (!response.ok || body?.code !== 0)
      throw failure([502, 'invalid_response', '来源响应无效'], true);
    if (method === 'searchTaobaoProducts') {
      const model = body.data?.model;
      // V1's nested data.code is a string. Only the outer numeric code is a billing result.
      if (model?.success === false)
        throw failure([502, 'search_failed', '淘宝搜索未成功'], true);
      if (!Array.isArray(model?.itemList))
        throw failure([502, 'invalid_response', '淘宝搜索结果结构无效'], true);
    }
    return body;
  }
  searchNotes(p) {
    return this.#get('searchNotes', p);
  }
  getNoteDetail(p) {
    return this.#get('getNoteDetail', p);
  }
  getUserNotes(p) {
    return this.#get('getUserNotes', p);
  }
  getHotSearch(p = {}) {
    return this.#get('getHotSearch', p);
  }
  resolveShareUrl(p) {
    return this.#get('resolveShareUrl', p);
  }
  searchTaobaoProducts(p) {
    return this.#get('searchTaobaoProducts', p);
  }
  getTaobaoItemDetail(p) {
    return this.#get('getTaobaoItemDetail', p);
  }
}

export function createOfflineJustOneApiClient() {
  const id = '6a11cafe0000000012345678';
  const notes = [
    {
      id,
      title: '秋日通勤｜米白衬衫和深蓝直筒裤',
      desc: '卡其风衣搭黑色乐福鞋和棕色托特包',
      user: { nickname: '小禾的日常' },
      tag_list: [{ name: '都市极简' }],
      liked_count: 1230,
      collected_count: 218,
      comments_count: 36,
      has_co_produce: false,
      image_list: [{ url: 'https://sns-img.xhscdn.com/demo-city/format/heif' }],
    },
    {
      id: '6a11cafe0000000012345679',
      title: '周末的轻运动穿搭',
      desc: '灰色卫衣搭牛仔裤和白色运动鞋',
      user: { nickname: '阿晴' },
      tags: ['周末', '运动'],
      liked_count: 315,
      order_cooperate: true,
      cover: { url: 'https://sns-img.xhscdn.com/demo-sport.webp' },
    },
  ];
  const detailItems = [
    {
      itemId: '798100002211',
      title: '卡其色棉质风衣',
      price: '269.90',
      originalPrice: '399',
      shopName: '小禾衣舍',
      pic_path: '//img.alicdn.com/demo-coat.jpg',
    },
    {
      itemId: '798100002212',
      title: '黑色牛皮乐福鞋',
      price: '159',
      shopName: '慢步鞋履',
      pic_path: '//img.alicdn.com/demo-shoes.jpg',
    },
  ];
  const ok = async (data) => ({ code: 0, data: structuredClone(data) });
  return {
    configured: true,
    offline: true,
    searchNotes: () => ok({ notes }),
    getNoteDetail: ({ noteId }) => {
      const key = noteIdOf(noteId);
      return ok([
        {
          note_list: [
            notes.find((n) => n.id === key) ?? { ...notes[0], id: key },
          ],
        },
      ]);
    },
    getUserNotes: () => ok({ notes }),
    getHotSearch: () =>
      ok({
        items: [{ searchWord: '秋日风衣叠穿' }, { searchWord: '都市极简' }],
      }),
    resolveShareUrl: () =>
      ok({ url: 'https://www.xiaohongshu.com/explore/' + id }),
    getTaobaoItemDetail: ({ itemId }) => {
      const product =
        detailItems.find((p) => p.itemId === String(itemId)) ?? detailItems[0];
      return ok({
        item: {
          ...product,
          itemId: String(itemId),
          images: [product.pic_path],
        },
        seller: { shopName: product.shopName },
        skuBase: {
          props: [
            { name: '尺码', values: ['S', 'M', 'L'].map((name) => ({ name })) },
          ],
        },
        skuCore: { sku2info: { 0: { price: { priceText: product.price } } } },
        delivery: { from: '杭州' },
      });
    },
    searchTaobaoProducts: () =>
      ok({
        model: {
          success: true,
          itemList: detailItems.map((p) => ({
            itemId: p.itemId,
            itemName: p.title,
            shopName: p.shopName,
            picUrlFull: p.pic_path,
            priceFen: Math.round(Number(p.originalPrice ?? p.price) * 100),
            ...(p.originalPrice && {
              priceZKFen: Math.round(Number(p.price) * 100),
            }),
          })),
        },
      }),
  };
}
