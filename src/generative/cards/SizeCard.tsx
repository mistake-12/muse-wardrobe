import { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Ruler,
  ShoppingBag,
  Upload,
} from 'lucide-react';
import {
  FIT_FEEDBACK_LABELS,
  type FitFeedbackTag,
  type GenerativeCardAction,
  type SizeCard as SizeCardType,
} from '../../types/muse2';
import { CardChrome } from '../CardChrome';
import { formatMeasureCm, safeExternalUrl, sanitizePlainText } from '../utils';

export type SizeCardProps = {
  card: SizeCardType;
  onAction?: (action: GenerativeCardAction, card: SizeCardType) => void;
  onRetry?: () => void;
  compact?: boolean;
};

const QUICK_FEEDBACK_TAGS: FitFeedbackTag[] = [
  'just_right',
  'too_tight',
  'too_loose',
  'sleeve_long',
  'shoulder_tight',
];

export function SizeCard({
  card,
  onAction,
  onRetry,
  compact = false,
}: SizeCardProps) {
  const rec = card.data?.recommendation;
  const [selectedTags, setSelectedTags] = useState<FitFeedbackTag[]>(
    card.data?.submittedFeedback || [],
  );
  const [feedbackSent, setFeedbackSent] = useState(
    Boolean(card.data?.submittedFeedback?.length),
  );
  const emit = (action: GenerativeCardAction) => onAction?.(action, card);

  const safeChartUrl = safeExternalUrl(rec?.sourceChartUrl);
  const rows = Array.isArray(rec?.sizeMatrix) ? rec.sizeMatrix : [];
  const deltas = Array.isArray(rec?.deltas) ? rec.deltas : [];
  const missingFields = Array.isArray(rec?.missingFields)
    ? rec.missingFields
    : [];

  const toggleFeedback = (tag: FitFeedbackTag) => {
    const next = selectedTags.includes(tag)
      ? selectedTags.filter((t) => t !== tag)
      : [...selectedTags, tag];
    setSelectedTags(next);
    setFeedbackSent(true);
    emit({
      id: 'submit_fit_feedback',
      label: FIT_FEEDBACK_LABELS[tag],
      targetRef: rec?.productId || card.entityRef || card.id,
      payload: {
        productId: rec?.productId,
        itemName: rec?.productTitle,
        sizeLabel: rec?.recommendedSize,
        tag,
        tags: next,
        labels: next.map((t) => FIT_FEEDBACK_LABELS[t]),
      },
    });
  };

  return (
    <CardChrome
      cardType="SizeCard"
      kicker="SIZE CONSULTANT · 三档案尺码推荐"
      title={
        rec?.recommendedSize
          ? `建议选择 ${sanitizePlainText(rec.recommendedSize, 12)} 码`
          : card.title || '尺码数据不足，待补充'
      }
      subtitle={
        rec
          ? `${sanitizePlainText(rec.productTitle, 64)}${rec.skuLabel ? ` · ${sanitizePlainText(rec.skuLabel, 24)}` : ''}`
          : card.subtitle
      }
      serifTitle
      compact={compact}
      status={
        card.status === 'ready' && !rec
          ? 'empty'
          : card.stale
            ? 'stale'
            : card.status
      }
      statusMessage={card.riskNotice || undefined}
      onRetry={onRetry}
      badges={
        rec ? (
          <>
            <span
              className={`gen-pill ${
                rec.confidence === 'high'
                  ? 'gen-pill--owned'
                  : rec.confidence === 'medium'
                    ? 'gen-pill--neutral'
                    : 'gen-pill--wishlist'
              }`}
            >
              可信度：{sanitizePlainText(rec.confidenceLabel, 16) || '中等'}
            </span>
            {rec.expectedFitFeel && (
              <span className="gen-pill gen-pill--candidate">
                预计上身：{sanitizePlainText(rec.expectedFitFeel, 24)}
              </span>
            )}
          </>
        ) : undefined
      }
      footer={
        rec ? (
          <>
            <button
              type="button"
              className="gen-btn gen-btn--primary"
              onClick={() =>
                emit({
                  id: 'add_to_fitting_room',
                  label: '加入试衣间',
                  variant: 'primary',
                  targetRef: rec.productId,
                  payload: {
                    productId: rec.productId,
                    itemName: rec.productTitle,
                    selectedSize: rec.recommendedSize,
                  },
                })
              }
            >
              <ShoppingBag size={13} />
              加入试衣间
            </button>

            {safeChartUrl ? (
              <a
                href={safeChartUrl}
                target="_blank"
                rel="noopener noreferrer"
                referrerPolicy="no-referrer"
                className="gen-btn"
                onClick={() =>
                  emit({
                    id: 'open_source',
                    label: '查看商家尺码表',
                    variant: 'secondary',
                    targetRef: rec.productId,
                    payload: { url: safeChartUrl, productId: rec.productId },
                  })
                }
              >
                查看商家尺码表
                <ArrowUpRight size={12} />
              </a>
            ) : (
              <button
                type="button"
                className="gen-btn"
                onClick={() =>
                  emit({
                    id: 'ask_lumi',
                    label: '补传尺码表截图',
                    variant: 'secondary',
                    targetRef: rec.productId,
                    payload: {
                      productId: rec.productId,
                      prompt: `我想补充上传「${rec.productTitle}」的商家尺码表截图来重新计算尺码。`,
                    },
                  })
                }
              >
                <Upload size={13} />
                补传尺码表
              </button>
            )}
          </>
        ) : undefined
      }
      footnote={
        rec && (
          <>
            <span>{sanitizePlainText(rec.caveat, 120)}</span>
            <span>单位：cm（成衣平铺/围度独立换算）</span>
          </>
        )
      }
    >
      {rec && (
        <>
          {/* Headline & Reference Garment Anchor */}
          <div className="gen-size-hero">
            <div>
              <span className="gen-card-kicker">
                <Ruler size={11} /> RECOMMENDED SIZE
              </span>
              <div style={{ marginTop: 4, fontSize: 13, color: 'var(--gen-ink)' }}>
                {rec.referenceGarmentName ? (
                  <>
                    对照参考衣：
                    <strong>
                      {sanitizePlainText(rec.referenceGarmentName, 40)}
                      {rec.referenceGarmentSize ? ` (${rec.referenceGarmentSize})` : ''}
                    </strong>
                  </>
                ) : (
                  '暂未绑定参考衣，建议在个人尺码档案中添加 1 件最合身衣物。'
                )}
              </div>
              {rec.adjacentSizes.length > 0 && (
                <div className="gen-card-subtitle" style={{ marginTop: 3 }}>
                  相邻备选码：{rec.adjacentSizes.join(' / ')}
                </div>
              )}
            </div>
            <div className="gen-size-letter" aria-label="推荐尺码">
              {rec.recommendedSize || '—'}
            </div>
          </div>

          {/* Delta Comparison Pills (+2cm / +1cm / 相同) */}
          {deltas.length > 0 && (
            <div className="gen-badge-row" aria-label="与参考衣关键部位差值">
              {deltas.map((d) => {
                const isPlus = typeof d.deltaCm === 'number' && d.deltaCm > 0.05;
                const isMinus = typeof d.deltaCm === 'number' && d.deltaCm < -0.05;
                return (
                  <span
                    key={d.key}
                    className="gen-pill gen-pill--neutral gen-tabular"
                  >
                    {sanitizePlainText(d.labelZh, 12)}
                    <span
                      className={`gen-delta-chip ${
                        isPlus
                          ? 'gen-delta-chip--plus'
                          : isMinus
                            ? 'gen-delta-chip--minus'
                            : ''
                      }`}
                    >
                      {sanitizePlainText(d.deltaText, 16)}
                    </span>
                  </span>
                );
              })}
            </div>
          )}

          {/* M / L / XL Dimension Matrix */}
          {rows.length > 0 && (
            <table className="gen-size-table" aria-label="商家尺码维度矩阵">
              <thead>
                <tr>
                  <th>尺码</th>
                  <th>胸围</th>
                  <th>衣长</th>
                  <th>肩宽</th>
                  {rows.some((r) => r.sleeveCm != null) && <th>袖长</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const isRec =
                    rec.recommendedSize &&
                    row.sizeLabel.toUpperCase() ===
                      rec.recommendedSize.toUpperCase();
                  return (
                    <tr
                      key={row.sizeLabel}
                      className={isRec ? 'is-recommended' : undefined}
                    >
                      <td>
                        {row.sizeLabel}
                        {isRec && (
                          <span
                            className="gen-delta-chip"
                            style={{
                              background: 'var(--gen-wine)',
                              color: '#fff',
                              marginLeft: 5,
                            }}
                          >
                            推荐
                          </span>
                        )}
                      </td>
                      <td>{formatMeasureCm(row.chestCm)}</td>
                      <td>{formatMeasureCm(row.lengthCm)}</td>
                      <td>{formatMeasureCm(row.shoulderCm)}</td>
                      {rows.some((r) => r.sleeveCm != null) && (
                        <td>{formatMeasureCm(row.sleeveCm)}</td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {missingFields.length > 0 && (
            <div className="gen-status-banner gen-status-banner--warning">
              <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                缺少以下维度数据：{missingFields.map((f) => sanitizePlainText(f, 20)).join('、')}
                （未补全，绝不猜测）
              </span>
            </div>
          )}

          {/* Post-Purchase Fit Feedback Chips */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="gen-card-kicker">
              购后合身反馈（帮助校准下次推荐）
              {feedbackSent && (
                <span style={{ color: 'var(--gen-sage)', marginLeft: 4 }}>
                  <Check size={11} style={{ verticalAlign: 'middle' }} /> 已记录
                </span>
              )}
            </span>
            <div className="gen-feedback-chips" role="group" aria-label="合身反馈标签">
              {QUICK_FEEDBACK_TAGS.map((tag) => {
                const active = selectedTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    aria-pressed={active}
                    className={`gen-btn gen-btn--sm ${
                      active ? 'gen-btn--active' : 'gen-btn--soft'
                    }`}
                    onClick={() => toggleFeedback(tag)}
                  >
                    {FIT_FEEDBACK_LABELS[tag]}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </CardChrome>
  );
}

export default SizeCard;
