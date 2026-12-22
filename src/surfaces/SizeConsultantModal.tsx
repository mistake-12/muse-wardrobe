import { useEffect, useMemo, useState } from 'react';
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
  type SizeRecommendation,
} from '../types/muse2.ts';
import {
  CATEGORY_LABELS,
  computeSizeRecommendation,
  getDefaultSizeChartForProduct,
} from './muse2Fixtures.ts';
import { MuseSheet } from './MuseSheet.tsx';

type SizeTab = 'recommend' | 'references' | 'body';

const QUICK_FIT_FEEDBACK_TAGS: FitFeedbackTag[] = [
  'just_right',
  'too_tight',
  'too_loose',
  'sleeve_long',
  'shoulder_tight',
  'waist_tight',
];

const FIT_PREF_OPTIONS: Array<{ value: FitProfile['fitPreference']; label: string }> = [
  { value: 'slim', label: '修身利落' },
  { value: 'fitted', label: '标准合身' },
  { value: 'regular', label: '常规留余量' },
  { value: 'relaxed', label: '偏宽松松弛' },
  { value: 'oversized', label: '大廓形 Oversized' },
];

export interface SizeConsultantModalProps {
  open: boolean;
  fitProfile: FitProfile;
  products: MuseProduct[];
  initialProduct?: MuseProduct | null;
  onClose: () => void;
  onSaveBody: (
    measurements: FitProfile['bodyMeasurements'],
    fitPreference: FitProfile['fitPreference'],
  ) => void;
  onAddReference: (ref: Omit<FitProfile['referenceGarments'][number], 'id'>) => void;
  onSubmitFitFeedback: (entry: {
    garmentOrProductId: string;
    itemName: string;
    sizeLabel: string | null;
    tags: FitFeedbackTag[];
    notes?: string;
  }) => void;
  onOpenFittingRoom: (product: MuseProduct) => void;
  onRecommend: (profile: FitProfile, product: MuseProduct, chart?: ProductSizeChart) => Promise<SizeRecommendation>;
}

export function SizeConsultantModal({
  open,
  fitProfile,
  products,
  initialProduct,
  onClose,
  onSaveBody,
  onAddReference,
  onSubmitFitFeedback,
  onOpenFittingRoom,
  onRecommend,
}: SizeConsultantModalProps) {
  const [tab, setTab] = useState<SizeTab>('recommend');
  const [selectedProductId, setSelectedProductId] = useState<string>(
    initialProduct?.id || products[0]?.id || '',
  );
  const [customCharts, setCustomCharts] = useState<Record<string, ProductSizeChart>>({});
  const [manualChartOpen, setManualChartOpen] = useState(false);
  const [manualSize, setManualSize] = useState('');
  const [manualChestL, setManualChestL] = useState('');
  const [manualLengthL, setManualLengthL] = useState('');
  const [manualShoulderL, setManualShoulderL] = useState('');

  // Fit Feedback state
  const [selectedFeedbackTags, setSelectedFeedbackTags] = useState<FitFeedbackTag[]>([]);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);

  // Body archive editor state
  const [bodyDraft, setBodyDraft] = useState(fitProfile.bodyMeasurements);
  const [prefDraft, setPrefDraft] = useState(fitProfile.fitPreference);

  useEffect(() => {
    if (open && initialProduct?.id) {
      setSelectedProductId(initialProduct.id);
      setSelectedFeedbackTags([]);
      setFeedbackSubmitted(false);
    }
  }, [open, initialProduct?.id]);

  useEffect(() => {
    setBodyDraft(fitProfile.bodyMeasurements);
    setPrefDraft(fitProfile.fitPreference);
  }, [fitProfile.revision, fitProfile.bodyMeasurements, fitProfile.fitPreference]);

  // Add reference garment form
  const [refFormOpen, setRefFormOpen] = useState(false);
  const [refName, setRefName] = useState('');
  const [refCategory, setRefCategory] = useState<GarmentCategory>('coat');
  const [refSize, setRefSize] = useState('M');
  const [refChest, setRefChest] = useState('112');
  const [refLength, setRefLength] = useState('70');
  const [refShoulder, setRefShoulder] = useState('44');
  const [refNote, setRefNote] = useState('肩线刚好，内搭薄针织活动轻松');

  const activeProduct =
    products.find((p) => p.id === selectedProductId) ||
    products[0];

  const [resolved, setResolved] = useState<{ key: string; data: SizeRecommendation } | null>(null);
  const chart = useMemo(() => activeProduct ? customCharts[activeProduct.id] : undefined, [activeProduct, customCharts]);
  const requestKey = activeProduct ? `${activeProduct.id}:${fitProfile.revision}:${chart?.parsedAt ?? ''}` : '';
  useEffect(() => {
    if (!open || !activeProduct) return;
    let cancelled = false;
    void onRecommend(fitProfile, activeProduct, chart).then((data) => {
      if (!cancelled) setResolved({ key: requestKey, data });
    }).catch((error) => {
      if (!cancelled) setResolved({ key: requestKey, data: { ...computeSizeRecommendation(fitProfile, activeProduct, null), caveat: error instanceof Error ? error.message : '自动获取尺码表失败，请稍后再试' } });
    });
    return () => { cancelled = true; };
  }, [open, activeProduct, fitProfile, chart, requestKey, onRecommend]);
  const recommendation = resolved?.key === requestKey ? resolved.data : null;

  const toggleFeedbackTag = (tag: FitFeedbackTag) => {
    setFeedbackSubmitted(false);
    setSelectedFeedbackTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    );
  };

  const handleSaveManualChart = () => {
    if (!activeProduct) return;
    const size = manualSize.trim();
    const measurement = (value: string) => {
      const number = Number(value);
      return value.trim() && Number.isFinite(number) && number > 0 ? number : null;
    };
    const chest = measurement(manualChestL);
    const length = measurement(manualLengthL);
    const shoulder = measurement(manualShoulderL);
    if (!size || (chest == null && length == null && shoulder == null)) return;
    const parsedChart: ProductSizeChart = {
      productId: activeProduct.id,
      chartRev: 2,
      unit: 'cm',
      measurementMethod: 'garment_circumference',
      source: 'user_upload',
      rows: [{ sizeLabel: size, chestCm: chest, lengthCm: length, shoulderCm: shoulder }],
      parsedAt: new Date().toISOString(),
    };
    setCustomCharts((prev) => ({ ...prev, [activeProduct.id]: parsedChart }));
    setManualChartOpen(false);
  };

  return (
    <MuseSheet
      open={open}
      fullHeight
      title="个人尺码顾问"
      subtitle="结合你的身形与合身参考衣给出尺码建议"
      onClose={onClose}
    >
      <div className="m2-rail" role="tablist" aria-label="尺码顾问分区" style={{ marginBottom: 12 }}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'recommend'}
          className={`m2-pill wine-active${tab === 'recommend' ? ' active' : ''}`}
          onClick={() => setTab('recommend')}
        >
          <Ruler size={12} />
          M/L/XL 尺码推荐
        </button>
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

      {/* TAB 1: Product Size Recommendation + M/L/XL Matrix + Fit Feedback */}
      {tab === 'recommend' && activeProduct && !recommendation && <p className="m2-subtitle">正在读取尺码建议…</p>}
      {tab === 'recommend' && activeProduct && recommendation && (
        <div>
          <label className="m2-field" style={{ marginBottom: 12 }}>
            选择要核对尺码的候选商品
            <select
              className="m2-input"
              value={activeProduct.id}
              onChange={(e) => {
                setSelectedProductId(e.target.value);
                setSelectedFeedbackTags([]);
                setFeedbackSubmitted(false);
              }}
            >
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title.slice(0, 28)} ({CATEGORY_LABELS[p.category || 'coat']})
                </option>
              ))}
            </select>
          </label>

          <section className="m2-card featured">
            <div className="m2-card-head">
              <div>
                <span className="m2-eyebrow">SIZE RECOMMENDATION · 成衣比对结果</span>
                <h3 style={{ fontSize: 20, fontFamily: 'var(--m2-serif)', marginTop: 3 }}>
                  {recommendation.recommendedSize
                    ? `建议选择 ${recommendation.recommendedSize} 码`
                    : '待补充商家尺码表'}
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
              <span className="m2-badge wine">预计上身：{recommendation.expectedFitFeel}</span>
              {recommendation.referenceGarmentName && (
                <span className="m2-badge">
                  参照：{recommendation.referenceGarmentName} ({recommendation.referenceGarmentSize})
                </span>
              )}
            </div>

            {recommendation.sizeMatrix.length > 0 ? (
              <>
                <div className="m2-delta-grid m2-tabular">
                  {recommendation.deltas.map((d) => (
                    <div className="m2-delta-cell" key={d.key}>
                      <span>
                        {d.labelZh}（参考 {d.referenceCm ?? '未知'}cm）
                      </span>
                      <strong>{d.candidateCm !== null ? `${d.candidateCm}cm` : '未知'}</strong>
                      <small>对比参考衣：{d.deltaText}</small>
                    </div>
                  ))}
                </div>

                <table className="m2-size-table" aria-label="商家尺码表 M/L/XL 对比">
                  <thead>
                    <tr>
                      <th>尺码</th>
                      <th>{activeProduct.category === 'bottom' ? '腰围' : '胸围'}</th>
                      <th>{activeProduct.category === 'bottom' ? '臀围' : '衣长'}</th>
                      <th>{activeProduct.category === 'bottom' ? '裤长' : '肩宽'}</th>
                      <th>{activeProduct.category === 'bottom' ? '内长' : '袖长'}</th>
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
                        <td>{activeProduct.category === 'bottom' ? row.waistCm ?? '—' : row.chestCm ?? '—'}</td>
                        <td>{activeProduct.category === 'bottom' ? row.hipCm ?? '—' : row.lengthCm ?? '—'}</td>
                        <td>{activeProduct.category === 'bottom' ? row.lengthCm ?? '—' : row.shoulderCm ?? '—'}</td>
                        <td>{activeProduct.category === 'bottom' ? row.inseamCm ?? '—' : row.sleeveCm ?? '—'}</td>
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

            <p className="m2-subtitle" style={{ marginTop: 6 }}>{recommendation.caveat}</p>
            {recommendation.sourceChartUrl && <a href={recommendation.sourceChartUrl} target="_blank" rel="noopener noreferrer">查看尺码数据来源</a>}

            <div className="m2-btn-row stretch">
              <button
                type="button"
                className="m2-btn secondary"
                onClick={() => setManualChartOpen((v) => !v)}
              >
                <Upload size={13} />
                手填尺码数据
              </button>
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
              <div className="m2-card paper" style={{ marginTop: 12, marginBottom: 0, padding: 12 }}>
                <strong style={{ fontSize: 12, display: 'block', marginBottom: 8 }}>
                  录入商家实际提供的一个尺码及成衣尺寸
                </strong>
                <div className="m2-field-grid">
                  <label className="m2-field">
                    尺码标签
                    <input className="m2-input" value={manualSize} onChange={(e) => setManualSize(e.target.value)} placeholder="例如 L" />
                  </label>
                  <label className="m2-field">
                    成衣整圈胸围 (cm)
                    <input
                      className="m2-input m2-tabular"
                      value={manualChestL}
                      onChange={(e) => setManualChestL(e.target.value)}
                    />
                  </label>
                  <label className="m2-field">
                    衣长 (cm)
                    <input
                      className="m2-input m2-tabular"
                      value={manualLengthL}
                      onChange={(e) => setManualLengthL(e.target.value)}
                    />
                  </label>
                  <label className="m2-field">
                    肩宽 (cm)
                    <input
                      className="m2-input m2-tabular"
                      value={manualShoulderL}
                      onChange={(e) => setManualShoulderL(e.target.value)}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="m2-btn full wine"
                  style={{ marginTop: 10 }}
                  disabled={!manualSize.trim() || ![manualChestL, manualLengthL, manualShoulderL].some((v) => Number.isFinite(Number(v)) && Number(v) > 0)}
                  onClick={handleSaveManualChart}
                >
                  应用实际尺寸并重新计算
                </button>
              </div>
            )}
          </section>

          {/* Post-Purchase Fit Feedback Loop */}
          <section className="m2-card paper" aria-label="购后合身反馈">
            <div className="m2-card-head" style={{ marginBottom: 4 }}>
              <h3 style={{ fontSize: 14 }}>买后合身度反馈</h3>
              <span className="m2-badge">已记录 {fitProfile.fitFeedback.length} 条</span>
            </div>
            <p className="m2-subtitle" style={{ marginTop: 0 }}>
              收到衣服试穿后轻点反馈，未来同品类将自动校准松量偏好。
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
                disabled={!selectedFeedbackTags.length || !recommendation.recommendedSize}
                onClick={() => {
                  onSubmitFitFeedback({
                    garmentOrProductId: activeProduct.id,
                    itemName: activeProduct.title,
                    sizeLabel: recommendation.recommendedSize,
                    tags: selectedFeedbackTags,
                  });
                  setFeedbackSubmitted(true);
                }}
              >
                <Check size={14} />
                {feedbackSubmitted ? '已保存并更新尺码建议' : '保存合身反馈'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Reference Best-Fitting Garment Archive */}
      {tab === 'references' && (
        <div>
          <div className="m2-section-bar" style={{ marginTop: 0 }}>
            <h2 style={{ fontSize: 15 }}>最合身参考衣档案</h2>
            <button type="button" onClick={() => setRefFormOpen((v) => !v)}>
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
                <div className="m2-field-grid">
                  <label className="m2-field">
                    品类
                    <select
                      className="m2-input"
                      value={refCategory}
                      onChange={(e) => setRefCategory(e.target.value as GarmentCategory)}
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
                      onChange={(e) => setRefSize(e.target.value)}
                    />
                  </label>
                  <label className="m2-field">
                    胸围/腰围 (cm)
                    <input
                      className="m2-input m2-tabular"
                      value={refChest}
                      onChange={(e) => setRefChest(e.target.value)}
                    />
                  </label>
                  <label className="m2-field">
                    衣长/裤长 (cm)
                    <input
                      className="m2-input m2-tabular"
                      value={refLength}
                      onChange={(e) => setRefLength(e.target.value)}
                    />
                  </label>
                  <label className="m2-field">
                    肩宽 (cm)
                    <input
                      className="m2-input m2-tabular"
                      value={refShoulder}
                      onChange={(e) => setRefShoulder(e.target.value)}
                    />
                  </label>
                </div>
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
                  onClick={() => {
                    if (!refName.trim()) return;
                    onAddReference({
                      name: refName.trim(),
                      category: refCategory,
                      labelSize: refSize || 'M',
                      measurementsCm:
                        refCategory === 'bottom'
                          ? { waist: Number(refChest) || 74, length: Number(refLength) || 100 }
                          : {
                              chest: Number(refChest) || 110,
                              length: Number(refLength) || 68,
                              shoulder: Number(refShoulder) || 44,
                            },
                      wearImpression: refNote || '穿着舒适合身',
                      measuredAt: new Date().toISOString().slice(0, 10),
                    });
                    setRefName('');
                    setRefFormOpen(false);
                  }}
                >
                  保存到参考衣档案
                </button>
              </div>
            </div>
          )}

          {fitProfile.referenceGarments.map((ref) => (
            <article className="m2-card paper" key={ref.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 14 }}>{ref.name}</strong>
                <span className="m2-badge wine">
                  {CATEGORY_LABELS[ref.category]} · {ref.labelSize} 码
                </span>
              </div>
              <div className="m2-briefing-meta m2-tabular" style={{ marginTop: 8 }}>
                {ref.measurementsCm.chest != null && <span className="m2-badge">胸围 {ref.measurementsCm.chest}cm</span>}
                {ref.measurementsCm.waist != null && <span className="m2-badge">腰围 {ref.measurementsCm.waist}cm</span>}
                {ref.measurementsCm.length != null && <span className="m2-badge">衣/裤长 {ref.measurementsCm.length}cm</span>}
                {ref.measurementsCm.shoulder != null && <span className="m2-badge">肩宽 {ref.measurementsCm.shoulder}cm</span>}
                {ref.measurementsCm.sleeve != null && <span className="m2-badge">袖长 {ref.measurementsCm.sleeve}cm</span>}
              </div>
              <p className="m2-subtitle" style={{ marginTop: 4, color: 'var(--m2-ink-soft)' }}>
                {ref.wearImpression}
              </p>
              {ref.washNotes && (
                <small style={{ fontSize: 10, color: 'var(--m2-muted)' }}>洗护记录：{ref.washNotes}</small>
              )}
            </article>
          ))}
        </div>
      )}

      {/* TAB 3: Body Archive Editor */}
      {tab === 'body' && (
        <div>
          <p className="m2-subtitle" style={{ marginTop: 0, marginBottom: 12 }}>
            所有身体数据均为自愿填写并私有保存，仅用于辅助松量区间校验，不用于商品搜索外传。
          </p>
          <div className="m2-field-grid">
            <label className="m2-field">
              身高 (cm)
              <input
                type="number"
                className="m2-input m2-tabular"
                value={bodyDraft.heightCm ?? ''}
                onChange={(e) => setBodyDraft({ ...bodyDraft, heightCm: Number(e.target.value) || null })}
              />
            </label>
            <label className="m2-field">
              体重 (kg)
              <input
                type="number"
                className="m2-input m2-tabular"
                value={bodyDraft.weightKg ?? ''}
                onChange={(e) => setBodyDraft({ ...bodyDraft, weightKg: Number(e.target.value) || null })}
              />
            </label>
            <label className="m2-field">
              肩宽 (cm)
              <input
                type="number"
                className="m2-input m2-tabular"
                value={bodyDraft.shoulderCm ?? ''}
                onChange={(e) => setBodyDraft({ ...bodyDraft, shoulderCm: Number(e.target.value) || null })}
              />
            </label>
            <label className="m2-field">
              胸围 (cm)
              <input
                type="number"
                className="m2-input m2-tabular"
                value={bodyDraft.chestCm ?? ''}
                onChange={(e) => setBodyDraft({ ...bodyDraft, chestCm: Number(e.target.value) || null })}
              />
            </label>
            <label className="m2-field">
              腰围 (cm)
              <input
                type="number"
                className="m2-input m2-tabular"
                value={bodyDraft.waistCm ?? ''}
                onChange={(e) => setBodyDraft({ ...bodyDraft, waistCm: Number(e.target.value) || null })}
              />
            </label>
            <label className="m2-field">
              臀围 (cm)
              <input
                type="number"
                className="m2-input m2-tabular"
                value={bodyDraft.hipCm ?? ''}
                onChange={(e) => setBodyDraft({ ...bodyDraft, hipCm: Number(e.target.value) || null })}
              />
            </label>
          </div>

          <label className="m2-field" style={{ marginTop: 12 }}>
            版型松紧偏好
            <select
              className="m2-input"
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

          <button
            type="button"
            className="m2-btn full wine"
            style={{ marginTop: 16 }}
            onClick={() => {
              onSaveBody(bodyDraft, prefDraft);
              setTab('recommend');
            }}
          >
            <Check size={15} />
            保存身体档案并更新尺码推荐
          </button>
        </div>
      )}
    </MuseSheet>
  );
}
