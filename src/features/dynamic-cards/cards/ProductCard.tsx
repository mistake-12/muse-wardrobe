import { Megaphone, Shirt, ShoppingBag } from 'lucide-react';
import { formatMinorPrice, sanitizePlainText } from '../actionRegistry.ts';
import type {
  CardActionDescriptor,
  CardDensity,
  CardLifecycleStatus,
  DispatchedCardActionEvent,
  EntrySurface,
  ProductCardEntity,
  ProductPriceBasis,
  WorkspaceAnchorContext,
} from '../types.ts';
import { CardShell, SafeGarmentMedia } from './CardShell.tsx';

const PRICE_BASIS_LABELS: Record<ProductPriceBasis, string> = {
  page: '页面参考价',
  sku_verified: 'SKU 详情核验价',
  promotion_unverified: '未明优惠口径（仅供参考）',
  range_cross_budget: '跨预算区间价（不计入严格匹配）',
  unknown: '价格口径未返回',
};

export interface ProductCardProps {
  cardId: string;
  rev: number;
  status: CardLifecycleStatus;
  entity: ProductCardEntity;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  actions?: CardActionDescriptor[];
  onAction?: (event: DispatchedCardActionEvent) => void;
}

export function ProductCard({
  cardId,
  rev,
  status,
  entity,
  surface,
  density,
  workspaceContext,
  actions,
  onAction,
}: ProductCardProps) {
  const formattedMinor = formatMinorPrice(
    entity.priceMinor,
    entity.currency,
    '价格未返回',
  );
  const showRawPriceNote =
    entity.priceShow &&
    entity.priceShow.trim() &&
    `¥${entity.priceShow.trim()}` !== formattedMinor;

  const platformName = entity.platform === 'tmall' ? '天猫' : '淘宝';

  return (
    <CardShell
      cardId={cardId}
      cardType="ProductCard"
      rev={rev}
      status={status}
      meta={entity}
      surface={surface}
      density={density}
      workspaceContext={workspaceContext}
      actions={actions}
      onAction={onAction}
      headerBadge={
        <>
          <span className="dc-badge dc-badge--candidate">
            <ShoppingBag size={11} aria-hidden="true" />
            <span>待购候选 · 未入库</span>
          </span>
          {(entity.isSponsored || Boolean(entity.p4pLabel)) && (
            <span
              className="dc-badge dc-badge--sponsored"
              aria-label="商业推广商品标记"
            >
              <Megaphone size={11} aria-hidden="true" />
              <span>
                推广 · {sanitizePlainText(entity.p4pLabel || 'P4P 商业推广', 28)}
              </span>
            </span>
          )}
        </>
      }
    >
      <div className="dc-product-layout">
        <SafeGarmentMedia
          src={entity.imageUrl}
          alt={entity.productTitle}
          fallbackText="商品图暂不可用"
          aspectRatio="3 / 4"
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>
            {sanitizePlainText(entity.productTitle, 140)}
          </div>

          <div className="dc-product-price-row">
            <span className="dc-product-price-main">{formattedMinor}</span>
            {showRawPriceNote && (
              <span style={{ fontSize: 12, color: 'var(--dc-muted)' }}>
                (展示区间/原文: ¥{sanitizePlainText(entity.priceShow, 32)})
              </span>
            )}
            <span className="dc-badge dc-badge--neutral">
              {PRICE_BASIS_LABELS[entity.priceBasis]}
            </span>
          </div>

          {entity.inBudgetRange === false && (
            <div
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: 'var(--dc-warn-ink)',
              }}
            >
              区间跨预算上限或价格超出约束，未列入严格预算匹配
            </div>
          )}

          <div style={{ fontSize: 11, color: 'var(--dc-muted)' }}>
            <span>
              {platformName} ·{' '}
              {sanitizePlainText(entity.shopName || '店铺信息未返回', 48)}
            </span>
            {entity.skuName && (
              <span> · 已选规格：{sanitizePlainText(entity.skuName, 40)}</span>
            )}
            {entity.realSalesText && (
              <span>
                {' '}
                · 销量原文：{sanitizePlainText(entity.realSalesText, 32)}
              </span>
            )}
          </div>

          <div style={{ fontSize: 10, color: 'var(--dc-muted)' }}>
            商品 ID: {entity.itemId}
            {entity.skuId ? ` · SKU: ${entity.skuId}` : ''} · 通道:{' '}
            {entity.provider}/{entity.adapterVersion}
          </div>
        </div>
      </div>

      <div className="dc-pairing-box" aria-label="可搭配的自有衣橱单品">
        <div className="dc-pairing-title">
          <Shirt size={13} aria-hidden="true" />
          <span>可搭我的哪些衣服（已有衣橱核验）</span>
        </div>
        {entity.matchedOwnedGarments.length > 0 ? (
          <ul className="dc-pairing-list">
            {entity.matchedOwnedGarments.map((garment) => (
              <li key={garment.garmentId}>
                <strong>{sanitizePlainText(garment.name, 48)}</strong>（
                {sanitizePlainText(garment.categoryLabel, 16)} · ID:{' '}
                {garment.garmentId}）—{' '}
                {sanitizePlainText(garment.pairingNote, 120)}
              </li>
            ))}
          </ul>
        ) : (
          <p style={{ margin: 0, fontSize: 12, color: 'var(--dc-muted)' }}>
            暂未关联已确认的自有衣物，可先锁定衣橱单品再评估搭配度。
          </p>
        )}
      </div>
    </CardShell>
  );
}
