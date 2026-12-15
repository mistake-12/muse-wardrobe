import { useState } from 'react';
import {
  Brain,
  Check,
  Clock,
  Edit3,
  Eye,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  MEMORY_LAYER_LABELS,
  type GenerativeCardAction,
  type MemoryCard as MemoryCardType,
  type MemoryEntry,
  type MemoryScope,
} from '../../types/muse2';
import { CardChrome } from '../CardChrome';
import { formatShortTimestamp, sanitizePlainText } from '../utils';

export type MemoryCardProps = {
  card: MemoryCardType;
  onAction?: (action: GenerativeCardAction, card: MemoryCardType) => void;
  onRetry?: () => void;
  compact?: boolean;
};

const SCOPE_LABELS: Record<MemoryScope, string> = {
  session_only: '仅本次适用',
  seasonal: '仅近期/本季有效',
  persistent: '长期记住',
};

export function MemoryCard({
  card,
  onAction,
  onRetry,
  compact = false,
}: MemoryCardProps) {
  const data = card.data;
  const entries = Array.isArray(data?.entries) ? data.entries : [];
  const [decisions, setDecisions] = useState<
    Record<string, 'confirmed' | 'seasonal' | 'dismissed' | 'corrected'>
  >({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const emit = (action: GenerativeCardAction) => onAction?.(action, card);

  const handleConfirm = (entry: MemoryEntry, scope: MemoryScope) => {
    setDecisions((prev) => ({
      ...prev,
      [entry.id]: scope === 'persistent' ? 'confirmed' : 'seasonal',
    }));
    emit({
      id: 'confirm_memory',
      label: scope === 'persistent' ? '确认记住' : '仅近期有效',
      targetRef: entry.id,
      payload: {
        memoryId: entry.id,
        itemName: entry.statement,
        scope,
        layer: entry.layer,
      },
    });
  };

  const handleDismiss = (entry: MemoryEntry) => {
    setDecisions((prev) => ({ ...prev, [entry.id]: 'dismissed' }));
    emit({
      id: 'dismiss_memory',
      label: '忽略',
      targetRef: entry.id,
      payload: {
        memoryId: entry.id,
        itemName: entry.statement,
      },
    });
  };

  const handleSubmitCorrection = (entry: MemoryEntry) => {
    const cleaned = sanitizePlainText(editDraft, 160);
    if (!cleaned) return;
    setDecisions((prev) => ({ ...prev, [entry.id]: 'corrected' }));
    setEditingId(null);
    setEditDraft('');
    emit({
      id: 'correct_memory',
      label: '纠正偏好',
      targetRef: entry.id,
      payload: {
        memoryId: entry.id,
        previousStatement: entry.statement,
        correctedStatement: cleaned,
        statement: cleaned,
      },
    });
  };

  return (
    <CardChrome
      cardType="MemoryCard"
      kicker="5-LAYER MEMORY · 风格与偏好记忆"
      title={data?.headline || card.title || '确认你的穿搭偏好'}
      subtitle={card.subtitle}
      serifTitle
      compact={compact}
      status={
        card.status === 'ready' && entries.length === 0
          ? 'empty'
          : card.stale
            ? 'stale'
            : card.status
      }
      statusMessage={card.riskNotice || undefined}
      onRetry={onRetry}
      badges={
        entries.length > 0 ? (
          <>
            <span className="gen-pill gen-pill--owned">
              <ShieldCheck size={10} /> 显式偏好优先
            </span>
            <span className="gen-pill gen-pill--wishlist">
              <Eye size={10} /> 推测需你确认才长期生效
            </span>
          </>
        ) : undefined
      }
      footer={
        data?.dreamAvailable ? (
          <button
            type="button"
            className="gen-btn gen-btn--soft"
            onClick={() =>
              emit({
                id: 'start_dream',
                label: '重新认识我（全历史记忆整理）',
                variant: 'secondary',
                targetRef: card.entityRef || card.id,
                payload: { trigger: 'memory_card' },
              })
            }
          >
            <Sparkles size={13} />
            「重新认识我」全历史整理
          </button>
        ) : undefined
      }
      footnote={
        <span>
          用户明确陈述永远高于系统推测；被忽略或删除的记忆会立即停止参与后续推荐。
        </span>
      }
    >
      {entries.map((entry) => {
        const isExplicit = entry.kind === 'explicit';
        const decision = decisions[entry.id];
        const isEditing = editingId === entry.id;
        return (
          <div
            key={entry.id}
            className="gen-editorial-note"
            style={{
              background: isExplicit ? 'var(--gen-bg)' : 'var(--gen-paper)',
              borderColor: isExplicit
                ? 'var(--gen-sage-line)'
                : 'var(--gen-amber-line)',
              opacity: decision === 'dismissed' ? 0.55 : 1,
            }}
          >
            <div className="gen-badge-row" style={{ marginBottom: 6 }}>
              <span
                className={`gen-pill ${
                  isExplicit ? 'gen-pill--owned' : 'gen-pill--wishlist'
                }`}
              >
                {isExplicit ? (
                  <>
                    <ShieldCheck size={10} /> 用户明确偏好
                  </>
                ) : (
                  <>
                    <Brain size={10} /> 近期观察推测（待确认）
                  </>
                )}
              </span>

              <span className="gen-pill gen-pill--neutral">
                {MEMORY_LAYER_LABELS[entry.layer] || entry.layer}
              </span>

              <span className="gen-pill gen-pill--neutral">
                {SCOPE_LABELS[entry.scope] || entry.scope}
              </span>

              {!isExplicit && typeof entry.confidence === 'number' && (
                <span className="gen-pill gen-pill--neutral gen-tabular">
                  置信度 {Math.round(entry.confidence * 100)}%
                </span>
              )}
            </div>

            <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--gen-ink)' }}>
              {sanitizePlainText(entry.statement, 180)}
            </div>

            {(entry.evidenceSummary || entry.evidenceRefs.length > 0) && (
              <div className="gen-memory-evidence" style={{ marginTop: 7 }}>
                <strong>依据线索：</strong>
                {sanitizePlainText(
                  entry.evidenceSummary ||
                    `关联 ${entry.evidenceRefs.length} 条对话/实穿记录`,
                  180,
                )}
                <span
                  style={{
                    display: 'block',
                    fontSize: 10.5,
                    color: 'var(--gen-muted)',
                    marginTop: 2,
                  }}
                >
                  观察时间：{formatShortTimestamp(entry.observedAt)}
                </span>
              </div>
            )}

            {decision ? (
              <div className="gen-badge-row" style={{ marginTop: 9 }}>
                <span className="gen-pill gen-pill--owned">
                  <Check size={11} />
                  {decision === 'confirmed'
                    ? '已确认长期记住'
                    : decision === 'seasonal'
                      ? '已设为仅近期有效'
                      : decision === 'corrected'
                        ? '已提交纠正'
                        : '已忽略此条推测'}
                </span>
              </div>
            ) : isEditing ? (
              <div
                style={{
                  display: 'flex',
                  gap: 6,
                  marginTop: 9,
                  alignItems: 'center',
                }}
              >
                <input
                  type="text"
                  className="gen-share-input"
                  aria-label="输入纠正后的穿搭偏好"
                  value={editDraft}
                  placeholder="例如：通勤不排斥修身，但不要窄肩西装"
                  onChange={(e) => setEditDraft(e.target.value)}
                />
                <button
                  type="button"
                  className="gen-btn gen-btn--primary gen-btn--sm"
                  onClick={() => handleSubmitCorrection(entry)}
                >
                  保存
                </button>
                <button
                  type="button"
                  className="gen-btn gen-btn--ghost gen-btn--sm"
                  onClick={() => setEditingId(null)}
                >
                  取消
                </button>
              </div>
            ) : (
              <div className="gen-badge-row" style={{ marginTop: 9 }}>
                <button
                  type="button"
                  className="gen-btn gen-btn--primary gen-btn--sm"
                  onClick={() => handleConfirm(entry, 'persistent')}
                >
                  <Check size={12} />
                  确认记住
                </button>
                <button
                  type="button"
                  className="gen-btn gen-btn--sm"
                  onClick={() => handleConfirm(entry, 'seasonal')}
                >
                  <Clock size={12} />
                  仅近期有效
                </button>
                <button
                  type="button"
                  className="gen-btn gen-btn--soft gen-btn--sm"
                  onClick={() => {
                    setEditingId(entry.id);
                    setEditDraft(entry.statement);
                  }}
                >
                  <Edit3 size={12} />
                  纠正
                </button>
                <button
                  type="button"
                  className="gen-btn gen-btn--ghost gen-btn--sm"
                  onClick={() => handleDismiss(entry)}
                >
                  <Trash2 size={12} />
                  忽略
                </button>
              </div>
            )}
          </div>
        );
      })}
    </CardChrome>
  );
}

export default MemoryCard;
