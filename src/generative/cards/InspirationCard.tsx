import { useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  CheckCircle2,
  Heart,
  Layers,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import {
  formatFenYuan,
  type GenerativeCardAction,
  type InspirationCard as InspirationCardType,
  type InspirationHotspot,
} from '../../types/muse2';
import { CardChrome, SafeCardImage } from '../CardChrome';
import {
  SLOT_LABELS,
  safeCardImageUrl,
  safeExternalUrl,
  sanitizePlainText,
} from '../utils';

export type InspirationCardProps = {
  card: InspirationCardType;
  onAction?: (action: GenerativeCardAction, card: InspirationCardType) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

const ANALYSIS_BASIS_LABELS = {
  visual_hotspots: '视觉热点拆解',
  text_summary: '基于笔记文字摘要',
  editorial_curated: '编辑精选拆解',
} as const;

export function InspirationCard({
  card,
  onAction,
  onPreviewImage,
  onRetry,
  compact = false,
}: InspirationCardProps) {
  const data = card.data;
  const hotspots = Array.isArray(data?.hotspots) ? data.hotspots : [];
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(
    hotspots[0]?.id || null,
  );

  const emit = (action: GenerativeCardAction) => onAction?.(action, card);
  const safeCover = safeCardImageUrl(data?.coverUrl);
  const safeNoteUrl = safeExternalUrl(data?.noteUrl);
  const canRenderVisualPins =
    Boolean(safeCover) &&
    data?.analysisBasis === 'visual_hotspots' &&
    hotspots.length > 0;

  const selectedHotspot: InspirationHotspot | undefined =
    hotspots.find((h) => h.id === activeHotspotId) || hotspots[0];

  const mixedItems = Array.isArray(data?.mixedReplicaItems)
    ? data.mixedReplicaItems
    : [];

  return (
    <CardChrome
      cardType="InspirationCard"
      kicker="XIAOHONGSHU × WARDROBE · 灵感复刻"
      title={data?.title || card.title}
      subtitle={data?.summary}
      serifTitle
      compact={compact}
      status={
        card.status === 'ready' && !data
          ? 'empty'
          : card.stale
            ? 'stale'
            : card.status
      }
      statusMessage={card.riskNotice || undefined}
      onRetry={onRetry}
      badges={
        data ? (
          <>
            <span className="gen-pill gen-pill--neutral">
              {ANALYSIS_BASIS_LABELS[data.analysisBasis] || '灵感参考'}
            </span>
            {data.sponsored === true && (
              <span className="gen-pill gen-pill--wishlist">博主合作内容</span>
            )}
            {(data.styleTags || []).slice(0, 3).map((tag) => (
              <span key={tag} className="gen-pill gen-pill--neutral">
                #{sanitizePlainText(tag, 18)}
              </span>
            ))}
          </>
        ) : undefined
      }
      footer={
        data ? (
          <>
            <button
              type="button"
              className="gen-btn gen-btn--primary"
              onClick={() =>
                emit({
                  id: 'replicate_wardrobe',
                  label: '用我的衣橱复刻',
                  variant: 'primary',
                  targetRef: data.noteId,
                  payload: {
                    noteId: data.noteId,
                    title: data.title,
                    matchedOwnedCount: data.matchedOwnedCount,
                    selectedHotspotId: selectedHotspot?.id,
                  },
                })
              }
            >
              <Layers size={13} />
              用我的衣橱复刻
            </button>

            <button
              type="button"
              className="gen-btn gen-btn--soft"
              onClick={() =>
                emit({
                  id: 'try_on',
                  label: '直接试穿',
                  variant: 'secondary',
                  targetRef: data.noteId,
                  payload: {
                    noteId: data.noteId,
                    outfitTitle: data.title,
                  },
                })
              }
            >
              <Sparkles size={13} />
              直接试穿
            </button>

            <button
              type="button"
              className="gen-btn"
              onClick={() =>
                emit({
                  id: 'ask_lumi',
                  label: '交给 Lumi',
                  variant: 'secondary',
                  targetRef: data.noteId,
                  payload: {
                    noteId: data.noteId,
                    prompt: `参考小红书「${data.title}」，保留它的轮廓比例并用我的衣橱出方案。`,
                  },
                })
              }
            >
              <MessageSquare size={13} />
              交给 Lumi
            </button>

            {safeNoteUrl && (
              <a
                href={safeNoteUrl}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                className="gen-btn gen-btn--ghost gen-btn--sm"
                onClick={() =>
                  emit({
                    id: 'open_source',
                    label: '小红书原文',
                    variant: 'ghost',
                    targetRef: data.noteId,
                    payload: { url: safeNoteUrl, noteId: data.noteId },
                  })
                }
              >
                小红书原文
                <ArrowUpRight size={12} />
              </a>
            )}
          </>
        ) : undefined
      }
      footnote={
        data && (
          <>
            <span>
              作者：{sanitizePlainText(data.authorName, 32) || '小红书作者'}
              {data.metricsRangeLabel
                ? ` · ${sanitizePlainText(data.metricsRangeLabel, 30)}`
                : ''}
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              {typeof data.likesCount === 'number' && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <Heart size={11} /> {data.likesCount}
                </span>
              )}
              {typeof data.collectsCount === 'number' && (
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <Bookmark size={11} /> {data.collectsCount}
                </span>
              )}
            </span>
          </>
        )
      }
    >
      {data && (
        <>
          <div className="gen-inspo-stage">
            <SafeCardImage
              src={data.coverUrl}
              alt={data.title}
              fallbackLabel="原图暂不可展示 · 已保留文字与单品清单"
              onClick={
                onPreviewImage
                  ? (url) => onPreviewImage(url, data.title)
                  : undefined
              }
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
                    aria-label={`查看单品热点：${spot.label} ${spot.itemName}`}
                    onClick={() => setActiveHotspotId(spot.id)}
                  >
                    <span className="gen-hotspot-dot" aria-hidden="true" />
                    <span>{sanitizePlainText(spot.label, 12)}</span>
                  </button>
                );
              })}
          </div>

          {/* Degraded checklist when no visual hotspot evidence is available */}
          {!canRenderVisualPins && hotspots.length > 0 && (
            <div className="gen-badge-row" aria-label="拆解单品清单">
              {hotspots.map((spot) => (
                <button
                  key={spot.id}
                  type="button"
                  className={`gen-btn gen-btn--sm ${
                    spot.id === selectedHotspot?.id ? 'gen-btn--active' : ''
                  }`}
                  onClick={() => setActiveHotspotId(spot.id)}
                >
                  ○ {sanitizePlainText(spot.label, 12)}
                </button>
              ))}
            </div>
          )}

          {selectedHotspot && (
            <div className="gen-hotspot-detail">
              <div style={{ minWidth: 0 }}>
                <div className="gen-badge-row" style={{ marginBottom: 4 }}>
                  <span className="gen-pill gen-pill--neutral">
                    {SLOT_LABELS[selectedHotspot.slot] || selectedHotspot.label}
                  </span>
                  <span
                    className={`gen-pill gen-tabular ${
                      selectedHotspot.matchedSource === 'owned'
                        ? 'gen-pill--owned'
                        : 'gen-pill--candidate'
                    }`}
                  >
                    {selectedHotspot.matchedSource === 'owned'
                      ? '¥0 已有相似款'
                      : `${formatFenYuan(selectedHotspot.priceFen)} 淘宝相似`}
                  </span>
                </div>
                <strong style={{ fontSize: 12.5, display: 'block' }}>
                  {sanitizePlainText(selectedHotspot.itemName, 48)}
                </strong>
              </div>
              <button
                type="button"
                className="gen-btn gen-btn--sm gen-btn--soft"
                onClick={() =>
                  emit({
                    id:
                      selectedHotspot.matchedSource === 'taobao'
                        ? 'open_product'
                        : 'try_on',
                    label:
                      selectedHotspot.matchedSource === 'taobao'
                        ? '看相似商品'
                        : '试穿这件',
                    targetRef: selectedHotspot.refId,
                    payload: {
                      hotspotId: selectedHotspot.id,
                      slot: selectedHotspot.slot,
                      itemName: selectedHotspot.itemName,
                      source: selectedHotspot.matchedSource,
                    },
                  })
                }
              >
                {selectedHotspot.matchedSource === 'taobao'
                  ? '查看商品'
                  : '用衣橱搭'}
              </button>
            </div>
          )}

          {/* Owned Wardrobe Match Banner */}
          <div className="gen-gain-strip">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <CheckCircle2 size={14} />
              <strong>
                你已拥有其中 {data.matchedOwnedCount} 件相似单品
              </strong>
            </span>
            <span style={{ fontSize: 11 }}>支持低预算混搭复刻</span>
          </div>

          {/* Mixed Replica Strip: ¥299 + ¥0 已有 + ¥159 */}
          {mixedItems.length > 0 && (
            <div className="gen-replica-strip" aria-label="混合复刻清单">
              <span style={{ fontSize: 11, color: 'var(--gen-muted)', fontWeight: 600 }}>
                复刻方案：
              </span>
              {mixedItems.map((item, idx) => (
                <span
                  key={`${item.slot}-${item.refId}-${idx}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                >
                  {idx > 0 && (
                    <span style={{ color: 'var(--gen-muted)' }}>+</span>
                  )}
                  <span
                    className={`gen-pill gen-tabular ${
                      item.source === 'owned'
                        ? 'gen-pill--owned'
                        : 'gen-pill--candidate'
                    }`}
                  >
                    {item.source === 'owned'
                      ? `¥0 已有·${sanitizePlainText(item.label, 12)}`
                      : `${formatFenYuan(item.priceFen)} ${sanitizePlainText(item.label, 12)}`}
                  </span>
                </span>
              ))}
            </div>
          )}
        </>
      )}
    </CardChrome>
  );
}

export default InspirationCard;
