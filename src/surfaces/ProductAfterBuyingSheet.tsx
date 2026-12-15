import {
  AlertTriangle,
  ExternalLink,
  Layers,
  Ruler,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import {
  formatFenYuan,
  type MuseProduct,
} from '../types/muse2.ts';
import { safeExternalUrl } from '../generative/index.ts';
import { GarmentThumb } from './GarmentThumb.tsx';
import { MuseSheet } from './MuseSheet.tsx';

const PRICE_BASIS_ZH: Record<MuseProduct['priceBasis'], string> = {
  page: '页面参考价',
  list: '划线参考价',
  promotion: '活动参考价',
  sku: 'SKU 实时价',
  unknown: '价格口径待确认',
};

export interface ProductAfterBuyingSheetProps {
  open: boolean;
  product: MuseProduct | null;
  onClose: () => void;
  onTryOn: (product: MuseProduct) => void;
  onCheckSize: (product: MuseProduct) => void;
  onAddToVirtualCart: (product: MuseProduct) => void;
  onAskLumi: (prompt: string) => void;
}

export function ProductAfterBuyingSheet({
  open,
  product,
  onClose,
  onTryOn,
  onCheckSize,
  onAddToVirtualCart,
  onAskLumi,
}: ProductAfterBuyingSheetProps) {
  return (
    <MuseSheet
      open={open && Boolean(product)}
      title="买它之后 · 衣橱增益核验"
      subtitle="淘宝候选商品（尚未购买）· 基于你当前衣橱可穿单品计算"
      onClose={onClose}
    >
      {product && (
        <div>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 14 }}>
            <div style={{ width: 92, height: 108, flexShrink: 0 }}>
              <GarmentThumb src={product.imageUrls[0]} alt={product.title} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 5 }}>
                <span className="m2-badge wine">淘宝候选 · 未拥有</span>
                {product.shop.isTmall && <span className="m2-badge">天猫旗舰</span>}
              </div>
              <strong style={{ fontSize: 14, lineHeight: 1.45, display: 'block' }}>
                {product.title}
              </strong>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginTop: 6 }}>
                <strong className="m2-tabular" style={{ fontSize: 20, color: 'var(--m2-wine)' }}>
                  {formatFenYuan(product.priceFen)}
                </strong>
                <small style={{ fontSize: 11, color: 'var(--m2-muted)' }}>
                  {PRICE_BASIS_ZH[product.priceBasis]}
                </small>
              </div>
              <small style={{ display: 'block', fontSize: 10, color: 'var(--m2-muted)', marginTop: 3 }}>
                {product.shop.name || '淘宝商家'}
                {product.shop.salesText ? ` · ${product.shop.salesText}` : ''}
              </small>
            </div>
          </div>

          {product.wardrobeGain.duplicateWarning && product.wardrobeGain.duplicateSummary && (
            <div className="m2-alert-bar">
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                <strong>衣橱重复提醒：</strong>
                {product.wardrobeGain.duplicateSummary}
              </span>
            </div>
          )}

          {/* Wardrobe Gain Summary Card */}
          <section className="m2-card featured" aria-label="衣橱增益证据">
            <div className="m2-card-head" style={{ marginBottom: 6 }}>
              <div>
                <span className="m2-eyebrow">WARDROBE GAIN · 可验证衣橱增益</span>
                <h3 style={{ fontSize: 16 }}>
                  可与现有 {product.wardrobeGain.matchedGarmentCount} 件单品组合 → 解锁{' '}
                  <span style={{ color: 'var(--m2-wine)' }}>
                    +{product.wardrobeGain.unlockedOutfitCount} 套
                  </span>{' '}
                  可行新穿搭
                </h3>
              </div>
              <span className="m2-badge sage">
                <Layers size={11} />
                {product.wardrobeGain.sceneCount || 3} 场景
              </span>
            </div>
            <p className="m2-subtitle" style={{ marginTop: 0 }}>
              以下是买下这件单品后，立刻可与你现有衣橱落地的具体组合证据：
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr)',
                gap: 10,
                marginTop: 10,
              }}
            >
              {product.wardrobeGain.combinations.map((combo) => (
                <article
                  className="m2-card paper"
                  key={combo.combinationId}
                  style={{ padding: 12, marginBottom: 0, overflow: 'hidden' }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <strong style={{ fontSize: 12 }}>{combo.title}</strong>
                    <span className="m2-badge">{combo.scene}</span>
                  </div>
                  <div className="m2-mixed-strip" style={{ marginTop: 7 }}>
                    <div className="m2-mixed-item">
                      <GarmentThumb src={product.imageUrls[0]} alt={product.title} />
                      <span>候选</span>
                    </div>
                    {(combo.garmentNames || []).map((gName, idx) => (
                      <div className="m2-mixed-item owned" key={`${combo.combinationId}-${gName}`}>
                        <GarmentThumb src={combo.garmentImages?.[idx]} alt={gName} />
                        <strong>{gName.slice(0, 6)}</strong>
                      </div>
                    ))}
                  </div>
                  <p className="m2-subtitle" style={{ marginTop: 4 }}>{combo.rationale}</p>
                </article>
              ))}
            </div>
          </section>

          <div className="m2-btn-row stretch">
            <button
              type="button"
              className="m2-btn wine"
              onClick={() => onTryOn(product)}
            >
              <Sparkles size={14} />
              直接试穿
            </button>
            <button
              type="button"
              className="m2-btn secondary"
              onClick={() => onCheckSize(product)}
            >
              <Ruler size={14} />
              查尺码 M/L/XL
            </button>
          </div>
          <div className="m2-btn-row stretch" style={{ marginTop: 8 }}>
            <button
              type="button"
              className="m2-btn soft"
              onClick={() => onAddToVirtualCart(product)}
            >
              <ShoppingBag size={13} />
              加入虚拟购物车
            </button>
            <button
              type="button"
              className="m2-btn ghost"
              onClick={() => {
                onClose();
                onAskLumi(
                  `我在考虑「${product.title}」（${formatFenYuan(product.priceFen)}，尚未购买），请结合我的衣橱增益和风格 DNA 告诉我值不值得买？`,
                );
              }}
            >
              问 Lumi 值不值得买
            </button>
          </div>

          {(() => {
            const safeProductHref = safeExternalUrl(product.url);
            return safeProductHref ? (
              <a
                href={safeProductHref}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                className="m2-btn full ghost"
                style={{ marginTop: 10, textDecoration: 'none' }}
              >
                前往淘宝查看原商品页（不自动入库）
                <ExternalLink size={13} />
              </a>
            ) : (
              <p className="m2-subtitle" style={{ textAlign: 'center', marginTop: 10 }}>
                商品链接待核验（仅展示站内衣橱增益参考）
              </p>
            );
          })()}
        </div>
      )}
    </MuseSheet>
  );
}
