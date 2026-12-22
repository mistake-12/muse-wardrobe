import { useEffect, useState } from 'react';
import AgentProductCards from './AgentProductCards';

type Reference = { id: string; title: string; images: string[]; [key: string]: unknown };
export default function ProductReplyFallback({ ids, onUse }: { ids: string; onUse: (text: string) => void }) {
  const [items, setItems] = useState<Reference[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    setItems([]);
    const valid = ids.split(',').filter((id) => /^\d{5,20}$/.test(id)).slice(0, 5);
    void Promise.all(valid.map(async (id) => {
      try {
        const r = await fetch('/api/v1/product-reference/' + id, { signal: controller.signal });
        return r.ok ? await r.json() as Reference : null;
      } catch { return null; }
    })).then((rows) => {
      if (!controller.signal.aborted) setItems(rows.filter((row): row is Reference => row !== null));
    });
    return () => controller.abort();
  }, [ids]);
  if (!items.length) return null;
  return <AgentProductCards output={{ kind: 'product_search_result', data: items }} onUse={onUse} />;
}
