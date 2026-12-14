import {
  createUnifiedServices,
  rankDiscovery,
} from './integration-manifest.mjs';
import fixtures from './fixtures/justoneapi.json' with { type: 'json' };

const pages = [
  ['外套', 1, 'taobao_v2'],
  ['外套', 2, 'taobao_page2'],
  ['灰色短款防雨外套', 1, 'taobao_tail'],
  ['燕麦色防水西装', 1, 'taobao_empty'],
];
// Independently labeled simulated selected SKU prices. null means no verifiable price.
const truth = {
  12345: 29900,
  12346: 32900,
  12347: 25900,
  12348: 35000,
  12349: null,
  12350: 18000,
  12351: 31000,
  12352: 14900,
};
async function e2(expand) {
  let calls = 0;
  const services = createUnifiedServices({
    offlineFetch: async (value) => {
      calls++;
      const u = new URL(value),
        id = u.searchParams.get('itemId');
      if (!id) {
        const row = pages.find(
          ([keyword, page]) =>
            keyword === u.searchParams.get('keyword') &&
            String(page) === u.searchParams.get('page'),
        );
        return Response.json(fixtures[row[2]]);
      }
      const price = truth[id] == null ? null : String(truth[id] / 100);
      const sku = {
        ...fixtures.detail_v12.data.data.skus[0],
        price,
        imgUrl: id === '12350' ? null : '//img.alicdn.com/sku.jpg',
      };
      return Response.json({
        code: 0,
        data: { data: { itemid: id, title: '外套', skus: [sku] } },
      });
    },
  });
  const ctx = { owner: 'experiment' },
    rows = new Map();
  let raw = 0,
    images = 0,
    known = 0,
    correct = 0;
  for (const [keyword, page, key] of pages) {
    const r = await services.search_products(
      { keyword, page, maxMinor: 30000 },
      ctx,
    );
    raw += fixtures[key].data.itemsArray.filter((x) => x.item_id).length;
    for (const c of r.data.cards) if (!rows.has(c.id)) rows.set(c.id, c);
  }
  for (const c of rows.values()) {
    const sku = expand
      ? (
          await services.get_product_detail(
            { itemId: c.id, skuId: '0001' },
            ctx,
          )
        ).data.skus[0]
      : null;
    if (c.sourceRef && (c.images.length || sku?.image)) images++;
    const decision = expand
      ? sku.priceMinor == null
        ? null
        : sku.priceMinor <= 30000
      : c.budgetStatus === 'unknown_price'
        ? null
        : c.budgetStatus === 'strict_match';
    if (decision != null && truth[c.id] != null) {
      known++;
      if (decision === truth[c.id] <= 30000) correct++;
    }
  }
  return {
    calls,
    raw,
    unique: rows.size,
    duplicates: raw - rows.size,
    images,
    callsPerImage: calls / images,
    correct,
    known,
    unknown: rows.size - known,
    accuracy: correct / known,
  };
}
// Synthetic relevance / compatibility / season / behavior / popularity / freshness.
// Reproduction and hide are held-out manual labels, not scoring inputs.
const candidates = [
  ['A', 'coat', [0.99, 0.1, 0.6, 0.4, 0.98, 0.98], false, true],
  ['B', 'coat', [0.98, 0.3, 0.7, 0.5, 0.9, 0.9], false, false],
  ['C', 'coat', [0.95, 0.7, 0.9, 0.9, 0.7, 0.6], true, false],
  ['D', 'shoes', [0.91, 0.35, 0.8, 0.95, 0.9, 0.9], false, true],
  ['E', 'top', [0.9, 0.8, 0.8, 0.8, 0.8, 0.6], true, false],
  ['F', 'pants', [0.88, 0.9, 0.8, 0.7, 0.5, 0.6], true, false],
  ['G', 'coat', [0.7, 0.96, 0.8, 0.75, 0.3, 0.5], true, false],
  ['H', 'bag', [0.76, 0.75, 0.95, 0.95, 0.95, 0.95], true, false],
  ['I', 'top', [0.6, 0.99, 0.7, 0.75, 0.4, 0.5], true, false],
  ['J', 'coat', [0.5, 0.9, 0.6, 0.9, 0.8, 0.5], false, true],
].map(
  ([
    id,
    category,
    [style, compatibility, season, behavior, popularity, freshness],
    replica,
    hide,
  ]) => ({
    id,
    category,
    signals: { style, compatibility, season, behavior, popularity, freshness },
    replica,
    hide,
  }),
);
function top(variant) {
  const rows = rankDiscovery(candidates, { variant }).slice(0, 5);
  return {
    ids: rows.map((r) => r.id),
    replica: rows.filter((r) => r.replica).length / 5,
    categories: new Set(rows.map((r) => r.category)).size,
    hide: rows.filter((r) => r.hide).length / 5,
  };
}
console.log(
  JSON.stringify(
    {
      E2: { list: await e2(false), immediate: await e2(true) },
      rank: {
        relevance: top('relevance'),
        initial: top('initial'),
        wardrobe: top('wardrobe'),
      },
    },
    null,
    2,
  ),
);
