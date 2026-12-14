import { randomUUID } from 'node:crypto';
import { cardEntity } from './card-entities.mjs';
import {
  discoverySql,
  discoveryStore,
} from '../inspiration/discovery-store.mjs';
export { discoveryStore } from '../inspiration/discovery-store.mjs';
import { createSourceClient } from './justoneapi.mjs';
import {
  createUnifiedSearchService,
  budgetStatus,
} from './unified-search-service.mjs';
import {
  createUnifiedDiscoveryService,
  noteEvidence,
} from '../inspiration/unified-discovery-service.mjs';
import { hash, requireInput } from './source-intent.mjs';
import { AppError } from '../domain/index.mjs';
export {
  createDiscoveryLibrary,
  rankDiscovery,
  seasonalKeyword,
  verifiedNote,
  withoutExpiredImage,
} from '../inspiration/discovery-ranking.mjs';
export { researchPlan } from '../inspiration/unified-discovery-service.mjs';
export { reconcileSourceCharge } from './source-ledger.mjs';

export const integrationManifest = Object.freeze({
  agent: [
    'search_inspirations',
    'read_inspiration_note',
    'list_creator_notes',
    'get_trends',
    'search_products',
    'get_product_detail',
  ],
  sizeOnly: 'get_product_description_images',
  scheduler: ['search_products', 'get_product_detail'],
  sql: discoverySql,
  provider: 'justoneapi',
  liveFlag: 'JUSTONEAPI_LIVE_ENABLED',
});
export function createUnifiedServices(options) {
  const request = createSourceClient(options);
  const products = createUnifiedSearchService(request);
  const discovery = createUnifiedDiscoveryService(request, products);
  return Object.freeze({
    ...products,
    ...discovery,
    searchProducts: products.search_products,
    getDescriptionImages: products.get_product_description_images,
    discoveryStore,
  });
}
// K supplies authenticated owner, task lease, scoped references and call budget, never model-provided context.
export async function dispatchSourceTool(services, name, args, ctx) {
  requireInput(integrationManifest.agent.includes(name));
  const result = await services[name](args, ctx);
  if (result.status !== 'ok')
    return {
      status: result.status,
      reason: result.reason,
      lastUpdated: result.lastUpdated,
    };
  if (name === 'get_trends') {
    const { topicSeeds, ...report } = result.data;
    return { ...result, data: report };
  }
  if (name === 'get_product_detail')
    return { status: 'ok', snapshot: result.snapshot };
  const cards = result.data.cards.map((n) =>
    n.kind === 'InspirationCard'
      ? noteEvidence(n)
      : {
          itemId: n.itemId,
          priceMinor: n.priceMinor,
          priceBasis: n.priceBasis,
          lowMinor: n.lowMinor,
          highMinor: n.highMinor,
          budgetStatus: n.budgetStatus,
          promotion: n.promotion,
          sourceRef: n.sourceRef,
          owned: false,
        },
  );
  return {
    status: 'ok',
    cards,
    operation: result.operation,
    receipts: result.receipts,
  };
}
export function cardReply(
  cards,
  {
    status = 'ready',
    turnId = randomUUID(),
    replyId = randomUUID(),
    canPreview,
  } = {},
) {
  const entities = {},
    blocks = [];
  for (const [index, card] of cards.slice(0, 100).entries()) {
    const id = hash([index, card]);
    entities[id] = cardEntity(card, id, canPreview);
    blocks.push({
      kind: 'card',
      id,
      type: card.kind,
      rev: 1,
      entityRef: id,
      status,
      evidenceRefs: card.sourceRef ? [hash(card.sourceRef)] : [],
    });
  }
  return {
    schemaVersion: 1,
    turnId,
    replyId,
    state: 'complete',
    blocks,
    entities,
  };
}

// Existing strict Task DTO until K switches the UI to CardBlock. Never cache personalized projections.
export function taskResult(page, input) {
  const base = { fetched_at: page.fetchedAt, cached: page.cached };
  if (input.operation === 'search_products') {
    const { maxMinor, minMinor, tmallOnly, sort } = input.local ?? {};
    const data = page.data.cards
      .filter(
        (c) =>
          c.sourceRef &&
          /^\d{5,20}$/.test(c.itemId) &&
          (!tmallOnly || c.sourceRef.startsWith('https://detail.tmall.com/')),
      )
      .map((c) => {
        const match = budgetStatus(c, maxMinor, minMinor);
        return {
          id: c.itemId,
          url: c.sourceRef,
          title: (c.promotion ? '[推广] ' : '') + c.title,
          images: c.images,
          price: c.priceMinor === null ? null : c.priceMinor / 100,
          currency: 'CNY',
          price_basis: c.priceBasis === 'page' ? 'page' : null,
          shop_name: c.shop,
          is_tmall: c.sourceRef.startsWith('https://detail.tmall.com/'),
          listed_price_in_range:
            match === 'unknown_price' ? null : match === 'strict_match',
          source: 'taobao',
          owned: false,
        };
      });
    if (sort === 'price_desc')
      data.sort((a, b) => (b.price ?? -1) - (a.price ?? -1));
    data.sort(
      (a, b) =>
        Number(b.listed_price_in_range === true) -
        Number(a.listed_price_in_range === true),
    );
    return {
      ...base,
      kind: 'product_search_result',
      data: data.slice(0, 5),
      query: input.params.keyword,
      price_notice: '仅当前页样本，区间和优惠以结算为准，非销量榜。',
    };
  }
  return {
    ...base,
    kind: 'inspiration_result',
    data: page.data.cards.map((c) => ({
      id: c.id,
      url: c.sourceRef,
      title: c.title,
      text: Object.values(c.styleElements).flat().join(' · '),
      author: c.author,
      images: [],
      tags: c.untrusted.tags,
      source: 'xiaohongshu',
      is_summary: c.summary,
      is_video: c.video,
      sponsored: c.sponsored,
    })),
  };
}
const servicesByPool = new WeakMap();
export function sharedSources(pool, config = {}) {
  if (!servicesByPool.has(pool))
    servicesByPool.set(
      pool,
      createUnifiedServices({ pool, config, ...config.offlineSources }),
    );
  return servicesByPool.get(pool);
}
export async function runUnifiedTask(worker, task) {
  const { pool, config } = worker,
    input = task.input_snapshot;
  const services = worker.unifiedServices ?? sharedSources(pool, config);
  requireInput(
    [
      'search_products',
      'search_inspirations',
      'read_inspiration_note',
    ].includes(input.operation),
  );
  const ctx = { owner: task.owner_id, task, publicQuery: input.publicQuery };
  const r = await services[input.operation](
    { ...input.params, ...input.local },
    ctx,
  );
  if (r.status === 'pending')
    return worker.update(task, {
      status: 'queued',
      stage: 'waiting_for_source',
      next_run_at: new Date(Date.now() + 5000),
    });
  if (r.status === 'unknown')
    throw new AppError(409, 'write_unconfirmed', '来源请求待对账，已停止重发');
  if (r.status !== 'ok')
    throw new AppError(
      503,
      'source_' + r.status,
      '来源暂不可用' + (r.lastUpdated ? '，上次更新 ' + r.lastUpdated : ''),
    );
  return worker.update(
    task,
    { status: 'succeeded', stage: null, result: taskResult(r, input) },
    'inspiration.ready',
  );
}
