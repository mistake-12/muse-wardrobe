import { useMemo, useState } from 'react';
import {
  Check,
  Compass,
  Eye,
  Heart,
  Layers,
  RotateCcw,
  Sparkles,
  ThumbsDown,
} from 'lucide-react';
import {
  COLD_START_CARDS,
  COLD_START_SIGNAL_META,
  COLD_START_SIGNALS,
  clampExplorationRatio,
  summarizeColdStartSignals,
  type ColdStartLookCard,
  type ColdStartSignal,
} from './phaseLogic.ts';

export interface ColdStartQuizViewProps {
  cards?: readonly ColdStartLookCard[];
  initialSignals?: Partial<Record<string, ColdStartSignal>>;
  initialExplorationRatio?: number;
  onConfirmSave?: (payload: {
    signals: Partial<Record<string, ColdStartSignal>>;
    explorationRatio: number;
  }) => void;
}

const SIGNAL_ICON: Record<ColdStartSignal, typeof Heart> = {
  like: Heart,
  dislike: ThumbsDown,
  pretty_not_for_me: Eye,
  want_to_try: Sparkles,
  already_own_similar: Layers,
};

/**
 * A15 / S11: Cold-Start Visual Preference Quiz.
 * Strictly preserves all 5 distinct preference signal states
 * (`喜欢` / `不喜欢` / `好看但不适合` / `想尝试` / `已有类似款`)
 * alongside a familiarity-to-exploration ratio slider.
 */
export function ColdStartQuizView({
  cards = COLD_START_CARDS,
  initialSignals = {
    'cs-look-01': 'like',
    'cs-look-02': 'dislike',
    'cs-look-03': 'want_to_try',
    'cs-look-04': 'already_own_similar',
    'cs-look-05': 'pretty_not_for_me',
  },
  initialExplorationRatio = 35,
  onConfirmSave,
}: ColdStartQuizViewProps) {
  const [signals, setSignals] =
    useState<Partial<Record<string, ColdStartSignal>>>(initialSignals);
  const [explorationRatio, setExplorationRatio] = useState<number>(
    clampExplorationRatio(initialExplorationRatio),
  );
  const [savedStamp, setSavedStamp] = useState<string | null>(null);

  const summary = useMemo(
    () => summarizeColdStartSignals(signals, explorationRatio),
    [signals, explorationRatio],
  );

  const setCardSignal = (cardId: string, signal: ColdStartSignal) => {
    setSavedStamp(null);
    setSignals((prev) => ({
      ...prev,
      [cardId]: prev[cardId] === signal ? undefined : signal,
    }));
  };

  const handleReset = () => {
    setSavedStamp(null);
    setSignals({});
    setExplorationRatio(35);
  };

  const handleConfirm = () => {
    const stamp = new Date().toLocaleTimeString('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setSavedStamp(stamp);
    onConfirmSave?.({
      signals: { ...signals },
      explorationRatio,
    });
  };

  return (
    <section
      className="wn-module"
      aria-labelledby="wn-coldstart-heading"
      data-feature="cold-start-quiz"
    >
      <header className="wn-module__header">
        <div>
          <span className="wn-eyebrow">A15 · S11 · 视觉偏好冷启动</span>
          <h2 id="wn-coldstart-heading" className="wn-module__title">
            区分「欣赏」与「适合我」
          </h2>
          <p className="wn-module__lead">
            每张参考图提供 5 种独立信号：点选「好看但不适合」只留作视觉欣赏，绝不会被错误当成你想穿的日常推荐。
          </p>
        </div>
        <div className="wn-module__header-actions">
          <button
            type="button"
            className="wn-btn wn-btn--ghost"
            onClick={handleReset}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>清空选择</span>
          </button>
        </div>
      </header>

      {/* Familiarity -> Exploration Slider */}
      <div className="wn-card wn-slider-box">
        <div className="wn-slider-box__top">
          <label htmlFor="wn-exploration-slider" className="wn-slider-box__label">
            <Compass size={15} aria-hidden="true" />
            <span>熟悉到探索比例</span>
          </label>
          <strong className="wn-tabular">{explorationRatio}% 探索</strong>
        </div>
        <input
          id="wn-exploration-slider"
          type="range"
          min={0}
          max={100}
          step={5}
          value={explorationRatio}
          className="wn-range"
          aria-valuetext={summary.explorationLabel}
          onChange={(e) => {
            setSavedStamp(null);
            setExplorationRatio(clampExplorationRatio(Number(e.target.value)));
          }}
        />
        <div className="wn-slider-box__scale" aria-hidden="true">
          <span>0% 稳妥熟悉</span>
          <span>50% 每周 1 个新元素</span>
          <span>100% 大胆探索</span>
        </div>
        <p className="wn-helper-text">{summary.explorationLabel}</p>
      </div>

      {/* 5-Signal Distinct Summary Strip */}
      <div
        className="wn-signal-ledger"
        role="region"
        aria-label="五类偏好信号分布"
      >
        {COLD_START_SIGNALS.map((sig) => {
          const meta = COLD_START_SIGNAL_META[sig];
          return (
            <div key={sig} className="wn-signal-ledger__cell">
              <span className={`wn-badge wn-badge--${meta.badgeTone}`}>
                {meta.shortLabel}
              </span>
              <strong className="wn-tabular">{summary.counts[sig]}</strong>
              <small>{meta.effectDescription}</small>
            </div>
          );
        })}
      </div>

      {/* Look Cards Grid */}
      <div className="wn-quiz-grid">
        {cards.map((card, index) => {
          const current = signals[card.id];
          return (
            <article key={card.id} className="wn-card wn-quiz-card">
              <div className="wn-quiz-card__swatch" aria-hidden="true">
                {card.paletteHex.map((hex, idx) => (
                  <span
                    key={`${card.id}-sw-${idx}`}
                    className="wn-swatch-chip"
                    style={{ backgroundColor: hex }}
                    title={card.paletteNames[idx]}
                  >
                    <span>{card.paletteNames[idx]}</span>
                  </span>
                ))}
              </div>

              <div className="wn-quiz-card__body">
                <div className="wn-quiz-card__head">
                  <span className="wn-index-chip">0{index + 1}</span>
                  <div>
                    <h3>{card.title}</h3>
                    <small>{card.subtitle}</small>
                  </div>
                </div>

                <p className="wn-quiz-card__formula">公式：{card.keyFormula}</p>
                <p className="wn-quiz-card__note">{card.comfortNote}</p>

                <div className="wn-tag-row">
                  {card.styleTags.map((tag) => (
                    <span key={tag} className="wn-tag">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <fieldset className="wn-signal-fieldset">
                <legend className="wn-sr-only">
                  为「{card.title}」选择偏好信号
                </legend>
                <div className="wn-signal-buttons">
                  {COLD_START_SIGNALS.map((sig) => {
                    const meta = COLD_START_SIGNAL_META[sig];
                    const Icon = SIGNAL_ICON[sig];
                    const selected = current === sig;
                    return (
                      <button
                        key={sig}
                        type="button"
                        className={`wn-signal-btn${selected ? ' is-selected' : ''} wn-signal-btn--${meta.badgeTone}`}
                        aria-pressed={selected}
                        data-signal={sig}
                        onClick={() => setCardSignal(card.id, sig)}
                      >
                        <Icon size={13} aria-hidden="true" />
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            </article>
          );
        })}
      </div>

      {/* Explicit Save Footer */}
      <footer className="wn-module__footer">
        <div className="wn-module__footer-note">
          已完成 <strong>{summary.totalResponded}</strong> / {cards.length} 组反馈
          {savedStamp ? (
            <span className="wn-badge wn-badge--owned">
              <Check size={12} aria-hidden="true" />已于 {savedStamp} 显式确认保存
            </span>
          ) : (
            <span> · 仅在点击确认后写入风格偏好，关闭页面不产生写入。</span>
          )}
        </div>
        <button
          type="button"
          className="wn-btn wn-btn--primary"
          disabled={summary.totalResponded === 0}
          onClick={handleConfirm}
        >
          <Check size={15} aria-hidden="true" />
          <span>确认保存 5 类冷启动偏好</span>
        </button>
      </footer>
    </section>
  );
}
