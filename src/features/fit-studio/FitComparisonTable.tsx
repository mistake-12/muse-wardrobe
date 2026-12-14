import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  Ruler,
  ShieldAlert,
} from 'lucide-react';
import {
  METHOD_LABELS,
  formatSignedDeltaCm,
  type FitRecommendationResult,
  type MerchantSizeChart,
  type ReferenceGarment,
} from './fitMath.ts';
import './fit-studio.css';

export interface FitComparisonTableProps {
  evaluation: FitRecommendationResult;
  chart?: MerchantSizeChart | null;
  referenceGarment?: ReferenceGarment | null;
  onOpenChartSource?: (sourceRef: string) => void;
  onRequestUploadChart?: () => void;
  onRequestFeedback?: () => void;
}

/**
 * Fit Comparison Table (A10 / M19-M22 / S08):
 * - Displays recommendation verdict + adjacent size comparison FIRST.
 * - Renders key-part comparison table with explicit units, measurement methods, and signed deltas.
 * - Explicitly isolates unknown/missing parts (e.g., sleeve unknown) and body net ease notes.
 * - Never displays a fabricated size on missing chart (M20), unknown method (M21), or stale SKU (M22).
 */
export default function FitComparisonTable(props: FitComparisonTableProps) {
  const { evaluation, chart, referenceGarment } = props;
  const [inspectedSize, setInspectedSize] = useState<string | null>(null);

  const activeSizeEval =
    evaluation.selectedSizeEvaluations.find(
      (s) => s.sizeLabel === (inspectedSize ?? evaluation.recommendedSize),
    ) ??
    evaluation.recommendedEvaluation ??
    evaluation.selectedSizeEvaluations[0] ??
    null;

  const adjacentEval = evaluation.adjacentEvaluation;

  const statusTone =
    evaluation.status === 'ready'
      ? 'owned'
      : evaluation.status === 'stale_sku_mismatch' || evaluation.status === 'method_unknown'
        ? 'danger'
        : 'warn';

  return (
    <section
      className="fst-panel"
      aria-label="尺码关键部位对照与选码结论"
      data-fit-status={evaluation.status}
    >
      <header className="fst-header">
        <div>
          <span className="fst-eyebrow">
            FIT STUDIO · {evaluation.skuRef.productTitle} ({evaluation.skuRef.itemId})
          </span>
          <h3>尺码对照与合身评估</h3>
        </div>

        <div className="fst-header-pills">
          {evaluation.recommendedSize ? (
            <span className="fst-pill fst-pill--owned">
              <CheckCircle2 size={12} /> 建议 {evaluation.recommendedSize} 码
            </span>
          ) : (
            <span className={`fst-pill fst-pill--${statusTone}`}>
              <AlertTriangle size={12} /> 暂不报确定尺码
            </span>
          )}
          {evaluation.adjacentSize && (
            <span className="fst-pill fst-pill--neutral">
              相邻码：{evaluation.adjacentSize}
            </span>
          )}
        </div>
      </header>

      {/* Primary Verdict / Degraded Banner */}
      <div
        className={`fst-banner fst-banner--${statusTone}`}
        role={statusTone === 'danger' ? 'alert' : 'status'}
      >
        {statusTone === 'owned' ? (
          <Ruler size={16} />
        ) : statusTone === 'danger' ? (
          <ShieldAlert size={16} />
        ) : (
          <AlertTriangle size={16} />
        )}
        <div>
          <strong>{evaluation.headlineConclusion}</strong>
          <small className="fst-banner-sub">{evaluation.confidenceBasis}</small>
        </div>
      </div>

      {/* Missing Requirements List (M20 / M21 / M22) */}
      {evaluation.missingRequirements.length > 0 && (
        <div className="fst-subcard fst-subcard--dashed">
          <strong>当前尚缺依据：</strong>
          <ul className="fst-bullet-list">
            {evaluation.missingRequirements.map((req) => (
              <li key={req}>{req}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Interactive Size Selector Tabs */}
      {evaluation.selectedSizeEvaluations.length > 0 && (
        <div className="fst-size-switcher" role="tablist" aria-label="切换查看各尺码数据">
          {evaluation.selectedSizeEvaluations.map((row) => {
            const selected = activeSizeEval?.sizeLabel === row.sizeLabel;
            const isRec = evaluation.recommendedSize === row.sizeLabel;
            return (
              <button
                key={row.sizeLabel}
                type="button"
                role="tab"
                aria-selected={selected}
                className={`fst-size-chip ${selected ? 'fst-size-chip--active' : ''}`}
                onClick={() => setInspectedSize(row.sizeLabel)}
              >
                <span>{row.sizeLabel} 码</span>
                {isRec && <em>推荐</em>}
              </button>
            );
          })}
        </div>
      )}

      {/* Key-Part Comparison Table */}
      {activeSizeEval && (
        <div className="fst-table-wrap">
          <table className="fst-table">
            <thead>
              <tr>
                <th>部位</th>
                <th>参考衣 ({referenceGarment?.sizeLabel ?? '实测'})</th>
                <th>当前查看 ({activeSizeEval.sizeLabel} 码)</th>
                {adjacentEval && adjacentEval.sizeLabel !== activeSizeEval.sizeLabel && (
                  <th>相邻码 ({adjacentEval.sizeLabel} 码)</th>
                )}
                <th>与参考衣差值</th>
                <th>测法与核对状态</th>
              </tr>
            </thead>
            <tbody>
              {activeSizeEval.parts.map((partRes) => {
                const adjPart =
                  adjacentEval && adjacentEval.sizeLabel !== activeSizeEval.sizeLabel
                    ? adjacentEval.parts.find((p) => p.part === partRes.part)
                    : null;

                const deltaBadgeClass =
                  partRes.status === 'comparable'
                    ? 'fst-pill fst-pill--owned'
                    : partRes.status === 'method_unknown_blocked' ||
                        partRes.status === 'body_net_separate_blocked'
                      ? 'fst-pill fst-pill--danger'
                      : 'fst-pill fst-pill--warn';

                return (
                  <tr
                    key={partRes.part}
                    className={
                      partRes.status === 'method_unknown_blocked' ? 'fst-row--blocked' : ''
                    }
                  >
                    <td>
                      <strong>{partRes.partLabel}</strong>
                    </td>
                    <td>
                      {partRes.referenceValueCm !== null ? `${partRes.referenceValueCm} cm` : '未知'}
                    </td>
                    <td>
                      {partRes.chartValueCm !== null ? `${partRes.chartValueCm} cm` : '未知'}
                    </td>
                    {adjacentEval && adjacentEval.sizeLabel !== activeSizeEval.sizeLabel && (
                      <td>
                        {adjPart?.chartValueCm != null ? `${adjPart.chartValueCm} cm` : '未知'}
                      </td>
                    )}
                    <td>
                      <span className={deltaBadgeClass}>
                        {partRes.status === 'comparable'
                          ? formatSignedDeltaCm(partRes.deltaCm)
                          : partRes.status === 'method_unknown_blocked'
                            ? '测法不明 · 禁翻倍'
                            : partRes.status === 'unknown_missing'
                              ? '未知 · 单列'
                              : '不可直比'}
                      </span>
                    </td>
                    <td>
                      <span className="fst-method-note">
                        {METHOD_LABELS[partRes.chartMethod]}
                        {partRes.normalizedFromConfirmedHalfFlat ? '（已按确认半围×2）' : ''}
                      </span>
                      <small className="fst-cell-explain">{partRes.explanation}</small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* S08 Explicitly Isolated Unknown Parts Block */}
      {evaluation.unknownParts.length > 0 && (
        <div className="fst-subcard fst-subcard--dashed" aria-label="未知部位单独列示">
          <div className="fst-subcard-title">
            <HelpCircle size={14} />
            <strong>以下关键部位数据未知（单独列示，不参与推算）：</strong>
          </div>
          <ul className="fst-bullet-list">
            {evaluation.unknownParts.map((u) => (
              <li key={u.part}>
                <strong>{u.partLabel}</strong>：{u.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* M19 Adjacent Size Difference Explanation */}
      {evaluation.adjacentDiffs.length > 0 && evaluation.recommendedSize && evaluation.adjacentSize && (
        <div className="fst-subcard">
          <strong>
            相邻两码差异（{evaluation.recommendedSize} 码 vs {evaluation.adjacentSize} 码）：
          </strong>
          <ul className="fst-bullet-list">
            {evaluation.adjacentDiffs.map((diff) => (
              <li key={diff.part}>{diff.summary}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Separate Voluntary Body Net Ease Notes */}
      {evaluation.bodyEaseGuidance.length > 0 && (
        <div className="fst-subcard">
          <strong>自愿人体净尺寸余量参考（独立于成衣对照差值）：</strong>
          <ul className="fst-bullet-list">
            {evaluation.bodyEaseGuidance.map((note) => (
              <li key={note.part}>{note.note}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Limitations & Provenance Footer */}
      {evaluation.limitations.length > 0 && (
        <div className="fst-limitations">
          <strong>局限与测量边界：</strong>
          <ul>
            {evaluation.limitations.map((lim, i) => (
              <li key={i}>{lim}</li>
            ))}
          </ul>
        </div>
      )}

      <footer className="fst-footer">
        <div className="fst-meta-line">
          <span>
            尺码表来源：{chart ? `${chart.sourceLabel} (rev.${chart.chartRevision})` : '无可用尺码表'}
          </span>
          <span>
            SKU 核验：{evaluation.chartValidForCurrentSku ? '与当前款匹配' : '未匹配 / 已失效'}
          </span>
        </div>

        <div className="fst-actions">
          {chart?.sourceRef && props.onOpenChartSource && (
            <button
              type="button"
              className="fst-btn"
              onClick={() => props.onOpenChartSource?.(chart.sourceRef as string)}
            >
              <ExternalLink size={14} />
              <span>查看原表来源</span>
            </button>
          )}
          {props.onRequestUploadChart && (
            <button
              type="button"
              className="fst-btn"
              onClick={props.onRequestUploadChart}
            >
              <span>补传/更新尺码图</span>
            </button>
          )}
          {props.onRequestFeedback && (
            <button
              type="button"
              className="fst-btn"
              onClick={props.onRequestFeedback}
            >
              <span>反馈实穿松紧</span>
            </button>
          )}
        </div>
      </footer>
    </section>
  );
}
