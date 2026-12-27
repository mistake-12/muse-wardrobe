import type { GarmentCategory, ProductSizeChart } from '../types/muse2.ts';
import { normalizeMerchantChart, reviewMerchantChart, sizeColumns } from '../size-measurements.ts';

export function SizeChartReview({ chart, category, onApply }: {
  chart: ProductSizeChart;
  category?: GarmentCategory;
  onApply: (value: ProductSizeChart) => void;
}) {
  const current = normalizeMerchantChart(chart, category);
  if (!current.pending.length) return null;
  const standard = reviewMerchantChart(chart, 'standard');
  const preview = normalizeMerchantChart(standard, category);
  const examples = sizeColumns(category, chart.rows).flatMap(({ key, label }) => {
    if (!current.pending.some(item => item.includes(label))) return [];
    const sample = chart.rows.find(row => row[key] != null);
    if (!sample) return [];
    const raw = sample[key];
    const result = preview.rows.find(row => row.sizeLabel === sample.sizeLabel)?.[key];
    return [`${sample.sizeLabel} 码${label} ${raw}${result != null ? ` → ${result} cm` : '（无法可靠换算）'}`];
  });
  return (
    <section className="m2-card paper" aria-label="异常尺寸" style={{ marginBottom: 12 }}>
      <strong>发现特殊尺寸</strong>
      <p className="m2-subtitle"> {examples.join('；')}。有依据的尺寸可换算，无法确定的尺寸将保留待补项。</p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        <button type="button" className="m2-btn primary" onClick={() => onApply(standard)}>统一尺寸标准</button>
        <button type="button" className="m2-btn secondary" onClick={() => onApply(reviewMerchantChart(chart, 'merchant'))}>保留商家尺寸</button>
      </div>
    </section>
  );
}
