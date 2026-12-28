import { useState, type ReactNode } from 'react';
import {
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Luggage,
  MessageSquareHeart,
  Sparkles,
} from 'lucide-react';
import TodayHome from '../components/TodayHome.tsx';
import type { CanvasLayout } from '../components/StyleStudio.tsx';
import type { Garment, Outfit, Slot } from '../data.ts';
import type {
  CalendarCardData,
  MuseOutfit,
  WeatherCardData,
} from '../types/muse2.ts';
import type { DataProvenance } from './muse2Fixtures.ts';

const WEAR_FEEDBACK_OPTIONS = [
  { id: 'comfy_perfect', label: '舒适刚刚好', fitTag: 'just_right' as const },
  { id: 'cool_evening', label: '傍晚偏凉需加围巾', fitTag: 'just_right' as const },
  { id: 'waist_tight', label: '裤腰略紧', fitTag: 'waist_tight' as const },
  { id: 'shoulder_great', label: '肩线比例很满意', fitTag: 'just_right' as const },
  { id: 'repeat_again', label: '下次见客户继续穿', fitTag: 'just_right' as const },
];

const DEFAULT_SCHEDULE_EXAMPLES = [
  {
    id: 'sched-morning-weather',
    time: '每天 07:30',
    title: '晨间天气穿搭提醒',
    desc: '结合当日气温与日程，提前备好 1 套衣橱穿搭建议',
    enabled: true,
    prompt: '帮我设置每天早上 7:30 根据天气推送一套今日通勤穿搭',
  },
  {
    id: 'sched-weekend-plan',
    time: '每周五 18:00',
    title: '周末出行灵感整理',
    desc: '按周末天气与休闲场景，提前整理 2 套松弛感搭配',
    enabled: true,
    prompt: '帮我安排每周五晚上整理两套周末休闲穿搭方案',
  },
  {
    id: 'sched-coat-watch',
    time: '长期关注',
    title: '百搭羊毛外套留意',
    desc: '持续留意能与我现有西裤和针织衫搭配的浅色外套',
    enabled: false,
    prompt: '帮我持续留意适合搭配我衣橱里灰褐长裤的浅色羊毛外套',
  },
];

export interface TodayHubProps {
  live: boolean;
  onCare?: () => void;
  changes?: ReactNode;
  provenance: DataProvenance;
  briefing: WeatherCardData;
  alternatives: MuseOutfit[];
  weeklyCalendar: CalendarCardData;
  travelCapsule: CalendarCardData;
  outfit: Outfit;
  items: Garment[];
  scene: string;
  confirmed: boolean;
  customized: boolean;
  layout?: CanvasLayout;
  renderItem: (g: Garment, className?: string) => ReactNode;
  onPick: (slot?: Slot) => void;
  onEdit: () => void;
  onSave: () => void;
  onConfirm: () => void;
  onTryOn: (targetOutfit?: MuseOutfit) => void;
  onCloset: () => void;
  onScene: (scene: string) => void;
  onRestoreScene: () => void;
  onInspiration: () => void;
  onAskLumi: (prompt?: string) => void;
  onOpenSizeConsultant: () => void;
  onAdoptBriefingOutfit: (target: MuseOutfit) => void;
  onSubmitWearFeedback: (feedbackId: string, label: string) => void;
  recordedFeedbackIds: string[];
  feed?: ReactNode;
  recommendations?: ReactNode;
  aiStatus?: string;
}

export function TodayHub({
  live,
  onCare,
  changes,
  weeklyCalendar,
  travelCapsule,
  outfit,
  items,
  scene,
  confirmed,
  customized,
  layout,
  renderItem,
  onPick,
  onEdit,
  onSave,
  onConfirm,
  onTryOn,
  onCloset,
  onScene,
  onRestoreScene,
  onInspiration,
  onAskLumi,
  onSubmitWearFeedback,
  recordedFeedbackIds,
  feed,
  recommendations,
  aiStatus,
}: TodayHubProps) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMode, setCalendarMode] = useState<'weekly' | 'travel_packing'>('weekly');
  const [packedIds, setPackedIds] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      (travelCapsule.packingCapsule?.checklist || []).map((c) => [c.garmentId, c.packed]),
    ),
  );
  const [scheduleEnabled, setScheduleEnabled] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(DEFAULT_SCHEDULE_EXAMPLES.map((s) => [s.id, s.enabled])),
  );

  const togglePacked = (id: string) =>
    setPackedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const toggleSchedule = (id: string) =>
    setScheduleEnabled((prev) => ({ ...prev, [id]: !prev[id] }));

  const packedCount = Object.values(packedIds).filter(Boolean).length;
  const totalPackCount = travelCapsule.packingCapsule?.checklist.length || 7;

  return (
    <div className="m2-today-wrapper">
      {/* Primary Hero: Original 3-Scene Interactive Flatlay Outfit Canvas */}
      <div className="m2-preserved-today">
        <TodayHome
          live={live}
          onCare={onCare}
          changes={changes}
          outfit={outfit}
          items={items}
          scene={scene}
          layout={layout}
          confirmed={confirmed}
          renderItem={renderItem}
          onPick={onPick}
          onEdit={onEdit}
          onSave={onSave}
          onConfirm={onConfirm}
          onTryOn={() => onTryOn()}
          onCloset={onCloset}
          onScene={onScene}
          customized={customized}
          onRestoreScene={onRestoreScene}
          onInspiration={onInspiration}
          onAI={() => onAskLumi()}
          aiStatus={aiStatus}
          feed={feed}
        />
      </div>

      {/* Secondary Planning & Feedback Cards Below Main Canvas */}
      <div className="m2-surface" style={{ paddingTop: 4 }}>
        {recommendations}
        {/* Scheduled Outfit Tasks (clean examples ready to toggle or customize) */}
        {!live && <section className="m2-card paper" aria-label="定时穿搭计划">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <Clock size={15} style={{ color: 'var(--m2-wine)' }} />
              <strong style={{ fontSize: 13 }}>定时穿搭计划</strong>
            </div>
            <button
              type="button"
              className="m2-btn sm ghost"
              style={{ fontSize: 11, padding: '2px 8px' }}
              onClick={() => onAskLumi('帮我新建一个定时穿搭提醒')}
            >
              + 新建
            </button>
          </div>

          <div style={{ display: 'grid', gap: 8 }}>
            {DEFAULT_SCHEDULE_EXAMPLES.map((task) => {
              const on = Boolean(scheduleEnabled[task.id]);
              return (
                <div
                  key={task.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '10px 11px',
                    borderRadius: 13,
                    background: 'var(--m2-stone)',
                    border: '1px solid var(--m2-line)',
                  }}
                >
                  <button
                    type="button"
                    style={{ flex: 1, minWidth: 0, textAlign: 'left' }}
                    onClick={() => onAskLumi(task.prompt)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className={`m2-badge ${on ? 'wine' : ''}`}>{task.time}</span>
                      <strong style={{ fontSize: 12.5, color: 'var(--m2-ink)' }}>{task.title}</strong>
                    </div>
                    <small style={{ display: 'block', fontSize: 11, color: 'var(--m2-muted)', marginTop: 4 }}>
                      {task.desc}
                    </small>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={`${on ? '暂停' : '开启'}${task.title}`}
                    className={`m2-btn sm ${on ? 'soft' : 'secondary'}`}
                    style={{ flexShrink: 0, minWidth: 52 }}
                    onClick={() => toggleSchedule(task.id)}
                  >
                    {on ? '已开' : '暂停'}
                  </button>
                </div>
              );
            })}
          </div>
        </section>}

        {/* Collapsible 7-Day Outfit Calendar & Smart Travel Packing */}
        <section className="m2-card paper" aria-label="一周穿搭日历与旅行打包">
          <button
            type="button"
            onClick={() => setCalendarOpen((v) => !v)}
            aria-expanded={calendarOpen}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              textAlign: 'left',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span
                className="m2-badge wine"
                style={{ width: 34, height: 34, padding: 0, justifyContent: 'center' }}
              >
                <Calendar size={16} />
              </span>
              <div>
                <strong style={{ display: 'block', fontSize: 14 }}>
                  一周穿搭日历 &amp; 旅行打包
                </strong>
                <small style={{ fontSize: 11, color: 'var(--m2-muted)' }}>
                  {weeklyCalendar.rangeLabel || '本周穿搭安排'} · 含 5 天 7 件行李方案
                </small>
              </div>
            </div>
            {calendarOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
          </button>

          {calendarOpen && (
            <div style={{ marginTop: 14 }}>
              <div className="m2-rail" role="tablist" aria-label="日历模式">
                <button
                  type="button"
                  role="tab"
                  aria-selected={calendarMode === 'weekly'}
                  className={`m2-pill${calendarMode === 'weekly' ? ' active' : ''}`}
                  onClick={() => setCalendarMode('weekly')}
                >
                  <Calendar size={12} />
                  一周衣历
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={calendarMode === 'travel_packing'}
                  className={`m2-pill wine-active${calendarMode === 'travel_packing' ? ' active' : ''}`}
                  onClick={() => setCalendarMode('travel_packing')}
                >
                  <Luggage size={12} />
                  5 天 · 7 件行李
                </button>
              </div>

              {calendarMode === 'weekly' ? (
                <div style={{ marginTop: 6 }}>
                  {(weeklyCalendar.days || []).map((day, idx) => {
                    const sceneText = day.sceneLabel || '日常';
                    const weekdayText = day.weekdayLabel || (day.date ? day.date.slice(5) : `第${idx + 1}天`);
                    const titleText = day.outfitTitle || '待定穿搭方案';
                    const weatherText =
                      day.weatherSummary && day.weatherSummary.toLowerCase() !== 'unknown'
                        ? day.weatherSummary
                        : '天气舒适';
                    return (
                      <div className="m2-calendar-day" key={day.date || idx}>
                        <div className="m2-day-pill">
                          <strong>{weekdayText}</strong>
                          <span>{sceneText.slice(0, 4)}</span>
                        </div>
                        <div className="m2-day-body">
                          <strong>{titleText}</strong>
                          <small>
                            {weatherText}
                            {day.conflictNote ? ` · ${day.conflictNote}` : ''}
                          </small>
                        </div>
                        <button
                          type="button"
                          className={`m2-btn sm ${day.confirmed ? 'soft' : 'secondary'}`}
                          onClick={() =>
                            onAskLumi(
                              `帮我优化${weekdayText}（${sceneText}，${weatherText}）的穿搭：${titleText}`,
                            )
                          }
                        >
                          {day.confirmed ? '已定' : '微调'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div style={{ marginTop: 8 }}>
                  <div className="m2-alert-bar sage">
                    <Luggage size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>
                      {travelCapsule.rangeLabel} · 已勾选 {packedCount}/{totalPackCount} 件，平均每件复用 2.4 次。
                    </span>
                  </div>
                  <div style={{ display: 'grid', gap: 6, marginBottom: 12 }}>
                    {(travelCapsule.packingCapsule?.checklist || []).map((item) => {
                      const checked = Boolean(packedIds[item.garmentId]);
                      return (
                        <button
                          key={item.garmentId}
                          type="button"
                          onClick={() => togglePacked(item.garmentId)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '9px 11px',
                            borderRadius: 12,
                            border: '1px solid var(--m2-line)',
                            background: checked ? 'var(--m2-sage-soft)' : 'var(--m2-stone)',
                            fontSize: 12,
                            textAlign: 'left',
                          }}
                        >
                          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span
                              className={`m2-milestone-dot${checked ? ' done' : ''}`}
                              style={{ width: 18, height: 18, marginTop: 0 }}
                            >
                              <Check size={11} />
                            </span>
                            <strong style={{ fontWeight: 600 }}>{item.name}</strong>
                          </span>
                          <span className="m2-badge">复用 {item.reuseCount} 次</span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="m2-btn full soft"
                    onClick={() =>
                      onAskLumi('帮我规划下周 5 天出行的 7 件胶囊行李清单和每日穿搭')
                    }
                  >
                    <Sparkles size={14} />
                    让 Lumi 重排胶囊行李
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 1-Tap Wear Comfort & Fit Feedback */}
        <section className="m2-card paper" aria-label={live ? "当前搭配实穿反馈" : "昨日实穿感受"} style={{ marginBottom: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <MessageSquareHeart size={15} style={{ color: 'var(--m2-wine)' }} />
            <strong style={{ fontSize: 13 }}>{live ? '当前搭配实穿反馈' : '昨日实穿感受'}</strong>
          </div>
          <p className="m2-subtitle" style={{ marginTop: 4 }}>
            {live ? '穿过当前这套后可记录感受，并将反馈用于风格记忆与报告。' : '轻点 1 下记录昨日穿搭的舒适度。'}
          </p>
          <div className="m2-feedback-chips">
            {WEAR_FEEDBACK_OPTIONS.map((opt) => {
              const recorded = recordedFeedbackIds.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`m2-chip-toggle${recorded ? ' selected' : ''}`}
                  aria-pressed={recorded}
                  onClick={() => onSubmitWearFeedback(opt.id, opt.label)}
                >
                  {recorded && <Check size={11} style={{ marginRight: 4, display: 'inline' }} />}
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
