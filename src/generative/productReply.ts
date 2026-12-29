import type { MuseGarment, MuseProduct, ProductCard, UnlockedCombination } from '../types/muse2.ts';
import { safeCardImageUrl } from './utils.ts';

/** Local display data only. Actions still receive the original wardrobe snapshot. */
export type ReplyProduct = ProductCard & { pagePriceFen?: number };

// The API returns sorted IDs. Look up the name and photo together, not by
// position in the free-form outfit title.
export function outfitPieces(combo: UnlockedCombination, wardrobe: Map<string, MuseGarment>) {
  const ids = combo.garmentIds ?? [];
  return Array.from({ length: ids.length || combo.garmentNames?.length || 0 }, (_, i) => {
    const item = wardrobe.get(ids[i]);
    return {
      id: ids[i] ?? String(i),
      name: (item?.name || combo.garmentNames?.[i] || '衣橱单品').replace(/^体验\s*·\s*/, ''),
      src: item?.imageUrl || combo.garmentImages?.[i],
      rank: item ? ['coat', 'top', 'bottom', 'shoes', 'bag'].indexOf(item.category) : 5,
    };
  }).sort((a, b) => a.rank - b.rank);
}

// Only link a verified item page. Never take a destination from the prose,
// an affiliate redirect or another item in the same reply.
export function productPageUrl(product: MuseProduct): string {
  if (!product.url || product.platform !== 'taobao') return '';
  try {
    const url = new URL(product.url);
    const hosts = ['item.taobao.com', 'item.m.taobao.com', 'detail.tmall.com', 'detail.tmall.hk'];
    if (url.protocol !== 'https:' || !hosts.includes(url.hostname) ||
        url.port || url.username || url.password || url.pathname !== '/item.htm') return '';
    const ids = url.searchParams.getAll('id');
    const id = ids[0];
    if (ids.length !== 1 || !/^\d{5,20}$/.test(id)) return '';
    if (product.externalId && String(product.externalId) !== id) return '';
    if (String(product.id).startsWith('taobao:') && product.id !== 'taobao:' + id) return '';
    return url.origin + '/item.htm?id=' + id;
  } catch {
    return '';
  }
}

function productKey(card: ProductCard) {
  const p = card.data.product;
  if (/^\d{5,20}$/.test(p.externalId)) {
    const key = 'taobao:' + p.externalId;
    if (String(p.id).startsWith('taobao:') && p.id !== key) return card.id;
    return key;
  }
  return p.id || card.id;
}

/** Search provides wardrobe combinations and offers, detail can add a different price. */
export function mergeReplyProducts(cards: ProductCard[]) {
  const products = new Map<string, ReplyProduct>();
  for (const card of cards) {
    const key = productKey(card);
    const previous = products.get(key);
    const current = card.data.product;
    const old = previous?.data.product;
    // Prefer the search snapshot for the action sheet, even if the detail arrived first.
    const hasOffer = current.priceBasis !== 'page' && current.priceFen != null;
    const base = !previous || (hasOffer && (old?.priceBasis === 'page' || old?.priceFen == null))
      ? card : previous;
    const product = base.data.product;
    const other = base === previous ? current : old;
    const pagePriceFen = current.priceBasis === 'page' && current.priceFen != null
      ? current.priceFen : previous?.pagePriceFen;
    const imageUrls = [...new Set([...product.imageUrls, ...(other?.imageUrls ?? [])]
      .map((url) => safeCardImageUrl(url)).filter(Boolean))];
    const wardrobeGain = !product.wardrobeGain.unlockedOutfitCount && other?.wardrobeGain.unlockedOutfitCount
      ? other.wardrobeGain : product.wardrobeGain;
    products.set(key, {
      ...base,
      pagePriceFen,
      data: {
        ...base.data,
        product: {
          ...product, imageUrls, wardrobeGain,
          ...(product.priceFen == null && pagePriceFen != null
            ? { priceFen: pagePriceFen, priceBasis: 'page' as const } : {}),
        },
      },
    });
  }
  return products;
}

export type ProductHeading = { number: string; title: string; notes?: string };
export type ProductSection =
  | { kind: 'text'; key: string; text: string }
  | { kind: 'inline_product'; key: string; card: ReplyProduct; heading: ProductHeading };

// Lumi sometimes writes a standalone numbered heading followed by its tool reference.
// Only attach a card already present in this reply. Never infer identity from rank,
// item name, a bare number, or an external URL in the Markdown.
const productHeading = /^(?:#{1,6}\s+)?(?:\*\*)?商品卡\s*(\d{1,2})\s*[｜|:：、.]\s*(.{1,120}?)(?:\*\*)?\s*[（(]\s*\x60?taobao:(\d{5,20})\x60?\s*[)）](?:\*\*)?$/i;

export function splitProductText(
  text: string, key: string, remaining: Map<string, ReplyProduct>,
): ProductSection[] {
  const sections: ProductSection[] = [];
  const lines = text.split(/\r?\n/);
  let start = 0;
  let fence = '';
  const addText = (end: number) => {
    const part = lines.slice(start, end).join('\n').trim();
    if (part) sections.push({ kind: 'text', key: key + '-' + start, text: part });
  };
  lines.forEach((line, index) => {
    const marker = line.match(/^ {0,3}(\x60{3,}|~{3,})/)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker.startsWith(fence)) fence = '';
      return;
    }
    if (fence || !remaining.size || index < start || line.length > 240) return;
    const match = productHeading.exec(line.trim());
    if (!match) return;
    const [, number, title, externalId] = match;
    const id = 'taobao:' + externalId;
    const card = remaining.get(id);
    if (!card || (card.data.product.externalId && String(card.data.product.externalId) !== externalId)) return;
    addText(index);
    start = index + 1;
    // Keep the original quote, timestamp and trade-offs accessible, without
    // repeating the card's prices between results. General caveats stay visible.
    if (/^[-*] +(?:\*\*)?参考价[：:]/.test(lines[start] ?? '')) {
      while (/^[-*] +/.test(lines[start] ?? '')) start++;
    }
    const notes = lines.slice(index + 1, start).join('\n');
    sections.push({ kind: 'inline_product', key: id, card, heading: { number, title, notes } });
    remaining.delete(id);
  });
  if (!start) return [{ kind: 'text', key, text }];
  addText(lines.length);
  return sections;
}
