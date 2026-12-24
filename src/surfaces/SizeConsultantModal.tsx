import type { MeasurementReview } from '../reference-measurements';
import { BODY_MEASUREMENT_FIELDS, sizeColumns, type SizeColumn } from '../size-measurements.ts';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Plus,
  Ruler,
  Shirt,
  Sparkles,
  Upload,
  UserRound,
} from 'lucide-react';
import {
  FIT_FEEDBACK_LABELS,
  type FitFeedbackTag,
  type FitProfile,
  type GarmentCategory,
  type MuseProduct,
  type ProductSizeChart,
  type ProductSizeRow,
  type SizeRecommendation,
} from '../types/muse2.ts';
import {
  CATEGORY_LABELS,
  computeSizeRecommendation,
} from './muse2Fixtures.ts';
import { MuseSheet } from './MuseSheet.tsx';

type SizeTab = 'recommend' | 'references' | 'body';

const editableBodyFields = BODY_MEASUREMENT_FIELDS.filter(({ key }) => key !== 'inseamCm');

const QUICK_FIT_FEEDBACK_TAGS: FitFeedbackTag[] = [
  'just_right',
  'too_tight',
  'too_loose',
  'sleeve_long',
  'shoulder_tight',
  'waist_tight',
];

const FIT_PREF_OPTIONS: Array<{ value: FitProfile['fitPreference']; label: string }> = [
  { value: 'unspecified', label: '暂无偏好' },
  { value: 'slim', label: '修身利落' },
  { value: 'fitted', label: '标准合身' },
  { value: 'regular', label: '常规留余量' },
  { value: 'relaxed', label: '偏宽松松弛' },
  { value: 'oversized', label: '大廓形 Oversized' },
];

export interface SizeConsultantModalProps {
  open: boolean;
  archiveOnly?: boolean;
  fitProfile: FitProfile;
  products: MuseProduct[];
  initialProduct?: MuseProduct | null;
  onImportReference?: (url: string) => Promise<{ chart: ProductSizeChart; note: string; sourceUrl: string; productId: string }>;
  onClose: () => void;
  onSaveBody: (
    measurements: FitProfile['bodyMeasurements'],
    fitPreference: FitProfile['fitPreference'],
  ) => void | Promise<void>;
  onAddReference: (ref: Omit<FitProfile['referenceGarments'][number], 'id'>) => void | Promise<void>;
  onSubmitFitFeedback: (entry: {
    garmentOrProductId: string;
    itemName: string;
    sizeLabel: string | null;
    tags: FitFeedbackTag[];
    notes?: string;
  }) => void | Promise<void>;
  onOpenFittingRoom: (product: MuseProduct) => void;
  onRecommend: (profile: FitProfile, product: MuseProduct, chart?: ProductSizeChart) => Promise<SizeRecommendation>;
}

export function SizeConsultantModal({
  open,
  archiveOnly = false,
  fitProfile,
  products,
  initialProduct,
  onClose,
  onSaveBody,
  onAddReference,
  onImportReference,
  onSubmitFitFeedback,
  onOpenFittingRoom,
  onRecommend,
}: SizeConsultantModalProps) {
  const [selectedTab, setTab] = useState<SizeTab>(archiveOnly ? 'references' : 'recommend');
  const tab = archiveOnly && selectedTab === 'recommend' ? 'references' : selectedTab;
  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialProduct?.id || products[0]?.id || '',
  );
  const [customCharts, setCustomCharts] = useState<Record<string, ProductSizeChart>>({});
  const [manualChartOpen, setManualChartOpen] = useState(false);
  const [manualSize, setManualSize] = useState('');
  const [manualValues, setManualValues] = useState<Partial<Record<SizeColumn['key'], string>>>({});

  // Fit Feedback state
  const [selectedFeedbackTags, setSelectedFeedbackTags] = useState<FitFeedbackTag[]>([]);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [feedbackSaving, setFeedbackSaving] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');

  // Body archive editor state
  const [bodyDraft, setBodyDraft] = useState(fitProfile.bodyMeasurements);
  const [prefDraft, setPrefDraft] = useState(fitProfile.fitPreference);
  const [bodySaving, setBodySaving] = useState(false);
  const [bodyError, setBodyError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTab(archiveOnly ? 'references' : 'recommend');
    if (!archiveOnly && initialProduct?.id) setSelectedProductId(initialProduct.id);
  }, [archiveOnly, open, initialProduct?.id]);

  useEffect(() => {
    setBodyDraft(fitProfile.bodyMeasurements);
    setPrefDraft(fitProfile.fitPreference);
  }, [fitProfile.revision, fitProfile.bodyMeasurements, fitProfile.fitPreference]);

  // Add reference garment form
  const [refFormOpen, setRefFormOpen] = useState(false);
  const [refName, setRefName] = useState('');
  const [editingRefId, setEditingRefId] = useState<string | null>(null);
  const [refUrl, setRefUrl] = useState('');
  const [importedChart, setImportedChart] = useState<ProductSizeChart | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importRowConfirmed, setImportRowConfirmed] = useState(false);
  const [refHip, setRefHip] = useState('');
  const importVersion = useRef(0);
  const [importNote, setImportNote] = useState('');
  const cancelImport = () => { importVersion.current++; setImportedChart(null); setImportNote(''); setImportBusy(false); };
  const fillImportedSize = (size: string) => {
    setRefSize(size); setImportRowConfirmed(false);
    const row = importedChart?.rows.find((r) => r.sizeLabel === size); if (!row) return;
    setRefChest(String((refCategory === 'bottom' ? row.waistCm : row.chestCm) ?? ''));
    setRefLength(String(row.lengthCm ?? '')); setRefShoulder(String(row.shoulderCm ?? '')); setRefSleeve(String(row.sleeveCm ?? '')); setRefHip(String(row.hipCm ?? ''));
    setGirthMethod(importedChart?.measurementMethod === 'garment_half_width' ? 'flat' : importedChart?.measurementMethod === 'garment_circumference' ? 'full' : 'unknown');
    setShoulderMethod('unknown');
  };
  useEffect(() => { if (!open) { importVersion.current++; setImportBusy(false); } }, [open]);
  const [refSource, setRefSource] = useState<'merchant' | 'measured'>('merchant');
  const [girthMethod, setGirthMethod] = useState<MeasurementReview['girthMethod']>('unknown');
  const [shoulderMethod, setShoulderMethod] = useState<MeasurementReview['shoulderMethod']>('unknown');
  const [refCategory, setRefCategory] = useState<GarmentCategory>('coat');
  const [refSize, setRefSize] = useState('');
  const [refChest, setRefChest] = useState('');
  const [refLength, setRefLength] = useState('');
  const [refShoulder, setRefShoulder] = useState('');
  const [refSleeve, setRefSleeve] = useState('');
  const [refSaving, setRefSaving] = useState(false);
  const [refError, setRefError] = useState('');
  const [refNote, setRefNote] = useState('');
  const importedReviewFields = importedChart?.rows.find((row) => row.sizeLabel === refSize)?.reviewFields
    ?.filter((key) => key !== 'inseamCm') ?? [];

  const availableProducts = useMemo(() =>
    initialProduct && !products.some((product) => product.id === initialProduct.id)
      ? [initialProduct, ...products]
      : products, [initialProduct, products]);
  const activeProduct = availableProducts.find((product) => product.id === selectedProductId)
    ?? availableProducts[0];

  useEffect(() => {
    setManualChartOpen(false);
    setManualSize('');
    setManualValues({});
    setSelectedFeedbackTags([]);
    setFeedbackSubmitted(false);
    setFeedbackError('');
  }, [activeProduct?.id, open]);

  const [resolved, setResolved] = useState<{ key: string; data: SizeRecommendation } | null>(null);
  const chart = useMemo(() => activeProduct ? customCharts[activeProduct.id] : undefined, [activeProduct, customCharts]);
  const requestKey = activeProduct ? `${activeProduct.id}:${fitProfile.revision}:${chart?.chartRev ?? ''}` : '';
  useEffect(() => {
    if (!open || archiveOnly || !activeProduct) return;
    let cancelled = false;
    void onRecommend(fitProfile, activeProduct, chart).then((data) => {
      if (!cancelled) setResolved({ key: requestKey, data });
    }).catch((error) => {
      if (cancelled) return;
      const data = computeSizeRecommendation(fitProfile, activeProduct, null);
      const message = error instanceof Error ? error.message : '自动获取尺码表失败。';
      setResolved({ key: requestKey, data: { ...data, caveat: `${message} ${data.caveat}` } });
    });
    return () => { cancelled = true; };
  }, [open, archiveOnly, activeProduct, fitProfile, chart, requestKey, onRecommend]);
  const recommendation = resolved?.key === requestKey ? resolved.data : null;
  const columns = sizeColumns(activeProduct?.category, recommendation?.sizeMatrix);
  const shoeProduct = columns[0]?.key === 'footLengthCm';

  const toggleFeedbackTag = (tag: FitFeedbackTag) => {
    setFeedbackSubmitted(false);
    setFeedbackError('');
    setSelectedFeedbackTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleSaveManualChart = () => {
    if (!activeProduct) return;
    const row: ProductSizeRow = { sizeLabel: manualSize.trim() };
    for (const { key } of columns) {
      const value = Number(manualValues[key]);
      if (Number.isFinite(value) && value > 0) row[key] = value;
    }
    if (!row.sizeLabel || !columns.some(({ key }) => row[key] != null)) return;
    setCustomCharts((previous) => {
      const rows = [...(previous[activeProduct.id]?.rows ?? [])];
      const index = rows.findIndex(({ sizeLabel }) => sizeLabel === row.sizeLabel);
      if (index >= 0) rows[index] = row;
      else rows.push(row);
      return {
        ...previous,
        [activeProduct.id]: {
          productId: activeProduct.id,
          chartRev: (previous[activeProduct.id]?.chartRev ?? 0) + 1,
          unit: 'cm',
          measurementMethod: 'garment_circumference',
          source: 'user_upload',
          rows,
          parsedAt: new Date().toISOString(),
        },
      };
    });
    setManualValues({});
    setManualSize('');
    setManualChartOpen(false);
  };

  return (
    <MuseSheet
      open={open}
      fullHeight
      title={archiveOnly ? '尺码档案' : '个人尺码顾问'}
      subtitle={archiveOnly ? undefined : '按身体档案、合身参考衣与商家尺寸核对尺码'}
      onClose={onClose}
    >
      <div className="m2-rail" role="tablist" aria-label={archiveOnly ? '尺码档案分区' : '尺码顾问分区'} style={{ marginBottom: 12 }}>
        {!archiveOnly && <button
          type="button"
          role="tab"
          aria-selected={tab === 'recommend'}
          className={`m2-pill wine-active${tab === 'recommend' ? ' active' : ''}`}
          onClick={() => setTab('recommend')}
        >
          <Ruler size={12} />
          尺码推荐
        </button>}
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'references'}
          className={`m2-pill wine-active${tab === 'references' ? ' active' : ''}`}
          onClick={() => setTab('references')}
        >
          <Shirt size={12} />
          最合身参考衣 ({fitProfile.referenceGarments.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'body'}
          className={`m2-pill wine-active${tab === 'body' ? ' active' : ''}`}
          onClick={() => setTab('body')}
        >
          <UserRound size={12} />
          身体档案
        </button>
      </div>

      {tab === 'recommend' && !activeProduct && <p className="m2-subtitle">请选择要核对尺码的商品。</p>}
      {tab === 'recommend' && activeProduct && (
        <label className="m2-field" style={{ marginBottom: 12 }}>
          选择要核对尺码的候选商品
          <select
            className="m2-input"
            disabled={feedbackSaving}
            value={activeProduct.id}
            onChange={(e) => setSelectedProductId(e.target.value)}
          >
            {availableProducts.map((product) => (
              <option key={product.id} value={product.id}>
                {product.title.slice(0, 28)} ({CATEGORY_LABELS[product.category || 'coat']})
              </option>
            ))}
          </select>
        </label>
      )}
      {tab === 'recommend' && activeProduct && !recommendation && <p role="status" className="m2-subtitle">正在读取尺码建议…</p>}
      {tab === 'recommend' && activeProduct && recommendation && (
        <div>
          <section className="m2-card featured">
            <div className="m2-card-head">
              <div>
                <span className="m2-eyebrow">{shoeProduct ? '鞋码比对' : '成衣尺码比对'}</span>
                <h3 style={{ fontSize: 20, fontFamily: 'var(--m2-serif)', marginTop: 3 }}>
                  {recommendation.recommendedSize
                    ? `建议选择 ${recommendation.recommendedSize} 码`
                    : recommendation.sizeMatrix.length ? '暂无法推荐，请核对参考数据' : '待补充商家尺码表'}
                </h3>
              </div>
              <span
                className={`m2-badge ${
                  recommendation.confidence === 'high'
                    ? 'sage'
                    : recommendation.confidence === 'insufficient_data'
                      ? 'amber'
                      : 'wine'
                }`}
              >
                可信度：{recommendation.confidenceLabel}
              </span>
            </div>

            <div className="m2-briefing-meta">
              <span className="m2-badge wine">{shoeProduct ? '鞋内长评估' : '预计上身'}：{recommendation.expectedFitFeel}</span>
              {recommendation.referenceGarmentName && (
                <span className="m2-badge">
                  参照：{recommendation.referenceGarmentName} ({recommendation.referenceGarmentSize})
                </span>
              )}
            </div>

            {recommendation.sizeMatrix.length > 0 ? (
              <>
                <div className="m2-delta-grid m2-tabular">
                  {recommendation.deltas.filter((d) => d.key !== 'inseam').map((d) => (
                    <div className="m2-delta-cell" key={d.key}>
                      <span>
                        {d.labelZh}（{recommendation.referenceGarmentName ? '参考衣' : '估算目标'} {d.referenceCm != null ? `${d.referenceCm} cm` : '未知'}）
                      </span>
                      <strong>{d.candidateCm !== null ? `${d.candidateCm}cm` : '未知'}</strong>
                      <small>尺寸差值：{d.deltaText}</small>
                    </div>
                  ))}
                </div>

                <table className="m2-size-table" aria-label="商家尺码表（cm）">
                  <thead>
                    <tr>
                      <th>尺码</th>
                      {columns.map(({ key, label }) => <th key={key}>{label} (cm)</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {recommendation.sizeMatrix.map((row) => (
                      <tr
                        key={row.sizeLabel}
                        className={row.sizeLabel === recommendation.recommendedSize ? 'recommended' : undefined}
                      >
                        <td>
                          {row.sizeLabel}
                          {row.sizeLabel === recommendation.recommendedSize ? ' ★' : ''}
                        </td>
                        {columns.map(({ key }) => <td key={key}>{row[key] ?? '—'}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <div className="m2-alert-bar">
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{recommendation.caveat}</span>
              </div>
            )}

            {recommendation.sizeMatrix.length > 0 && <p className="m2-subtitle" style={{ marginTop: 6 }}>{recommendation.caveat}</p>}
            {recommendation.sourceChartUrl && <a href={recommendation.sourceChartUrl} target="_blank" rel="noopener noreferrer">查看尺码数据来源</a>}

            <div className="m2-btn-row stretch">
              <button
                type="button"
                className="m2-btn secondary"
                onClick={() => setManualChartOpen((v) => !v)}
              >
                <Upload size={13} />
                {shoeProduct ? '手填鞋码与鞋内长' : '手填尺码数据'}
              </button>
              {shoeProduct && !fitProfile.bodyMeasurements.footLengthCm && (
                <button type="button" className="m2-btn secondary" onClick={() => setTab('body')}>
                  <UserRound size={13} />
                  补充脚长
                </button>
              )}
              <button
                type="button"
                className="m2-btn primary"
                onClick={() => onOpenFittingRoom(activeProduct)}
              >
                <Sparkles size={13} />
                去试衣间看效果
              </button>
            </div>

            {manualChartOpen && (
              <form className="m2-card paper" style={{ marginTop: 12, marginBottom: 0, padding: 12 }} onSubmit={(event) => {
                event.preventDefault();
                handleSaveManualChart();
              }}>
                <p className="m2-subtitle">
                  {shoeProduct ? '按商家标注填写鞋内长。可继续添加其他尺码。' : '按商家标注填写成衣尺寸。围度请填整圈数值。'}
                </p>
                <div className="m2-field-grid">
                  <label className="m2-field">
                    尺码标签
                    <input className="m2-input" value={manualSize} required maxLength={24}
                      onChange={(e) => setManualSize(e.target.value)} placeholder={shoeProduct ? '例如 39' : '例如 L'} />
                  </label>
                  {columns.map(({ key, label }) => (
                    <label className="m2-field" key={key}>
                      {label} (cm)
                      <input className="m2-input m2-tabular" type="number" step="any" min={0.1}
                        value={manualValues[key] ?? ''}
                        onChange={(e) => setManualValues((values) => ({ ...values, [key]: e.target.value }))} />
                    </label>
                  ))}
                </div>
                <button
                  type="submit"
                  className="m2-btn full wine"
                  style={{ marginTop: 10 }}
                  disabled={!manualSize.trim() || !columns.some(({ key }) => Number(manualValues[key]) > 0)}
                >
                  应用实际尺寸并重新计算
                </button>
              </form>
            )}
          </section>

          {/* Post-Purchase Fit Feedback Loop */}
          {!shoeProduct && <section className="m2-card paper" aria-label="购后合身反馈">
            <div className="m2-card-head" style={{ marginBottom: 4 }}>
              <h3 style={{ fontSize: 14 }}>买后合身度反馈</h3>
              <span className="m2-badge">已记录 {fitProfile.fitFeedback.length} 条</span>
            </div>
            <p className="m2-subtitle" style={{ marginTop: 0 }}>
              收到衣服后可以记录实际穿着感受。
            </p>
            <div className="m2-feedback-chips">
              {QUICK_FIT_FEEDBACK_TAGS.map((tag) => {
                const active = selectedFeedbackTags.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    className={`m2-chip-toggle${active ? ' selected' : ''}`}
                    aria-pressed={active}
                    disabled={feedbackSaving}
                    onClick={() => toggleFeedbackTag(tag)}
                  >
                    {FIT_FEEDBACK_LABELS[tag]}
                  </button>
                );
              })}
            </div>
            <div className="m2-btn-row" style={{ marginTop: 10 }}>
              <button
                type="button"
                className="m2-btn full primary"
                disabled={feedbackSaving || feedbackSubmitted || !selectedFeedbackTags.length || !recommendation.recommendedSize}
                onClick={async () => {
                  setFeedbackSaving(true);
                  setFeedbackError('');
                  try {
                    await onSubmitFitFeedback({
                      garmentOrProductId: activeProduct.id,
                      itemName: activeProduct.title,
                      sizeLabel: recommendation.recommendedSize,
                      tags: selectedFeedbackTags,
                    });
                    setFeedbackSubmitted(true);
                  } catch (error) {
                    setFeedbackError(error instanceof Error ? error.message : '保存合身反馈失败，请稍后再试。');
                  } finally {
                    setFeedbackSaving(false);
                  }
                }}
              >
                <Check size={14} />
                {feedbackSaving ? '正在保存…' : feedbackSubmitted ? '已保存合身反馈' : '保存合身反馈'}
              </button>
            </div>
            {feedbackError && <p role="alert" className="m2-alert-bar">{feedbackError}</p>}
          </section>}
        </div>
      )}

      {/* TAB 2: Reference Best-Fitting Garment Archive */}
      {tab === 'references' && (
        <div>
          <div className="m2-section-bar" style={{ marginTop: 0 }}>
            <h2 style={{ fontSize: 15 }}>最合身参考衣档案</h2>
            <button type="button" onClick={() => { cancelImport(); setEditingRefId(null); setRefName(''); setRefChest(''); setRefLength(''); setRefShoulder(''); setRefSleeve(''); setRefHip(''); setRefSize(''); setRefNote(''); setRefUrl(''); setGirthMethod('unknown'); setShoulderMethod('unknown'); setRefError(''); setRefFormOpen(true); }}>
              <Plus size={14} />
              新增参考衣
            </button>
          </div>

          {refFormOpen && (
            <div className="m2-card featured" style={{ marginBottom: 12 }}>
              <div style={{ display: 'grid', gap: 10 }}>
                <label className="m2-field">
                  衣物名称与品牌
                  <input
                    className="m2-input"
                    placeholder="例如：ZARA 炭灰短夹克"
                    value={refName}
                    onChange={(e) => setRefName(e.target.value)}
                  />
                </label>
                <label className="m2-field">尺寸来源<select className="m2-input" value={refSource} onChange={e => setRefSource(e.target.value as 'merchant' | 'measured')}><option value="merchant">已购商品详情页</option><option value="measured">自己测量</option></select></label>
                <label className="m2-field">已购商品链接<input className="m2-input" value={refUrl} onChange={e => { cancelImport(); setRefUrl(e.target.value); }} placeholder="粘贴淘宝 / 天猫完整商品链接" /></label>
                {onImportReference && <button type="button" className="m2-btn secondary" disabled={importBusy || !refUrl.trim()} onClick={async () => {
                  const version = ++importVersion.current; setImportBusy(true); setRefError(''); setImportedChart(null); setImportNote('正在读取商家详情图并识别尺码，首次可能需要几十秒…');
                  try {
                    const result = await onImportReference(refUrl.trim()); if (version !== importVersion.current) return;
                    if (!result.chart?.rows?.length) throw new Error('没有识别到尺码表，请核对链接或补充商家资料');
                    if (result.chart.rows.some((row) => row.footLengthCm != null)) throw new Error('该商品提供鞋内长，请在尺码推荐中选择该鞋款进行比对。');
                    setImportedChart(result.chart); setImportRowConfirmed(false); if (result.chart.rows.some(row => row.waistCm != null && row.hipCm != null) && !result.chart.rows.some(row => row.chestCm != null)) setRefCategory('bottom'); setRefUrl(result.sourceUrl); setRefSource('merchant');
                    if (!refName.trim()) setRefName('已购参考衣（' + result.productId + '）');
                    setRefSize(''); setImportNote('已获取尺码表。请选择你实际购买的尺码，程序将自动填写尺寸。');
                  } catch (error) { if (version === importVersion.current) { setRefError(error instanceof Error ? error.message : '自动获取失败，请稍后重试'); setImportNote('已有填写内容已保留，也可继续手动填写。'); } }
                  finally { if (version === importVersion.current) setImportBusy(false); }
                }}>{importBusy ? '正在获取尺码表…' : '从链接获取尺码表'}</button>}
                {importNote && <p role="status" className="m2-subtitle">{importNote}</p>}
                {importedChart && <div className="m2-field"><label>实际购买尺码<select className="m2-input" value={refSize} onChange={e => fillImportedSize(e.target.value)}><option value="">请选择购买尺码</option>{importedChart.rows.map(row => <option key={row.sizeLabel} value={row.sizeLabel}>{row.sizeLabel}</option>)}</select></label><small>请确认下方品类与原商品一致。未识别的尺寸会留空，不自动补值。</small>{importedChart.sourceImageUrl && <a href={importedChart.sourceImageUrl} target="_blank" rel="noopener noreferrer">查看商家尺码原图 ↗</a>}</div>}

                {importedReviewFields.length > 0 && (
                  <div className="m2-alert-bar">
                    <label>
                      <input type="checkbox" checked={importRowConfirmed} onChange={e => setImportRowConfirmed(e.target.checked)} />
                      已按原图核对待确认字段
                      （{importedReviewFields.map(key => ({
                        chestCm: '胸围', shoulderCm: '肩宽', lengthCm: refCategory === 'bottom' ? '裤长' : '衣长',
                        sleeveCm: '袖长', waistCm: '腰围', hipCm: '臀围',
                      }[key] ?? key)).join('、')}）
                    </label>
                  </div>
                )}
                <div className="m2-field-grid">
                  <label className="m2-field">
                    品类
                    <select
                      className="m2-input"
                      value={refCategory}
                      onChange={(e) => { setRefCategory(e.target.value as GarmentCategory); if (importedChart) { setRefSize(''); setRefChest(''); setRefLength(''); setRefShoulder(''); setRefSleeve(''); setRefHip(''); } }}
                    >
                      <option value="coat">外套</option>
                      <option value="top">上装</option>
                      <option value="bottom">下装</option>
                    </select>
                  </label>
                  <label className="m2-field">
                    吊牌尺码
                    <input
                      className="m2-input"
                      value={refSize}
                      readOnly={!!importedChart}
                      onChange={(e) => setRefSize(e.target.value)}
                    />
                  </label>
                  <label className="m2-field">
                    {refCategory === 'bottom' ? '腰围 (cm)' : '胸围 (cm)'}
                    <input
                      className="m2-input m2-tabular"
                      value={refChest}
                      onChange={(e) => setRefChest(e.target.value)}
                    />
                  </label>
                  <label className="m2-field">
                    {refCategory === 'bottom' ? '裤长 (cm)' : '衣长 (cm)'}
                    <input
                      className="m2-input m2-tabular"
                      value={refLength}
                      onChange={(e) => setRefLength(e.target.value)}
                      inputMode="decimal"
                    />
                    {refCategory === 'bottom' && <small>沿裤子外侧，从腰头量到裤脚。</small>}
                  </label>
                  {refCategory === 'bottom' ? (
                    <label className="m2-field">
                      臀围 (cm)
                      <input className="m2-input m2-tabular" value={refHip} onChange={e => setRefHip(e.target.value)} inputMode="decimal" />
                    </label>
                  ) : (
                    <label className="m2-field">
                      肩宽 (cm)
                      <input
                        className="m2-input m2-tabular"
                        value={refShoulder}
                        onChange={(e) => setRefShoulder(e.target.value)}
                        inputMode="decimal"
                      />
                    </label>
                  )}
                </div>
                {refCategory !== 'bottom' && <label className="m2-field">袖长 (cm)<input className="m2-input" value={refSleeve} onChange={(e) => setRefSleeve(e.target.value)} inputMode="decimal" /></label>}
                <p className="m2-subtitle">照商家原值填写即可，确认量法后自动换算；不确定的项目可以先保存。</p>
                {refChest.trim() && <label className="m2-field">{refCategory === 'bottom' ? '腰围量法' : '胸围量法'}<select className="m2-input" value={girthMethod} onChange={e => setGirthMethod(e.target.value as MeasurementReview['girthMethod'])}><option value="unknown">暂不确定，先保存</option><option value="flat">平铺单面宽度</option><option value="full">整圈围度</option></select><small>{girthMethod === 'flat' ? `原值 ${refChest} cm → 比较使用 ${Number(refChest) * 2} cm` : girthMethod === 'unknown' ? '查看商家测量示意图。不确定时，这项不参与推荐。' : '按原值参与比较'}</small></label>}
                {refCategory !== 'bottom' && refShoulder.trim() && <label className="m2-field">肩宽量法<select className="m2-input" value={shoulderMethod} onChange={e => setShoulderMethod(e.target.value as MeasurementReview['shoulderMethod'])}><option value="unknown">暂不确定，先保存</option><option value="total">左右肩点之间的总肩宽</option><option value="single">领口至肩点的单肩长</option></select><small>{shoulderMethod === 'single' ? '单肩长无法直接换算成总肩宽，这项先不比较。' : Number(refShoulder) < 20 ? '这个数值可能是单肩长，请核对商家示意图；暂不参与肩宽比较。' : '未确认的量法不参与比较。'}</small></label>}

                {refError && <p role="alert" className="m2-alert-bar">{refError}</p>}
                <label className="m2-field">
                  上身感受与洗后备注
                  <input
                    className="m2-input"
                    value={refNote}
                    onChange={(e) => setRefNote(e.target.value)}
                  />
                </label>
                <button
                  type="button"
                  className="m2-btn full wine"
                  disabled={refSaving || importBusy}
                  onClick={async () => {
                    setRefError('');
                    if (importedChart && !importedChart.rows.some(row => row.sizeLabel === refSize)) { setRefError('请选择尺码表中你实际购买的尺码'); return; }
                    if (importedReviewFields.length && !importRowConfirmed) { setRefError('请核对标出的字段后勾选确认，无需重填整张表'); return; }
                    const fields = refCategory === 'bottom'
                      ? { waist: refChest, length: refLength, hip: refHip }
                      : { chest: refChest, length: refLength, shoulder: refShoulder, sleeve: refSleeve };
                    const measurementsCm: Record<string, number> = {};
                    for (const [key, raw] of Object.entries(fields)) {
                      if (!raw?.trim()) continue;
                      const n = Number(raw);
                      if (!Number.isFinite(n) || n <= 0 || n > 300) { setRefError('尺寸须为大于 0 且不超过 300 的厘米数值'); return; }
                      measurementsCm[key] = n;
                    }
                    const editedRef = fitProfile.referenceGarments.find((ref) => ref.id === editingRefId);
                    const oldInseam = editedRef?.measurementsCm.inseam;
                    const rawValues = { ...measurementsCm };
                    const rawInseam = editedRef?.measurementReview?.rawValues?.inseam ?? oldInseam;
                    // Keep legacy measurements when saving the simplified form.
                    if (oldInseam != null) measurementsCm.inseam = oldInseam;
                    if (rawInseam != null) rawValues.inseam = rawInseam;
                    if (!refName.trim() || !Object.keys(measurementsCm).length) { setRefError('请填写衣物名称和至少一项实测尺寸'); return; }
                    setRefSaving(true);
                    try {
                      if (refUrl.trim()) { try { const url = new URL(refUrl.trim()); if (!['http:', 'https:'].includes(url.protocol)) throw new Error(); } catch { setRefError('商品链接格式不正确，请检查或留空'); setRefSaving(false); return; } }
                      await onAddReference({ ...(editingRefId ? { id: editingRefId } : {}), name: refName.trim(), category: refCategory,
                        labelSize: refSize.trim(), measurementsCm, measurementReview: { sourceUrl: refUrl.trim(), sourceKind: refSource, rawValues, girthMethod, shoulderMethod }, wearImpression: refNote.trim(),
                        measuredAt: new Date().toISOString() });
                      setRefName(''); setRefChest(''); setRefLength(''); setRefShoulder(''); setRefSleeve(''); setRefHip('');
                      setRefFormOpen(false); setEditingRefId(null);
                    } catch (error) { setRefError(error instanceof Error ? error.message : '保存失败，请重试'); }
                    finally { setRefSaving(false); }
                  }}
                >
                  {refSaving ? '正在保存…' : '保存到参考衣档案'}
                </button>
              </div>
            </div>
          )}

          {fitProfile.referenceGarments.map((ref) => (
            <article className="m2-card paper" key={ref.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 14 }}>{ref.name}</strong>
                <button type="button" className="m2-btn sm secondary" onClick={() => {
                  const raw = ref.measurementReview?.rawValues ?? ref.measurementsCm;
                  cancelImport(); setEditingRefId(ref.id); setRefName(ref.name); setRefCategory(ref.category); setRefSize(ref.labelSize);
                  setRefChest(String(raw[ref.category === 'bottom' ? 'waist' : 'chest'] ?? '')); setRefLength(String(raw.length ?? ''));
                  setRefShoulder(String(raw.shoulder ?? '')); setRefSleeve(String(raw.sleeve ?? '')); setRefHip(String(raw.hip ?? '')); setRefNote(ref.wearImpression);
                  setRefUrl(ref.measurementReview?.sourceUrl ?? ''); setRefSource(ref.measurementReview?.sourceKind ?? 'merchant');
                  setGirthMethod(ref.measurementReview?.girthMethod ?? 'unknown'); setShoulderMethod(ref.measurementReview?.shoulderMethod ?? 'unknown');
                  setRefError(''); setRefFormOpen(true);
                }}>核对 / 修改</button>
                <span className="m2-badge wine">
                  {CATEGORY_LABELS[ref.category]} · {ref.labelSize} 码
                </span>
              </div>
              <div className="m2-briefing-meta m2-tabular" style={{ marginTop: 8 }}>
                {ref.measurementsCm.chest != null && <span className="m2-badge">胸围 {ref.measurementsCm.chest}cm</span>}
                {ref.measurementsCm.waist != null && <span className="m2-badge">腰围 {ref.measurementsCm.waist}cm</span>}
                {ref.measurementsCm.hip != null && <span className="m2-badge">臀围 {ref.measurementsCm.hip}cm</span>}
                {ref.measurementsCm.length != null && (
                  <span className="m2-badge">{ref.category === 'bottom' ? '裤长' : '衣长'} {ref.measurementsCm.length} cm</span>
                )}
                {ref.measurementsCm.shoulder != null && <span className="m2-badge">肩宽 {ref.measurementsCm.shoulder}cm</span>}
                {ref.measurementsCm.sleeve != null && <span className="m2-badge">袖长 {ref.measurementsCm.sleeve}cm</span>}
              </div>
              <p className="m2-subtitle" style={{ marginTop: 4, color: 'var(--m2-ink-soft)' }}>
                {ref.wearImpression}
                {(!ref.measurementReview || ref.measurementReview.girthMethod === 'unknown' || ref.measurementReview.shoulderMethod !== 'total') && <span> · 部分量法待核对，未确认项目不参与比较</span>}
                {ref.measurementReview?.girthMethod === 'flat' && <span> · 平铺围度已自动乘 2 参与比较，原值保留</span>}
              </p>
              {ref.washNotes && (
                <small style={{ fontSize: 10, color: 'var(--m2-muted)' }}>洗护记录：{ref.washNotes}</small>
              )}
            </article>
          ))}
        </div>
      )}

      {tab === 'body' && (
        <form onSubmit={async (event) => {
          event.preventDefault();
          setBodyError('');
          if (editableBodyFields.some(({ key }) => bodyDraft[key] != null && Number(bodyDraft[key]) <= 0)) {
            setBodyError('身体尺寸请填写正数。暂不填写的项目可留空。');
            return;
          }
          setBodySaving(true);
          try {
            await onSaveBody(bodyDraft, prefDraft);
            if (!archiveOnly) setTab('recommend');
          } catch (error) {
            setBodyError(error instanceof Error ? error.message : '保存身体档案失败，请稍后再试。');
          } finally {
            setBodySaving(false);
          }
        }}>
          <p className="m2-subtitle" style={{ marginTop: 0, marginBottom: 12 }}>
            身体尺寸和常穿欧码均可选填。填写脚长时，以较长一只脚为准。
          </p>
          <div className="m2-field-grid">
            {editableBodyFields.map((field) => (
              <label className="m2-field" key={field.key}>
                {field.label}
                <input
                  type="number"
                  step="any"
                  min={field.min}
                  max={'max' in field ? field.max : undefined}
                  disabled={bodySaving}
                  className="m2-input m2-tabular"
                  value={bodyDraft[field.key] ?? ''}
                  onChange={(e) => {
                    const value = e.target.valueAsNumber;
                    setBodyDraft((draft) => ({ ...draft, [field.key]: Number.isFinite(value) ? value : null }));
                  }}
                />
              </label>
            ))}
          </div>

          <label className="m2-field" style={{ marginTop: 12 }}>
            版型松紧偏好
            <select
              className="m2-input"
              disabled={bodySaving}
              value={prefDraft}
              onChange={(e) => setPrefDraft(e.target.value as FitProfile['fitPreference'])}
            >
              {FIT_PREF_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
          {bodyError && <p role="alert" className="m2-alert-bar">{bodyError}</p>}
          <button type="submit" className="m2-btn full wine" style={{ marginTop: 16 }} disabled={bodySaving}>
            <Check size={15} />
            {bodySaving ? '正在保存…' : archiveOnly ? '保存身体档案' : '保存身体档案并更新尺码推荐'}
          </button>
        </form>
      )}
    </MuseSheet>
  );
}
