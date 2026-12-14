import { useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  Droplets,
  HandHeart,
  Recycle,
  Scissors,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from 'lucide-react';
import {
  AVAILABILITY_META,
  GAP_RESOLUTION_OPTIONS,
  GARMENT_AVAILABILITY_STATES,
  INITIAL_LIFECYCLE_GARMENTS,
  getUnavailableGarmentsForToday,
  getWearableGarmentsForToday,
  syncLifecycleReminders,
  updateGarmentAvailability,
  type AcquisitionPathOption,
  type GarmentAvailability,
  type LifecycleGarment,
  type LifecycleReminder,
} from './phaseLogic.ts';

export interface GarmentLifecycleViewProps {
  garments?: readonly LifecycleGarment[];
  onGarmentsChange?: (next: LifecycleGarment[]) => void;
  onStatusWriteConfirm?: (garment: LifecycleGarment) => void;
}

const PATH_ICON: Record<AcquisitionPathOption['mode'], typeof ShoppingBag> = {
  buy: ShoppingBag,
  borrow: HandHeart,
  rent: Sparkles,
  alter: Scissors,
};

/**
 * A20 / S19: Garment Lifecycle, Buy/Borrow/Rent/Alter Comparison & Availability State.
 * - Compares Buy / Borrow / Rent / Alter for the same wardrobe gap
 * - Manages `available` / `in_laundry` / `lent` / `resold` / `altering` badges
 * - Explicitly excludes unavailable items (`in_laundry`, `lent`, `resold`, `altering`) from Today's wearable set
 * - Deduplicates return/care reminders and restores wearability upon explicit return confirmation
 */
export function GarmentLifecycleView({
  garments: controlledGarments,
  onGarmentsChange,
  onStatusWriteConfirm,
}: GarmentLifecycleViewProps) {
  const [internalGarments, setInternalGarments] = useState<LifecycleGarment[]>(
    () => [...INITIAL_LIFECYCLE_GARMENTS],
  );
  const garments = controlledGarments ?? internalGarments;

  const [reminders, setReminders] = useState<LifecycleReminder[]>(() =>
    syncLifecycleReminders(garments, []),
  );
  const [selectedPathMode, setSelectedPathMode] =
    useState<AcquisitionPathOption['mode']>('alter');

  const wearableToday = useMemo(
    () => getWearableGarmentsForToday(garments),
    [garments],
  );
  const excludedToday = useMemo(
    () => getUnavailableGarmentsForToday(garments),
    [garments],
  );
  const activeReminders = useMemo(
    () => reminders.filter((r) => !r.resolved),
    [reminders],
  );

  const applyGarmentsUpdate = (
    next: LifecycleGarment[],
    changedGarmentId: string,
  ) => {
    if (!controlledGarments) {
      setInternalGarments(next);
    }
    onGarmentsChange?.(next);
    setReminders((prev) => syncLifecycleReminders(next, prev));
    const updated = next.find((g) => g.id === changedGarmentId);
    if (updated) onStatusWriteConfirm?.(updated);
  };

  const handleChangeAvailability = (
    garmentId: string,
    nextStatus: GarmentAvailability,
  ) => {
    const details =
      nextStatus === 'lent'
        ? {
            counterparty: '林溪',
            expectedReturnDate: '2026-12-20',
            careNote: '外借好友，已生成去重归还提醒',
          }
        : nextStatus === 'in_laundry'
          ? {
              expectedReturnDate: '2026-12-17',
              careNote: '送洗护中，今日方案自动排除',
            }
          : nextStatus === 'altering'
            ? {
                expectedReturnDate: '2026-12-18',
                careNote: '裁缝改衣长中，取回后恢复可穿',
              }
            : nextStatus === 'resold'
              ? { careNote: '已转卖流转，保留历史记录不再排搭' }
              : { careNote: '已确认归还/洗护完成，恢复今日可穿' };

    const next = updateGarmentAvailability(
      garments,
      garmentId,
      nextStatus,
      details,
    );
    applyGarmentsUpdate(next, garmentId);
  };

  const handleGenerateDeduplicatedReminders = () => {
    setReminders((prev) => syncLifecycleReminders(garments, prev));
  };

  return (
    <section
      className="wn-module"
      aria-labelledby="wn-lifecycle-heading"
      data-feature="garment-lifecycle"
    >
      <header className="wn-module__header">
        <div>
          <span className="wn-eyebrow">A20 · S19 · 买借租改与衣物可用状态</span>
          <h2 id="wn-lifecycle-heading" className="wn-module__title">
            状态真实联动今日可穿，缺口不止「买」一条路
          </h2>
          <p className="wn-module__lead">
            标记为「洗护中 / 已借出 / 已转卖 / 改衣中」的单品会自动从今日推荐集合排除；确认归还或洗护完成后即刻恢复。
          </p>
        </div>
        <div className="wn-kpi-cluster">
          <div className="wn-kpi">
            <span>今日可穿</span>
            <strong className="wn-tabular">{wearableToday.length} 件</strong>
          </div>
          <div className="wn-kpi">
            <span>今日已排除</span>
            <strong className="wn-tabular">{excludedToday.length} 件</strong>
          </div>
        </div>
      </header>

      {/* Live Today Availability Filter Preview */}
      <div className="wn-availability-split">
        <div className="wn-card wn-availability-box wn-availability-box--wearable">
          <div className="wn-availability-box__head">
            <ShieldCheck size={16} aria-hidden="true" />
            <strong>今日可穿集合（{wearableToday.length} 件）</strong>
          </div>
          <ul className="wn-chip-list">
            {wearableToday.map((g) => (
              <li key={g.id} className="wn-garment-pill">
                <span className="wn-garment-pill__slot">{g.categoryLabel}</span>
                <strong>{g.name}</strong>
              </li>
            ))}
          </ul>
        </div>

        <div className="wn-card wn-availability-box wn-availability-box--excluded">
          <div className="wn-availability-box__head">
            <Droplets size={16} aria-hidden="true" />
            <strong>已从今日方案排除（{excludedToday.length} 件）</strong>
          </div>
          {excludedToday.length === 0 ? (
            <p className="wn-helper-text">当前衣橱全部单品均处于可穿状态。</p>
          ) : (
            <ul className="wn-excluded-list">
              {excludedToday.map((g) => {
                const meta = AVAILABILITY_META[g.availability];
                return (
                  <li key={g.id}>
                    <div>
                      <strong>{g.name}</strong>
                      <small>{meta.reasonIfExcluded}</small>
                    </div>
                    <span className={`wn-badge wn-badge--${meta.tone}`}>
                      {meta.label}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Garment Availability Table / Cards */}
      <section className="wn-card wn-subpanel" aria-labelledby="wn-garment-states-title">
        <div className="wn-subpanel__head">
          <div>
            <h3 id="wn-garment-states-title">
              <Recycle size={16} aria-hidden="true" />
              <span>衣橱可用状态管理</span>
            </h3>
            <p className="wn-helper-text">
              实时切换单品状态，验证今日可穿集合与归还提醒联动。
            </p>
          </div>
        </div>

        <div className="wn-lifecycle-list">
          {garments.map((item) => {
            const meta = AVAILABILITY_META[item.availability];
            return (
              <article key={item.id} className="wn-lifecycle-row">
                <div className="wn-lifecycle-row__info">
                  <div className="wn-lifecycle-row__head">
                    <strong>{item.name}</strong>
                    <span className="wn-tag">{item.categoryLabel}</span>
                    <span className={`wn-badge wn-badge--${meta.tone}`}>
                      {meta.label}
                    </span>
                  </div>
                  <p className="wn-helper-text">
                    本季实穿 {item.wearCountSeason} 次
                    {item.counterparty ? ` · 借给 ${item.counterparty}` : ''}
                    {item.expectedReturnDate
                      ? ` · 预计恢复 ${item.expectedReturnDate}`
                      : ''}
                    {item.careNote ? ` · ${item.careNote}` : ''}
                  </p>
                </div>

                <div className="wn-lifecycle-row__controls">
                  <label className="wn-sr-only" htmlFor={`status-${item.id}`}>
                    调整「{item.name}」可用状态
                  </label>
                  <select
                    id={`status-${item.id}`}
                    className="wn-status-select"
                    value={item.availability}
                    onChange={(e) =>
                      handleChangeAvailability(
                        item.id,
                        e.target.value as GarmentAvailability,
                      )
                    }
                  >
                    {GARMENT_AVAILABILITY_STATES.map((st) => (
                      <option key={st} value={st}>
                        {AVAILABILITY_META[st].label}
                      </option>
                    ))}
                  </select>

                  {item.availability !== 'available' &&
                    item.availability !== 'resold' && (
                      <button
                        type="button"
                        className="wn-btn wn-btn--secondary"
                        onClick={() =>
                          handleChangeAvailability(item.id, 'available')
                        }
                      >
                        <CheckCircle2 size={14} aria-hidden="true" />
                        <span>确认归还 / 恢复可穿</span>
                      </button>
                    )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Deduplicated Return & Care Reminders */}
      <section className="wn-card wn-subpanel" aria-labelledby="wn-reminder-title">
        <div className="wn-subpanel__head">
          <div>
            <h3 id="wn-reminder-title">
              <Bell size={16} aria-hidden="true" />
              <span>去重归还与洗护提醒（{activeReminders.length} 条待办）</span>
            </h3>
            <p className="wn-helper-text">
              同一单品同一到期日仅生成 1 条提醒；归还确认后自动标为已完成。
            </p>
          </div>
          <button
            type="button"
            className="wn-btn wn-btn--ghost"
            onClick={handleGenerateDeduplicatedReminders}
          >
            同步检查提醒（幂等去重）
          </button>
        </div>

        {reminders.length === 0 ? (
          <p className="wn-helper-text">暂无归还或洗护提醒。</p>
        ) : (
          <ul className="wn-reminder-list">
            {reminders.map((rem) => (
              <li
                key={rem.dedupeKey}
                className={`wn-reminder-item${rem.resolved ? ' is-resolved' : ''}`}
              >
                <div>
                  <strong>{rem.message}</strong>
                  <small>去重键：{rem.dedupeKey}</small>
                </div>
                <span
                  className={`wn-badge ${rem.resolved ? 'wn-badge--owned' : 'wn-badge--warn'}`}
                >
                  {rem.resolved ? '已归还完结' : '待归还/取回'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Buy / Borrow / Rent / Alter Comparison */}
      <section className="wn-card wn-subpanel" aria-labelledby="wn-path-title">
        <div className="wn-subpanel__head">
          <div>
            <h3 id="wn-path-title">
              <Scissors size={16} aria-hidden="true" />
              <span>同一缺口的 4 种路径对比：买 / 借 / 租 / 改</span>
            </h3>
            <p className="wn-helper-text">
              缺口场景：下周正式见客户与画廊晚宴缺少一件提亮比例的短款外套。
            </p>
          </div>
        </div>

        <div className="wn-path-grid">
          {GAP_RESOLUTION_OPTIONS.map((option) => {
            const Icon = PATH_ICON[option.mode];
            const selected = selectedPathMode === option.mode;
            return (
              <article
                key={option.mode}
                className={`wn-path-card${selected ? ' is-selected' : ''}`}
              >
                <div className="wn-path-card__top">
                  <span className="wn-path-icon">
                    <Icon size={15} aria-hidden="true" />
                  </span>
                  <strong className="wn-tabular wn-price-md">
                    ¥{option.costYuan}
                  </strong>
                </div>
                <h4>{option.label}</h4>
                <div className="wn-tag-row">
                  <span className="wn-tag">{option.leadTime}</span>
                  <span className="wn-tag wn-tabular">
                    {option.costPerWearText}
                  </span>
                </div>
                <p className="wn-path-card__pro">优势：{option.pros}</p>
                <p className="wn-path-card__caveat">取舍：{option.caveat}</p>
                <p className="wn-helper-text">
                  状态影响：{option.availabilityEffect}
                </p>
                <button
                  type="button"
                  className={`wn-btn ${selected ? 'wn-btn--primary' : 'wn-btn--secondary'}`}
                  aria-pressed={selected}
                  onClick={() => setSelectedPathMode(option.mode)}
                >
                  {selected ? '当前倾向此路径' : '设为比较优先'}
                </button>
              </article>
            );
          })}
        </div>
      </section>
    </section>
  );
}
