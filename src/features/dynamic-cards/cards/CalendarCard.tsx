import { Calendar, CheckCircle2, Lock, TriangleAlert } from 'lucide-react';
import { sanitizePlainText } from '../actionRegistry.ts';
import type {
  CalendarCardEntity,
  CardActionDescriptor,
  CardDensity,
  CardLifecycleStatus,
  DispatchedCardActionEvent,
  EntrySurface,
  WorkspaceAnchorContext,
} from '../types.ts';
import { CardShell } from './CardShell.tsx';

export interface CalendarCardProps {
  cardId: string;
  rev: number;
  status: CardLifecycleStatus;
  entity: CalendarCardEntity;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  actions?: CardActionDescriptor[];
  onAction?: (event: DispatchedCardActionEvent) => void;
}

export function CalendarCard({
  cardId,
  rev,
  status,
  entity,
  surface,
  density,
  workspaceContext,
  actions,
  onAction,
}: CalendarCardProps) {
  const isUnauthorized = entity.calendarAuthState === 'unauthorized_manual';

  return (
    <CardShell
      cardId={cardId}
      cardType="CalendarCard"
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
          <Calendar size={11} aria-hidden="true" />
          <span>
            {sanitizePlainText(entity.timezone, 32)} · 周起始：
            {entity.weekStartsOn === 'monday' ? '周一' : '周日'}
          </span>
        </span>
      }
    >
      {isUnauthorized && (
        <div
          className="dc-banner dc-banner--warn"
          role="note"
          data-calendar-unauthorized="true"
        >
          <Lock size={15} aria-hidden="true" />
          <span>
            <strong>未授权访问个人日历：</strong>
            系统未读取且不展示任何私人日程标题或会议明细；以下仅为你手动指定的场合穿搭草稿。
          </span>
        </div>
      )}

      <div className="dc-banner dc-banner--owned">
        <span>{sanitizePlainText(entity.isolationNotice, 220)}</span>
      </div>

      {entity.days.length > 0 && (
        <div style={{ display: 'grid', gap: 8 }} role="list" aria-label="按日衣历安排">
          {entity.days.map((day) => (
            <div
              key={day.date}
              role="listitem"
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                background: day.availabilityConflict
                  ? 'var(--dc-warn-bg)'
                  : 'var(--dc-mat)',
                border: `1px solid ${
                  day.availabilityConflict
                    ? 'var(--dc-warn-border)'
                    : 'var(--dc-line)'
                }`,
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
              data-calendar-date={day.date}
            >
              <div style={{ display: 'grid', gap: 4, flex: '1 1 210px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <strong>
                    {sanitizePlainText(day.weekdayLabel, 12)} ·{' '}
                    {sanitizePlainText(day.date, 16)}
                  </strong>
                  {day.isToday && (
                    <span className="dc-badge dc-badge--locked">今日（独立保护）</span>
                  )}
                  <span className="dc-badge dc-badge--neutral">
                    {sanitizePlainText(day.occasionLabel, 36)}
                  </span>
                  {day.confirmed ? (
                    <span className="dc-badge dc-badge--owned">
                      <CheckCircle2 size={10} aria-hidden="true" />
                      <span>已核对</span>
                    </span>
                  ) : (
                    <span className="dc-badge dc-badge--candidate">待确认</span>
                  )}
                </div>

                <div style={{ fontSize: 12 }}>
                  {sanitizePlainText(day.lookSummary, 120)}
                  {day.lookVersionId ? ` (${day.lookVersionId})` : ''}
                </div>

                {day.itemBadges.length > 0 && (
                  <div style={{ fontSize: 11, color: 'var(--dc-muted)' }}>
                    衣物：{day.itemBadges.map((b) => sanitizePlainText(b, 32)).join(' · ')}
                  </div>
                )}

                {day.availabilityConflict && (
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: 'var(--dc-warn-ink)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <TriangleAlert size={12} aria-hidden="true" />
                    <span>
                      可用性冲突：{sanitizePlainText(day.availabilityConflict, 100)}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="dc-btn"
                onClick={() =>
                  onAction?.({
                    actionId: 'edit_calendar_day',
                    cardId,
                    cardType: 'CalendarCard',
                    targetRef: day.date,
                    versionRev: rev,
                    workspaceContext,
                    payload: {
                      date: day.date,
                      lookVersionId: day.lookVersionId ?? null,
                    },
                  })
                }
              >
                <span>仅改这一天</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </CardShell>
  );
}
