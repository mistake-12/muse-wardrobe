import { useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import AgentProductCards, { ProductCard, readProductSearch } from './AgentProductCards';
import { formatShoppingReply, productDetailPath, shoppingIds, taobaoProductId } from '../product-links';
import type { ProductReference } from '../products';

function ReplyText({ text }: { text: string }) {
  // Product links are provided by the card below each description.
  const clean = text
    .replace(/\[(?:查看商品图|淘宝链接|查看商品|商品链接)\]\([^\n)]*\)/g, '')
    .replace(/^\s*[-*]\s*(?:[·|]\s*)*$/gm, '');
  return <div className="m2-lumi-assistant-text"><ReactMarkdown components={{
    img: () => null,
    a: ({ href, children }) => {
      const id = taobaoProductId(href);
      return <a href={id ? productDetailPath(id) : href} target="_blank" rel="noopener noreferrer">{children}</a>;
    },
  }}>{clean}</ReactMarkdown></div>;
}

function sectionsOf(text: string) {
  const heading = /^(?: {0,3}#{1,6}\s*)?\s*(?:\*\*)?\s*(\d+)[.、)．]\s+/gm;
  const matches = [...text.matchAll(heading)];
  if (!matches.length) return null;
  let end = text.length;
  const tail = /\n\s*(?:\*\*)?(?:说明|注意事项|注意|补充说明|总结)[：:]/g;
  tail.lastIndex = matches[matches.length - 1].index! + matches[matches.length - 1][0].length;
  const note = tail.exec(text);
  if (note) end = note.index;
  return {
    intro: text.slice(0, matches[0].index).trim(),
    items: matches.map((m, i) => ({
      text: text.slice(m.index, i + 1 < matches.length ? matches[i + 1].index : end).trim(),
    })),
    outro: text.slice(end).trim(),
  };
}

type Reference = ProductReference;
function titleScore(text: string, title: string) {
  const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const a = clean(text.split('\n')[0]), b = clean(title);
  const pairs = new Set(Array.from({ length: Math.max(0, b.length - 1) }, (_, i) => b.slice(i, i + 2)));
  let score = 0;
  for (let i = 0; i + 1 < a.length; i++) if (pairs.has(a.slice(i, i + 2))) score++;
  return score / Math.max(1, Math.min(a.length, b.length) - 1);
}
export default function ShoppingReply({ text, outputs, onUse }: {
  text: string; outputs: unknown[]; onUse: (text: string) => void;
}) {
  const products = outputs.flatMap((output) => readProductSearch(output)?.data ?? []);
  const ids = shoppingIds(text);
  const knownIds = products.map((p) => p.id).join(',');
  const [fetched, setFetched] = useState<Reference[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    const missing = ids.split(',').filter((id) => id && !knownIds.split(',').includes(id));
    setFetched([]);
    if (missing.length) void Promise.all(missing.map(async (id) => {
      try {
        const response = await fetch('/api/v1/product-reference/' + id, { signal: controller.signal });
        return response.ok ? await response.json() as Reference : null;
      } catch { return null; }
    })).then((rows) => {
      if (!controller.signal.aborted) setFetched(rows.filter((row): row is Reference => row !== null));
    });
    return () => controller.abort();
  }, [ids, knownIds]);
  const available = [...products, ...fetched.filter((p) => !products.some((v) => v.id === p.id))];
  const sections = sectionsOf(text);
  const used = new Set<string>();
  const matched = sections?.items.map((section, index) => {
    const linked = shoppingIds(section.text).split(',').filter(Boolean);
    const ranked = available.filter((p) => !used.has(p.id))
      .map((p) => ({ p, score: titleScore(section.text, p.title) }))
      .sort((a, b) => b.score - a.score);
    const product = linked.length
      ? available.find((p) => linked.includes(p.id) && !used.has(p.id))
      : ranked[0]?.score >= 0.45 && (!ranked[1] || ranked[0].score > ranked[1].score)
        ? ranked[0].p
        : available.length === sections.items.length ? available[index] : undefined;
    if (!product || used.has(product.id)) return null;
    used.add(product.id);
    return { ...section, product };
  });
  if (sections && matched?.every((item) => item !== null)) {
    return <div className="shopping-reply">
      {sections.intro && <ReplyText text={formatShoppingReply(sections.intro, false)} />}
      {matched.map((item) => item && <ProductCard key={item.product.id} product={item.product}
        description={<ReplyText text={item.text} />} onUse={onUse} />)}
      {sections.outro && <ReplyText text={sections.outro} />}
    </div>;
  }
  return <div className="shopping-reply">
    {text && <ReplyText text={formatShoppingReply(text, available.length > 0)} />}
    {available.length > 0 && <AgentProductCards output={{ kind: 'product_search_result', data: available }} onUse={onUse} />}
  </div>;
}
