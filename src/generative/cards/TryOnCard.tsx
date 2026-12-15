import { useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Camera,
  Columns2,
  MessageSquare,
  Ruler,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  GenerativeCardAction,
  TryOnCard as TryOnCardType,
} from '../../types/muse2';
import { CardChrome, SafeCardImage } from '../CardChrome';
import { sanitizePlainText } from '../utils';

export type TryOnCardProps = {
  card: TryOnCardType;
  onAction?: (action: GenerativeCardAction, card: TryOnCardType) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

const MODE_LABELS: Record<'photo' | 'realtime' | 'compare', string> = {
  photo: '高清照片试穿 · Seedream',
  realtime: '实时试衣 · iKawn Mirror',
  compare: '多套试穿对比',
};

const DEFAULT_TRUTHFUL_FIT_NOTICE =
  '视觉生成仅供审美参考，松紧合身度请结合尺码卡片判断。';

export function TryOnCard({
  card,
  onAction,
  onPreviewImage,
  onRetry,
  compact = false,
}: TryOnCardProps) {
  const data = card.data;
  const snapshots = Array.isArray(data?.compareSnapshots)
    ? data.compareSnapshots
    : [];
  const [viewMode, setViewMode] = useState<'after' | 'before'>('after');
  const [activeSnapshotId, setActiveSnapshotId] = useState<string>(
    snapshots[0]?.id || '',
  );
  const emit = (action: GenerativeCardAction) => onAction?.(action, card);

  const activeSnapshot =
    snapshots.find((s) => s.id === activeSnapshotId) || snapshots[0];
  const displayUrl =
    viewMode === 'before' && data?.beforeImageUrl
      ? data.beforeImageUrl
      : data?.mode === 'compare' && activeSnapshot
        ? activeSnapshot.imageUrl
        : data?.resultImageUrl || activeSnapshot?.imageUrl || null;

  const displayAlt =
    viewMode === 'before'
      ? `${data?.personSourceLabel || '原图'} · 试穿前`
      : activeSnapshot && data?.mode === 'compare'
        ? activeSnapshot.label
        : `${data?.outfitTitle || '搭配'} · AI 试穿预览`;

  return (
    <CardChrome
      cardType="TryOnCard"
      kicker={data ? MODE_LABELS[data.mode] || 'VIRTUAL TRY-ON' : 'VIRTUAL TRY-ON'}
      title={data?.outfitTitle || card.title}
      subtitle={
        data
          ? `${sanitizePlainText(data.personSourceLabel, 40)} · 版本 v${data.outfitRevision}`
          : card.subtitle
      }
      serifTitle
      compact={compact}
      status={
        card.status === 'ready' && !data
          ? 'empty'
          : data?.isStaleDraft || card.stale
            ? 'stale'
            : card.status
      }
      statusMessage={
        data?.isStaleDraft
          ? '搭配方案已更新，当前画面对应旧版本草稿，可重新生成最新试穿效果。'
          : card.riskNotice || undefined
      }
      onRetry={onRetry}
      badges={
        data ? (
          <>
            <span className="gen-pill gen-pill--ink">
              <Sparkles size={10} /> AI 视觉预览
            </span>
            {(data.mode === 'realtime' || data.provider === 'ikawn') && (
              <span className="gen-pill gen-pill--neutral">
                <Camera size={10} /> iKawn Mirror
              </span>
            )}
            {(data.executionMode === 'safe_preview' ||
              data.provider === 'safe_preview') && (
              <span className="gen-pill gen-pill--owned">
                安全预览 · 零额度消耗
              </span>
            )}
            {(data.provenanceTags || []).slice(0, 3).map((tag) => (
              <span key={tag} className="gen-pill gen-pill--neutral">
                {sanitizePlainText(tag, 24)}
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
                  id: 'ask_lumi',
                  label: '继续对话微调',
                  variant: 'primary',
                  targetRef: card.entityRef || card.id,
                  payload: {
                    outfitTitle: data.outfitTitle,
                    outfitRevision: data.outfitRevision,
                    prompt: `基于「${data.outfitTitle}」的试穿效果，帮我再微调一下外套或内搭。`,
                  },
                })
              }
            >
              <MessageSquare size={13} />
              继续对话微调
            </button>

            <button
              type="button"
              className="gen-btn gen-btn--soft"
              onClick={() =>
                emit({
                  id: 'compare_items',
                  label: '多套对比',
                  variant: 'secondary',
                  targetRef: card.entityRef || card.id,
                  payload: {
                    mode: 'compare',
                    outfitTitle: data.outfitTitle,
                  },
                })
              }
            >
              <Columns2 size={13} />
              多套对比
            </button>

            <button
              type="button"
              className="gen-btn"
              onClick={() =>
                emit({
                  id: 'check_size',
                  label: '结合尺码判断',
                  variant: 'secondary',
                  targetRef: card.entityRef || card.id,
                  payload: {
                    outfitTitle: data.outfitTitle,
                  },
                })
              }
            >
              <Ruler size={13} />
              尺码判断
            </button>

            <button
              type="button"
              className="gen-btn gen-btn--ghost gen-btn--sm"
              onClick={() =>
                emit({
                  id: 'save_look',
                  label: '保存',
                  variant: 'ghost',
                  targetRef: card.entityRef || card.id,
                  payload: {
                    outfitTitle: data.outfitTitle,
                    resultImageUrl: data.resultImageUrl,
                  },
                })
              }
            >
              <Bookmark size={13} />
              保存
            </button>
          </>
        ) : undefined
      }
      footnote={
        data && (
          <>
            <span>仅在点击「保存」后保留效果，离开实时试衣将释放相机资源。</span>
            {data.estimatedCostLabel && (
              <span>{sanitizePlainText(data.estimatedCostLabel, 40)}</span>
            )}
          </>
        )
      }
    >
      {data && (
        <>
          <div className="gen-tryon-stage">
            <SafeCardImage
              src={displayUrl}
              alt={displayAlt}
              fallbackLabel="试穿预览暂不可用，可重新发起试穿"
              onClick={
                onPreviewImage
                  ? (url) => onPreviewImage(url, displayAlt)
                  : undefined
              }
            />

            <div className="gen-tryon-overlay-top">
              <span className="gen-pill gen-pill--glass">
                {data.mode === 'realtime' ? 'iKawn Mirror 预览' : 'AI 生成画面'}
              </span>

              {data.beforeImageUrl && (
                <div
                  className="gen-tryon-toggle"
                  role="group"
                  aria-label="试穿前后对比切换"
                >
                  <button
                    type="button"
                    className={viewMode === 'after' ? 'is-active' : ''}
                    onClick={() => setViewMode('after')}
                  >
                    试穿效果
                  </button>
                  <button
                    type="button"
                    className={viewMode === 'before' ? 'is-active' : ''}
                    onClick={() => setViewMode('before')}
                  >
                    原图对比
                  </button>
                </div>
              )}
            </div>
          </div>

          {snapshots.length > 1 && (
            <div className="gen-badge-row" role="tablist" aria-label="多套试穿快照切换">
              {snapshots.map((snap) => (
                <button
                  key={snap.id}
                  type="button"
                  role="tab"
                  aria-selected={snap.id === activeSnapshot?.id}
                  className={`gen-btn gen-btn--sm ${
                    snap.id === activeSnapshot?.id ? 'gen-btn--active' : ''
                  }`}
                  onClick={() => {
                    setViewMode('after');
                    setActiveSnapshotId(snap.id);
                  }}
                >
                  {sanitizePlainText(snap.label, 24)}
                  {snap.priceBadge ? ` · ${sanitizePlainText(snap.priceBadge, 14)}` : ''}
                </button>
              ))}
            </div>
          )}

          {data.isStaleDraft && (
            <div className="gen-status-banner gen-status-banner--warning">
              <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>已切换单品 SKU 或草稿版本，当前试穿图已标记为历史版本。</span>
            </div>
          )}

          <div className="gen-truth-note" role="note">
            <ShieldCheck
              size={14}
              style={{ flexShrink: 0, marginTop: 1, color: 'var(--gen-wine)' }}
            />
            <span>
              {sanitizePlainText(
                data.truthfulFitNotice || DEFAULT_TRUTHFUL_FIT_NOTICE,
                160,
              )}
            </span>
          </div>
        </>
      )}
    </CardChrome>
  );
}

export default TryOnCard;
