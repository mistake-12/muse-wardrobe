import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Luggage,
  MessageSquareHeart,
  RefreshCw,
  Ruler,
  Sparkles,
  Sun,
} from 'lucide-react';
import TodayHome from '../components/TodayHome.tsx';
import type { CanvasLayout } from '../components/StyleStudio.tsx';
import type { Garment, Outfit, Slot } from '../data.ts';
import type {
  CalendarCardData,
  MuseOutfit,
  WeatherCardData,
} from '../types/muse2.ts';
import { GarmentThumb } from './GarmentThumb.tsx';
import type { DataProvenance } from './muse2Fixtures.ts';

const WEAR_FEEDBACK_OPTIONS = [
  { id: 'comfy_perfect', label: '舒适刚刚好', fitTag: 'just_right' as const },
  { id: 'cool_evening', label: '傍晚偏凉需加围巾', fitTag: 'just_right' as const },
  { id: 'waist_tight', label: '裤腰略紧', fitTag: 'waist_tight' as const },
  { id: 'shoulder_great', label: '肩线比例很满意', fitTag: 'just_right' as const },
  { id: 'repeat_again', label: '下次见客户继续穿', fitTag: 'just_right' as const },
];

export interface TodayHubProps {
  live: boolean;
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
  aiStatus?: string;
}

export function TodayHub({
  live,
  provenance,
  briefing,
  alternatives,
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
  onOpenSizeConsultant,
  onAdoptBriefingOutfit,
  onSubmitWearFeedback,
  recordedFeedbackIds,
  feed,
  aiStatus,
}: TodayHubProps) {
  const [altIndex, setAltIndex] = useState(0);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMode, setCalendarMode] = useState<'weekly' | 'travel_packing'>('weekly');
  const [packedIds, setPackedIds] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(
      (travelCapsule.packingCapsule?.checklist || []).map((c) => [c.garmentId, c.packed]),
    ),
  );
  const [tempOverride, setTempOverride] = useState<number | null>(null);
  const [editingWeather, setEditingWeather] = useState(false);

  const activeBriefingOutfit = alternatives[altIndex % alternatives.length] || briefing.recommendedOutfit;
  const activeMaxTemp = tempOverride ?? briefing.tempMaxC;
  const activeMinTemp = tempOverride !== null ? Math.max(2, tempOverride - 7) : briefing.tempMinC;

  const togglePacked = (id: string) =>
    setPackedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const packedCount = Object.values(packedIds).filter(Boolean).length;
  const totalPackCount = travelCapsule.packingCapsule?.checklist.length || 7;

  return (
    <div className="m2-today-wrapper">
      {/* 07:00 Lumi Daily Stylist Briefing Card */}
      <div className="m2-surface" style={{ paddingBottom: 6 }}>
        <header className="m2-masthead">
          <div>
            <span className="m2-wordmark">
              muse<span>.</span>
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className={`m2-badge ${provenance === 'live' ? 'sage' : 'wine'}`}>
              {provenance === 'live' ? '云端衣橱' : 'MUSE 2.0 演示'}
            </span>
            <button
              type="button"
              className="m2-btn sm secondary"
              onClick={onOpenSizeConsultant}
              aria-label="打开尺码顾问"
            >
              <Ruler size={13} />
              尺码
            </button>
          </div>
        </header>

        <section className="m2-card featured" aria-label="07:00 Lumi 每日穿搭助理">
          <div className="m2-card-head">
            <div>
              <span className="m2-eyebrow">
                {briefing.timeLabel} LUMI 每日穿搭助理 · {briefing.dateLabel}
              </span>
              <h2 style={{ marginTop: 4 }}>{activeBriefingOutfit.title}</h2>
            </div>
            <button
              type="button"
              className="m2-badge"
              onClick={() => setEditingWeather((v) => !v)}
              aria-expanded={editingWeather}
            >
              {briefing.rainProbability && briefing.rainProbability >= 50 ? (
                <CloudRain size={12} />
              ) : (
                <Sun size={12} />
              )}
              <span className="m2-tabular">
                {briefing.city} {activeMinTemp}–{activeMaxTemp}°C
              </span>
            </button>
          </div>

          {editingWeather && (
            <div className="m2-card paper" style={{ padding: 11, marginBottom: 10 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--m2-muted)' }}>
                <span>手动校准今日最高气温</span>
                <strong className="m2-tabular" style={{ color: 'var(--m2-ink)' }}>
                  {activeMinTemp}–{activeMaxTemp}°C
                </strong>
              </div>
              <input
                type="range"
                min={5}
                max={32}
                value={activeMaxTemp}
                aria-label="调整今日最高气温"
                className="m2-slider-input"
                onChange={(e) => setTempOverride(Number(e.target.value))}
              />
            </div>
          )}

          <div className="m2-briefing-meta">
            <span className="m2-badge">
              <CloudRain size={11} />
              {briefing.condition}
            </span>
            {briefing.agendaSummary && (
              <span className="m2-badge wine">
                <Calendar size={11} />
                {briefing.agendaSummary}
              </span>
            )}
          </div>

          {briefing.materialWarnings.map((warning) => (
            <div className="m2-alert-bar" key={warning} role="note">
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{warning}</span>
            </div>
          ))}

          <div className="m2-mini-outfit-strip" aria-label="晨间推荐单品">
            {activeBriefingOutfit.items.slice(0, 5).map((piece) => (
              <div className="m2-mini-piece" key={`${activeBriefingOutfit.id}-${piece.slot}`}>
                <GarmentThumb src={piece.imageUrl} alt={piece.name} />
                <small>{piece.name.slice(0, 5)}</small>
              </div>
            ))}
          </div>

          <p className="m2-subtitle" style={{ marginTop: 4, color: 'var(--m2-ink-soft)' }}>
            {activeBriefingOutfit.rationale}
          </p>

          <div className="m2-btn-row stretch">
            <button
              type="button"
              className="m2-btn primary"
              onClick={() => onAdoptBriefingOutfit(activeBriefingOutfit)}
            >
              <Check size={14} />
              就穿这套
            </button>
            <button
              type="button"
              className="m2-btn secondary"
              onClick={() => setAltIndex((prev) => (prev + 1) % alternatives.length)}
            >
              <RefreshCw size={13} />
              换一套 ({(altIndex % alternatives.length) + 1}/{alternatives.length})
            </button>
          </div>
          <div className="m2-btn-row stretch" style={{ marginTop: 8 }}>
            <button
              type="button"
              className="m2-btn soft"
              onClick={() => onTryOn(activeBriefingOutfit)}
            >
              <Sparkles size={13} />
              查看上身效果
            </button>
            <button
              type="button"
              className="m2-btn ghost"
              onClick={() =>
                onAskLumi(
                  `针对今天的「${briefing.agendaSummary || '日常出行'}」和 ${activeMinTemp}–${activeMaxTemp}°C 天气，我想微调「${activeBriefingOutfit.title}」，保留外套换一种内搭思路。`,
                )
              }
            >
              交给 Lumi 微调
            </button>
          </div>
        </section>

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
                  一周穿搭日历 &amp; 旅行胶囊打包
                </strong>
                <small style={{ fontSize: 11, color: 'var(--m2-muted)' }}>
                  {weeklyCalendar.rangeLabel} · 含东京 5 天 7 件打包方案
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
                  一周穿搭排期 (7天)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={calendarMode === 'travel_packing'}
                  className={`m2-pill wine-active${calendarMode === 'travel_packing' ? ' active' : ''}`}
                  onClick={() => setCalendarMode('travel_packing')}
                >
                  <Luggage size={12} />
                  东京 5 天 · 7 件行李
                </button>
              </div>

              {calendarMode === 'weekly' ? (
                <div style={{ marginTop: 6 }}>
                  {weeklyCalendar.days.map((day) => (
                    <div className="m2-calendar-day" key={day.date}>
                      <div className="m2-day-pill">
                        <strong>{day.weekdayLabel}</strong>
                        <span>{day.sceneLabel.slice(0, 4)}</span>
                      </div>
                      <div className="m2-day-body">
                        <strong>{day.outfitTitle}</strong>
                        <small>
                          {day.weatherSummary}
                          {day.conflictNote ? ` · ${day.conflictNote}` : ''}
                        </small>
                      </div>
                      <button
                        type="button"
                        className={`m2-btn sm ${day.confirmed ? 'soft' : 'secondary'}`}
                        onClick={() =>
                          onAskLumi(
                            `帮我优化${day.weekdayLabel}（${day.sceneLabel}，${day.weatherSummary}）的穿搭：${day.outfitTitle}`,
                          )
                        }
                      >
                        {day.confirmed ? '已定' : '微调'}
                      </button>
                    </div>
                  ))}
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
                      onAskLumi('下周去东京出差兼逛展 5 天，帮我规划仅带 7 件衣服的胶囊行李清单和每日穿搭')
                    }
                  >
                    <Sparkles size={14} />
                    让 Lumi 按新行程重排胶囊行李
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        {/* 1-Tap Wear Comfort & Fit Feedback */}
        <section className="m2-card paper" aria-label="待反馈事项" style={{ marginBottom: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <MessageSquareHeart size={15} style={{ color: 'var(--m2-wine)' }} />
              <strong style={{ fontSize: 13 }}>待反馈事项 · 昨日实穿感受</strong>
            </div>
            <span className="m2-badge">更新五层记忆</span>
          </div>
          <p className="m2-subtitle" style={{ marginTop: 4 }}>
            轻点 1 下记录昨日「燕麦西装 + 垂感阔腿西裤」的舒适度与松紧，让 Lumi 越穿越懂你。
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

      {/* Preserved 3-Scene Interactive Outfit Canvas & Drafts */}
      <div className="m2-preserved-today">
        <TodayHome
          live={live}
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
    </div>
  );
}
