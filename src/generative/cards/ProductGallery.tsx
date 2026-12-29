import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, ChevronLeft, ChevronRight, X, ZoomIn } from 'lucide-react';
import type { MuseProduct } from '../../types/muse2';
import { productPageUrl } from '../productReply';
import { safeCardImageUrl } from '../utils';
import { SafeCardImage } from '../CardChrome';
import './productGallery.css';

export function ProductLink({ product }: { product: MuseProduct }) {
  const href = productPageUrl(product);
  if (!href) return null;
  return (
    <a className="gen-shop-link" href={href} target="_blank" rel="noopener noreferrer"
      referrerPolicy="no-referrer" aria-label={'去淘宝查看' + product.title}>
      去淘宝 <ArrowUpRight size={14} aria-hidden />
    </a>
  );
}

export function ProductPhoto({ product, title, onPreviewImage }: {
  product: MuseProduct; title: string; onPreviewImage?: (url: string, alt: string) => void;
}) {
  const [selected, setSelected] = useState('');
  return (
    <div className="gen-clean-product-photo">
      <SafeCardImage src={product.imageUrls[0]} fallbackUrls={product.imageUrls.slice(1)}
        alt={title} fallbackLabel="单品图" onClick={(src) => {
          if (onPreviewImage && product.imageUrls.length === 1) onPreviewImage(src, title);
          else setSelected(src);
        }} />
      <ZoomIn className="gen-shop-zoom" size={14} aria-hidden />
      {selected && <ProductGallery product={product} title={title} start={selected}
        onClose={() => setSelected('')} />}
    </div>
  );
}

export function ProductGallery({ product, title, start, onClose }: {
  product: MuseProduct; title: string; start: string; onClose: () => void;
}) {
  const photos = [...new Set(product.imageUrls.map((src) => safeCardImageUrl(src)).filter(Boolean))];
  const [active, setActive] = useState(start);
  const [broken, setBroken] = useState<string[]>([]);
  const visible = photos.filter((src) => !broken.includes(src));
  const index = Math.max(0, visible.indexOf(active));
  const close = useRef<HTMLButtonElement>(null);
  const touch = useRef<number | null>(null);
  const move = (delta: number) => {
    if (visible.length > 1) setActive(visible[(index + delta + visible.length) % visible.length]);
  };
  useEffect(() => {
    const previous = document.activeElement;
    close.current?.focus({ preventScroll: true });
    return () => { if (previous instanceof HTMLElement) previous.focus({ preventScroll: true }); };
  }, []);
  const modal = (
    <div className="m2-overlay-layer gen-shop-overlay" role="dialog" aria-modal="true" aria-label="商品大图"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
        if (e.key === 'ArrowLeft') move(-1);
        if (e.key === 'ArrowRight') move(1);
        if (e.key === 'Tab') {
          const nodes = e.currentTarget.querySelectorAll<HTMLElement>('button, a[href]');
          const first = nodes[0], last = nodes[nodes.length - 1];
          if (e.shiftKey && e.target === first) { e.preventDefault(); last.focus(); }
          if (!e.shiftKey && e.target === last) { e.preventDefault(); first.focus(); }
        }
      }}>
      <div className="gen-shop-viewer">
        <div className="gen-shop-line">
          <strong>商品图片</strong>
          <span aria-live="polite">{visible.length ? (index + 1) + ' / ' + visible.length : ''}</span>
          <button ref={close} type="button" aria-label="关闭大图" onClick={onClose}><X size={19} /></button>
        </div>
        <div className="gen-shop-stage"
          onTouchStart={(e) => { touch.current = e.touches.length === 1 ? e.touches[0].clientX : null; }}
          onTouchEnd={(e) => {
            const dx = touch.current == null ? 0 : e.changedTouches[0].clientX - touch.current;
            if (Math.abs(dx) > 42) move(dx < 0 ? 1 : -1);
            touch.current = null;
          }}>
          {visible.length ? <img key={visible[index]} src={visible[index]} referrerPolicy="no-referrer"
            alt={title} onError={() => setBroken((prev) => [...prev, visible[index]])} /> : '暂无可用图片'}
          {visible.length > 1 && <>
            <button type="button" aria-label="上一张商品图" onClick={() => move(-1)}><ChevronLeft size={21} /></button>
            <button type="button" aria-label="下一张商品图" onClick={() => move(1)}><ChevronRight size={21} /></button>
          </>}
        </div>
        {visible.length > 1 && <div className="gen-shop-thumbs">
          {visible.map((src, i) => (
            <button type="button" key={src} aria-label={'查看第' + (i + 1) + '张商品图'}
              aria-pressed={index === i} onClick={() => setActive(src)}>
              <img src={src} referrerPolicy="no-referrer" alt=""
                onError={() => setBroken((prev) => [...prev, src])} />
            </button>
          ))}
        </div>}
        <div className="gen-shop-line"><strong>{title}</strong><ProductLink product={product} /></div>
      </div>
    </div>
  );
  const phone = document.querySelector('.phone');
  return phone ? createPortal(modal, phone) : modal;
}
