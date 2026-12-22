import { useEffect, useState } from 'react';
import { ArrowUpRight, ImageOff } from 'lucide-react';
import './product-reference.css';

type Reference = {
  id: string; title: string; price: number | null; currency: string | null;
  shop_name: string | null; images: string[]; url: string;
};
export default function ProductReferencePage({ id }: { id: string }) {
  const [product, setProduct] = useState<Reference | null>(null);
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  const [failed, setFailed] = useState<number[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    if (!/^\d{5,20}$/.test(id)) { setError('商品编号无效'); return; }
    fetch('/api/v1/product-reference/' + encodeURIComponent(id), { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error(r.status === 401 ? '请先登录 MUSE' : '商品记录已失效，请返回 Lumi 重新搜索');
        return r.json() as Promise<Reference>;
      })
      .then(setProduct)
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message || '商品加载失败'); });
    return () => controller.abort();
  }, [id]);
  return <main className="product-reference-page">
    <header><a href="/">muse.</a><span>商品详情</span></header>
    {error ? <p role="alert">{error}</p> : !product ? <p>正在加载商品…</p> :
      <section className="reference-layout">
        <div>
          {product.images[index] && !failed.includes(index) ?
            <img className="reference-hero" src={product.images[index]} alt={product.title}
              onError={() => setFailed((v) => [...v, index])} /> :
            <div className="reference-placeholder"><ImageOff /> 图片暂不可用</div>}
          <div className="reference-thumbs">{product.images.map((src, i) =>
            <button key={src} onClick={() => setIndex(i)} aria-label={'查看图片 ' + (i + 1)} aria-pressed={index === i}>
              <img src={src} alt="" onError={() => setFailed((v) => [...v, i])} />
            </button>)}</div>
        </div>
        <article>
          <small>MUSE · 淘宝商品参考</small>
          <h1>{product.title}</h1>
          <strong>{product.price != null && product.currency === 'CNY' ? '¥' + product.price.toFixed(2) : '价格未返回'}</strong>
          <p>{product.shop_name || '店铺信息未返回'}</p>
          <p>参考价格以商品页和结算页为准。</p>
          <a href={product.url} target="_blank" rel="noopener noreferrer">前往淘宝查看 <ArrowUpRight size={16} /></a>
        </article>
      </section>}
  </main>;
}
