import { useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Calendar,
  Check,
  CheckSquare,
  RefreshCw,
  Square,
} from 'lucide-react';
import type {
  CalendarCard as CalendarCardType,
  GenerativeCardAction,
} from '../../types/muse2';
import { CardChrome } from '../CardChrome';
import { SLOT_LABELS, sanitizePlainText } from '../utils';

export type CalendarCardProps = {
  card: CalendarCardType;
  onAction?: (action: GenerativeCardAction, card: CalendarCardType) => void;
  onRetry?: () => void;
  compact?: boolean;
};

export function CalendarCard({
  card,
  onAction,
  onRetry,
  compact = false,
}: CalendarCardProps) {
  const data = card.data;
  const days = Array.isArray(data?.days) ? data.days : [];
  const capsule = data?.packingCapsule || null;

  const [selectedDate, setSelectedDate] = useState<string>(days[0]?.date || '');
  const [packedOverrides, setPackedOverrides] = useState<Record<string, boolean>>(
    {},
  );
  const emit = (action: GenerativeCardAction) => onAction?.(action, card);

  const activeDay = days.find((d) => d.date === selectedDate) || days[0];
  const isTravel = data?.mode === 'travel_packing';

  const checklist = capsule?.checklist || [];
  const packedCount = checklist.filter((item) =>
    item.garmentId in packedOverrides
      ? packedOverrides[item.garmentId]
      : item.packed,
  ).length;

  return (
    <CardChrome
      cardType="CalendarCard"
      kicker={
        isTravel
          ? 'SMART TRAVEL PACKING · 胶囊行李规划'
          : 'WEEKLY OUTFIT CALENDAR · 一周衣历'
      }
      title={
        isTravel && capsule
          ? `${sanitizePlainText(capsule.destination, 24)} ${capsule.daysCount} 天 · 仅带 ${capsule.totalGarmentCount} 件行李`
          : card.title || '一周穿搭排期'
      }
      subtitle={data?.rangeLabel || card.subtitle}
      serifTitle
      compact={compact}
      status={
        card.status === 'ready' && days.length === 0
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
              {isTravel ? <Briefcase size={10} /> : <Calendar size={10} />}
              共 {days.length} 天排期
            </span>
            {capsule && (
              <span className="gen-pill gen-pill--owned gen-tabular">
                已打包 {packedCount} / {checklist.length} 件
              </span>
            )}
          </>
        ) : undefined
      }
      footer={
        activeDay ? (
          <>
            <button
              type="button"
              className="gen-btn gen-btn--primary"
              onClick={() =>
                emit({
                  id: 'adopt_draft',
                  label: isTravel ? '确认出行排期' : '采纳本周排期',
                  variant: 'primary',
                  targetRef: card.entityRef || card.id,
                  payload: {
                    mode: data.mode,
                    rangeLabel: data.rangeLabel,
                    daysCount: days.length,
                  },
                })
              }
            >
              <Check size={13} />
              {isTravel ? '确认出行排期' : '采纳排期'}
            </button>

            <button
              type="button"
              className="gen-btn"
              onClick={() =>
                emit({
                  id: 'swap_item',
                  label: `只换${activeDay.weekdayLabel}这套`,
                  variant: 'secondary',
                  targetRef: activeDay.outfitId || activeDay.date,
                  payload: {
                    date: activeDay.date,
                    weekdayLabel: activeDay.weekdayLabel,
                    outfitTitle: activeDay.outfitTitle,
                  },
                })
              }
            >
              <RefreshCw size={13} />
              只换这一天
            </button>

            <button
              type="button"
              className="gen-btn gen-btn--soft"
              onClick={() =>
                emit({
                  id: 'ask_lumi',
                  label: '交给 Lumi 调整',
                  variant: 'secondary',
                  payload: {
                    prompt: `帮我调整${activeDay.weekdayLabel}（${activeDay.sceneLabel}）的穿搭排期。`,
                  },
                })
              }
            >
              调整行程
            </button>
          </>
        ) : undefined
      }
      footnote={
        data && (
          <>
            <span>时区：{sanitizePlainText(data.timezone, 32)}</span>
            <span>整周采纳前可单独替换任意一天</span>
          </>
        )
      }
    >
      {days.length > 0 && (
        <>
          {/* Day Selector Strip */}
          <div className="gen-cal-days" role="tablist" aria-label="逐日穿搭排期">
            {days.map((day) => {
              const active = day.date === activeDay?.date;
              return (
                <button
                  key={day.date}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`gen-cal-day-pill ${active ? 'is-active' : ''}`}
                  onClick={() => {
                    setSelectedDate(day.date);
                    emit({
                      id: 'select_calendar_day',
                      label: day.weekdayLabel,
                      targetRef: day.date,
                      payload: {
                        date: day.date,
                        weekdayLabel: day.weekdayLabel,
                        outfitId: day.outfitId,
                      },
                    });
                  }}
                >
                  <small>{sanitizePlainText(day.weekdayLabel, 10)}</small>
                  <strong>{sanitizePlainText(day.date.slice(5), 10)}</strong>
                  {day.confirmed && (
                    <span style={{ fontSize: 9, opacity: 0.85 }}>已定</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Day Detail Panel */}
          {activeDay && (
            <div className="gen-editorial-note">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginBottom: 6,
                }}
              >
                <strong>
                  {sanitizePlainText(activeDay.weekdayLabel, 12)} ·{' '}
                  {sanitizePlainText(activeDay.sceneLabel, 30)}
                </strong>
                {activeDay.weatherSummary && (
                  <span className="gen-pill gen-pill--neutral">
                    {sanitizePlainText(activeDay.weatherSummary, 24)}
                  </span>
                )}
              </div>

              <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 7 }}>
                {sanitizePlainText(activeDay.outfitTitle, 56)}
              </div>

              <div className="gen-badge-row">
                {activeDay.itemNames.map((name, idx) => (
                  <span
                    key={`${activeDay.date}-${idx}`}
                    className="gen-pill gen-pill--owned"
                  >
                    {sanitizePlainText(name, 28)}
                  </span>
                ))}
              </div>

              {activeDay.conflictNote && (
                <div
                  className="gen-status-banner gen-status-banner--warning"
                  style={{ marginTop: 8 }}
                >
                  <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{sanitizePlainText(activeDay.conflictNote, 140)}</span>
                </div>
              )}
            </div>
          )}

          {/* Smart Travel Packing Checklist & Garment Reuse Badges */}
          {capsule && checklist.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span className="gen-card-kicker">
                  胶囊行李清单（点击勾选已装入）
                </span>
                <span className="gen-card-subtitle" style={{ margin: 0 }}>
                  高频复用减重
                </span>
              </div>
              <div className="gen-packing-list">
                {checklist.map((item) => {
                  const packed =
                    item.garmentId in packedOverrides
                      ? packedOverrides[item.garmentId]
                      : item.packed;
                  return (
                    <button
                      key={item.garmentId}
                      type="button"
                      aria-pressed={packed}
                      className={`gen-packing-item ${packed ? 'is-packed' : ''}`}
                      onClick={() =>
                        setPackedOverrides((prev) => ({
                          ...prev,
                          [item.garmentId]: !packed,
                        }))
                      }
                    >
                      {packed ? (
                        <CheckSquare size={14} style={{ flexShrink: 0 }} />
                      ) : (
                        <Square size={14} style={{ flexShrink: 0 }} />
                      )}
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontWeight: 550,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {sanitizePlainText(item.name, 24)}
                        </div>
                        <small style={{ fontSize: 10, opacity: 0.8 }}>
                          {SLOT_LABELS[item.category]} · 复用 {item.reuseCount} 次
                        </small>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </CardChrome>
  );
}

export default CalendarCard;
