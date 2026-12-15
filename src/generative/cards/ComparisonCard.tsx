import {
  AlertTriangle,
  Check,
  Info,
  Ruler,
  Scale,
  Sparkles,
} from 'lucide-react';
import {
  formatFenYuan,
  type ComparisonCard as ComparisonCardType,
  type GenerativeCardAction,
} from '../../types/muse2';
import { CardChrome, SafeCardImage } from '../CardChrome';
import { PRICE_BASIS_LABELS, sanitizePlainText } from '../utils';

export type ComparisonCardProps = {
  card: ComparisonCardType;
  onAction?: (action: GenerativeCardAction, card: ComparisonCardType) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

export function ComparisonCard({
  card,
  onAction,
  onPreviewImage,
  onRetry,
  compact = false,
}: ComparisonCardProps) {
  const data = card.data;
  const entries = Array.isArray(data?.entries) ? data.entries : [];
  const dimensions = Array.isArray(data?.dimensions) ? data.dimensions : [];
  const emit = (action: GenerativeCardAction) => onAction?.(action, card);

  const recommended = entries.find((e) => e.id === data?.recommendedEntryId);

  return (
    <CardChrome
      cardType="ComparisonCard"
      kicker={
        data?.subject === 'product'
          ? 'SIDE-BY-SIDE · 商品对比'
          : data?.subject === 'fit'
            ? 'SIDE-BY-SIDE · 尺码合身对比'
            : 'SIDE-BY-SIDE · 搭配方案对比'
      }
      title={card.title}
      subtitle={card.subtitle}
      serifTitle
      compact={compact}
      status={
        card.status === 'ready' && entries.length === 0
          ? 'empty'
          : card.stale
            ? 'stale'
            : card.status
      }
      statusMessage={card.riskNotice || undefined}
      onRetry={onRetry}
      badges={
        recommended ? (
          <span className="gen-pill gen-pill--candidate">
            <Scale size={11} />
            Lumi 优先推荐：{sanitizePlainText(recommended.title, 26)}
          </span>
        ) : undefined
      }
      footer={
        entries.length > 0 ? (
          <>
            {recommended && (
              <button
                type="button"
                className="gen-btn gen-btn--primary"
                onClick={() =>
                  emit({
                    id: data.subject === 'product' ? 'open_product' : 'try_on',
                    label:
                      data.subject === 'product'
                        ? `查看「${recommended.title}」`
                        : `试穿推荐项`,
                    variant: 'primary',
                    targetRef: recommended.id,
                    payload: {
                      entryId: recommended.id,
                      itemName: recommended.title,
                    },
                  })
                }
              >
                <Sparkles size={13} />
                {data.subject === 'product' ? '优先看推荐款' : '试穿推荐方案'}
              </button>
            )}

            {data.subject !== 'outfit' && (
              <button
                type="button"
                className="gen-btn gen-btn--soft"
                onClick={() =>
                  emit({
                    id: 'check_size',
                    label: '尺码对比',
                    variant: 'secondary',
                    targetRef: recommended?.id || entries[0]?.id,
                    payload: {
                      entryIds: entries.map((e) => e.id),
                    },
                  })
                }
              >
                <Ruler size={13} />
                对比尺码
              </button>
            )}

            <button
              type="button"
              className="gen-btn"
              onClick={() =>
                emit({
                  id: 'ask_lumi',
                  label: '继续追问差异',
                  variant: 'secondary',
                  payload: {
                    prompt: `再帮我细说一下这几项在通勤耐穿度和显高比例上的区别。`,
                  },
                })
              }
            >
              继续追问
            </button>
          </>
        ) : undefined
      }
    >
      {entries.length > 0 && (
        <>
          {!data.priceComparisonAllowed && (
            <div className="gen-status-banner gen-status-banner--info">
              <Info size={13} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                {sanitizePlainText(
                  data.priceComparisonNote ||
                    '价格口径不同（如活动价与页面价），本次不直接计算差价。',
                  180,
                )}
              </span>
            </div>
          )}

          <div
            className="gen-compare-grid"
            style={{
              gridTemplateColumns:
                entries.length >= 3
                  ? 'repeat(auto-fit, minmax(120px, 1fr))'
                  : 'repeat(2, minmax(0, 1fr))',
            }}
          >
            {entries.map((entry) => {
              const isRec = entry.id === data.recommendedEntryId;
              return (
                <div
                  key={entry.id}
                  className={`gen-compare-col ${isRec ? 'is-recommended' : ''}`}
                >
                  {entry.imageUrl && (
                    <div className="gen-compare-thumb">
                      <SafeCardImage
                        src={entry.imageUrl}
                        alt={entry.title}
                        onClick={
                          onPreviewImage
                            ? (url) => onPreviewImage(url, entry.title)
                            : undefined
                        }
                      />
                    </div>
                  )}
                  <div className="gen-badge-row">
                    {isRec && (
                      <span className="gen-pill gen-pill--candidate">
                        <Check size={10} /> 推荐
                      </span>
                    )}
                    {typeof entry.wardrobeGainCount === 'number' && (
                      <span className="gen-pill gen-pill--owned gen-tabular">
                        +{entry.wardrobeGainCount} 套
                      </span>
                    )}
                  </div>
                  <strong style={{ fontSize: 13, lineHeight: 1.4 }}>
                    {sanitizePlainText(entry.title, 48)}
                  </strong>
                  {entry.priceFen !== undefined && (
                    <div className="gen-price-line">
                      <span
                        className="gen-tabular"
                        style={{
                          fontFamily: 'var(--gen-serif)',
                          fontSize: 17,
                          fontWeight: 600,
                        }}
                      >
                        {formatFenYuan(entry.priceFen)}
                      </span>
                      {entry.priceBasis && (
                        <span className="gen-price-basis">
                          {PRICE_BASIS_LABELS[entry.priceBasis] || ''}
                        </span>
                      )}
                    </div>
                  )}
                  {entry.occasionVersatility && (
                    <span className="gen-card-subtitle" style={{ margin: 0 }}>
                      适用：{sanitizePlainText(entry.occasionVersatility, 48)}
                    </span>
                  )}
                  {entry.overlapWarning && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'flex-start',
                        gap: 4,
                        fontSize: 11,
                        color: 'var(--gen-amber)',
                      }}
                    >
                      <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 2 }} />
                      {sanitizePlainText(entry.overlapWarning, 64)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {dimensions.length > 0 && (
            <table className="gen-compare-table" aria-label="关键维度对比表">
              <thead>
                <tr>
                  <th>维度</th>
                  {entries.map((e) => (
                    <th key={e.id} style={{ color: 'var(--gen-ink)' }}>
                      {sanitizePlainText(e.title, 14)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dimensions.map((dim) => {
                  const values = entries.map(
                    (e) => e.metrics?.[dim.key] ?? '未知',
                  );
                  const allSame = new Set(values).size <= 1;
                  return (
                    <tr key={dim.key}>
                      <th>
                        {sanitizePlainText(dim.label, 20)}
                        {dim.unit ? ` (${dim.unit})` : ''}
                      </th>
                      {values.map((val, idx) => (
                        <td
                          key={`${dim.key}-${entries[idx].id}`}
                          className={!allSame ? 'gen-compare-diff' : undefined}
                        >
                          {sanitizePlainText(val, 40)}
                          {allSame && idx === values.length - 1 ? (
                            <span
                              style={{
                                display: 'block',
                                fontSize: 10,
                                color: 'var(--gen-muted)',
                                fontWeight: 400,
                              }}
                            >
                              两项一致
                            </span>
                          ) : null}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {data.verdict && (
            <div className="gen-editorial-note">
              <strong>Lumi 对比结论：</strong>
              {sanitizePlainText(data.verdict, 260)}
            </div>
          )}
        </>
      )}
    </CardChrome>
  );
}

export default ComparisonCard;
