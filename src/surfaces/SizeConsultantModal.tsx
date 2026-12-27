import { isFeedbackReference } from '../../packages/size/archive.mjs';
import { reviewedReference, type MeasurementReview } from '../reference-measurements';
import { BODY_MEASUREMENT_FIELDS, chartMethod, normalizeMerchantChart, originalChart, sizeColumns, displayedChartValue, referenceMeasurementDisplays, type SizeColumn } from '../size-measurements.ts';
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
  type FitFeedbackInput,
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
  completeFeedbackFromChart,
} from './muse2Fixtures.ts';
import { MuseSheet } from './MuseSheet.tsx';
import { SizeChartReview } from './SizeChartReview.tsx';
import { sameSizeProduct } from './size-entry.ts';

type SizeTab = 'recommend' | 'references' | 'body';

function readReviewedCharts(key?: string): Record<string, ProductSizeChart> {
  if (!key) return {};
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const weekAgo = Date.now() - 7 * 86400000;
    return Object.fromEntries(Object.entries(value).filter(([, chart]) => {
      const item = chart as ProductSizeChart;
      return item && Array.isArray(item.rows) && Number.isInteger(item.chartRev) &&
        ['user_upload', 'ocr_image', 'merchant_detail'].includes(item.source) &&
        (item.source === 'user_upload' || Date.parse(item.parsedAt) >= weekAgo);
    })) as Record<string, ProductSizeChart>;
  } catch { return {}; }
}

const editableBodyFields = BODY_MEASUREMENT_FIELDS.filter(({ key }) => key !== 'inseamCm');

const FEEDBACK_TAGS_BY_CATEGORY: Partial<Record<GarmentCategory, FitFeedbackTag[]>> = {
  coat: ['just_right', 'too_tight', 'too_loose', 'shoulder_tight', 'shoulder_wide', 'sleeve_long', 'sleeve_short', 'length_long', 'length_short'],
  top: ['just_right', 'too_tight', 'too_loose', 'shoulder_tight', 'shoulder_wide', 'sleeve_long', 'sleeve_short', 'length_long', 'length_short'],
  bottom: ['just_right', 'waist_tight', 'waist_loose', 'hip_tight', 'hip_loose', 'length_long', 'length_short'],
  shoes: ['just_right', 'length_short', 'length_long'],
};
const OPPOSING_TAGS: Partial<Record<FitFeedbackTag, FitFeedbackTag>> = {
  too_tight: 'too_loose', too_loose: 'too_tight', shoulder_tight: 'shoulder_wide', shoulder_wide: 'shoulder_tight',
  sleeve_long: 'sleeve_short', sleeve_short: 'sleeve_long', length_long: 'length_short', length_short: 'length_long',
  waist_tight: 'waist_loose', waist_loose: 'waist_tight', hip_tight: 'hip_loose', hip_loose: 'hip_tight',
};
type FeedbackFeel = 'tight' | 'right' | 'loose';

function tagFeel(tag: FitFeedbackTag): FeedbackFeel {
  if (tag === 'just_right') return 'right';
  return tag.endsWith('_tight') || tag.endsWith('_short') ? 'tight' : 'loose';
}

function primaryFeedbackTag(category: GarmentCategory, feel: 'tight' | 'loose'): FitFeedbackTag {
  if (category === 'shoes') return feel === 'tight' ? 'length_short' : 'length_long';
  if (category === 'bottom') return feel === 'tight' ? 'waist_tight' : 'waist_loose';
  return feel === 'tight' ? 'too_tight' : 'too_loose';
}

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
  initialFeedback?: boolean;
  initialSuggestedSize?: string | null;
  reviewedChartStorageKey?: string;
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
  onSubmitFitFeedback: (entry: FitFeedbackInput) => void | Promise<void>;
  onOpenFittingRoom: (product: MuseProduct) => void;
  onRecommend: (profile: FitProfile, product: MuseProduct, chart?: ProductSizeChart) => Promise<SizeRecommendation>;
}

export function SizeConsultantModal({
  open,
  archiveOnly = false,
  initialFeedback = false,
  initialSuggestedSize,
  reviewedChartStorageKey,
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
  const directFeedback = initialFeedback && !archiveOnly;
  const tab = directFeedback ? 'recommend' : archiveOnly && selectedTab === 'recommend' ? 'references' : selectedTab;
  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialProduct?.id || '',
  );
  const [customCharts, setCustomCharts] = useState<Record<string, ProductSizeChart>>(() => readReviewedCharts(reviewedChartStorageKey));
  useEffect(() => {
    if (!reviewedChartStorageKey) return;
    try { localStorage.setItem(reviewedChartStorageKey, JSON.stringify(customCharts)); } catch { /* continue with the current session */ }
  }, [reviewedChartStorageKey, customCharts]);
  const [manualChartOpen, setManualChartOpen] = useState(false);
  const [fitIntent, setFitIntent] = useState<FitProfile['fitPreference'] | 'profile'>('profile');
  const [manualSize, setManualSize] = useState('');
  const [manualValues, setManualValues] = useState<Partial<Record<SizeColumn['key'], string>>>({});

  // Fit Feedback state
  const [selectedFeedbackTags, setSelectedFeedbackTags] = useState<FitFeedbackTag[]>([]);
  const [feedbackFeel, setFeedbackFeel] = useState<FeedbackFeel | null>(null);
  const [feedbackSize, setFeedbackSize] = useState('');
  const feedbackSizeEdited = useRef(false);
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
    if (!archiveOnly) setSelectedProductId(initialProduct?.id ?? '');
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

  const [refHip, setRefHip] = useState('');
  const importVersion = useRef(0);
  const [importNote, setImportNote] = useState('');
  const cancelImport = () => { importVersion.current++; setImportedChart(null); setImportNote(''); setImportBusy(false); };
  const fillImportedSize = (size: string) => {
    setRefSize(size);
    if (!importedChart) return;
    const normalized = normalizeMerchantChart(importedChart, refCategory);
    const row = normalized.rows.find((r) => r.sizeLabel === size);
    if (!row || normalized.pending.length) return;
    setRefChest(String((refCategory === 'bottom' ? row.waistCm : row.chestCm) ?? ''));
    setRefLength(String(row.lengthCm ?? '')); setRefShoulder(String(row.shoulderCm ?? '')); setRefSleeve(String(row.sleeveCm ?? '')); setRefHip(String(row.hipCm ?? ''));
    setGirthMethod('full');
    setShoulderMethod('total');
  };
  useEffect(() => { if (!open) { importVersion.current++; setImportBusy(false); } }, [open]);
  const [refSource, setRefSource] = useState<'merchant' | 'measured'>('measured');
  const [girthMethod, setGirthMethod] = useState<MeasurementReview['girthMethod']>('full');
  const [shoulderMethod, setShoulderMethod] = useState<MeasurementReview['shoulderMethod']>('total');
  const [refCategory, setRefCategory] = useState<GarmentCategory>('coat');
  const [refSize, setRefSize] = useState('');
  const [refChest, setRefChest] = useState('');
  const [refLength, setRefLength] = useState('');
  const [refShoulder, setRefShoulder] = useState('');
  const [refSleeve, setRefSleeve] = useState('');
  const [refSaving, setRefSaving] = useState(false);
  const [refError, setRefError] = useState('');
  const [refNote, setRefNote] = useState('');
  const importedResult = importedChart ? normalizeMerchantChart(importedChart, refCategory) : null;
  const importedPending = importedResult?.pending ?? [];
  const selectedImportedRow = importedResult?.rows.find(row => row.sizeLabel === refSize);

  const availableProducts = useMemo(() =>
    initialProduct && !products.some((product) => product.id === initialProduct.id)
      ? [initialProduct, ...products]
      : products, [initialProduct, products]);
  const activeProduct = initialProduct ?? availableProducts.find((product) => sameSizeProduct(product.id, selectedProductId));
  const priorFeedback = fitProfile.fitFeedback.filter((entry) => sameSizeProduct(entry.garmentOrProductId, activeProduct?.id) && entry.status !== 'revoked')
    .sort((a,b) => b.recordedAt.localeCompare(a.recordedAt))[0];

  useEffect(() => {
    setManualChartOpen(false);
    setFitIntent('profile');
    setManualSize('');
    setManualValues({});
    setFeedbackError('');
  }, [activeProduct?.id, open]);

  useEffect(() => {
    setSelectedFeedbackTags(priorFeedback?.tags ?? []);
    setFeedbackFeel(priorFeedback?.tags.length ? tagFeel(priorFeedback.tags[0]) : null);
    feedbackSizeEdited.current = false;
    setFeedbackSize(priorFeedback?.sizeLabel ?? (directFeedback && activeProduct?.id === initialProduct?.id ? initialSuggestedSize ?? '' : ''));
    setFeedbackSubmitted(false);
  }, [activeProduct?.id, open, directFeedback, initialSuggestedSize, initialProduct?.id, priorFeedback?.id, priorFeedback?.recordedAt, priorFeedback?.updatedAt]);

  const [resolved, setResolved] = useState<{ key: string; data: SizeRecommendation } | null>(null);
  const chart = useMemo(() => activeProduct ? customCharts[activeProduct.id] : undefined, [activeProduct, customCharts]);
  const calculationProfile = useMemo(() => fitIntent === 'profile' ? fitProfile : { ...fitProfile, fitPreference: fitIntent }, [fitProfile, fitIntent]);
  const requestKey = activeProduct ? `${activeProduct.id}:${fitProfile.revision}:${chart?.chartRev ?? ''}:${fitIntent}` : '';
  useEffect(() => {
    if (!open || archiveOnly || !activeProduct) return;
    let cancelled = false;
    void onRecommend(calculationProfile, activeProduct, chart).then((data) => {
      if (!cancelled) setResolved({ key: requestKey, data });
    }).catch((error) => {
      if (cancelled) return;
      const data = computeSizeRecommendation(calculationProfile, activeProduct, null);
      const message = error instanceof Error ? error.message : '自动获取尺码表失败。';
      setResolved({ key: requestKey, data: { ...data, caveat: `${message} ${data.caveat}` } });
    });
    return () => { cancelled = true; };
  }, [open, archiveOnly, activeProduct, calculationProfile, chart, requestKey, onRecommend]);
  const recommendation = resolved?.key === requestKey ? resolved.data : null;
  useEffect(() => {
    if (open && directFeedback && !priorFeedback && !feedbackSizeEdited.current && recommendation?.recommendedSize) {
      setFeedbackSize(value => value || recommendation.recommendedSize || '');
    }
  }, [open, directFeedback, priorFeedback, recommendation]);
  const merchantChart = recommendation?.merchantChart;
  const guidance = merchantChart && chartMethod(merchantChart, 'footLengthCm') === 'recommended_foot';
  const columns = sizeColumns(activeProduct?.category, recommendation?.sizeMatrix)
    .map((column) => guidance && column.key === 'footLengthCm' ? { ...column, label: '商家建议脚长' } : column);
  const shoeProduct = columns[0]?.key === 'footLengthCm';
  const needsReview = Boolean(recommendation?.pendingReview?.length);

  const feedbackCategory = activeProduct?.category ?? (shoeProduct ? 'shoes' : columns[0]?.key === 'waistCm' ? 'bottom' : 'top');
  const feedbackTags = FEEDBACK_TAGS_BY_CATEGORY[feedbackCategory] ?? [];
  const feedbackRow = !needsReview ? recommendation?.sizeMatrix.find((row) => row.sizeLabel.toUpperCase() === feedbackSize.trim().toUpperCase()) : undefined;
  const completionAttempts = useRef(new Set<string>());
  useEffect(() => { completionAttempts.current.clear(); }, [open, activeProduct?.id]);
  useEffect(() => {
    if (!open || archiveOnly || !recommendation || feedbackSaving) return;
    const update = fitProfile.fitFeedback.map(entry => completeFeedbackFromChart(entry, recommendation))
      .find(entry => entry && !completionAttempts.current.has(JSON.stringify([entry.feedbackId, entry.purchasedMeasurementsCm])));
    if (!update) return;
    completionAttempts.current.add(JSON.stringify([update.feedbackId, update.purchasedMeasurementsCm]));
    setFeedbackSaving(true);
    void Promise.resolve().then(() => onSubmitFitFeedback(update)).catch(error => {
      setFeedbackError(error instanceof Error ? error.message : '反馈尺寸自动补全失败，请重新打开商品。');
    }).finally(() => setFeedbackSaving(false));
  }, [open, archiveOnly, recommendation, fitProfile.fitFeedback, feedbackSaving, onSubmitFitFeedback]);

  const feedbackLabel = (tag: FitFeedbackTag) => (
    feedbackCategory === 'shoes' && tag === 'length_short' ? '鞋内长偏短'
      : feedbackCategory === 'shoes' && tag === 'length_long' ? '鞋内长偏长'
      : tag === 'too_tight' ? '胸围偏紧' : tag === 'too_loose' ? '胸围偏松' : FIT_FEEDBACK_LABELS[tag]
  );

  const chooseFeedbackFeel = (feel: FeedbackFeel) => {
    setFeedbackFeel(feel);
    setFeedbackSubmitted(false);
    setFeedbackError('');
    if (feel === 'right') {
      setSelectedFeedbackTags(['just_right']);
      return;
    }
    const primary = primaryFeedbackTag(feedbackCategory, feel);
    setSelectedFeedbackTags(previous => [
      ...previous.filter(tag => tag !== 'just_right' && tag !== primary && tag !== OPPOSING_TAGS[primary]),
      primary,
    ]);
  };

  const toggleFeedbackTag = (tag: FitFeedbackTag) => {
    setFeedbackSubmitted(false);
    setFeedbackError('');
    setSelectedFeedbackTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag)
        : tag === 'just_right' ? ['just_right']
        : [...prev.filter((t) => t !== 'just_right' && t !== OPPOSING_TAGS[tag]), tag],
    );
  };

  const saveFeedback = async (revoke = false) => {
    if (!activeProduct || (!revoke && !feedbackSize.trim())) return;
    setFeedbackSaving(true);
    setFeedbackError('');
    try {
      const samePurchase = priorFeedback?.sizeLabel?.toUpperCase() === feedbackSize.trim().toUpperCase();
      const values = feedbackRow ? Object.fromEntries(columns
        .filter(({ key }) => feedbackRow[key] != null).map(({ key }) => [key, feedbackRow[key] as number])) : undefined;
      await onSubmitFitFeedback({
        feedbackId: priorFeedback?.id,
        revoke,
        garmentOrProductId: priorFeedback?.garmentOrProductId ?? activeProduct.id,
        itemName: activeProduct.title,
        sizeLabel: feedbackSize.trim() || priorFeedback?.sizeLabel || null,
        tags: revoke ? [] : selectedFeedbackTags,
        notes: samePurchase ? priorFeedback?.notes : undefined,
        category: feedbackCategory,
        fitPreference: samePurchase && priorFeedback?.fitPreference ? priorFeedback.fitPreference
          : calculationProfile.fitPreference === 'unspecified' ? 'regular' : calculationProfile.fitPreference,
        purchasedMeasurementsCm: samePurchase ? { ...values, ...priorFeedback?.purchasedMeasurementsCm } : values,
        baseTargetCm: samePurchase ? { ...(priorFeedback?.fitPreference === calculationProfile.fitPreference ? recommendation?.baseTargetCm : {}), ...priorFeedback?.baseTargetCm } : recommendation?.baseTargetCm,
        chartRevision: samePurchase && priorFeedback?.chartRevision ? priorFeedback.chartRevision : merchantChart ? `${merchantChart.productId}:${merchantChart.chartRev}:${merchantChart.parsedAt ?? ''}` : undefined,
        shoeLengthBasis: samePurchase && priorFeedback?.shoeLengthBasis ? priorFeedback.shoeLengthBasis : guidance ? 'recommended_foot' : 'inner_length',
      });
      setFeedbackSubmitted(!revoke);
      if (merchantChart) setCustomCharts((previous) => ({ ...previous, [activeProduct.id]: merchantChart }));
    } catch (error) {
      setFeedbackError(error instanceof Error ? error.message : '保存合身反馈失败，请稍后再试。');
    } finally {
      setFeedbackSaving(false);
    }
  };

  const handleSaveManualChart = () => {
    if (!activeProduct) return;
    const row: ProductSizeRow = { sizeLabel: manualSize.trim() };
    for (const { key } of columns) {
      const value = Number(manualValues[key]);
      if (Number.isFinite(value) && value > 0) row[key] = shoeProduct && !guidance && key === 'footLengthCm' ? value / 10 : value;
    }
    if (!row.sizeLabel || !columns.some(({ key }) => row[key] != null)) return;
    setCustomCharts((previous) => {
      const base = merchantChart ?? previous[activeProduct.id];
      const normalized = base ? normalizeMerchantChart(base, activeProduct.category) : null;
      const rows = normalized ? [...normalized.rows] : [];
      const index = rows.findIndex(({ sizeLabel }) => sizeLabel === row.sizeLabel);
      if (index >= 0) rows[index] = { ...rows[index], ...row };
      else rows.push(row);
      return {
        ...previous,
        [activeProduct.id]: {
          productId: activeProduct.id,
          chartRev: (base?.chartRev ?? 0) + 1,
          unit: 'cm',
          fieldMethods: guidance ? { footLengthCm: 'recommended_foot' } : undefined,
          original: base ? originalChart(base) : undefined,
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

  const feedbackForm = (
    <>
              <div style={{ height: 10 }} />
              <label className="m2-field">
                实际购买尺码（请核对）
                <input className="m2-input" value={feedbackSize} disabled={feedbackSaving} maxLength={32}
                  list="feedback-size-options" placeholder="选择或输入吊牌尺码" onChange={(event) => {
                    feedbackSizeEdited.current = true; setFeedbackSize(event.target.value); setFeedbackSubmitted(false);
                  }} />
                <datalist id="feedback-size-options">
                  {(recommendation?.sizeMatrix ?? []).map((row) => <option key={row.sizeLabel} value={row.sizeLabel} />)}
                </datalist>
              </label>
              <div className="m2-feedback-chips" style={{ marginTop: 8 }} aria-label="整体实穿感受">
                {([['tight', '偏紧'], ['right', '刚刚好'], ['loose', '偏松']] as const).map(([feel, label]) => (
                  <button key={feel} type="button" aria-pressed={feedbackFeel === feel}
                    className={`m2-chip-toggle${feedbackFeel === feel ? ' selected' : ''}`}
                    disabled={feedbackSaving} onClick={() => chooseFeedbackFeel(feel)}>
                    {label}
                  </button>
                ))}
              </div>
              {feedbackFeel && feedbackFeel !== 'right' && feedbackCategory !== 'shoes' && (
                <div style={{ marginTop: 8 }}>
                  <p className="m2-subtitle" style={{ marginBottom: 4 }}>具体部位（可调整）</p>
                  <div className="m2-feedback-chips">
                    {feedbackTags.filter(tag => tag !== 'just_right' && (tagFeel(tag) === feedbackFeel || selectedFeedbackTags.includes(tag))).map(tag => (
                      <button key={tag} type="button" aria-pressed={selectedFeedbackTags.includes(tag)}
                        className={`m2-chip-toggle${selectedFeedbackTags.includes(tag) ? ' selected' : ''}`}
                        disabled={feedbackSaving} onClick={() => toggleFeedbackTag(tag)}>
                        {feedbackLabel(tag)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <p className="m2-subtitle">
                {!guidance && feedbackRow && recommendation?.baseTargetCm && Object.keys(recommendation.baseTargetCm).length
                  ? '已核对的实际尺码将参与同品类后续推荐。'
                  : '尺寸依据不足时先保存穿着感受，补齐尺寸后会自动核对。'}
              </p>
              {feedbackFeel === 'right' && !shoeProduct && <p className="m2-subtitle">确认后的合身尺寸会自动成为参考衣。</p>}
              <div className="m2-btn-row">
                <button type="button" className="m2-btn primary" disabled={feedbackSaving || feedbackSubmitted || !feedbackSize.trim() || !selectedFeedbackTags.length}
                  onClick={() => void saveFeedback()}>
                  <Check size={14} />{feedbackSaving ? '正在保存…' : feedbackSubmitted ? '已保存' : priorFeedback ? '更新反馈' : '保存实穿反馈'}
                </button>
                {priorFeedback && <button type="button" className="m2-btn secondary" disabled={feedbackSaving} onClick={() => void saveFeedback(true)}>撤销反馈</button>}
              </div>
              {feedbackError && <p role="alert" className="m2-alert-bar">{feedbackError}</p>}
    </>
  );

  return (
    <MuseSheet
      open={open}
      fullHeight
      title={archiveOnly ? '尺码档案' : directFeedback ? '实穿反馈' : '个人尺码顾问'}
      subtitle={archiveOnly ? undefined : activeProduct?.title || '请选择要核对尺码的商品'}
      onClose={onClose}
    >
      {!directFeedback && (archiveOnly || tab !== 'recommend') && <div className="m2-rail" role="tablist" aria-label={archiveOnly ? '尺码档案分区' : '尺码顾问分区'} style={{ marginBottom: 12 }}>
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
      </div>}

      {tab === 'recommend' && !availableProducts.length && <p className="m2-subtitle">暂无候选商品，请先从商品页面选择。</p>}
      {tab === 'recommend' && !initialProduct && !directFeedback && availableProducts.length > 0 && (
        <label className="m2-field" style={{ marginBottom: 12 }}>
          选择要核对尺码的候选商品
          <select
            className="m2-input"
            disabled={feedbackSaving}
            value={selectedProductId}
            onChange={(e) => setSelectedProductId(e.target.value)}
          >
            <option value="">请选择商品</option>
            {availableProducts.map((product) => (
              <option key={product.id} value={product.id}>
                {product.title.slice(0, 28)} ({CATEGORY_LABELS[product.category || 'coat']})
              </option>
            ))}
          </select>
        </label>
      )}
      {directFeedback && activeProduct && feedbackTags.length > 0 && <section className="m2-card paper" aria-label="购后合身反馈">
        {priorFeedback && <strong style={{ fontSize: 14 }}>已记录实穿反馈</strong>}
        {feedbackForm}
      </section>}
      {directFeedback && activeProduct && !feedbackTags.length && <p className="m2-subtitle">该商品暂无可记录的合身部位。</p>}
      {tab === 'recommend' && activeProduct && !recommendation && <p role="status" className="m2-subtitle">正在读取尺码建议…</p>}
      {tab === 'recommend' && activeProduct && recommendation && (!directFeedback || needsReview || !recommendation.sizeMatrix.length) && (
        <div>
          <section className="m2-card featured">
            {merchantChart && <SizeChartReview
              key={merchantChart.productId + ':' + merchantChart.chartRev}
              chart={merchantChart} category={activeProduct.category}
              onApply={(value) => setCustomCharts((previous) => ({ ...previous, [activeProduct.id]: value }))}
            />}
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
                  参照：{recommendation.referenceGarmentName}{recommendation.referenceGarmentSize ? ` (${recommendation.referenceGarmentSize})` : ''}
                </span>
              )}
            </div>

            {!needsReview && !shoeProduct && recommendation.referenceGarmentName && (
              <details style={{ marginTop: 8, fontSize: 12 }}><summary>调整本次穿着偏好</summary><label className="m2-field" style={{ marginTop: 8 }}>
                希望怎样合身？
                <select className="m2-input" value={fitIntent} onChange={(event) => {
                  if (merchantChart) setCustomCharts((previous) => ({ ...previous, [activeProduct.id]: merchantChart }));
                  setFitIntent(event.target.value as typeof fitIntent);
                }}>
                  <option value="profile">沿用我的版型偏好</option>
                  <option value="fitted">尽量接近参考衣</option>
                  <option value="relaxed">比参考衣更宽松</option>
                  <option value="slim">比参考衣更修身</option>
                </select>
              </label></details>
            )}
            {recommendation.sizeMatrix.length > 0 ? (
              <>
                {recommendation.deltas.some(d => d.deltaCm != null) && <p className="m2-subtitle">
                  相比{recommendation.referenceGarmentName ? '参考衣' : '估算目标'}：{recommendation.deltas.filter(d => d.deltaCm != null && d.key !== 'inseam').map(d => d.labelZh + ' ' + d.deltaText).join(' · ')}
                </p>}
                <p className="m2-subtitle">商家尺码表（{shoeProduct && !guidance ? 'mm' : 'cm'}）</p>
                <table className="m2-size-table" aria-label={`商家尺码表（${shoeProduct && !guidance ? 'mm' : 'cm'}）`}>
                  <thead>
                    <tr>
                      <th>尺码</th>
                      {recommendation.sizeMatrix.some(row => row.suggestedBody?.heightCm) && <th>身高</th>}
                      {recommendation.sizeMatrix.some(row => row.suggestedBody?.weightKg) && <th>体重 kg</th>}
                      {columns.map(({ key, label }) => <th key={key}>{label}</th>)}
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
                        {recommendation.sizeMatrix.some(item => item.suggestedBody?.heightCm) && <td>{row.suggestedBody?.heightCm?.join('–') ?? '—'}</td>}
                        {recommendation.sizeMatrix.some(item => item.suggestedBody?.weightKg) && <td>{row.suggestedBody?.weightKg?.join('–') ?? '—'}</td>}
                        {columns.map(({ key }) => {
                          const display = displayedChartValue(merchantChart, row, key, {
                            displayUnit: shoeProduct && !guidance ? 'mm' : 'cm',
                            canCompare: row[key] != null && recommendation.baseTargetCm?.[key] != null,
                          });
                          return <td key={key}>
                            <span>{display.value}</span>
                            {display.note && <small style={{ display: 'block', fontSize: 10, lineHeight: 1.25, marginTop: 2, color: 'var(--m2-muted)' }}>{display.note}</small>}
                          </td>;
                        })}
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

            {!!Object.keys(recommendation.feedbackAdjustmentsCm ?? {}).length && (
              <p className="m2-subtitle">历史实穿校准：{columns.flatMap(({ key, label }) => {
                const amount = recommendation.feedbackAdjustmentsCm?.[key];
                return amount ? [label + ' ' + (amount > 0 ? '+' : '') + amount + ' cm'] : [];
              }).join('、')}</p>
            )}
            {recommendation.sizeMatrix.length > 0 && !needsReview && <p className="m2-subtitle" style={{ marginTop: 6 }}>{recommendation.caveat}</p>}
            {!needsReview && recommendation.missingFields.length > 0 && (
              <p className="m2-subtitle">可补充：{recommendation.missingFields.join('、')}</p>
            )}
            {merchantChart?.measurementNotes?.length ? <p className="m2-subtitle">商家说明：{merchantChart.measurementNotes.join('；')}</p> : null}
            {!directFeedback && !recommendation.recommendedSize && !needsReview && <p className="m2-subtitle">
              {shoeProduct && !fitProfile.bodyMeasurements.footLengthCm ? <button type="button" className="m2-link-btn" onClick={() => setTab('body')}>补充脚长</button>
                : recommendation.sizeMatrix.length ? <button type="button" className="m2-link-btn" onClick={() => setTab(fitProfile.referenceGarments.some(ref => ref.category === feedbackCategory) ? 'references' : 'body')}>补充个人尺码档案</button> : null}
            </p>}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginBottom: 12, fontSize: 12 }}>
              {recommendation.sourceChartUrl && <a href={recommendation.sourceChartUrl} target="_blank" rel="noopener noreferrer">商家原图与说明</a>}
              <button type="button" style={{ border: 0, background: 'transparent', padding: 0, textDecoration: 'underline' }} onClick={() => setManualChartOpen(v => !v)}>{manualChartOpen ? '收起手填' : '手填尺寸'}</button>
              {chart && <button type="button" style={{ border: 0, background: 'transparent', padding: 0, textDecoration: 'underline' }} onClick={() => setCustomCharts(previous => Object.fromEntries(Object.entries(previous).filter(([id]) => id !== activeProduct.id)))}>重新读取</button>}
            </div>
            <button type="button" className="m2-btn full primary" onClick={() => onOpenFittingRoom(activeProduct)}><Sparkles size={13} /> 去试衣间看效果</button>

            {manualChartOpen && (
              <form className="m2-card paper" style={{ marginTop: 12, marginBottom: 0, padding: 12 }} onSubmit={(event) => {
                event.preventDefault();
                handleSaveManualChart();
              }}>
                <p className="m2-subtitle">
                  {shoeProduct ? guidance ? '填写商家建议脚长（cm）。' : '鞋内长用毫米填写。可继续添加其他尺码。' : '单位厘米，围度填整圈。'}
                </p>
                <div className="m2-field-grid">
                  <label className="m2-field">
                    尺码标签
                    <input className="m2-input" value={manualSize} required maxLength={24}
                      onChange={(e) => setManualSize(e.target.value)} placeholder={shoeProduct ? '例如 39' : '例如 L'} />
                  </label>
                  {columns.map(({ key, label }) => (
                    <label className="m2-field" key={key}>
                      {label}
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

          {!directFeedback && feedbackTags.length > 0 && (
            <details className="m2-card paper" aria-label="购后合身反馈">
              <summary style={{ fontSize: 14, fontWeight: 600 }}>实穿反馈 {priorFeedback ? '· 已记录' : ''}</summary>
              {feedbackForm}
            </details>
          )}
        </div>
      )}

      {/* TAB 2: Reference Best-Fitting Garment Archive */}
      {tab === 'references' && (
        <div>
          <div className="m2-section-bar" style={{ marginTop: 0 }}>
            <h2 style={{ fontSize: 15 }}>最合身参考衣档案</h2>
            <button type="button" onClick={() => { cancelImport(); setEditingRefId(null); setRefName(''); setRefChest(''); setRefLength(''); setRefShoulder(''); setRefSleeve(''); setRefHip(''); setRefSize(''); setRefNote(''); setRefUrl(''); setGirthMethod('full'); setShoulderMethod('total'); setRefSource('measured'); setRefError(''); setRefFormOpen(true); }}>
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

                <label className="m2-field">已购商品链接<input className="m2-input" value={refUrl} onChange={e => { cancelImport(); setRefUrl(e.target.value); }} placeholder="粘贴淘宝 / 天猫完整商品链接" /></label>
                {onImportReference && <button type="button" className="m2-btn secondary" disabled={importBusy || !refUrl.trim()} onClick={async () => {
                  const version = ++importVersion.current; setImportBusy(true); setRefError(''); setImportedChart(null); setImportNote('正在读取商家详情图并识别尺码，首次可能需要几十秒…');
                  try {
                    const result = await onImportReference(refUrl.trim()); if (version !== importVersion.current) return;
                    if (!result.chart?.rows?.length) throw new Error('没有识别到尺码表，请核对链接或补充商家资料');
                    if (result.chart.rows.some((row) => row.footLengthCm != null)) throw new Error('该商品提供鞋内长，请在尺码推荐中选择该鞋款进行比对。');
                    setImportedChart(result.chart);  if (result.chart.rows.some(row => row.waistCm != null && row.hipCm != null) && !result.chart.rows.some(row => row.chestCm != null)) setRefCategory('bottom'); setRefUrl(result.sourceUrl); setRefSource('merchant');
                    if (!refName.trim()) setRefName('已购参考衣（' + result.productId + '）');
                    setRefSize(''); setImportNote('已获取尺码表。请选择你实际购买的尺码，程序将自动填写尺寸。');
                  } catch (error) { if (version === importVersion.current) { setRefError(error instanceof Error ? error.message : '自动获取失败，请稍后重试'); setImportNote('已有填写内容已保留，也可继续手动填写。'); } }
                  finally { if (version === importVersion.current) setImportBusy(false); }
                }}>{importBusy ? '正在获取尺码表…' : '从链接获取尺码表'}</button>}
                {importNote && <p role="status" className="m2-subtitle">{importNote}</p>}
                {importedChart && <SizeChartReview key={importedChart.productId + ':' + importedChart.chartRev}
                  chart={importedChart} category={refCategory} onApply={(value) => {
                    setImportedChart(value); setRefSize('');
                  }} />}
                {importedChart && <div className="m2-field"><label>实际购买尺码<select className="m2-input" disabled={importedPending.length > 0} value={refSize} onChange={e => fillImportedSize(e.target.value)}><option value="">请选择购买尺码</option>{importedChart.rows.map(row => <option key={row.sizeLabel} value={row.sizeLabel}>{row.sizeLabel}</option>)}</select></label><small>请确认下方品类与原商品一致。未识别的尺寸会留空，不自动补值。</small>{importedChart.sourceImageUrl && <a href={importedChart.sourceImageUrl} target="_blank" rel="noopener noreferrer">查看商家尺码原图 ↗</a>}</div>}

                {importedChart?.reviewChoice === 'merchant' && selectedImportedRow && (
                  <div className="m2-subtitle">
                    {sizeColumns(refCategory).flatMap(({ key, label }) => {
                      const display = displayedChartValue(importedChart, selectedImportedRow, key);
                      return selectedImportedRow[key] == null && display.note
                        ? [<div key={key}>{label} {display.value} · {display.note}</div>] : [];
                    })}
                  </div>
                )}
                <small className="m2-subtitle">以下可填写参与比较的尺寸，单位为厘米。</small>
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
                    {refCategory === 'bottom' ? '腰围' : '胸围'}
                    <input
                      className="m2-input m2-tabular"
                      value={refChest}
                      onChange={(e) => setRefChest(e.target.value)}
                    />
                  </label>
                  <label className="m2-field">
                    {refCategory === 'bottom' ? '裤长' : '衣长'}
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
                      臀围
                      <input className="m2-input m2-tabular" value={refHip} onChange={e => setRefHip(e.target.value)} inputMode="decimal" />
                    </label>
                  ) : (
                    <label className="m2-field">
                      肩宽
                      <input
                        className="m2-input m2-tabular"
                        value={refShoulder}
                        placeholder="待补充"
                        onChange={(e) => { setRefShoulder(e.target.value); if (Number(e.target.value) >= 20) setShoulderMethod('total'); }}
                        inputMode="decimal"
                      />
                    </label>
                  )}
                </div>
                {refCategory !== 'bottom' && <label className="m2-field">袖长<input className="m2-input" value={refSleeve} onChange={(e) => setRefSleeve(e.target.value)} inputMode="decimal" /></label>}
                {refCategory !== 'bottom' && refShoulder.trim() && Number(refShoulder) < 20 && shoulderMethod !== 'single' && (
                  <div className="m2-alert-bar" style={{ display: 'block' }}>
                    <p>肩部尺寸 {refShoulder} 可能为单肩长，缺少总肩宽的换算依据。</p>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <button type="button" className="m2-btn primary" onClick={() => { setRefShoulder(''); setShoulderMethod('total'); }}>统一尺寸标准</button>
                      <button type="button" className="m2-btn secondary" onClick={() => setShoulderMethod('single')}>保留商家尺寸</button>
                    </div>
                  </div>
                )}
                {refCategory !== 'bottom' && shoulderMethod === 'single' && <small className="m2-subtitle">单肩长已保留，暂不参与总肩宽比对。</small>}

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
                    if (refCategory !== 'bottom' && refShoulder.trim() && Number(refShoulder) < 20 && shoulderMethod !== 'single') { setRefError('请确认肩部尺寸的处理方式'); return; }
                    if (importedPending.length) { setRefError('请先核对商家尺寸'); return; }
                    if (importedChart && !importedChart.rows.some(row => row.sizeLabel === refSize)) { setRefError('请选择尺码表中你实际购买的尺码'); return; }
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
                    if (!refName.trim()) { setRefError('请填写衣物名称'); return; }
                    setRefSaving(true);
                    try {
                      if (refUrl.trim()) { try { const url = new URL(refUrl.trim()); if (!['http:', 'https:'].includes(url.protocol)) throw new Error(); } catch { setRefError('商品链接格式不正确，请检查或留空'); setRefSaving(false); return; } }
                      const importedOriginal = importedChart && originalChart(importedChart);
                      const originalRow = importedOriginal?.rows.find((row) => row.sizeLabel === refSize);
                      let merchantOriginal = editedRef?.measurementReview?.merchantOriginal;
                      if (!merchantOriginal && editedRef) {
                        // An older reference may have raw values that were excluded or converted before this form was opened.
                        const priorRaw = editedRef.measurementReview?.rawValues ?? editedRef.measurementsCm;
                        const priorNormalized = reviewedReference(editedRef).measurementsCm;
                        const values: Record<string, number> = {}, units: Record<string, string> = {}, methods: Record<string, string> = {};
                        for (const { key } of sizeColumns(editedRef.category)) {
                          const dim = key.slice(0, -2) as keyof typeof priorRaw;
                          const raw = priorRaw[dim];
                          if (raw == null || raw === priorNormalized[dim]) continue;
                          values[key] = raw;
                          units[key] = 'cm';
                          methods[key] = dim === 'shoulder' ? editedRef.measurementReview?.shoulderMethod ?? 'unknown'
                            : ['chest', 'waist', 'hip'].includes(dim) ? editedRef.measurementReview?.girthMethod ?? 'unknown' : 'length';
                        }
                        if (Object.keys(values).length) merchantOriginal = { sizeLabel: editedRef.labelSize, values, units, methods };
                      }
                      if (importedChart && importedOriginal && originalRow) {
                        const values: Record<string, number> = {}, units: Record<string, string> = {}, methods: Record<string, string> = {};
                        for (const { key } of sizeColumns(refCategory)) {
                          const value = originalRow[key];
                          if (value == null) continue;
                          values[key] = value;
                          units[key] = importedOriginal.fieldUnits?.[key] ?? importedOriginal.unit;
                          methods[key] = chartMethod({ ...importedChart, ...importedOriginal }, key);
                        }
                        merchantOriginal = { sizeLabel: refSize, values, units, methods, reviewChoice: importedChart.reviewChoice };
                      }
                      if (!Object.keys(measurementsCm).length && !Object.keys(merchantOriginal?.values ?? {}).length) {
                        setRefError('请填写至少一项尺寸，或保留商家原值');
                        return;
                      }
                      await onAddReference({ ...(editingRefId ? { id: editingRefId } : {}), name: refName.trim(), category: refCategory,
                        labelSize: refSize.trim(), measurementsCm, measurementReview: { sourceUrl: refUrl.trim(), sourceKind: refSource, rawValues, girthMethod, shoulderMethod, merchantOriginal }, wearImpression: refNote.trim(),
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
                {!isFeedbackReference(ref) && <button type="button" className="m2-btn sm secondary" onClick={() => {
                  const normalized = reviewedReference(ref).measurementsCm;
                  cancelImport(); setEditingRefId(ref.id); setRefName(ref.name); setRefCategory(ref.category); setRefSize(ref.labelSize);
                  setRefChest(String(normalized[ref.category === 'bottom' ? 'waist' : 'chest'] ?? '')); setRefLength(String(normalized.length ?? ''));
                  setRefShoulder(String(normalized.shoulder ?? '')); setRefSleeve(String(normalized.sleeve ?? '')); setRefHip(String(normalized.hip ?? '')); setRefNote(ref.wearImpression);
                  setRefUrl(ref.measurementReview?.sourceUrl ?? ''); setRefSource(ref.measurementReview?.sourceKind ?? 'merchant');
                  setGirthMethod('full'); setShoulderMethod('total');
                  setRefError(''); setRefFormOpen(true);
                }}>核对 / 修改</button>}
                <span className="m2-badge wine">
                  {CATEGORY_LABELS[ref.category]} · {ref.labelSize} 码
                </span>
              </div>
              <div className="m2-briefing-meta m2-tabular" style={{ marginTop: 8 }}>
                {referenceMeasurementDisplays(ref).map(({ key, label, value, note }) => (
                  <span key={key} className="m2-badge" style={{ display: 'inline-grid', gap: 2, textAlign: 'left', whiteSpace: 'normal' }}>
                    <span>{label} {value}</span>
                    {note && <small style={{ fontSize: 10, lineHeight: 1.25, color: 'var(--m2-muted)' }}>{note}</small>}
                  </span>
                ))}
              </div>
              <p className="m2-subtitle" style={{ marginTop: 4, color: 'var(--m2-ink-soft)' }}>
                {ref.wearImpression}

                {ref.measurementReview?.girthMethod === 'flat' && <span> · 已统一成衣围度</span>}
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
