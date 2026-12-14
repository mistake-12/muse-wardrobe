import {
  rawId,
  str,
  imageUrl,
  list,
  immutable,
  requireInput,
  publicKeyword,
} from '../products/source-intent.mjs';
import { rankDiscovery, seasonalKeyword } from './discovery-ranking.mjs';

const fashion =
  /穿搭|服饰|上衣|外套|衬衫|毛衣|针织|叠穿|风衣|大衣|裤|裙|鞋|靴|配色|西装|造型|冲锋衣|羽绒服|卫衣/;
const attributes = {
  palette: [
    '黑白',
    '灰色',
    '黑色',
    '白色',
    '棕色',
    '蓝色',
    '卡其',
    '大地色',
    '浅色',
    '深色',
    '撞色',
  ],
  silhouette: ['短款', '修身', '宽松', '高腰', '直筒', '阔腿', '长款'],
  layering: [
    '叠穿',
    '内搭',
    '外套',
    '冲锋衣',
    '毛衣',
    '衬衫',
    '针织',
    '羽绒服',
    '开衫',
    '西装',
    '牛仔裤',
    '裙',
    '靴',
  ],
  occasion: [
    '通勤',
    '上班',
    '户外',
    '山系',
    '约会',
    '旅行',
    '运动',
    '休闲',
    '日常',
    '上课',
  ],
};
export function elements(text) {
  return Object.fromEntries(
    Object.entries(attributes).map(([key, terms]) => [
      key,
      terms.filter((term) => text.includes(term)),
    ]),
  );
}
function unique(rows, key) {
  const seen = new Set();
  return rows.filter((r) => {
    const k = key(r);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
function note(n, params, meta, summary) {
  const id = rawId(n?.id ?? n?.note_id);
  if (!id) return null;
  const authorRef = rawId(n.user?.userid ?? n.user?.user_id ?? n.user?.id);
  if (params.userId && authorRef && authorRef !== params.userId) return null;
  const images = [
    ...new Set(
      (Array.isArray(n.images_list) ? n.images_list : [])
        .map((x) =>
          imageUrl(x?.url ?? x?.original ?? x?.url_default ?? x, 'xhs'),
        )
        .filter(Boolean),
    ),
  ].slice(0, 12);
  const title = str(n.display_title || n.title),
    text = str(n.desc, summary ? 600 : 10000);
  const tags = Array.isArray(n.topics)
    ? n.topics
        .map((t) => str(t?.name ?? t?.title ?? t, 50))
        .filter(Boolean)
        .slice(0, 12)
    : [];
  const stamp = n.timestamp ?? n.create_time ?? n.time;
  const sponsored =
    typeof n.is_cooperation_note === 'boolean' ? n.is_cooperation_note : null;
  const scope = {
    timeWindow: params.timeFilter ?? 'unspecified',
    sortType: params.sortType ?? (params.userId ? 'creator_cursor_v4' : null),
    noteType: params.noteType ?? null,
    page: params.page ?? null,
    coverage: '当前返回样本',
  };
  return {
    kind: 'InspirationCard',
    id,
    noteRef: id,
    platform: 'xiaohongshu',
    sourceRef: 'https://www.xiaohongshu.com/explore/' + id,
    authorRef: authorRef ?? params.userId ?? null,
    author: str(n.user?.nickname, 80),
    title,
    images,
    cover: images[0] ?? null,
    imageKind: 'community_reference',
    video: params.noteType === 'VIDEO_NOTE' || n.type === 'video',
    publishedAt:
      typeof stamp === 'string' || Number.isSafeInteger(stamp) ? stamp : null,
    sponsored,
    summary,
    analysisBasis: 'text_only',
    scope,
    interactions: {
      likes: str(String(n.liked_count ?? n.likes ?? ''), 32) || null,
      collections: str(String(n.collected_count ?? ''), 32) || null,
    },
    // Display-only data. Tool / research projections use vocabulary matches, never this envelope.
    untrusted: { text, tags },
    styleElements: elements([title, text, ...tags].join(' ')),
    ...meta,
  };
}
function notes(data, p, meta) {
  const raw = list(data?.items)
    .filter((x) => x?.note)
    .map((x) => x.note);
  const cards = unique(
    raw.map((n) => note(n, p, meta, true)).filter(Boolean),
    (n) => n.id,
  );
  if (raw.length && !cards.length) throw new TypeError('schema');
  return { rawCount: raw.length, cards };
}
function detail(data, p, meta) {
  const row = list(data).find((n) => rawId(n?.id ?? n?.note_id) === p.noteId);
  if (!row) throw new TypeError('identity');
  return { cards: [note(row, p, meta, false)], rawCount: 1 };
}
function creator(data, p, meta) {
  const rows = list(data?.notes);
  const cards = rows.map((n) => note(n, p, meta, true)).filter(Boolean);
  return {
    cards,
    cursor: data.has_more === true && rows.length ? rows.at(-1)?.cursor : null,
  };
}
function topics(data) {
  const rows = list(data?.items);
  const cards = rows
    .filter((x) => fashion.test(str(x?.title)))
    .map((x) => ({
      kind: 'topic',
      title: str(x.title),
      cover: imageUrl(x.cover?.url ?? x.cover, 'xhs'),
      scoreText: str(x.score_text),
    }));
  return {
    cards,
    cursor: rows.length && data.end_flag === false ? data.cursor : null,
  };
}
async function pages(request, operation, args, ctx, parse, key) {
  const limit = args.maxPages ?? 1;
  requireInput(
    Number.isSafeInteger(limit) &&
      limit >= 1 &&
      limit <= 3 &&
      !Object.hasOwn(args, key),
  );
  const seen = new Set(),
    rows = [],
    receipts = [];
  let cursor;
  for (let page = 0; page < limit; page++) {
    if (ctx.signal?.aborted) return { status: 'cancelled' };
    const r = await request(
      operation,
      { ...args, [key]: cursor },
      { ...ctx, noRetry: true },
      parse,
    );
    if (r.status !== 'ok') return r;
    receipts.push(r.operation);
    rows.push(...r.data.cards);
    cursor = r.data.cursor;
    if (!cursor || seen.has(cursor)) break;
    seen.add(cursor);
  }
  return immutable({
    status: 'ok',
    data: { cards: unique(rows, (x) => x.id ?? x.title) },
    receipts,
  });
}
export function trendReport({
  notes = [],
  products = [],
  seeds = [],
  rawCount = notes.length,
  timeWindow = 'ALL',
  sortType = 'general',
  fetchedAt = null,
}) {
  const distinct = unique(
    notes,
    (n) => n.noteRef && n.platform + ':' + n.noteRef,
  );
  const authors = unique(
    distinct,
    (n) => n.authorRef && n.platform + ':' + n.authorRef,
  );
  const perAuthor = new Map(),
    templates = new Set();
  for (const n of distinct) {
    if (n.authorRef)
      perAuthor.set(n.authorRef, (perAuthor.get(n.authorRef) ?? 0) + 1);
    if (n.title && n.cover) templates.add(JSON.stringify([n.title, n.cover]));
  }
  const topAuthorShare = distinct.length
    ? Math.max(0, ...perAuthor.values()) / distinct.length
    : null;
  const possibleCopies =
    distinct.filter((n) => n.title && n.cover).length - templates.size;
  const confidence =
    authors.length < 5 || topAuthorShare > 0.25
      ? '小样本个案观察'
      : '局部样本初步归纳';
  const items = unique(
    products,
    (p) => p.itemId && p.platform + ':' + p.itemId,
  );
  const prices = items
    .filter(
      (p) =>
        p.currency === 'CNY' &&
        p.priceBasis === 'page' &&
        Number.isSafeInteger(p.priceMinor),
    )
    .map((p) => p.priceMinor);
  const sponsoredCount = distinct.filter((n) => n.sponsored === true).length;
  const counts = new Map();
  for (const n of authors)
    for (const term of new Set(Object.values(n.styleElements).flat()))
      counts.set(term, (counts.get(term) ?? 0) + 1);
  const keyFindings = [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([term, count]) => ({ term, count, denominator: authors.length }));
  const commonFormula = keyFindings
    .filter((x) => x.count >= 2)
    .map((x) => x.term);
  return immutable({
    kind: 'ReportCard',
    researchType: 'fashion_sample',
    timeWindow,
    sortType,
    fetchedAt,
    topAuthorShare,
    possibleCopies,
    confidence,
    sampleSummary: {
      rawCount,
      dedupNotesCount: distinct.length,
      uniqueAuthorCount: authors.length,
      sponsoredCount,
      uniqueProductCount: items.length,
      promotedCount: items.filter((i) => i.promotion === true).length,
      unknownPriceCount: items.length - prices.length,
    },
    denominators: {
      style: authors.length,
      commercial: distinct.length,
      price: prices.length,
    },
    keyFindings,
    commonFormula,
    counterExamples: [
      '静态造型中的长裤在雨天长距离步行时可能拖地，建议先试走。',
    ],
    priceBand: prices.length
      ? {
          currency: 'CNY',
          priceBasis: 'page',
          minMinor: Math.min(...prices),
          maxMinor: Math.max(...prices),
        }
      : 'unavailable',
    limitationsAndBias: [
      '平台排序影响曝光，仅描述本次采样。',
      '合作与推广标识可能缺失，互动不代表成交。',
      '时间窗、天气与地域限制可迁移性。',
      authors.length < 5
        ? '独立作者过少，不宜外推。'
        : '每位作者仅取首篇，仍有活跃作者偏差。',
    ],
    sourceRefs: [...distinct, ...items].map((n) => n.sourceRef).filter(Boolean),
    topicSeeds: seeds,
    nextStep: {
      variable: commonFormula[0] ?? '叠穿',
      durationDays: 7,
      action: '保留其他单品，仅调整一个元素，实穿后记录舒适度。',
    },
  });
}
export function researchPlan({
  keyword,
  timeFilter = 'ONE_WEEK',
  productKeyword,
  maxCalls = 1,
  maxSamples = 30,
  includeTopics = false,
}) {
  requireInput(
    Number.isInteger(maxCalls) &&
      maxCalls >= 1 &&
      maxCalls <= 3 &&
      Number.isInteger(maxSamples) &&
      maxSamples >= 1 &&
      maxSamples <= 100,
  );
  const channels = ['search_inspirations'];
  if (includeTopics) channels.push('get_trends');
  if (productKeyword) {
    publicKeyword(productKeyword);
    channels.push('search_products');
  }
  return {
    researchQuestion: publicKeyword(keyword) + '有哪些可复刻的元素？',
    timeWindow: timeFilter,
    channels,
    sampleBudget: { maxCalls, maxSamples, unitPrice: null },
    stopAndCancelConditions: ['样本或调用到上限', '来源熔断', '任务取消'],
  };
}
// Safe model projection. External strings (including author, title, body, tags) stay in the display layer.
export function noteEvidence(n) {
  return {
    noteRef: n.noteRef,
    authorRef: n.authorRef,
    sourceRef: n.sourceRef,
    analysisBasis: n.analysisBasis,
    styleElements: n.styleElements,
    scope: n.scope,
    sponsored: n.sponsored,
  };
}
export function createUnifiedDiscoveryService(request, products) {
  const search_inspirations = (args, ctx) =>
    request('search_inspirations', args, ctx, notes);
  const hotTopics = (args, ctx) =>
    pages(request, 'get_trends', args, ctx, topics, 'cursor');
  return {
    search_inspirations,
    hotTopics,
    read_inspiration_note: (args, ctx) =>
      request('read_inspiration_note', args, ctx, detail),
    list_creator_notes: (args, ctx) =>
      pages(request, 'list_creator_notes', args, ctx, creator, 'lastCursor'),
    async discover(channel, ctx, preferences = {}) {
      const r = await search_inspirations(
        { keyword: seasonalKeyword(channel), timeFilter: 'ONE_WEEK' },
        { ...ctx, publicQuery: true },
      );
      if (r.status !== 'ok') return r;
      const cards = r.data.cards.map((n) => ({
        ...n,
        signals: preferences.signals?.[n.id],
      }));
      return { ...r, data: { cards: rankDiscovery(cards, preferences) } };
    },
    async get_trends(args, ctx) {
      const {
        keyword,
        timeFilter = 'ONE_WEEK',
        sortType = 'general',
        productKeyword,
        maxCalls = 1,
      } = args;
      const plan = researchPlan(args);
      ctx = {
        ...ctx,
        noRetry: true,
        callLimit: Math.min(maxCalls, ctx.callLimit ?? 3),
      };
      if (ctx.signal?.aborted) return { status: 'cancelled' };
      const first = await search_inspirations(
        { keyword, timeFilter, sortType },
        ctx,
      );
      if (first.status !== 'ok') return first;
      const receipts = [first.operation],
        issues = [];
      let items = [],
        seeds = [];
      if (
        !first.data.cards.length &&
        args.includeTopics === true &&
        receipts.length < maxCalls
      ) {
        const r = await hotTopics({}, ctx);
        if (r.status !== 'ok') return r;
        seeds = r.data.cards;
        receipts.push(...r.receipts);
      }
      if (
        productKeyword &&
        receipts.length < maxCalls &&
        !ctx.signal?.aborted
      ) {
        const r = await products.search_products(
          { keyword: productKeyword },
          ctx,
        );
        if (r.status === 'ok') {
          items = r.data.cards;
          receipts.push(r.operation);
        } else issues.push(r.status);
      }
      if (ctx.signal?.aborted) return { status: 'cancelled' };
      const report = trendReport({
        notes: first.data.cards.slice(0, plan.sampleBudget.maxSamples),
        products: items,
        seeds,
        rawCount: first.data.rawCount,
        timeWindow: timeFilter,
        sortType,
        fetchedAt: first.fetchedAt,
      });
      return { status: 'ok', data: report, receipts, issues, plan };
    },
  };
}
