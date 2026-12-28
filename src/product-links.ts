export function productDetailPath(id: string) {
  return 'https://item.taobao.com/item.htm?id=' + encodeURIComponent(id);
}
export function taobaoProductId(href?: string) {
  if (!href) return null;
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' || !['item.taobao.com', 'detail.tmall.com'].includes(url.hostname)) return null;
    const id = url.searchParams.get('id');
    return id && /^\d{5,20}$/.test(id) ? id : null;
  } catch { return null; }
}
export function productImagePath(id: string, index = 0) {
  return '/api/v1/product-reference/' + encodeURIComponent(id) + '/image/' + index;
}
export function shoppingIds(text: string) {
  const ids = new Set<string>();
  for (const match of text.matchAll(/https:\/\/[^\s)\]<>]+/g)) {
    const id = taobaoProductId(match[0]);
    if (id) ids.add(id);
  }
  return [...ids].slice(0, 5).join(',');
}
// Some model replies flatten Markdown tables into one paragraph.
export function formatShoppingReply(text: string, hasCards: boolean) {
  const first = text.indexOf('|'), last = text.lastIndexOf('|');
  if (first < 0 || last <= first || !/\|\s*:?-{3,}/.test(text)) return text;
  const cells = text.slice(first + 1, last).split('|').map((v) => v.trim()).filter(Boolean);
  const separator = cells.findIndex((v) => /^:?-{3,}:?$/.test(v));
  if (separator < 2) return text;
  const columns = separator;
  let start = separator;
  while (start < cells.length && /^:?-{3,}:?$/.test(cells[start])) start++;
  if (start - separator !== columns) return text;
  const rows: string[][] = [];
  for (let i = start; i + columns <= cells.length; i += columns) {
    rows.push(cells.slice(i, i + columns));
  }
  const reason = cells.slice(0, columns).findIndex((v) => /推荐理由|推荐依据|理由/.test(v));
  const middle = hasCards
    ? (reason >= 0 ? rows.map((row, i) => (i + 1) + '. ' + row[reason]).join('\n') : '')
    : rows.map((row) => '- ' + row.join(' · ')).join('\n');
  return [text.slice(0, first).trim(), middle, text.slice(last + 1).trim()]
    .filter(Boolean).join('\n\n');
}
