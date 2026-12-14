import { BarChart3, Bookmark, CheckCircle2, HelpCircle } from 'lucide-react';
import { sanitizePlainText } from '../actionRegistry.ts';
import type {
  CardActionDescriptor,
  CardDensity,
  CardLifecycleStatus,
  DispatchedCardActionEvent,
  EntrySurface,
  ReportCardEntity,
  ReportRepresentativeLook,
  WorkspaceAnchorContext,
} from '../types.ts';
import { CardShell } from './CardShell.tsx';

const REPORT_KIND_LABELS: Record<ReportCardEntity['reportKind'], string> = {
  trend_research: '采样趋势研究',
  personal_style_profile: '个人风格档案',
  seasonal_review: '季度实穿复盘',
  growth_plan: '三个月风格进化计划',
};

const EVENT_CLASS_META: Record<
  ReportRepresentativeLook['eventClass'],
  { label: string; badgeClass: string }
> = {
  worn_verified: {
    label: '已确认实穿（计入穿着次数）',
    badgeClass: 'dc-badge--owned',
  },
  saved_only: {
    label: '仅收藏/试穿（不计入实穿次数）',
    badgeClass: 'dc-badge--candidate',
  },
  no_record: {
    label: '暂无反馈记录（不等同于未穿过）',
    badgeClass: 'dc-badge--neutral',
  },
};

export interface ReportCardProps {
  cardId: string;
  rev: number;
  status: CardLifecycleStatus;
  entity: ReportCardEntity;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  actions?: CardActionDescriptor[];
  onAction?: (event: DispatchedCardActionEvent) => void;
}

export function ReportCard({
  cardId,
  rev,
  status,
  entity,
  surface,
  density,
  workspaceContext,
  actions,
  onAction,
}: ReportCardProps) {
  return (
    <CardShell
      cardId={cardId}
      cardType="ReportCard"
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
          <BarChart3 size={11} aria-hidden="true" />
          <span>{REPORT_KIND_LABELS[entity.reportKind]}</span>
        </span>
      }
    >
      <div className="dc-spend-strip" aria-label="报告样本与统计分母">
        <div>
          <span className="dc-eyebrow">
            时间窗：{sanitizePlainText(entity.timeWindowLabel, 48)}
          </span>
          <div style={{ marginTop: 4, fontSize: 13 }}>
            样本量：<strong>{entity.sampleSize}</strong> 条
            {typeof entity.deduplicatedAuthorCount === 'number' && (
              <span>（去重后独立作者 {entity.deduplicatedAuthorCount} 人）</span>
            )}
          </div>
        </div>
        <div className="dc-spend-meta">
          <span>覆盖度：{sanitizePlainText(entity.coverageLabel, 64)}</span>
        </div>
      </div>

      <div className="dc-banner dc-banner--neutral">
        <span>
          <strong>统计口径与分母：</strong>
          {sanitizePlainText(entity.metricDenominator, 220)}
        </span>
      </div>

      {entity.keyConclusions.length > 0 && (
        <div className="dc-editorial-notes">
          <strong>重点结论：</strong>
          <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
            {entity.keyConclusions.map((item, index) => (
              <li key={index}>{sanitizePlainText(item, 180)}</li>
            ))}
          </ul>
        </div>
      )}

      {entity.representativeLooks.length > 0 && (
        <div style={{ display: 'grid', gap: 7 }} aria-label="代表搭配与实穿事件区分">
          <strong style={{ fontSize: 12 }}>代表搭配与穿着事件分类（M28）：</strong>
          {entity.representativeLooks.map((look) => {
            const eventInfo = EVENT_CLASS_META[look.eventClass];
            return (
              <div
                key={look.id}
                style={{
                  padding: '9px 11px',
                  borderRadius: 9,
                  background: 'var(--dc-mat)',
                  border: '1px solid var(--dc-line)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                }}
              >
                <div>
                  <strong>{sanitizePlainText(look.title, 48)}</strong>
                  <div style={{ fontSize: 11, color: 'var(--dc-muted)', marginTop: 2 }}>
                    搭配公式：{sanitizePlainText(look.formula, 90)}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span className={`dc-badge ${eventInfo.badgeClass}`}>
                    {look.eventClass === 'worn_verified' ? (
                      <CheckCircle2 size={10} aria-hidden="true" />
                    ) : look.eventClass === 'saved_only' ? (
                      <Bookmark size={10} aria-hidden="true" />
                    ) : (
                      <HelpCircle size={10} aria-hidden="true" />
                    )}
                    <span>{eventInfo.label}</span>
                  </span>
                  {typeof look.wearCount === 'number' &&
                    look.eventClass === 'worn_verified' && (
                      <strong style={{ fontSize: 12 }}>
                        实穿 {look.wearCount} 次
                      </strong>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {entity.evidenceSummary.length > 0 && (
        <details className="dc-details-toggle">
          <summary>查看结构化证据明细（{entity.evidenceSummary.length} 项）</summary>
          <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 12 }}>
            {entity.evidenceSummary.map((ev, idx) => (
              <li key={idx}>
                <strong>{sanitizePlainText(ev.label, 36)}：</strong>
                {sanitizePlainText(ev.value, 96)}（来源：
                {sanitizePlainText(ev.sourceNote, 64)}）
              </li>
            ))}
          </ul>
        </details>
      )}

      {entity.limitations.length > 0 && (
        <div className="dc-banner dc-banner--warn">
          <span>
            <strong>采样与统计局限：</strong>
            {entity.limitations.map((l) => sanitizePlainText(l, 120)).join('；')}
          </span>
        </div>
      )}

      <div style={{ fontSize: 12 }}>
        <strong>建议下一步：</strong>
        {sanitizePlainText(entity.nextStepLabel, 180)}
      </div>
    </CardShell>
  );
}
