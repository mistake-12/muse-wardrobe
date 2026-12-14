import { BellOff, CalendarClock, Layers, ShieldCheck } from 'lucide-react';
import { sanitizePlainText } from '../actionRegistry.ts';
import type {
  CardActionDescriptor,
  CardDensity,
  CardLifecycleStatus,
  DispatchedCardActionEvent,
  EntrySurface,
  TaskCardEntity,
  WorkspaceAnchorContext,
} from '../types.ts';
import { CardShell, formatTimestampLabel } from './CardShell.tsx';

const TASK_KIND_LABELS: Record<TaskCardEntity['taskKind'], string> = {
  morning_brief: '每日晨间自有穿搭提案',
  weekly_buyer: '每周买手精挑订阅',
  long_term_hunt: '长期找衣条件委托',
  dream_history_review: '全历史会话分批整理 (Dream)',
  async_trend_research: '异步风格采样研究',
};

const TASK_STATE_LABELS: Record<TaskCardEntity['taskState'], string> = {
  draft_awaiting_confirm: '草案待确认（确认前不自动运行或扣费）',
  active: '已启用（幂等单调度保护）',
  running_batched: '分批运行中（支持中断断点恢复）',
  paused: '已暂停（发送前复核，0 外发）',
  completed: '执行完成',
  failed: '执行失败（已停止自动重试）',
  revoked: '已撤销授权（发送前拦截 · 0 推送）',
};

export interface TaskCardProps {
  cardId: string;
  rev: number;
  status: CardLifecycleStatus;
  entity: TaskCardEntity;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  actions?: CardActionDescriptor[];
  onAction?: (event: DispatchedCardActionEvent) => void;
}

export function TaskCard({
  cardId,
  rev,
  status,
  entity,
  surface,
  density,
  workspaceContext,
  actions,
  onAction,
}: TaskCardProps) {
  const isRevokedOrPaused =
    entity.taskState === 'revoked' || entity.taskState === 'paused';

  return (
    <CardShell
      cardId={cardId}
      cardType="TaskCard"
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
          <CalendarClock size={11} aria-hidden="true" />
          <span>{TASK_KIND_LABELS[entity.taskKind]}</span>
        </span>
      }
    >
      <div
        className={`dc-banner ${
          entity.taskState === 'draft_awaiting_confirm'
            ? 'dc-banner--accent'
            : isRevokedOrPaused
              ? 'dc-banner--warn'
              : entity.taskState === 'failed'
                ? 'dc-banner--danger'
                : 'dc-banner--owned'
        }`}
        data-task-state={entity.taskState}
      >
        {isRevokedOrPaused ? (
          <BellOff size={15} aria-hidden="true" />
        ) : (
          <ShieldCheck size={15} aria-hidden="true" />
        )}
        <span>
          <strong>运行状态：</strong>
          {TASK_STATE_LABELS[entity.taskState]}
        </span>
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
          <strong>委托目标：</strong>
          {sanitizePlainText(entity.goalSummary, 160)}
        </div>
        <div>
          <strong>触发条件与频率：</strong>
          {sanitizePlainText(entity.triggerCondition, 100)} ·{' '}
          {sanitizePlainText(entity.frequencyLabel, 64)}（时区：
          {sanitizePlainText(entity.timezone, 32)}）
        </div>
        <div>
          <strong>下一次预计运行：</strong>
          {entity.nextRunAt
            ? formatTimestampLabel(entity.nextRunAt)
            : '无待触发计划'}
        </div>
        <div>
          <strong>送达渠道：</strong>
          {sanitizePlainText(entity.channelLabel, 64)}
        </div>
        <div>
          <strong>预算上限与预计消耗：</strong>
          {sanitizePlainText(entity.budgetCapLabel, 80)} ·{' '}
          {sanitizePlainText(entity.estimatedCostLabel, 80)}
        </div>
        <div>
          <strong>自动停止条件：</strong>
          {sanitizePlainText(entity.stopCondition, 120)}
        </div>
      </div>

      {entity.batchProgress && (
        <div
          style={{
            padding: '10px 12px',
            borderRadius: 10,
            border: '1px solid var(--dc-line-strong)',
            background: '#faf9f8',
            display: 'grid',
            gap: 5,
            fontSize: 12,
          }}
          data-dream-batches={entity.batchProgress.batchSizes.join('+')}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Layers size={14} aria-hidden="true" />
            <strong>
              分批清单进度（每批上限 100 · 合规会话共{' '}
              {entity.batchProgress.totalEligible} 条）：
            </strong>
          </div>
          <div>
            批次切分：{entity.batchProgress.batchSizes.join(' + ')} · 已完成{' '}
            {entity.batchProgress.completedBatches} /{' '}
            {entity.batchProgress.batchSizes.length} 批
            {typeof entity.batchProgress.interruptedAtBatch === 'number' && (
              <span style={{ color: 'var(--dc-warn-ink)', fontWeight: 600 }}>
                {' '}
                · 第 {entity.batchProgress.interruptedAtBatch} 批中断可从断点续跑
              </span>
            )}
          </div>
          <div style={{ fontSize: 11, color: 'var(--dc-owned-ink)' }}>
            跨账户隔离校验：
            {entity.batchProgress.ownerIsolationVerified
              ? '已通过（同代 Store 水位冻结 · 零跨户混入）'
              : '待核验'}
          </div>
        </div>
      )}

      {entity.lastResultSummary && (
        <div style={{ fontSize: 12 }}>
          <strong>最近一次结果：</strong>
          {sanitizePlainText(entity.lastResultSummary, 180)}
        </div>
      )}

      {entity.failureReason && (
        <div className="dc-banner dc-banner--danger" role="alert">
          <span>
            <strong>失败/中断原因：</strong>
            {sanitizePlainText(entity.failureReason, 220)}
          </span>
        </div>
      )}
    </CardShell>
  );
}
