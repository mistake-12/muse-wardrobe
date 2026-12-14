import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Briefcase,
  Check,
  CheckSquare,
  Luggage,
  Repeat,
  Square,
  Wallet,
} from 'lucide-react';
import {
  TRAVEL_BUDGET_UPGRADES,
  TRAVEL_CAPSULE_ITEMS,
  TRAVEL_FIVE_DAY_PLANS,
  buildDeduplicatedPackingList,
  type BudgetUpgradeScenario,
  type CapsuleItem,
  type TravelDayPlan,
} from './phaseLogic.ts';

export interface TravelCapsuleViewProps {
  tripTitle?: string;
  items?: readonly CapsuleItem[];
  days?: readonly TravelDayPlan[];
  budgetScenarios?: readonly BudgetUpgradeScenario[];
  onHandoffUpgradeToLumi?: (scenario: BudgetUpgradeScenario) => void;
}

/**
 * A16 / S11: 5-Day 7-Item Travel Capsule & Packing Planner.
 * - Day-by-day outfit schedule across 5 days using only 7 garments
 * - Automatically deduplicated packing checklist with reuse frequency & suitcase toggle
 * - ¥300 budget upgrade comparison (¥0 vs ¥219 vs ¥289 unlocked combinations)
 */
export function TravelCapsuleView({
  tripTitle = '5 天 4 晚 · 客户汇报与城市漫步（7 件胶囊）',
  items = TRAVEL_CAPSULE_ITEMS,
  days = TRAVEL_FIVE_DAY_PLANS,
  budgetScenarios = TRAVEL_BUDGET_UPGRADES,
  onHandoffUpgradeToLumi,
}: TravelCapsuleViewProps) {
  const [selectedDay, setSelectedDay] = useState<number | 'all'>('all');
  const [packedIds, setPackedIds] = useState<string[]>([
    'cap-black-trousers',
    'cap-white-tee',
  ]);
  const [selectedScenarioId, setSelectedScenarioId] =
    useState<string>('upgrade-zero');

  const itemMap = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items],
  );

  const packingList = useMemo(
    () => buildDeduplicatedPackingList(days, items, new Set(packedIds)),
    [days, items, packedIds],
  );

  const totalWeightKg = useMemo(() => {
    const grams = packingList.reduce((sum, entry) => sum + entry.item.weightGrams, 0);
    return (grams / 1000).toFixed(2);
  }, [packingList]);

  const packedCount = packingList.filter((entry) => entry.packed).length;
  const visibleDays =
    selectedDay === 'all' ? days : days.filter((d) => d.day === selectedDay);

  const togglePacked = (id: string) => {
    setPackedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  return (
    <section
      className="wn-module"
      aria-labelledby="wn-travel-heading"
      data-feature="travel-capsule"
    >
      <header className="wn-module__header">
        <div>
          <span className="wn-eyebrow">A16 · S11 · 胶囊打包与预算改造</span>
          <h2 id="wn-travel-heading" className="wn-module__title">
            {tripTitle}
          </h2>
          <p className="wn-module__lead">
            5 天逐日排搭严格限制在 7 件衣物内复穿；下方清单自动去重并对比 ¥300 预算内的增量组合收益。
          </p>
        </div>
        <div className="wn-kpi-cluster">
          <div className="wn-kpi">
            <span>天数</span>
            <strong className="wn-tabular">{days.length} 天</strong>
          </div>
          <div className="wn-kpi">
            <span>去重件数</span>
            <strong className="wn-tabular">{packingList.length} 件</strong>
          </div>
          <div className="wn-kpi">
            <span>预估衣重</span>
            <strong className="wn-tabular">{totalWeightKg} kg</strong>
          </div>
        </div>
      </header>

      {/* Day Filter Bar */}
      <div className="wn-pill-bar" role="tablist" aria-label="按天查看行程搭配">
        <button
          type="button"
          role="tab"
          aria-selected={selectedDay === 'all'}
          className={`wn-pill-btn${selectedDay === 'all' ? ' is-active' : ''}`}
          onClick={() => setSelectedDay('all')}
        >
          全部 5 天
        </button>
        {days.map((plan) => (
          <button
            key={plan.day}
            type="button"
            role="tab"
            aria-selected={selectedDay === plan.day}
            className={`wn-pill-btn${selectedDay === plan.day ? ' is-active' : ''}`}
            onClick={() => setSelectedDay(plan.day)}
          >
            Day {plan.day}
          </button>
        ))}
      </div>

      {/* Day-by-Day Schedule */}
      <div className="wn-day-grid">
        {visibleDays.map((plan) => (
          <article key={plan.day} className="wn-card wn-day-card">
            <div className="wn-day-card__top">
              <div>
                <span className="wn-index-chip">D{plan.day}</span>
                <h3>{plan.dateLabel}</h3>
              </div>
              <span className="wn-badge wn-badge--neutral">{plan.tempRange}</span>
            </div>
            <p className="wn-day-card__occasion">
              <Briefcase size={13} aria-hidden="true" />
              <span>{plan.occasion}</span>
            </p>
            <ul className="wn-chip-list">
              {plan.itemIds.map((id) => {
                const item = itemMap.get(id);
                if (!item) return null;
                return (
                  <li key={`${plan.day}-${id}`} className="wn-garment-pill">
                    <span className="wn-garment-pill__slot">{item.slotLabel}</span>
                    <strong>{item.name}</strong>
                  </li>
                );
              })}
            </ul>
            <p className="wn-day-card__tip">技巧：{plan.stylingTip}</p>
          </article>
        ))}
      </div>

      {/* Deduplicated Packing Checklist */}
      <section className="wn-card wn-subpanel" aria-labelledby="wn-packing-title">
        <div className="wn-subpanel__head">
          <div>
            <h3 id="wn-packing-title">
              <Luggage size={16} aria-hidden="true" />
              <span>去重行李打包清单（严格 {packingList.length} 件）</span>
            </h3>
            <p className="wn-helper-text">
              跨日复穿单品只装 1 件；点击勾选箱内就绪状态。
            </p>
          </div>
          <span className="wn-badge wn-badge--owned wn-tabular">
            已装箱 {packedCount} / {packingList.length}
          </span>
        </div>

        <ul className="wn-packing-list">
          {packingList.map((entry) => (
            <li
              key={entry.item.id}
              className={`wn-packing-row${entry.packed ? ' is-packed' : ''}`}
            >
              <button
                type="button"
                className="wn-packing-toggle"
                aria-pressed={entry.packed}
                onClick={() => togglePacked(entry.item.id)}
              >
                {entry.packed ? (
                  <CheckSquare size={18} aria-hidden="true" />
                ) : (
                  <Square size={18} aria-hidden="true" />
                )}
                <div className="wn-packing-row__info">
                  <strong>
                    {entry.item.name}
                    <span className="wn-tag">{entry.item.slotLabel}</span>
                  </strong>
                  <small>
                    用于 Day {entry.usedOnDays.join(' / ')} · {entry.item.weightGrams}g
                  </small>
                </div>
              </button>
              <span className="wn-badge wn-badge--neutral wn-tabular">
                <Repeat size={11} aria-hidden="true" />
                复穿 {entry.reuseCount} 天
              </span>
            </li>
          ))}
        </ul>
      </section>

      {/* ¥300 Budget Upgrade Comparison */}
      <section className="wn-card wn-subpanel" aria-labelledby="wn-budget-title">
        <div className="wn-subpanel__head">
          <div>
            <h3 id="wn-budget-title">
              <Wallet size={16} aria-hidden="true" />
              <span>¥300 预算改造对照（新增可穿组合数）</span>
            </h3>
            <p className="wn-helper-text">
              同屏对比「零新增预算」与「预算内补 1 件」，明确标出重叠风险与增量。
            </p>
          </div>
        </div>

        <div className="wn-budget-grid">
          {budgetScenarios.map((scenario) => {
            const active = selectedScenarioId === scenario.id;
            const remaining = Math.max(0, scenario.budgetCapYuan - scenario.spendYuan);
            return (
              <article
                key={scenario.id}
                className={`wn-budget-card${active ? ' is-selected' : ''}${scenario.spendYuan === 0 ? ' wn-budget-card--owned' : ' wn-budget-card--candidate'}`}
              >
                <div className="wn-budget-card__top">
                  <span
                    className={`wn-badge ${scenario.spendYuan === 0 ? 'wn-badge--owned' : 'wn-badge--candidate'}`}
                  >
                    {scenario.spendYuan === 0 ? '衣橱自有 ¥0' : `待购候选 ¥${scenario.spendYuan}`}
                  </span>
                  <span className="wn-tabular wn-budget-card__remain">
                    预算余量 ¥{remaining}
                  </span>
                </div>
                <h4>{scenario.label}</h4>
                <div className="wn-budget-metric wn-tabular">
                  <strong>{scenario.totalCombos} 套</strong>
                  <span>
                    {scenario.comboDelta > 0
                      ? `比现状 +${scenario.comboDelta} 套`
                      : '基准组合数'}
                  </span>
                </div>
                <p className="wn-budget-card__verdict">{scenario.verdict}</p>
                {scenario.overlapWarning && (
                  <p className="wn-inline-warn">重叠提示：{scenario.overlapWarning}</p>
                )}
                <div className="wn-budget-card__actions">
                  <button
                    type="button"
                    className={`wn-btn ${active ? 'wn-btn--primary' : 'wn-btn--secondary'}`}
                    onClick={() => setSelectedScenarioId(scenario.id)}
                  >
                    {active && <Check size={14} aria-hidden="true" />}
                    <span>{active ? '已选对照方案' : '选中对比'}</span>
                  </button>
                  {onHandoffUpgradeToLumi && (
                    <button
                      type="button"
                      className="wn-btn wn-btn--ghost"
                      onClick={() => onHandoffUpgradeToLumi(scenario)}
                    >
                      <span>带入 Lumi 细调</span>
                      <ArrowUpRight size={14} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </section>
  );
}
