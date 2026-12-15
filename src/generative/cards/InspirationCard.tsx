import { useState } from 'react';
import { CheckCircle2, Layers, Sparkles } from 'lucide-react';
import type {
  GenerativeCardAction,
  InspirationCard as InspirationCardType,
  InspirationHotspot,
} from '../../types/muse2';
import { SafeCardImage } from '../CardChrome';
import { SLOT_LABELS, safeCardImageUrl, sanitizePlainText } from '../utils';

export type InspirationCardProps = {
  card: InspirationCardType;
  onAction?: (action: GenerativeCardAction, card: InspirationCardType) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

export type InspirationStripCardProps = {
  cards: InspirationCardType[];
  onAction?: (action: GenerativeCardAction, card: InspirationCardType) => void;
  onPreviewImage?: (url: string, alt: string) => void;
};

/**
 * Consolidated horizontal community lookbook strip when Lumi returns 2+ InspirationCards.
 * Presented purely as native MUSE community inspiration (zero external platform labels).
 */
export function InspirationStripCard({
  cards,
  onAction,
  onPreviewImage,
}: InspirationStripCardProps) {
  const validCards = cards.filter((c) => Boolean(c.data));
  const [activeIdx, setActiveIdx] = useState(0);

  if (validCards.length === 0) return null;

  const safeIdx = Math.min(activeIdx, validCards.length - 1);
  const activeCard = validCards[safeIdx];
  const activeData = activeCard.data;
  const activeTitle = sanitizePlainText(activeData.title || activeCard.title, 28) || '社区穿搭灵感';

  return (
    <article
      className="gen-shelf-card"
      data-card-type="InspirationStripCard"
      aria-label={`社区穿搭灵感（共 ${validCards.length} 套）`}
    >
      <div className="gen-shelf-head">
        <span className="gen-shelf-kicker">MUSE 社区灵感</span>
        <span className="gen-shelf-count">{validCards.length} 套参考</span>
      </div>

      <div className="gen-shelf-track" role="listbox" aria-label="横向滑动浏览社区灵感">
        {validCards.map((c, idx) => {
          const d = c.data;
          const isSelected = idx === safeIdx;
          const title = sanitizePlainText(d.title || c.title, 20) || '穿搭灵感';
          const cue =
            d.matchedOwnedCount > 0
              ? `衣橱可复用 ${d.matchedOwnedCount} 件`
              : sanitizePlainText(d.authorName, 14) || '社区精选';

          return (
            <button
              key={c.id || d.noteId || idx}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={`gen-shelf-item gen-shelf-item--look${isSelected ? ' is-selected' : ''}`}
              onClick={() => {
                if (isSelected && d.coverUrl && onPreviewImage) {
                  onPreviewImage(d.coverUrl, title);
                } else {
                  setActiveIdx(idx);
                }
              }}
            >
              <div className="gen-shelf-photo gen-shelf-photo--portrait">
                <SafeCardImage
                  src={d.coverUrl}
                  alt={title}
                  fallbackLabel="灵感封面"
                />
              </div>
              <div className="gen-shelf-meta">
                <strong className="gen-shelf-title">{title}</strong>
                <span className="gen-shelf-cue">{cue}</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="gen-shelf-footer">
        <div className="gen-shelf-active-label">
          <span>{activeTitle}</span>
          {activeData.matchedOwnedCount > 0 && (
            <small>衣橱已有 {activeData.matchedOwnedCount} 件相近单品</small>
          )}
        </div>
        <div className="gen-shelf-actions">
          <button
            type="button"
            className="m2-btn sm primary"
            style={{ flex: 1, height: 36, borderRadius: 10 }}
            onClick={() =>
              onAction?.(
                {
                  id: 'replicate_wardrobe',
                  label: '用衣橱复刻',
                  variant: 'primary',
                  targetRef: activeData.noteId,
                  payload: {
                    noteId: activeData.noteId,
                    title: activeTitle,
                    matchedOwnedCount: activeData.matchedOwnedCount,
                    prompt: `参考这套「${activeTitle}」的配色与轮廓比例，用我的衣橱生成可穿搭配。`,
                  },
                },
                activeCard,
              )
            }
          >
            <Layers size={13} />
            用衣橱复刻
          </button>
          <button
            type="button"
            className="m2-btn sm soft"
            style={{ flex: 1, height: 36, borderRadius: 10 }}
            onClick={() =>
              onAction?.(
                {
                  id: 'try_on',
                  label: '试穿这套',
                  variant: 'secondary',
                  targetRef: activeData.noteId,
                  payload: {
                    noteId: activeData.noteId,
                    outfitTitle: activeTitle,
                  },
                },
                activeCard,
              )
            }
          >
            <Sparkles size={13} />
            试穿这套
          </button>
        </div>
      </div>
    </article>
  );
}

/**
 * Clean single community inspiration card (pure native MUSE community look).
 */
export function InspirationCard({
  card,
  onAction,
  onPreviewImage,
}: InspirationCardProps) {
  const data = card.data;
  const hotspots = Array.isArray(data?.hotspots) ? data.hotspots : [];
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(
    hotspots[0]?.id || null,
  );

  if (!data) return null;

  const emit = (action: GenerativeCardAction) => onAction?.(action, card);
  const safeCover = safeCardImageUrl(data.coverUrl);
  const title = sanitizePlainText(data.title || card.title, 44) || '社区穿搭灵感';
  const canRenderVisualPins =
    Boolean(safeCover) &&
    data.analysisBasis === 'visual_hotspots' &&
    hotspots.length > 0;
  const selectedHotspot: InspirationHotspot | undefined =
    hotspots.find((h) => h.id === activeHotspotId) || hotspots[0];

  return (
    <article
      className="gen-shelf-card"
      data-card-type="InspirationCard"
      aria-label={title}
    >
      <div className="gen-shelf-head">
        <span className="gen-shelf-kicker">社区穿搭灵感</span>
        {data.authorName && (
          <span className="gen-shelf-count">@{sanitizePlainText(data.authorName, 18)}</span>
        )}
      </div>

      <div className="gen-inspo-stage" style={{ borderRadius: 14 }}>
        <SafeCardImage
          src={data.coverUrl}
          alt={title}
          fallbackLabel="穿搭封面"
          onClick={onPreviewImage ? (url) => onPreviewImage(url, title) : undefined}
        />

        {canRenderVisualPins &&
          hotspots.map((spot) => {
            const isSelected = spot.id === selectedHotspot?.id;
            const x = Math.min(86, Math.max(14, spot.xPercent));
            const y = Math.min(86, Math.max(14, spot.yPercent));
            return (
              <button
                key={spot.id}
                type="button"
                className={`gen-hotspot-pin ${isSelected ? 'is-selected' : ''}`}
                style={{ left: `${x}%`, top: `${y}%` }}
                aria-pressed={isSelected}
                onClick={() => setActiveHotspotId(spot.id)}
              >
                <span className="gen-hotspot-dot" aria-hidden="true" />
                <span>{sanitizePlainText(spot.label, 12)}</span>
              </button>
            );
          })}
      </div>

      <div className="gen-shelf-footer">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <strong style={{ fontSize: 14, color: 'var(--gen-ink)', lineHeight: 1.35 }}>
            {title}
          </strong>
          {data.matchedOwnedCount > 0 && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 12,
                color: 'var(--gen-sage)',
                fontWeight: 500,
              }}
            >
              <CheckCircle2 size={13} />
              你衣橱中已有 {data.matchedOwnedCount} 件相近单品可直接复刻
            </span>
          )}
          {selectedHotspot && (
            <div className="gen-clean-hotspot-pill">
              <span>
                {SLOT_LABELS[selectedHotspot.slot] || selectedHotspot.label} ·{' '}
                {sanitizePlainText(selectedHotspot.itemName, 26)}
              </span>
              <small>
                {selectedHotspot.matchedSource === 'owned' ? '衣橱已有' : '可替换单品'}
              </small>
            </div>
          )}
        </div>

        <div className="gen-shelf-actions">
          <button
            type="button"
            className="m2-btn sm primary"
            style={{ flex: 1, height: 36, borderRadius: 10 }}
            onClick={() =>
              emit({
                id: 'replicate_wardrobe',
                label: '用衣橱复刻',
                variant: 'primary',
                targetRef: data.noteId,
                payload: {
                  noteId: data.noteId,
                  title,
                  matchedOwnedCount: data.matchedOwnedCount,
                  selectedHotspotId: selectedHotspot?.id,
                  prompt: `参考这套「${title}」的配色与轮廓比例，用我的衣橱生成可穿搭配。`,
                },
              })
            }
          >
            <Layers size={13} />
            用衣橱复刻
          </button>
          <button
            type="button"
            className="m2-btn sm soft"
            style={{ flex: 1, height: 36, borderRadius: 10 }}
            onClick={() =>
              emit({
                id: 'try_on',
                label: '试穿这套',
                variant: 'secondary',
                targetRef: data.noteId,
                payload: {
                  noteId: data.noteId,
                  outfitTitle: title,
                },
              })
            }
          >
            <Sparkles size={13} />
            试穿这套
          </button>
        </div>
      </div>
    </article>
  );
}

export default InspirationCard;
