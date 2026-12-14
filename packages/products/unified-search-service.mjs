import {
  hash,
  rawId,
  str,
  imageUrl,
  immutable,
  list,
  requireInput,
} from './source-intent.mjs';

export function minor(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const m = String(value)
    .trim()
    .match(/^[￥¥]?(\d{1,12})(?:\.(\d{1,2}))?元?$/);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
}
function priceFields(row, basis = 'page') {
  const show = row.priceShow,
    obj = show && typeof show === 'object' ? show : null;
  const display = obj ? obj.price : show;
  const label = [obj?.preText, obj?.priceDesc, row.priceBasis]
    .filter(Boolean)
    .join(' ');
  const priceShow = str(String(display ?? row.price ?? ''), 64) || null;
  const currency = row.currency ?? obj?.unit ?? 'CNY';
  const unknown = {
    priceShow,
    priceMinor: null,
    lowMinor: null,
    highMinor: null,
    priceBasis: 'unknown',
  };
  if (
    ![row.currency, obj?.unit, currency].every(
      (v) => v == null || ['CNY', '¥', '￥', '元', '人民币'].includes(v),
    ) ||
    /券|折|起|预售|补贴|优惠|到手|促销|promotion|unknown|定金|会员|满减|预估|活动|限时/i.test(
      label,
    )
  )
    return unknown;
  const bounds = [];
  for (const field of [row.price, display]) {
    if (field == null || field === '') continue;
    const values = String(field)
      .split(/\s*(?:-|~|至|–|—|～)\s*/)
      .map(minor);
    if (values.length > 2 || values.includes(null) || values[0] > values.at(-1))
      return unknown;
    bounds.push(...values);
  }
  if (!bounds.length) return unknown;
  const lowMinor = Math.min(...bounds),
    highMinor = Math.max(...bounds);
  if (
    lowMinor !== highMinor &&
    bounds.length === 2 &&
    display != null &&
    row.price != null
  )
    return unknown;
  return {
    priceShow,
    priceMinor: lowMinor === highMinor ? lowMinor : null,
    lowMinor,
    highMinor,
    priceBasis: lowMinor === highMinor ? basis : 'range',
  };
}
export function budgetStatus(card, maxMinor, minMinor = 0) {
  if (card.lowMinor == null || card.highMinor == null) return 'unknown_price';
  if (maxMinor != null && card.highMinor > maxMinor)
    return card.lowMinor <= maxMinor ? 'range_exceeds_budget' : 'over_budget';
  if (card.lowMinor < minMinor) return 'below_budget';
  return 'strict_match';
}
function link(value, id) {
  try {
    const u = new URL(value?.startsWith('//') ? 'https:' + value : value);
    if (
      u.username ||
      u.password ||
      !['https://item.taobao.com', 'https://detail.tmall.com'].includes(
        u.origin,
      ) ||
      u.pathname !== '/item.htm' ||
      u.searchParams.get('id') !== id ||
      u.searchParams.getAll('id').length !== 1
    )
      return null;
    return u.origin + '/item.htm?id=' + id;
  } catch {
    return null;
  }
}
function product(row, id, meta) {
  const sourceRef = link(row.auctionURL, id);
  const image = imageUrl(row.pic_path, 'taobao');
  const promotion =
    typeof row.p4pLabel === 'boolean'
      ? row.p4pLabel
      : row.p4pLabel
        ? true
        : null;
  return {
    kind: 'ProductCard',
    id,
    itemId: id,
    skuId: null,
    platform: 'taobao',
    title: str(row.title),
    sourceRef,
    images: image ? [image] : [],
    imageKind: 'merchant_reference',
    currency: 'CNY',
    ...priceFields(row),
    realSales: str(String(row.realSales ?? ''), 64) || null,
    p4pLabel: promotion,
    promotion,
    shop: str(row.shopName ?? row.nick) || null,
    owned: false,
    compatibleItemRefs: [],
    ...meta,
  };
}
function parseProducts(data, _, meta) {
  const cards = new Map();
  for (const row of list(data?.itemsArray)) {
    const id = rawId(row?.item_id);
    if (!id || !/^\d+$/.test(id) || !str(row.title)) continue;
    if (!cards.has(id)) cards.set(id, product(row, id, meta));
    else if (row.p4pLabel)
      Object.assign(cards.get(id), { promotion: true, p4pLabel: true });
  }
  return { rawCount: data.itemsArray.length, cards: [...cards.values()] };
}
function parseDetail(data, { itemId }, meta) {
  const d = data?.data,
    info = data?.ItemInfo;
  if (!d && !info) throw new TypeError('schema');
  const skus = [],
    seen = new Set();
  if (d?.skus !== undefined) {
    if (rawId(d.itemid ?? d.itemId ?? d.item_id) !== itemId)
      throw new TypeError('identity');
    for (const sku of list(d.skus)) {
      const skuId = rawId(sku?.skuID);
      if (!skuId || seen.has(skuId)) throw new TypeError('ambiguous sku');
      seen.add(skuId);
      skus.push({
        skuId,
        itemId,
        title: str(d.title) || str(sku.name) || '淘宝商品',
        name: str(sku.name),
        propsCode: Array.isArray(sku.propsCode)
          ? sku.propsCode.map(rawId).filter(Boolean)
          : str(sku.propsCode) || null,
        image: imageUrl(sku.imgUrl, 'taobao'),
        ...priceFields(sku, 'sku'),
        stock:
          Number.isSafeInteger(sku.stock) && sku.stock >= 0 ? sku.stock : null,
        ...meta,
      });
    }
  } else if (!info) throw new TypeError('schema');
  if (info && rawId(info.itemId) !== itemId) throw new TypeError('identity');
  const itemInfo = info
    ? product(
        {
          title: info.itemName,
          auctionURL: info.url,
          pic_path: info.pic,
          price: info.zkFinalPrice,
          priceBasis: 'promotion',
        },
        itemId,
        meta,
      )
    : null;
  return { itemId, skus, itemInfo };
}
export function productSnapshot(sku) {
  return immutable({
    id: hash(sku),
    platform: 'taobao',
    itemId: sku.itemId,
    skuId: sku.skuId,
    title: sku.title,
    imageRef: sku.image ? 'img:' + hash(sku.image) : null,
    priceMinor: sku.priceMinor,
    currency: 'CNY',
    priceBasis: sku.priceBasis,
    sourceRef: null,
    promotion: null,
    fetchedAt: sku.fetchedAt,
    expiresAt: sku.expiresAt,
    providerVersion: sku.providerVersion,
  });
}
function description(data) {
  return [
    ...new Set(
      list(data?.detail_imgs)
        .map((x) => imageUrl(x?.url ?? x, 'taobao'))
        .filter(Boolean),
    ),
  ];
}
function sizeCandidate(url) {
  const path = new URL(url).pathname;
  return (
    /(?:size|chart|chima|cm[-_]|measurement)/i.test(path) &&
    !/(?:logo|banner|promo|model|poster|avatar)/i.test(path)
  );
}
export function createUnifiedSearchService(request) {
  return {
    async search_products(args, ctx) {
      const { maxMinor, minMinor = 0 } = args;
      requireInput(
        [minMinor, maxMinor ?? 0].every(
          (v) => Number.isSafeInteger(v) && v >= 0,
        ) &&
          (maxMinor == null || maxMinor >= minMinor),
      );
      const result = await request('search_products', args, ctx, parseProducts);
      const page = result.status === 'ok' ? result : result.stale;
      if (!page) return result;
      const cards = page.data.cards.map((c) => ({
        ...c,
        budgetStatus: budgetStatus(c, maxMinor, minMinor),
      }));
      const filtered = {
        ...page,
        data: {
          ...page.data,
          cards,
          strictMatches: cards.filter((c) => c.budgetStatus === 'strict_match'),
          scope: '淘宝当前检索页，价格以结算为准',
        },
      };
      return immutable(
        result.status === 'ok' ? filtered : { ...result, stale: filtered },
      );
    },
    async get_product_detail(args, ctx) {
      requireInput(args.skuId == null || rawId(args.skuId));
      const result = await request(
        'get_product_detail',
        args,
        ctx,
        parseDetail,
      );
      if (result.status !== 'ok') return result;
      const selected = result.data.skus.find(
        (s) => s.skuId === rawId(args.skuId),
      );
      return immutable({
        ...result,
        snapshot: selected ? productSnapshot(selected) : null,
      });
    },
    async get_product_description_images(args, ctx) {
      // Authorization comes from the authenticated size tool, never model arguments.
      if (
        ctx.sizeGrant?.owner !== ctx.owner ||
        ctx.sizeGrant?.itemId !== args.itemId ||
        ctx.sizeGrant?.explicit !== true ||
        ctx.sizeGrant?.hasValidChart !== false
      )
        return { status: 'denied' };
      const result = await request(
        'get_product_description_images',
        args,
        ctx,
        description,
      );
      if (result.status !== 'ok')
        return {
          status: result.status,
          code: result.code,
          lastUpdated: result.lastUpdated,
        };
      const images = [];
      for (const url of result.data.slice(0, 30)) {
        if (sizeCandidate(url) || (await ctx.isChartCandidate?.(url)) === true)
          images.push(url);
        if (images.length === 6) break;
      }
      return immutable({ ...result, data: images });
    },
  };
}
