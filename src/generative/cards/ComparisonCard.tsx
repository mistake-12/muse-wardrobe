import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import type {
  ComparisonCard as ComparisonCardType,
  GenerativeCardAction,
} from '../../types/muse2';
import { SafeCardImage } from '../CardChrome';
import { sanitizePlainText } from '../utils';
import { cleanGarmentDisplayTitle } from './ProductCard';

export type ComparisonCardProps = {
  card: ComparisonCardType;
  onAction?: (action: GenerativeCardAction, card: ComparisonCardType) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

/**
 * Clean visual side-by-side comparison card:
 * prioritizes photos, recommendation badge, and wardrobe-gain cues;
 * keeps detailed metric matrix collapsible to avoid cognitive overload.
 */
export function ComparisonCard({
  card,
  onAction,
  onPreviewImage,
}: ComparisonCardProps) {
  const [tableOpen, setTableOpen] = useState(false);
  const data = card.data;
  const entries = Array.isArray(data?.entries) ? data.entries : [];
  const dimensions = Array.isArray(data?.dimensions) ? data.dimensions : [];

  if (!data || entries.length === 0) return null;

  const emit = (action: GenerativeCardAction) => onAction?.(action, card);
  const recommended = entries.find((e) => e.id === data.recommendedEntryId) || entries[0];
  const kicker =
    data.subject === 'product'
      ? '单品对比'
      : data.subject === 'fit'
        ? '版型尺码对比'
        : '方案对比';

  return (
    <article
      className="gen-shelf-card"
      data-card-type="ComparisonCard"
      aria-label={card.title || kicker}
    >
      <div className="gen-shelf-head">
        <span className="gen-shelf-kicker">{kicker}</span>
        <span className="gen-shelf-count">{entries.length} 项对比</span>
      </div>

      {card.title && (
        <strong style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--gen-ink)', lineHeight: 1.35 }}>
          {sanitizePlainText(card.title, 44)}
        </strong>
      )}

      <div
        className="gen-compare-visual-grid"
        style={{
          gridTemplateColumns:
            entries.length >= 3
              ? 'repeat(auto-fit, minmax(112px, 1fr))'
              : 'repeat(2, minmax(0, 1fr))',
        }}
      >
        {entries.slice(0, 3).map((entry) => {
          const isRec = entry.id === data.recommendedEntryId;
          const label =
            data.subject === 'product'
              ? cleanGarmentDisplayTitle(entry.title, 20)
              : sanitizePlainText(entry.title, 24);
          return (
            <div
              key={entry.id}
              className={`gen-compare-visual-col${isRec ? ' is-recommended' : ''}`}
            >
              {entry.imageUrl && (
                <div className="gen-compare-visual-photo">
                  <SafeCardImage
                    src={entry.imageUrl}
                    alt={label}
                    fallbackLabel="单品图"
                    onClick={
                      onPreviewImage
                        ? (url) => onPreviewImage(url, label)
                        : undefined
                    }
                  />
                  {isRec && (
                    <span className="gen-compare-rec-tag">
                      <Check size={10} /> 更推荐
                    </span>
                  )}
                </div>
              )}
              <div className="gen-compare-visual-body">
                {!entry.imageUrl && isRec && (
                  <span className="gen-pill gen-pill--candidate" style={{ alignSelf: 'flex-start' }}>
                    <Check size={10} /> 更推荐
                  </span>
                )}
                <strong className="gen-compare-visual-title">{label}</strong>
                {typeof entry.wardrobeGainCount === 'number' && entry.wardrobeGainCount > 0 && (
                  <span className="gen-shelf-cue">可解锁 +{entry.wardrobeGainCount} 套</span>
                )}
                {entry.occasionVersatility && (
                  <span style={{ fontSize: 11, color: 'var(--gen-muted)', lineHeight: 1.4 }}>
                    {sanitizePlainText(entry.occasionVersatility, 28)}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {data.verdict && (
        <p
          style={{
            margin: 0,
            fontSize: 12.5,
            lineHeight: 1.55,
            color: 'var(--gen-ink-soft)',
            background: '#ffffff',
            border: '1px solid #eeebe8',
            borderRadius: 11,
            padding: '8px 11px',
          }}
        >
          {sanitizePlainText(data.verdict, 180)}
        </p>
      )}

      {dimensions.length > 0 && (
        <>
          <button
            type="button"
            className="gen-inline-expand-btn"
            aria-expanded={tableOpen}
            onClick={() => setTableOpen((v) => !v)}
          >
            {tableOpen ? '收起详细对比表' : `展开 ${dimensions.length} 项详细对比`}
            {tableOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>

          {tableOpen && (
            <table className="gen-compare-table" aria-label="关键维度对比表">
              <thead>
                <tr>
                  <th>维度</th>
                  {entries.slice(0, 3).map((e) => (
                    <th key={e.id} style={{ color: 'var(--gen-ink)' }}>
                      {sanitizePlainText(e.title, 10)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dimensions.map((dim) => {
                  const values = entries.slice(0, 3).map((e) => e.metrics?.[dim.key] ?? '—');
                  const allSame = new Set(values).size <= 1;
                  return (
                    <tr key={dim.key}>
                      <th>{sanitizePlainText(dim.label, 14)}</th>
                      {values.map((val, idx) => (
                        <td
                          key={`${dim.key}-${entries[idx].id}`}
                          className={!allSame ? 'gen-compare-diff' : undefined}
                        >
                          {sanitizePlainText(val, 26)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </>
      )}

      {recommended && (
        <div className="gen-shelf-actions">
          <button
            type="button"
            className="m2-btn sm primary"
            style={{ flex: 1, height: 36, borderRadius: 10 }}
            onClick={() =>
              emit({
                id: data.subject === 'product' ? 'try_on' : 'try_on',
                label: '试穿推荐项',
                variant: 'primary',
                targetRef: recommended.id,
                payload: {
                  entryId: recommended.id,
                  productId: data.subject === 'product' ? recommended.id : undefined,
                  itemName: recommended.title,
                },
              })
            }
          >
            <Sparkles size={13} />
            {data.subject === 'product' ? '试穿推荐款' : '试穿推荐方案'}
          </button>
        </div>
      )}
    </article>
  );
}

export default ComparisonCard;
