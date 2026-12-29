import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  ChevronDown,
  ChevronUp,
  Layers,
  Sparkles,
  ZoomIn,
} from 'lucide-react';
import type {
  GenerativeCardAction,
  ProductCard as ProductCardType,
} from '../../types/muse2';
import { SafeCardImage } from '../CardChrome';
import { ProductGallery, ProductLink, ProductPhoto } from './ProductGallery';
import type { ProductHeading, ReplyProduct } from '../productReply';
import { formatCents, sanitizePlainText } from '../utils';

export type ProductCardProps = {
  card: ReplyProduct;
  heading?: ProductHeading;
  onAction?: (action: GenerativeCardAction, card: ProductCardType) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

export type ProductShelfCardProps = {
  cards: ReplyProduct[];
  secondary?: boolean;
  onAction?: (action: GenerativeCardAction, card: ProductCardType) => void;
  onPreviewImage?: (url: string, alt: string) => void;
};

const JUNK_PRODUCT_RE =
  /护士|医院|工作服|制服|情趣|内衣|文胸|打底裤袜|丝袜|儿童|童装|男童|女童|宠物|手机壳|发卡|发圈|贴纸|挂件|鞋垫|袜子/;

export function isClothingProductTitle(title: string | undefined): boolean {
  if (!title) return false;
  return !JUNK_PRODUCT_RE.test(title);
}

export function cleanGarmentDisplayTitle(raw: string | undefined, maxLen = 22): string {
  const text = sanitizePlainText(raw, 80)
    .replace(/【[^】]*】|\[[^\]]*\]/g, ' ')
    .replace(
      /(202[4-7]年?|春秋季?|秋冬季?|夏秋季?|新款|爆款|网红|同款|官方旗舰店|旗舰店|正品|特价|包邮|现货|女装|韩版|设计感小众|小众设计感|高级感|百搭|显瘦|减龄|气质|宽松版型)/g,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
  const clean = text || sanitizePlainText(raw, maxLen) || '精选搭配单品';
  return clean.length > maxLen ? `${clean.slice(0, maxLen)}…` : clean;
}

function ProductPrice({ card }: { card: ReplyProduct }) {
  const { priceFen, priceBasis } = card.data.product;
  const page = card.pagePriceFen;
  const showBoth = page != null && priceFen != null && page !== priceFen;
  const label = { promotion: '活动价', page: '详情价', list: '划线价', sku: '规格价', unknown: '参考价' };
  return (
    <span className="gen-product-price">
      {showBoth && <span>详情价 <b>{formatCents(page)}</b></span>}
      <span>{priceFen != null && (label[priceBasis] || '参考价')} <b>{formatCents(priceFen)}</b></span>
    </span>
  );
}

/** Consolidated gallery for unnumbered shopping results. */
export function ProductShelfCard({
  cards,
  secondary,
  onAction,
  onPreviewImage,
}: ProductShelfCardProps) {
  const validCards = cards.filter((c) => Boolean(c.data?.product));
  const [activeIdx, setActiveIdx] = useState(0);
  const [photo, setPhoto] = useState('');

  if (validCards.length === 0) return null;

  const safeIdx = Math.min(activeIdx, validCards.length - 1);
  const activeCard = validCards[safeIdx];
  const activeProduct = activeCard.data.product;
  const activeTitle = cleanGarmentDisplayTitle(activeProduct.title, 26);
  const activeGain = activeProduct.wardrobeGain;
  const activeUnlocked = activeGain?.unlockedOutfitCount ?? 0;

  return (
    <article
      className="gen-shelf-card"
      data-card-type="ProductShelfCard"
      aria-label={`${secondary ? '其他搜索结果' : '推荐搭配单品'}（共 ${validCards.length} 件）`}
    >
      <div className="gen-shelf-head">
        <span className="gen-shelf-kicker">{secondary ? '淘宝搜索' : '淘宝候选单品'}</span>
        <span className="gen-shelf-count">共 {validCards.length} 件</span>
      </div>

      <div className="gen-shelf-track" role="listbox" aria-label="横向滑动查看商品">
        {validCards.map((c, idx) => {
          const prod = c.data.product;
          const isSelected = idx === safeIdx;
          const title = cleanGarmentDisplayTitle(prod.title, 18);
          const unlocked = prod.wardrobeGain?.unlockedOutfitCount ?? 0;
          const matched = prod.wardrobeGain?.matchedGarmentCount ?? 0;
          const cue =
            unlocked > 0
              ? `可解锁 +${unlocked} 套`
              : matched > 0
                ? `可搭衣橱 ${matched} 件`
                : '适配当前风格';

          return (
            <button
              key={c.id || prod.id || idx}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={`gen-shelf-item${isSelected ? ' is-selected' : ''}`}
              onClick={(event) => {
                const image = event.currentTarget.querySelector('img')?.currentSrc;
                setActiveIdx(idx);
                if (image && (isSelected || (event.target as Element).closest('.gen-shelf-photo'))) {
                  if (onPreviewImage && prod.imageUrls.length === 1) onPreviewImage(image, title);
                  else setPhoto(image);
                }
              }}
            >
              <div className="gen-shelf-photo">
                <SafeCardImage
                  src={prod.imageUrls[0]}
                  fallbackUrls={prod.imageUrls.slice(1)}
                  alt={title}
                  fallbackLabel="单品图"
                />
                <ZoomIn className="gen-shop-zoom" size={14} aria-hidden />
              </div>
              <div className="gen-shelf-meta">
                <strong className="gen-shelf-title">{title}</strong>
                <ProductPrice card={c} />
                <span className="gen-shelf-cue">{cue}</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="gen-shelf-footer">
        <div className="gen-shelf-active-label">
          <span>{activeTitle}</span>
          <ProductLink product={activeProduct} />
        </div>
        <div className="gen-shelf-actions">
          <button
            type="button"
            className="m2-btn sm primary"
            style={{ flex: 1, height: 36, borderRadius: 10 }}
            onClick={() =>
              onAction?.(
                {
                  id: 'try_on',
                  label: '试穿这件',
                  variant: 'primary',
                  targetRef: activeProduct.id,
                  payload: {
                    productId: activeProduct.id,
                    itemName: activeTitle,
                    imageUrl: activeProduct.imageUrls[0],
                  },
                },
                activeCard,
              )
            }
          >
            <Sparkles size={13} />
            试穿这件
          </button>
          <button
            type="button"
            className="m2-btn sm soft"
            style={{ flex: 1, height: 36, borderRadius: 10 }}
            onClick={() =>
              onAction?.(
                {
                  id: 'after_buying',
                  label: '看衣橱搭配',
                  variant: 'secondary',
                  targetRef: activeProduct.id,
                  payload: {
                    productId: activeProduct.id,
                    itemName: activeTitle,
                    unlockedCount: activeUnlocked,
                  },
                },
                activeCard,
              )
            }
          >
            <Layers size={13} />
            看衣橱搭配
          </button>
        </div>
      </div>
      {photo && <ProductGallery product={activeProduct} title={activeTitle}
        start={photo} onClose={() => setPhoto('')} />}
    </article>
  );
}

/** A single result, optionally placed at its matching reference in Lumi's reply. */
export function ProductCard({
  card,
  heading,
  onAction,
  onPreviewImage,
}: ProductCardProps) {
  const [combosExpanded, setCombosExpanded] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(false);
  const product = card.data?.product;
  if (!product) return null;

  const emit = (action: GenerativeCardAction) => onAction?.(action, card);
  const cleanTitle = sanitizePlainText(heading?.title, 52) ||
    cleanGarmentDisplayTitle(product.title || card.title, 26);
  const gain = product.wardrobeGain;
  const unlockedCount = gain?.unlockedOutfitCount ?? 0;
  const matchedCount = gain?.matchedGarmentCount ?? 0;
  const combos = gain?.combinations || [];

  const matchLine = gain?.duplicateWarning
    ? '衣橱中已有相近款，可先对比版型'
    : unlockedCount > 0
      ? `可搭出 ${unlockedCount} 套新组合`
      : matchedCount > 0
        ? `可与你衣橱中 ${matchedCount} 件单品直接搭配`
        : '适配当前衣橱风格与配色';

  return (
    <article
      className="gen-clean-product-card"
      data-card-type="ProductCard"
      data-product-id={product.id}
      aria-label={cleanTitle}
    >
      <div className="gen-clean-product-row">
        <ProductPhoto product={product} title={cleanTitle} onPreviewImage={onPreviewImage} />
        <div className="gen-clean-product-info">
          <div className="gen-shop-line">
            <span className="gen-shelf-kicker">{heading ? '商品 ' + heading.number : '淘宝候选单品'}</span>
            <ProductLink product={product} />
          </div>
          <strong className="gen-clean-product-title">{cleanTitle}</strong>
          <ProductPrice card={card} />
          <span className="gen-clean-product-cue">{matchLine}</span>
          {card.data?.highlightNote && (
            <p className="gen-clean-product-note">
              {sanitizePlainText(card.data.highlightNote, 90)}
            </p>
          )}
          {heading?.notes ? (
            <button
              type="button"
              className="gen-inline-expand-btn"
              aria-expanded={notesExpanded}
              onClick={() => setNotesExpanded(!notesExpanded)}
            >
              {notesExpanded ? '收起说明' : '查看选购说明'}
              {notesExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          ) : combos.length > 0 && (
            <button
              type="button"
              className="gen-inline-expand-btn"
              aria-expanded={combosExpanded}
              onClick={() => setCombosExpanded((v) => !v)}
            >
              {combosExpanded ? '收起搭配思路' : `查看 ${combos.length} 套搭配思路`}
              {combosExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          )}
        </div>
      </div>

      {notesExpanded && heading?.notes && (
        <div className="ai-envelope-text gen-product-notes">
          <ReactMarkdown>{heading.notes}</ReactMarkdown>
        </div>
      )}
      {combosExpanded && combos.length > 0 && (
        <div className="gen-clean-combos">
          {combos.slice(0, 3).map((combo) => (
            <div key={combo.combinationId} className="gen-clean-combo-row">
              <strong>{sanitizePlainText(combo.title, 36)}</strong>
              <div className="gen-badge-row">
                {(combo.garmentNames?.length ? combo.garmentNames : combo.garmentIds)
                  .slice(0, 4)
                  .map((g, idx) => (
                    <span key={`${combo.combinationId}-${idx}`} className="gen-pill gen-pill--owned">
                      {sanitizePlainText(g, 20)}
                    </span>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="gen-shelf-actions" style={{ paddingTop: 2 }}>
        <button
          type="button"
          className="m2-btn sm primary"
          style={{ flex: 1, height: 36, borderRadius: 10 }}
          onClick={() =>
            emit({
              id: 'try_on',
              label: '试穿这件',
              variant: 'primary',
              targetRef: product.id,
              payload: {
                productId: product.id,
                itemName: cleanTitle,
                imageUrl: product.imageUrls[0],
              },
            })
          }
        >
          <Sparkles size={13} />
          试穿这件
        </button>
        <button
          type="button"
          className="m2-btn sm soft"
          style={{ flex: 1, height: 36, borderRadius: 10 }}
          onClick={() =>
            emit({
              id: 'after_buying',
              label: '看衣橱搭配',
              variant: 'secondary',
              targetRef: product.id,
              payload: {
                productId: product.id,
                itemName: cleanTitle,
                unlockedCount,
              },
            })
          }
        >
          <Layers size={13} />
          看衣橱搭配
        </button>
      </div>
    </article>
  );
}

export default ProductCard;
