import { useState } from 'react';
import {
  Check,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  OUTFIT_TIER_LABELS,
  type GenerativeCardAction,
  type MuseOutfit,
  type OutfitCard as OutfitCardType,
  type OutfitTier,
} from '../../types/muse2';
import { SLOT_LABELS, sanitizePlainText } from '../utils';

export type OutfitCardProps = {
  card: OutfitCardType;
  onAction?: (action: GenerativeCardAction, card: OutfitCardType) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

const TIER_ORDER: OutfitTier[] = ['safe', 'breakthrough', 'advanced'];

const FLATLAY_POSITIONS: Record<string, React.CSSProperties> = {
  coat: {
    width: '52%',
    left: '-1%',
    top: '2%',
    zIndex: 3,
    transform: 'rotate(-6deg)',
  },
  top: {
    width: '41%',
    right: '4%',
    top: '2%',
    zIndex: 2,
    transform: 'rotate(5deg)',
  },
  bottom: {
    width: '46%',
    right: '1%',
    top: '38%',
    zIndex: 1,
    transform: 'rotate(2deg)',
  },
  shoes: {
    width: '41%',
    left: '2%',
    bottom: '1%',
    zIndex: 4,
    transform: 'rotate(-3deg)',
  },
  bag: {
    width: '30%',
    left: '24%',
    top: '44%',
    zIndex: 5,
    transform: 'rotate(-7deg)',
  },
};

export function OutfitCard({
  card,
  onAction,
  onPreviewImage,
}: OutfitCardProps) {
  const outfits = Array.isArray(card.data?.outfits) ? card.data.outfits : [];
  const sortedOutfits = [...outfits].sort(
    (a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier),
  );
  const initialIdx = Math.max(
    0,
    sortedOutfits.findIndex((o) => o.tier === card.data?.activeTier),
  );

  const [selectedIdx, setSelectedIdx] = useState<number>(initialIdx);
  const [focusedSlot, setFocusedSlot] = useState<string | null>(null);

  const activeOutfit: MuseOutfit | undefined =
    sortedOutfits[selectedIdx] || sortedOutfits[0];

  if (!activeOutfit) return null;

  const isMulti = sortedOutfits.length > 1;
  const emit = (action: GenerativeCardAction) => onAction?.(action, card);
  const canAdoptDraft = (activeOutfit.candidateCount ?? 0) === 0;
  const items = activeOutfit.items || [];
  const focusedItem = items.find((i) => i.slot === focusedSlot);
  const tierLabel = OUTFIT_TIER_LABELS[activeOutfit.tier]?.title || '推荐搭配';

  const tabLabelFor = (o: MuseOutfit, idx: number) => {
    const shortTier: Record<OutfitTier, string> = {
      safe: '稳妥方案',
      breakthrough: '风格突破',
      advanced: '进阶混搭',
    };
    const sameTierCount = sortedOutfits.filter((x) => x.tier === o.tier).length;
    if (sameTierCount === 1) return shortTier[o.tier] || `方案 ${idx + 1}`;
    return `方案 ${idx + 1}`;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Segmented Pill Switcher ABOVE the flatlay card (matching Today scene switcher) */}
      {isMulti && (
        <div
          role="tablist"
          aria-label="切换推荐搭配方案"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            padding: 4,
            borderRadius: 999,
            background: '#f2f1ef',
            overflowX: 'auto',
            scrollbarWidth: 'none',
          }}
        >
          {sortedOutfits.map((o, idx) => {
            const active = idx === selectedIdx;
            return (
              <button
                key={o.id || idx}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedIdx(idx);
                  setFocusedSlot(null);
                }}
                style={{
                  flex: sortedOutfits.length <= 3 ? 1 : 'none',
                  whiteSpace: 'nowrap',
                  padding: '7px 14px',
                  borderRadius: 999,
                  border: 0,
                  background: active ? '#ffffff' : 'transparent',
                  color: active ? '#1f1e20' : '#7a767a',
                  fontSize: 12.5,
                  fontWeight: active ? 600 : 500,
                  boxShadow: active ? '0 2px 8px rgba(15, 23, 42, 0.08)' : 'none',
                  cursor: 'pointer',
                  transition: 'all 0.18s ease',
                }}
              >
                {tabLabelFor(o, idx)}
              </button>
            );
          })}
        </div>
      )}

      <article
        aria-label={activeOutfit.title || card.title}
        style={{
          background: '#f8f7f5',
          border: '1px solid #eeebe8',
          borderRadius: 20,
          overflow: 'hidden',
          isolation: 'isolate',
        }}
      >
        {/* Top Bar: Label + Swap Control */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            padding: '12px 15px 4px',
          }}
        >
          <span style={{ fontSize: 12, color: '#76757a', fontWeight: 500 }}>
            {tierLabel} · 搭配建议
          </span>

        <button
          type="button"
          aria-label="换一件单品"
          title="换一件"
          onClick={() =>
            emit({
              id: 'swap_item',
              label: '换一件',
              variant: 'secondary',
              targetRef: activeOutfit.id,
              payload: {
                outfitId: activeOutfit.id,
                outfitTitle: activeOutfit.title,
                lockedSlots: activeOutfit.lockedSlots,
              },
            })
          }
          style={{
            width: 30,
            height: 30,
            borderRadius: '50%',
            border: 0,
            background: 'transparent',
            color: '#6b7280',
            display: 'grid',
            placeItems: 'center',
            cursor: 'pointer',
          }}
        >
          <SlidersHorizontal size={15} />
        </button>
      </div>

      {/* Flatlay Collage Stage (matching MUSE Today Canvas) */}
      <div
        style={{
          position: 'relative',
          height: 248,
          margin: '4px 10px 0',
          isolation: 'isolate',
        }}
      >
        {items.map((item, idx) => {
          const pos = FLATLAY_POSITIONS[item.slot] || {
            width: '40%',
            left: `${10 + idx * 14}%`,
            top: `${12 + idx * 10}%`,
            zIndex: idx + 1,
          };
          const isCandidate = item.source !== 'owned';
          const isFocused = focusedSlot === item.slot;
          const cleanName = sanitizePlainText(item.name, 28) || SLOT_LABELS[item.slot] || '单品';

          return (
            <button
              key={`${item.slot}-${item.refId || idx}`}
              type="button"
              aria-label={`${SLOT_LABELS[item.slot] || item.slot}：${cleanName}`}
              onClick={() => {
                setFocusedSlot((prev) => (prev === item.slot ? null : item.slot));
                if (item.imageUrl && isFocused) {
                  onPreviewImage?.(item.imageUrl, cleanName);
                }
              }}
              style={{
                position: 'absolute',
                padding: 0,
                border: 0,
                background: 'transparent',
                aspectRatio: '1',
                cursor: 'pointer',
                transition: 'transform 0.2s ease',
                ...pos,
              }}
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={cleanName}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    display: 'block',
                    filter: 'drop-shadow(0 8px 14px rgba(24, 24, 27, 0.08))',
                  }}
                />
              ) : (
                <div
                  style={{
                    width: '76%',
                    height: '76%',
                    margin: '12% auto',
                    borderRadius: 14,
                    background: '#ffffff',
                    border: '1px solid #e7e5e4',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 6,
                    color: '#57534e',
                    fontSize: 11,
                    textAlign: 'center',
                  }}
                >
                  <span>{cleanName}</span>
                </div>
              )}
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  right: '10%',
                  bottom: '16%',
                  width: 22,
                  height: 22,
                  borderRadius: '50%',
                  background: isCandidate ? '#2563eb' : '#ffffff',
                  color: isCandidate ? '#ffffff' : '#6b7280',
                  border: isCandidate ? '1px solid #2563eb' : '1px solid #e5e7eb',
                  boxShadow: '0 2px 6px rgba(15, 23, 42, 0.08)',
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                <Plus size={12} />
              </span>
            </button>
          );
        })}
      </div>

      {/* Subtle focused item pill on tap */}
      {focusedItem && (
        <div
          style={{
            margin: '4px 15px 6px',
            padding: '7px 11px',
            borderRadius: 11,
            background: '#ffffff',
            border: '1px solid #eceae6',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            fontSize: 12,
          }}
        >
          <span style={{ color: '#1f1e20', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {SLOT_LABELS[focusedItem.slot] || focusedItem.slot} · {sanitizePlainText(focusedItem.name, 30)}
          </span>
          <span style={{ fontSize: 11, color: focusedItem.source === 'owned' ? '#2e6b52' : '#2563eb', flexShrink: 0 }}>
            {focusedItem.source === 'owned' ? '衣橱已有' : '推荐单品'}
          </span>
        </div>
      )}

      {/* Editorial Footer (exact Image 3 layout) */}
      <div
        style={{
          margin: '4px 15px 0',
          padding: '12px 0 13px',
          borderTop: '1px solid #ebe7e4',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <strong
            style={{
              display: 'block',
              fontSize: 14,
              fontWeight: 600,
              color: '#1f1e20',
              marginBottom: 3,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {sanitizePlainText(activeOutfit.title, 40) || '搭成你喜欢的样子。'}
          </strong>
          <span style={{ fontSize: 11.5, color: '#8a8589' }}>
            {items.length} 件单品 ·{' '}
            {canAdoptDraft
              ? '全部来自我的衣橱'
              : `含 ${activeOutfit.candidateCount} 件推荐新单品`}
          </span>
        </div>
        <div
          style={{
            fontFamily: 'Georgia, serif',
            fontSize: 24,
            color: '#6f6a6e',
            display: 'flex',
            alignItems: 'baseline',
            gap: 4,
            flexShrink: 0,
          }}
        >
          {items.length}
          <small style={{ fontSize: 10, fontFamily: 'var(--gen-sans)', color: '#9a9498' }}>单品</small>
        </div>
      </div>

      {/* Clean 2-Button Action Strip */}
      <div
        style={{
          display: 'flex',
          gap: 8,
          padding: '0 15px 14px',
        }}
      >
        {canAdoptDraft ? (
          <button
            type="button"
            className="m2-btn sm primary"
            style={{ flex: 1, height: 38, borderRadius: 11 }}
            onClick={() =>
              emit({
                id: 'adopt_draft',
                label: '用到今日搭配',
                variant: 'primary',
                targetRef: activeOutfit.id,
                payload: {
                  outfitId: activeOutfit.id,
                  outfitTitle: activeOutfit.title,
                  revision: activeOutfit.revision,
                },
              })
            }
          >
            <Check size={13} />
            用到今日搭配
          </button>
        ) : (
          <button
            type="button"
            className="m2-btn sm secondary"
            style={{ flex: 1, height: 38, borderRadius: 11 }}
            onClick={() =>
              emit({
                id: 'swap_item',
                label: '换一件',
                variant: 'secondary',
                targetRef: activeOutfit.id,
                payload: {
                  outfitId: activeOutfit.id,
                  outfitTitle: activeOutfit.title,
                  lockedSlots: activeOutfit.lockedSlots,
                },
              })
            }
          >
            <RefreshCw size={13} />
            换一件试试
          </button>
        )}

        <button
          type="button"
          className="m2-btn sm soft"
          style={{ flex: 1, height: 38, borderRadius: 11 }}
          onClick={() =>
            emit({
              id: 'try_on',
              label: '试穿这套',
              variant: 'secondary',
              targetRef: activeOutfit.id,
              payload: {
                outfitId: activeOutfit.id,
                outfitTitle: activeOutfit.title,
                revision: activeOutfit.revision,
                tier: activeOutfit.tier,
              },
            })
          }
        >
          <Sparkles size={13} />
          试穿这套
        </button>
      </div>
      </article>
    </div>
  );
}

export default OutfitCard;
