import {
  ArrowDown,
  ArrowUp,
  Lock,
  Radio,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ShortlistPriorityTier,
  VirtualShortlistItem,
} from './useIkawnTryOn.ts';

export interface VirtualShortlistDrawerProps {
  open: boolean;
  items: VirtualShortlistItem[];
  activeSkuId?: string | null;
  onClose: () => void;
  onRemove: (itemId: string) => void;
  onMove: (itemId: string, direction: 'up' | 'down') => void;
  onChangePriorityTier: (itemId: string, tier: ShortlistPriorityTier) => void;
  onTryItem?: (item: VirtualShortlistItem) => void;
}

const PRIORITY_LABELS: Record<ShortlistPriorityTier, string> = {
  high: '高优先',
  medium: '备选对比',
  low: '暂观望',
};

function formatPrice(priceMinor: number | null): string {
  if (priceMinor == null) return '价格待核实';
  if (priceMinor === 0) return '已有 · ¥0';
  const yuan = priceMinor / 100;
  return `¥${priceMinor % 100 === 0 ? yuan.toFixed(0) : yuan.toFixed(2)}`;
}

/**
 * Virtual Shopping Shortlist Drawer (A17 / S16).
 * Supports adding, removing, and prioritizing candidates across try-on sessions.
 * HARD SAFETY INVARIANT: NEVER creates real orders, charges payment, or auto-adds to wardrobe.
 */
export default function VirtualShortlistDrawer(props: VirtualShortlistDrawerProps) {
  if (!props.open) return null;

  return (
    <div
      className="tik-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tik-shortlist-title"
    >
      <aside className="tik-drawer">
        <header className="tik-modal-head">
          <div>
            <span className="tik-eyebrow">VIRTUAL SHORTLIST · A17 / S16</span>
            <h3 id="tik-shortlist-title">
              <ShoppingBag size={16} /> 虚拟试穿购物车 ({props.items.length})
            </h3>
          </div>
          <button
            type="button"
            className="tik-icon-btn"
            aria-label="关闭虚拟试穿购物车"
            onClick={props.onClose}
          >
            <X size={18} />
          </button>
        </header>

        <div className="tik-banner tik-banner--warn" role="note">
          <Lock size={15} />
          <span>
            虚拟购物车仅用于跨款试穿对比与优先级整理，<strong>绝不创建真实订单</strong>、不触发扣款，也不会自动入库你的个人衣橱。
          </span>
        </div>

        {props.items.length === 0 ? (
          <div className="tik-empty-box">
            <ShoppingBag size={26} />
            <p>虚拟试穿购物车还是空的。可在试衣间点选候选衣物或说出“加入虚拟购物车”收集待比较单品。</p>
          </div>
        ) : (
          <ol className="tik-shortlist-list">
            {props.items.map((item, idx) => {
              const isActive = props.activeSkuId === item.skuId;
              return (
                <li
                  key={item.skuId}
                  className={`tik-shortlist-item ${isActive ? 'tik-shortlist-item--active' : ''}`}
                >
                  <div className="tik-shortlist-top">
                    <span className="tik-rank-badge">#{item.priorityRank}</span>
                    <div className="tik-shortlist-title-wrap">
                      <strong>{item.name}</strong>
                      <small>
                        {item.skuId} · {item.lookVersionId} · {formatPrice(item.priceMinor)}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="tik-icon-btn"
                      aria-label={`从虚拟购物车移出 ${item.name}`}
                      onClick={() => props.onRemove(item.itemId)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <div className="tik-shortlist-controls">
                    <div className="tik-priority-group" role="group" aria-label="优先级标签">
                      {(['high', 'medium', 'low'] as const).map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          aria-pressed={item.priorityTier === tier}
                          className={`tik-tier-btn ${
                            item.priorityTier === tier ? 'tik-tier-btn--selected' : ''
                          }`}
                          onClick={() => props.onChangePriorityTier(item.itemId, tier)}
                        >
                          {PRIORITY_LABELS[tier]}
                        </button>
                      ))}
                    </div>

                    <div className="tik-reorder-group">
                      <button
                        type="button"
                        className="tik-icon-btn tik-icon-btn--sm"
                        disabled={idx === 0}
                        aria-label={`上移 ${item.name}`}
                        onClick={() => props.onMove(item.itemId, 'up')}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        className="tik-icon-btn tik-icon-btn--sm"
                        disabled={idx === props.items.length - 1}
                        aria-label={`下移 ${item.name}`}
                        onClick={() => props.onMove(item.itemId, 'down')}
                      >
                        <ArrowDown size={14} />
                      </button>
                      {props.onTryItem && (
                        <button
                          type="button"
                          className="tik-btn tik-btn--primary tik-btn--xs"
                          onClick={() => props.onTryItem?.(item)}
                        >
                          <Radio size={12} />
                          <span>试穿</span>
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}

        <footer className="tik-drawer-footer">
          <div className="tik-no-order-badge" aria-disabled="true">
            <Lock size={13} />
            <span>下单功能已禁用 · 如需购买请手动跳转合规原平台</span>
          </div>
        </footer>
      </aside>
    </div>
  );
}
