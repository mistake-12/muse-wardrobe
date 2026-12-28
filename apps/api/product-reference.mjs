import { one } from '../../packages/db/index.mjs';
import { fail, safeProductImageUrl } from '../../packages/domain/index.mjs';

const cache = new Map();
let active = 0;
const validId = (id) => typeof id === 'string' && /^\d{5,20}$/.test(id);
async function reference(pool, owner, id) {
  if (!validId(id)) fail(404, 'product_missing', '商品不存在');
  const call = await one(pool,
    `SELECT c.result FROM tool_calls c LEFT JOIN tasks t ON t.id=c.source_task_id
     WHERE c.owner_id=$1 AND c.name='search_products'
       AND c.result->>'kind'='product_search_result'
       AND c.result->'data' @> $2::jsonb
     ORDER BY t.created_at DESC NULLS LAST LIMIT 1`,
    [owner, JSON.stringify([{ id }])]);
  const item = call?.result?.data?.find((p) => p.id === id);
  if (item) return {
    id, title: String(item.title ?? '').slice(0, 180),
    price: typeof item.price === 'number' ? item.price : null,
    currency: item.currency === 'CNY' ? 'CNY' : null,
    price_basis: item.price_basis ?? null, shop_name: item.shop_name ?? null,
    is_tmall: item.is_tmall ?? null, images: (item.images ?? []).map(safeProductImageUrl).filter(Boolean).slice(0, 3),
    url: 'https://item.taobao.com/item.htm?id=' + id,
  };
  const snapshot = await one(pool,
    'SELECT data FROM product_snapshots WHERE owner_id=$1 AND platform=\'taobao\' AND external_id=$2 ORDER BY queried_at DESC LIMIT 1',
    [owner, id]);
  const p = snapshot?.data;
  if (!p) fail(404, 'product_missing', '商品记录已失效，请重新搜索');
  return {
    id, title: String(p.title ?? '').slice(0, 180),
    price: typeof p.price_fen === 'number' ? p.price_fen / 100 : null,
    currency: 'CNY', price_basis: p.price_basis ?? null, shop_name: p.shop?.name ?? null,
    is_tmall: p.shop?.is_tmall ?? null, images: (p.image_urls ?? []).map(safeProductImageUrl).filter(Boolean).slice(0, 3),
    url: 'https://item.taobao.com/item.htm?id=' + id,
  };
}
async function imageBytes(url) {
  const old = cache.get(url);
  if (old && old.until > Date.now()) return old;
  if (active >= 8) fail(503, 'image_busy', '图片加载繁忙，请稍后重试');
  active++;
  try {
    const upstream = new URL(url);
    if (/^g\.search\d*\.alicdn\.com$/.test(upstream.hostname)) upstream.hostname = 'img.alicdn.com';
    const response = await fetch(upstream, {
      redirect: 'error', signal: AbortSignal.timeout(12000),
      headers: { Accept: 'image/jpeg,image/png,image/webp,image/gif' },
    });
    const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (!response.ok || !['image/jpeg','image/png','image/webp','image/gif'].includes(mime) || !response.body)
      throw new Error('image');
    const reader = response.body.getReader(), chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4 * 1024 * 1024) { await reader.cancel(); throw new Error('image'); }
      chunks.push(Buffer.from(value));
    }
    const entry = { bytes: Buffer.concat(chunks), mime, until: Date.now() + 300000 };
    if (cache.size >= 32) cache.delete(cache.keys().next().value);
    cache.set(url, entry);
    return entry;
  } catch {
    fail(502, 'image_unavailable', '商品图片暂不可用');
  } finally { active--; }
}
export function registerProductReference({ route, pool }) {
  route('GET', '/product-reference/:id', async (req) => {
    const p = await reference(pool, req.user.id, req.params.id);
    return { ...p, images: p.images.map((_, i) => '/api/v1/product-reference/' + p.id + '/image/' + i) };
  });
  route('GET', '/product-reference/:id/image/:index', async (req, reply) => {
    if (!/^[0-2]$/.test(req.params.index)) fail(404, 'image_missing', '图片不存在');
    const p = await reference(pool, req.user.id, req.params.id);
    const url = p.images[Number(req.params.index)];
    if (!url) fail(404, 'image_missing', '图片不存在');
    const image = await imageBytes(url);
    return reply.type(image.mime).header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, max-age=300').send(image.bytes);
  });
}
