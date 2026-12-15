import { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Ruler,
  ShoppingBag,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  formatFenYuan,
  type GenerativeCardAction,
  type ProductCard as ProductCardType,
} from '../../types/muse2';
import { CardChrome, SafeCardImage } from '../CardChrome';
import {
  PRICE_BASIS_LABELS,
  formatShortTimestamp,
  safeExternalUrl,
  sanitizePlainText,
} from '../utils';

export type ProductCardProps = {
  card: ProductCardType;
  onAction?: (action: GenerativeCardAction, card: ProductCardType) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

export function ProductCard({
  card,
  onAction,
  onPreviewImage,
  onRetry,
  compact = false,
}: ProductCardProps) {
  const [afterBuyExpanded, setAfterBuyExpanded] = useState(false);
  const product = card.data?.product;
  const emit = (action: GenerativeCardAction) => onAction?.(action, card);

  const safeSourceUrl = product ? safeExternalUrl(product.url) : '';
  const gain = product?.wardrobeGain;
  const unlockedCount = gain?.unlockedOutfitCount ?? 0;
  const matchedCount = gain?.matchedGarmentCount ?? 0;
  const combos = gain?.combinations || [];

  return (
    <CardChrome
      cardType="ProductCard"
      kicker={
        product?.shop?.isTmall
          ? 'TMALL CANDIDATE · 候选商品'
          : 'TAOBAO CANDIDATE · 候选商品'
      }
      title={product?.title || card.title}
      subtitle={card.subtitle}
      compact={compact}
      status={
        card.status === 'ready' && !product
          ? 'empty'
          : card.stale
            ? 'stale'
            : card.status
      }
      statusMessage={card.riskNotice || undefined}
      onRetry={onRetry}
      badges={
        product ? (
          <>
            <span className="gen-pill gen-pill--neutral">尚未拥有</span>
            {product.shop?.isTmall && (
              <span className="gen-pill gen-pill--ink">天猫</span>
            )}
            {product.sponsored === true && (
              <span className="gen-pill gen-pill--wishlist">推广商品</span>
            )}
            {gain?.duplicateWarning ? (
              <span className="gen-pill gen-pill--wishlist">衣橱已有相似款</span>
            ) : (
              unlockedCount > 0 && (
                <span className="gen-pill gen-pill--owned gen-tabular">
                  衣橱增益 +{unlockedCount} 套新搭配
                </span>
              )
            )}
          </>
        ) : undefined
      }
      footer={
        product ? (
          <>
            <button
              type="button"
              className={`gen-btn ${afterBuyExpanded ? 'gen-btn--active' : 'gen-btn--primary'}`}
              aria-expanded={afterBuyExpanded}
              onClick={() => {
                const next = !afterBuyExpanded;
                setAfterBuyExpanded(next);
                emit({
                  id: 'after_buying',
                  label: '买它之后',
                  variant: 'primary',
                  targetRef: product.id,
                  payload: {
                    productId: product.id,
                    itemName: product.title,
                    unlockedCount,
                    expanded: next,
                  },
                });
              }}
            >
              <Wand2 size={13} />
              买它之后
            </button>

            <button
              type="button"
              className="gen-btn"
              onClick={() =>
                emit({
                  id: 'check_size',
                  label: '尺码推荐',
                  variant: 'secondary',
                  targetRef: product.id,
                  payload: {
                    productId: product.id,
                    itemName: product.title,
                  },
                })
              }
            >
              <Ruler size={13} />
              尺码推荐
            </button>

            <button
              type="button"
              className="gen-btn gen-btn--soft"
              onClick={() =>
                emit({
                  id: 'try_on',
                  label: '试穿',
                  variant: 'secondary',
                  targetRef: product.id,
                  payload: {
                    productId: product.id,
                    itemName: product.title,
                    imageUrl: product.imageUrls[0],
                  },
                })
              }
            >
              <Sparkles size={13} />
              试穿
            </button>

            <button
              type="button"
              className="gen-btn gen-btn--soft"
              onClick={() =>
                emit({
                  id: 'add_to_fitting_room',
                  label: '加入试衣间',
                  variant: 'secondary',
                  targetRef: product.id,
                  payload: {
                    productId: product.id,
                    itemName: product.title,
                    priceFen: product.priceFen,
                  },
                })
              }
            >
              <ShoppingBag size={13} />
              加入试衣间
            </button>

            {safeSourceUrl && (
              <a
                href={safeSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                className="gen-btn gen-btn--ghost gen-btn--sm"
                onClick={() =>
                  emit({
                    id: 'open_source',
                    label: '查看来源',
                    variant: 'ghost',
                    targetRef: product.id,
                    payload: {
                      productId: product.id,
                      url: safeSourceUrl,
                    },
                  })
                }
              >
                查看来源
                <ArrowUpRight size={12} />
              </a>
            )}
          </>
        ) : undefined
      }
      footnote={
        product && (
          <>
            <span>
              {formatShortTimestamp(product.queriedAt)} 查询 · 价格以原平台结算页为准
            </span>
            <span>商品未加入衣橱</span>
          </>
        )
      }
    >
      {product && (
        <>
          <div className="gen-product-hero">
            <div className="gen-product-thumb">
              <SafeCardImage
                src={product.imageUrls[0]}
                alt={product.title}
                fallbackLabel="商品图暂缺"
                onClick={
                  onPreviewImage
                    ? (url) => onPreviewImage(url, product.title)
                    : undefined
                }
              />
            </div>

            <div className="gen-product-info">
              <div className="gen-price-line">
                <strong className="gen-price-value">
                  {formatFenYuan(product.priceFen)}
                </strong>
                <span className="gen-price-basis">
                  {PRICE_BASIS_LABELS[product.priceBasis] || '参考价'}
                </span>
              </div>

              <div className="gen-card-subtitle" style={{ margin: 0 }}>
                {sanitizePlainText(product.shop?.name, 50) || '店铺信息未返回'}
                {product.shop?.salesText
                  ? ` · ${sanitizePlainText(product.shop.salesText, 24)}`
                  : ''}
              </div>

              {product.skuSummary?.sizesAvailable?.length ? (
                <div className="gen-badge-row">
                  {product.skuSummary.sizesAvailable.slice(0, 5).map((sz) => (
                    <span
                      key={sz}
                      className={`gen-pill ${
                        product.skuSummary?.selectedSize === sz
                          ? 'gen-pill--ink'
                          : 'gen-pill--neutral'
                      }`}
                      style={{ padding: '2px 7px', fontSize: 10 }}
                    >
                      {sz}
                    </span>
                  ))}
                </div>
              ) : null}

              {card.data?.fitPreviewLabel && (
                <span className="gen-card-subtitle" style={{ margin: 0, color: 'var(--gen-wine)' }}>
                  尺码预判：{sanitizePlainText(card.data.fitPreviewLabel, 60)}
                </span>
              )}
            </div>
          </div>

          {gain?.duplicateWarning ? (
            <div className="gen-gain-strip gen-gain-strip--duplicate">
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7 }}>
                <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>
                  {sanitizePlainText(
                    gain.duplicateSummary ||
                      `衣橱中已有 ${gain.duplicateGarmentIds.length || 1} 件相似款，建议先看差异再决定是否入手。`,
                    180,
                  )}
                </span>
              </div>
            </div>
          ) : (
            <div className="gen-gain-strip">
              <div>
                <strong className="gen-tabular">
                  衣橱增益 +{unlockedCount} 套新搭配
                </strong>
                <div style={{ fontSize: 11, opacity: 0.9, marginTop: 2 }}>
                  可与现有 {matchedCount} 件衣橱单品直接组合
                  {gain?.sceneCount ? ` · 覆盖 ${gain.sceneCount} 个日常场景` : ''}
                </div>
              </div>
              {combos.length > 0 && (
                <button
                  type="button"
                  className="gen-btn gen-btn--sm"
                  aria-expanded={afterBuyExpanded}
                  onClick={() => setAfterBuyExpanded((prev) => !prev)}
                >
                  {afterBuyExpanded ? '收起' : '看证据'}
                  {afterBuyExpanded ? (
                    <ChevronUp size={12} />
                  ) : (
                    <ChevronDown size={12} />
                  )}
                </button>
              )}
            </div>
          )}

          {card.data?.highlightNote && (
            <div className="gen-editorial-note">
              <strong>买手点评：</strong>
              {sanitizePlainText(card.data.highlightNote, 240)}
            </div>
          )}

          {afterBuyExpanded && combos.length > 0 && (
            <div className="gen-afterbuy">
              <div className="gen-afterbuy-list" style={{ paddingTop: 11 }}>
                {combos.map((combo) => (
                  <div key={combo.combinationId} className="gen-afterbuy-combo">
                    <div className="gen-afterbuy-combo-head">
                      <strong>{sanitizePlainText(combo.title, 60)}</strong>
                      <span className="gen-pill gen-pill--neutral">
                        {combo.scene}
                      </span>
                    </div>
                    <div className="gen-afterbuy-pieces">
                      {(combo.garmentNames?.length
                        ? combo.garmentNames
                        : combo.garmentIds
                      ).map((g, idx) => (
                        <span
                          key={`${combo.combinationId}-${idx}`}
                          className="gen-pill gen-pill--owned"
                        >
                          {sanitizePlainText(g, 28)}
                        </span>
                      ))}
                    </div>
                    <p
                      className="gen-card-subtitle"
                      style={{ margin: 0, color: 'var(--gen-ink-soft)' }}
                    >
                      {sanitizePlainText(combo.rationale, 160)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </CardChrome>
  );
}

export default ProductCard;
