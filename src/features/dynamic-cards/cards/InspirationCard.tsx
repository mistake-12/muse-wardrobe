import { Eye, FileText, ShieldCheck, User } from 'lucide-react';
import { sanitizePlainText } from '../actionRegistry.ts';
import type {
  CardActionDescriptor,
  CardDensity,
  CardLifecycleStatus,
  DispatchedCardActionEvent,
  EntrySurface,
  InspirationAnalysisBasis,
  InspirationCardEntity,
  XiaohongshuTimeFilter,
  WorkspaceAnchorContext,
} from '../types.ts';
import { CardShell, SafeGarmentMedia } from './CardShell.tsx';

const TIME_WINDOW_LABELS: Record<XiaohongshuTimeFilter, string> = {
  ONE_DAY: '近 24 小时样本 (ONE_DAY)',
  ONE_WEEK: '近一周样本 (ONE_WEEK)',
  HALF_YEAR: '近半年样本 (HALF_YEAR)',
  ALL: '不限时间样本 (ALL)',
};

const ANALYSIS_BASIS_LABELS: Record<InspirationAnalysisBasis, string> = {
  image_verified: '已核验授权图片视觉',
  text_only: '仅依据标题与摘要文字（未读图）',
  editorial_seed: '编辑风格规则种子',
};

export interface InspirationCardProps {
  cardId: string;
  rev: number;
  status: CardLifecycleStatus;
  entity: InspirationCardEntity;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  actions?: CardActionDescriptor[];
  onAction?: (event: DispatchedCardActionEvent) => void;
}

export function InspirationCard({
  cardId,
  rev,
  status,
  entity,
  surface,
  density,
  workspaceContext,
  actions,
  onAction,
}: InspirationCardProps) {
  const canRenderAuthorizedCover =
    entity.imageRights === 'authorized_preview' &&
    Boolean(entity.coverImageUrl);

  return (
    <CardShell
      cardId={cardId}
      cardType="InspirationCard"
      rev={rev}
      status={status}
      meta={entity}
      surface={surface}
      density={density}
      workspaceContext={workspaceContext}
      actions={actions}
      onAction={onAction}
      headerBadge={
        <span className="dc-badge dc-badge--neutral">
          {TIME_WINDOW_LABELS[entity.timeFilterWindow]}
        </span>
      }
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 6,
          alignItems: 'center',
          fontSize: 12,
        }}
      >
        <span className="dc-badge dc-badge--neutral">
          <User size={11} aria-hidden="true" />
          <span>
            作者：@{sanitizePlainText(entity.authorRef.nickname, 36)}（ID:{' '}
            {sanitizePlainText(entity.authorRef.userId, 32)}）
          </span>
        </span>

        <span
          className={`dc-badge ${
            entity.analysisBasis === 'image_verified'
              ? 'dc-badge--owned'
              : 'dc-badge--sponsored'
          }`}
        >
          {entity.analysisBasis === 'image_verified' ? (
            <Eye size={11} aria-hidden="true" />
          ) : (
            <FileText size={11} aria-hidden="true" />
          )}
          <span>识别依据：{ANALYSIS_BASIS_LABELS[entity.analysisBasis]}</span>
        </span>

        {entity.untrustedContentIsolated && (
          <span className="dc-badge dc-badge--neutral">
            <ShieldCheck size={11} aria-hidden="true" />
            <span>外部正文已作纯数据隔离</span>
          </span>
        )}
      </div>

      {canRenderAuthorizedCover ? (
        <SafeGarmentMedia
          src={entity.coverImageUrl}
          alt={`小红书笔记封面：${entity.noteTitle}`}
          fallbackText="原图链接已失效 · 不展示虚构封面"
          aspectRatio="16 / 10"
        />
      ) : (
        <div
          className="dc-banner dc-banner--neutral"
          role="note"
          aria-label="无授权封面说明"
        >
          <span>
            {entity.imageRights === 'link_only_no_repost'
              ? '未获图片直接转载权：遵循合规要求不展示虚构封面，保留原作者归属入口与原创廓形拆解。'
              : '笔记封面不可用或已过期：不生成虚构封面，仅基于可核验字段保留穿搭要点。'}
          </span>
        </div>
      )}

      <div style={{ fontSize: 13, lineHeight: 1.65 }}>
        <strong>{sanitizePlainText(entity.noteTitle, 100)}</strong>
        <p style={{ margin: '4px 0 0', color: '#4c474a', fontSize: 12 }}>
          {sanitizePlainText(entity.summary, 280)}
        </p>
      </div>

      <div className="dc-editorial-notes">
        <p>
          <strong>配色提取：</strong>
          {entity.extractedElements.palette.length > 0
            ? entity.extractedElements.palette.join(' / ')
            : '未知'}
        </p>
        <p>
          <strong>廓形与叠穿：</strong>
          {sanitizePlainText(entity.extractedElements.silhouette, 100)} ·{' '}
          {sanitizePlainText(entity.extractedElements.layering, 100)}
        </p>
        <p>
          <strong>适用场景：</strong>
          {sanitizePlainText(entity.extractedElements.occasion, 80)}
        </p>
      </div>

      <div style={{ fontSize: 11, color: 'var(--dc-muted)' }}>
        <span>
          互动样本口径：
          {entity.metrics.collectedCountText
            ? `收藏 ${sanitizePlainText(entity.metrics.collectedCountText, 20)} · `
            : ''}
          {entity.metrics.likedCountText
            ? `点赞 ${sanitizePlainText(entity.metrics.likedCountText, 20)} · `
            : ''}
          {sanitizePlainText(entity.metrics.sampleScopeNote, 120)}
        </span>
      </div>
    </CardShell>
  );
}
