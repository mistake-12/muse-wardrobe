import { useState } from 'react';
import {
  Bell,
  Check,
  Clock,
  Pause,
  Play,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  formatFenYuan,
  type GenerativeCardAction,
  type TaskCard as TaskCardType,
} from '../../types/muse2';
import { CardChrome, SafeCardImage } from '../CardChrome';
import { formatShortTimestamp, sanitizePlainText } from '../utils';

export type TaskCardProps = {
  card: TaskCardType;
  onAction?: (action: GenerativeCardAction, card: TaskCardType) => void;
  onRetry?: () => void;
  compact?: boolean;
};

export function TaskCard({
  card,
  onAction,
  onRetry,
  compact = false,
}: TaskCardProps) {
  const data = card.data;
  const schedule = data?.schedule || null;
  const [localPaused, setLocalPaused] = useState<boolean | null>(null);
  const paused = localPaused !== null ? localPaused : Boolean(schedule?.paused);
  const emit = (action: GenerativeCardAction) => onAction?.(action, card);

  const matched = schedule?.matchedProductPreview || null;

  return (
    <CardChrome
      cardType="TaskCard"
      kicker={
        data?.taskKind === 'delegation'
          ? '长期找衣委托'
          : data?.taskKind === 'deep_research'
            ? '研究进度'
            : '穿搭定时提醒'
      }
      title={schedule?.title || card.title}
      subtitle={schedule && schedule.goal === schedule.title ? undefined : schedule?.goal || card.subtitle}
      serifTitle
      compact={compact}
      status={
        card.status === 'ready' && !schedule && !data?.stages?.length
          ? 'empty'
          : card.stale
            ? 'stale'
            : card.status
      }
      statusMessage={card.riskNotice || undefined}
      onRetry={onRetry}
      badges={
        schedule ? (
          <>
            <span
              className={`gen-pill ${
                paused ? 'gen-pill--wishlist' : 'gen-pill--owned'
              }`}
            >
              {paused ? '已暂停' : '运行中'}
            </span>
            {schedule.budgetCapFen != null && (
              <span className="gen-pill gen-pill--candidate gen-tabular">
                预算上限 {formatFenYuan(schedule.budgetCapFen)}
              </span>
            )}
            <span className="gen-pill gen-pill--neutral">
              <Bell size={10} />
              {schedule.channel === 'push_authorized' ? '推送 + 站内' : '仅站内提醒'}
            </span>
          </>
        ) : undefined
      }
      footer={
        schedule ? (
          <>
            <button
              type="button"
              className="gen-btn gen-btn--primary"
              onClick={() =>
                emit({
                  id: 'run_schedule_now',
                  label: '立即检查',
                  variant: 'primary',
                  targetRef: schedule.id,
                  payload: {
                    scheduleId: schedule.id,
                    itemName: schedule.title,
                  },
                })
              }
            >
              <RefreshCw size={13} />
              立即检查
            </button>

            <button
              type="button"
              className="gen-btn"
              onClick={() => {
                const nextPaused = !paused;
                setLocalPaused(nextPaused);
                emit({
                  id: 'toggle_schedule',
                  label: nextPaused ? '暂停' : '恢复运行',
                  variant: 'secondary',
                  targetRef: schedule.id,
                  payload: {
                    scheduleId: schedule.id,
                    itemName: schedule.title,
                    paused: nextPaused,
                  },
                });
              }}
            >
              {paused ? <Play size={13} /> : <Pause size={13} />}
              {paused ? '恢复' : '暂停'}
            </button>

            <button
              type="button"
              className="gen-btn gen-btn--soft"
              onClick={() =>
                emit({
                  id: 'edit_schedule',
                  label: '编辑条件',
                  variant: 'secondary',
                  targetRef: schedule.id,
                  payload: {
                    scheduleId: schedule.id,
                    itemName: schedule.title,
                    budgetCapFen: schedule.budgetCapFen,
                    constraints: schedule.constraints,
                  },
                })
              }
            >
              <SlidersHorizontal size={13} />
              编辑条件
            </button>
          </>
        ) : undefined
      }
      footnote={
        schedule && (
          <>
            <span>
              {sanitizePlainText(
                data.stopCondition || (data.taskKind === 'schedule'
                  ? '按计划运行，可在「我的 · 定时提醒」查看结果或暂停。'
                  : '无符合条件的新匹配时不打扰，随时可暂停或取消。'),
                100,
              )}
            </span>
            <span>时区：{sanitizePlainText(schedule.timezone, 30)}</span>
          </>
        )
      }
    >
      {schedule && (
        <>
          <div className="gen-task-meta-grid">
            <div className="gen-task-meta-cell">
              <small>执行频率</small>
              <strong>{sanitizePlainText(schedule.cadenceLabel, 32)}</strong>
            </div>
            <div className="gen-task-meta-cell">
              <small>下次执行</small>
              <strong className="gen-tabular">
                {paused
                  ? '暂停中'
                  : formatShortTimestamp(schedule.nextRunAt)}
              </strong>
            </div>
          </div>

          {schedule.constraints.length > 0 && (
            <div className="gen-badge-row" aria-label="委托约束条件">
              {schedule.constraints.map((c) => (
                <span key={c} className="gen-pill gen-pill--neutral">
                  {sanitizePlainText(c, 36)}
                </span>
              ))}
            </div>
          )}

          {schedule.lastRunSummary && (
            <div className="gen-editorial-note">
              <Clock size={12} style={{ verticalAlign: 'middle', marginRight: 5 }} />
              <strong>最近巡检：</strong>
              {sanitizePlainText(schedule.lastRunSummary, 160)}
            </div>
          )}

          {matched && (
            <div className="gen-afterbuy" style={{ padding: 11 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 8,
                }}
              >
                <span className="gen-pill gen-pill--candidate">
                  <Sparkles size={10} /> 命中委托条件
                </span>
                <span className="gen-pill gen-pill--owned gen-tabular">
                  衣橱增益 +{matched.wardrobeGain.unlockedOutfitCount} 套
                </span>
              </div>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                <div
                  style={{
                    width: 58,
                    height: 68,
                    borderRadius: 9,
                    overflow: 'hidden',
                    background: 'var(--gen-stone)',
                    flexShrink: 0,
                  }}
                >
                  <SafeCardImage src={matched.imageUrls[0]} alt={matched.title} />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <strong style={{ fontSize: 12.5, display: 'block' }}>
                    {sanitizePlainText(matched.title, 48)}
                  </strong>
                  <div
                    className="gen-tabular"
                    style={{
                      fontFamily: 'var(--gen-serif)',
                      fontSize: 17,
                      color: 'var(--gen-wine)',
                      marginTop: 2,
                    }}
                  >
                    {formatFenYuan(matched.priceFen)}
                  </div>
                  <div className="gen-badge-row" style={{ marginTop: 6 }}>
                    <button
                      type="button"
                      className="gen-btn gen-btn--primary gen-btn--sm"
                      onClick={() =>
                        emit({
                          id: 'open_product',
                          label: '查看命中商品',
                          targetRef: matched.id,
                          payload: { productId: matched.id, itemName: matched.title },
                        })
                      }
                    >
                      查看商品
                    </button>
                    <button
                      type="button"
                      className="gen-btn gen-btn--sm gen-btn--soft"
                      onClick={() =>
                        emit({
                          id: 'try_on',
                          label: '试穿这件',
                          targetRef: matched.id,
                          payload: { productId: matched.id, itemName: matched.title },
                        })
                      }
                    >
                      试穿
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {data?.stages && data.stages.length > 0 && (
        <div className="gen-stage-list">
          {data.stages.map((st) => (
            <span
              key={st.id}
              className={`gen-stage-chip ${
                st.status === 'done'
                  ? 'is-done'
                  : st.status === 'running'
                    ? 'is-running'
                    : ''
              }`}
            >
              {st.status === 'done' && <Check size={11} />}
              {sanitizePlainText(st.label, 28)}
            </span>
          ))}
        </div>
      )}
    </CardChrome>
  );
}

export default TaskCard;
