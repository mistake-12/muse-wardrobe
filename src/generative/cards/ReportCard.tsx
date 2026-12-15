import { useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Layers,
  Sparkles,
} from 'lucide-react';
import type {
  GenerativeCardAction,
  ReportCard as ReportCardType,
} from '../../types/muse2';
import { sanitizePlainText } from '../utils';

export type ReportCardProps = {
  card: ReportCardType;
  onAction?: (action: GenerativeCardAction, card: ReportCardType) => void;
  onRetry?: () => void;
  compact?: boolean;
};

const REPORT_KIND_LABEL: Record<ReportCardType['data']['reportKind'], string> = {
  deep_research: '风格研究简报',
  wardrobe_diagnosis: '衣橱结构体检',
  seasonal_report: '本季穿搭回顾',
  trend_brief: '当季灵感简报',
};

function cleanReportTitle(raw: string | undefined, fallback: string): string {
  const cleaned = sanitizePlainText(raw, 80)
    .replace(/[·•\-—]\s*建议添置\s*¥\s*0(\.00)?/gi, '')
    .replace(/建议添置\s*¥\s*0(\.00)?/gi, '')
    .trim();
  return cleaned || fallback;
}

/**
 * Compact, progressively-disclosed report card:
 * shows key conclusion + lightweight metrics by default, expands details on tap
 * so chat turns stay light and scannable on mobile.
 */
export function ReportCard({
  card,
  onAction,
}: ReportCardProps) {
  const [expanded, setExpanded] = useState(false);
  const data = card.data;
  if (!data) return null;

  const emit = (action: GenerativeCardAction) => onAction?.(action, card);
  const diagnosis = data.diagnosis || null;
  const seasonal = data.seasonal || null;

  const label = REPORT_KIND_LABEL[data.reportKind] || '穿搭简报';
  const title = cleanReportTitle(card.title, label);
  const hasDetails = Boolean(
    (diagnosis && (diagnosis.categoryBalance.length > 0 || diagnosis.duplicateWarnings.length > 0 || diagnosis.budgetUpgradePlan.priorityBuys.length > 0)) ||
      (seasonal && (seasonal.topGarments.length > 0 || seasonal.highestValueGarment)) ||
      (data.coreItems && data.coreItems.length > 0) ||
      (data.communitySamples && data.communitySamples.length > 0) ||
      (data.recommendedBuys && data.recommendedBuys.length > 0),
  );

  return (
    <article
      className="gen-shelf-card"
      data-card-type="ReportCard"
      aria-label={title}
    >
      <div className="gen-shelf-head">
        <span className="gen-shelf-kicker">{label}</span>
        {data.sampleCount > 0 && (
          <span className="gen-shelf-count">参考 {data.sampleCount} 组样本</span>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <strong style={{ fontSize: 15, fontWeight: 600, color: 'var(--gen-ink)', lineHeight: 1.35 }}>
          {title}
        </strong>

        {data.summary && (
          <p
            style={{
              margin: 0,
              fontSize: 13,
              lineHeight: 1.6,
              color: 'var(--gen-ink-soft)',
            }}
          >
            {sanitizePlainText(data.summary, 200)}
          </p>
        )}

        {diagnosis && (
          <div className="gen-report-metrics">
            <div className="gen-metric-box">
              <strong>{diagnosis.activeCount}</strong>
              <small>可穿衣物</small>
            </div>
            <div className="gen-metric-box">
              <strong>{diagnosis.idleCount}</strong>
              <small>待激活</small>
            </div>
            <div className="gen-metric-box">
              <strong>{diagnosis.careCount}</strong>
              <small>洗护中</small>
            </div>
          </div>
        )}

        {seasonal && (
          <div className="gen-report-metrics">
            <div className="gen-metric-box">
              <strong>{seasonal.outfitsWornCount}</strong>
              <small>本季实穿</small>
            </div>
            <div className="gen-metric-box">
              <strong>{Math.round(seasonal.wardrobeUtilizationRate * 100)}%</strong>
              <small>衣橱利用率</small>
            </div>
            <div className="gen-metric-box">
              <strong>{seasonal.unwornPurchases.length}</strong>
              <small>待上身</small>
            </div>
          </div>
        )}

        {data.wardrobeMatchSummary && !diagnosis && (
          <div className="gen-clean-hotspot-pill">
            <span>{sanitizePlainText(data.wardrobeMatchSummary, 100)}</span>
          </div>
        )}

        {hasDetails && (
          <button
            type="button"
            className="gen-inline-expand-btn"
            aria-expanded={expanded}
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded ? '收起详细分析' : '展开详细分析'}
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
        )}

        {expanded && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 2 }}>
            {data.coreItems && data.coreItems.length > 0 && (
              <div className="gen-report-section">
                <h4>
                  <Layers size={13} /> 核心单品
                </h4>
                <div className="gen-badge-row">
                  {data.coreItems.slice(0, 6).map((item) => (
                    <span key={item} className="gen-pill gen-pill--neutral">
                      {sanitizePlainText(item, 24)}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {diagnosis && diagnosis.categoryBalance.length > 0 && (
              <div className="gen-report-section">
                <h4>
                  <BarChart3 size={13} /> 品类结构
                </h4>
                <div className="gen-report-bars">
                  {diagnosis.categoryBalance.map((cat) => {
                    const max = Math.max(
                      1,
                      ...diagnosis.categoryBalance.map((c) => c.count),
                    );
                    const pct = Math.round((cat.count / max) * 100);
                    return (
                      <div key={cat.category} className="gen-bar-row">
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>{sanitizePlainText(cat.label, 14)}</span>
                          <span className="gen-tabular" style={{ color: 'var(--gen-muted)' }}>
                            {cat.count} 件 ·{' '}
                            {cat.status === 'balanced'
                              ? '均衡'
                              : cat.status === 'surplus'
                                ? '偏多'
                                : '偏少'}
                          </span>
                        </div>
                        <div className="gen-bar-track">
                          <div className="gen-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {diagnosis && diagnosis.duplicateWarnings.length > 0 && (
              <div className="gen-status-banner gen-status-banner--warning">
                <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  {diagnosis.duplicateWarnings
                    .map((w) => `${w.label}（${w.advice}）`)
                    .join('；')}
                </span>
              </div>
            )}

            {diagnosis && diagnosis.budgetUpgradePlan.priorityBuys.length > 0 && (
              <div className="gen-report-section">
                <h4>优先补缺建议</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {diagnosis.budgetUpgradePlan.priorityBuys.slice(0, 3).map((buy, idx) => (
                    <div key={`${buy.title}-${idx}`} className="gen-clean-combo-row">
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                        <strong>{sanitizePlainText(buy.title, 36)}</strong>
                        {buy.unlockedOutfits > 0 && (
                          <span className="gen-pill gen-pill--owned">+{buy.unlockedOutfits} 套</span>
                        )}
                      </div>
                      <span style={{ fontSize: 11.5, color: 'var(--gen-muted)' }}>
                        {sanitizePlainText(buy.rationale, 90)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {seasonal?.highestValueGarment && (
              <div className="gen-clean-hotspot-pill">
                <span>
                  高频单品：{sanitizePlainText(seasonal.highestValueGarment.name, 26)}（搭出{' '}
                  {seasonal.highestValueGarment.combinationsCount} 套）
                </span>
              </div>
            )}

            {data.recommendedBuys && data.recommendedBuys.length > 0 && (
              <div className="gen-report-section">
                <h4>推荐补充单品</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {data.recommendedBuys.slice(0, 3).map((prod) => (
                    <div key={prod.id} className="gen-clean-hotspot-pill">
                      <span>{sanitizePlainText(prod.title, 32)}</span>
                      <button
                        type="button"
                        className="gen-inline-expand-btn"
                        onClick={() =>
                          emit({
                            id: 'open_product',
                            label: '查看搭配',
                            targetRef: prod.id,
                            payload: { productId: prod.id, itemName: prod.title },
                          })
                        }
                      >
                        看搭配
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {data.personalizedLooks && data.personalizedLooks.length > 0 && (
          <div className="gen-shelf-actions" style={{ paddingTop: 2 }}>
            <button
              type="button"
              className="m2-btn sm primary"
              style={{ flex: 1, height: 36, borderRadius: 10 }}
              onClick={() =>
                emit({
                  id: 'try_on',
                  label: '试穿推荐搭配',
                  variant: 'primary',
                  targetRef: data.personalizedLooks![0].id,
                  payload: {
                    outfitId: data.personalizedLooks![0].id,
                    outfitTitle: data.personalizedLooks![0].title,
                  },
                })
              }
            >
              <Sparkles size={13} />
              试穿推荐搭配
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

export default ReportCard;
