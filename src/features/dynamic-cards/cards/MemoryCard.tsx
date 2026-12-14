import { BookmarkCheck, Clock, Sparkles, Trash2 } from 'lucide-react';
import { sanitizePlainText } from '../actionRegistry.ts';
import type {
  CardActionDescriptor,
  CardDensity,
  CardLifecycleStatus,
  DispatchedCardActionEvent,
  EntrySurface,
  MemoryCardEntity,
  WorkspaceAnchorContext,
} from '../types.ts';
import { CardShell, formatTimestampLabel } from './CardShell.tsx';

const ORIGIN_LABELS: Record<MemoryCardEntity['originKind'], string> = {
  explicit_user: '用户显式声明',
  inferred_behavior: '历史行为归纳推测（需确认）',
  wear_feedback: '真实穿着反馈沉淀',
};

const CONSENT_LABELS: Record<MemoryCardEntity['consentState'], string> = {
  pending_confirmation: '待确认（确认前不写入长期档案）',
  confirmed: '已确认生效（新会话与订阅方案采用）',
  ignored_once: '本次已临时忽略',
  forgotten: '已撤回并清除衍生引用',
};

export interface MemoryCardProps {
  cardId: string;
  rev: number;
  status: CardLifecycleStatus;
  entity: MemoryCardEntity;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  actions?: CardActionDescriptor[];
  onAction?: (event: DispatchedCardActionEvent) => void;
}

export function MemoryCard({
  cardId,
  rev,
  status,
  entity,
  surface,
  density,
  workspaceContext,
  actions,
  onAction,
}: MemoryCardProps) {
  const isLongTerm = entity.applyScope === 'long_term_profile';

  return (
    <CardShell
      cardId={cardId}
      cardType="MemoryCard"
      rev={rev}
      status={status}
      meta={entity}
      surface={surface}
      density={density}
      workspaceContext={workspaceContext}
      actions={actions}
      onAction={onAction}
      headerBadge={
        <span
          className={`dc-badge ${
            isLongTerm ? 'dc-badge--candidate' : 'dc-badge--owned'
          }`}
          data-memory-scope={entity.applyScope}
        >
          {isLongTerm ? (
            <BookmarkCheck size={11} aria-hidden="true" />
          ) : (
            <Clock size={11} aria-hidden="true" />
          )}
          <span>{isLongTerm ? '以后也用（长期偏好）' : '仅这次适用（单次约束）'}</span>
        </span>
      }
    >
      <div className="dc-editorial-notes">
        <p style={{ fontSize: 14, fontWeight: 600 }}>
          「{sanitizePlainText(entity.preferenceStatement, 220)}」
        </p>
      </div>

      <div
        style={{
          padding: '10px 12px',
          borderRadius: 10,
          background: 'var(--dc-mat)',
          border: '1px solid var(--dc-line)',
          display: 'grid',
          gap: 6,
          fontSize: 12,
        }}
      >
        <div>
          <strong>识别来源：</strong>
          <Sparkles
            size={11}
            aria-hidden="true"
            style={{ verticalAlign: 'middle', marginRight: 4 }}
          />
          {ORIGIN_LABELS[entity.originKind]}
        </div>
        <div>
          <strong>适用范围：</strong>
          {entity.affectedSurfaces.length > 0
            ? entity.affectedSurfaces
                .map((s) => sanitizePlainText(s, 40))
                .join('、')
            : '当前对话轮次'}
        </div>
        <div>
          <strong>保留期限：</strong>
          {sanitizePlainText(entity.ttlLabel, 64)} · 偏好版本 r{entity.revision}
        </div>
        <div>
          <strong>授权与持久化状态：</strong>
          {entity.consentState === 'forgotten' && (
            <Trash2
              size={11}
              aria-hidden="true"
              style={{ verticalAlign: 'middle', marginRight: 4 }}
            />
          )}
          {CONSENT_LABELS[entity.consentState]}
        </div>
        <div style={{ fontSize: 11, color: 'var(--dc-muted)' }}>
          记录时间：{formatTimestampLabel(entity.observedAt)}
        </div>
      </div>
    </CardShell>
  );
}
