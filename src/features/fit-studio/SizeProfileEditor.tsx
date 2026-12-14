import { useState } from 'react';
import { Check, ClipboardList, ShieldCheck, Shirt, User } from 'lucide-react';
import {
  KEY_PARTS_BY_CATEGORY,
  METHOD_LABELS,
  PART_LABELS,
  isCircumferentialPart,
  type BodyNetProfile,
  type FabricStretchLevel,
  type FitFeedbackRecord,
  type FitPreference,
  type GarmentCategory,
  type MeasurementMethodKind,
  type MeasurementPartKey,
  type MeasurementUnit,
  type ReferenceGarment,
} from './fitMath.ts';
import './fit-studio.css';

export interface SizeProfileEditorProps {
  referenceGarment: ReferenceGarment;
  bodyProfile: BodyNetProfile;
  feedbackRecords?: FitFeedbackRecord[];
  onSaveReferenceGarment: (next: ReferenceGarment) => void;
  onSaveBodyProfile: (next: BodyNetProfile) => void;
  onAddFitFeedback?: (record: FitFeedbackRecord) => void;
}

const FIT_PREF_OPTIONS: Array<{ value: FitPreference; label: string }> = [
  { value: 'fitted', label: '修身利落' },
  { value: 'regular', label: '标准适中' },
  { value: 'relaxed', label: '通勤宽松' },
  { value: 'oversized', label: '廓形大码' },
];

const STRETCH_OPTIONS: Array<{ value: FabricStretchLevel; label: string }> = [
  { value: 'none', label: '无弹' },
  { value: 'low', label: '微弹' },
  { value: 'medium', label: '中弹' },
  { value: 'high', label: '高弹' },
  { value: 'unknown', label: '未知' },
];

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Dual-Domain Fit Profile Editor (A10 / S08):
 * Strictly separates Reference Garment Measurements from Voluntary Body Net Measurements
 * and preserves brand, style code, size label, measurement date, and post-wash notes.
 */
export default function SizeProfileEditor(props: SizeProfileEditorProps) {
  const [activeTab, setActiveTab] = useState<'reference' | 'body' | 'feedback'>('reference');
  const [refDraft, setRefDraft] = useState<ReferenceGarment>(props.referenceGarment);
  const [bodyDraft, setBodyDraft] = useState<BodyNetProfile>(props.bodyProfile);
  const [savedHint, setSavedHint] = useState<string | null>(null);

  // Fit feedback quick form
  const [fbPart, setFbPart] = useState<MeasurementPartKey | 'overall'>('shoulder');
  const [fbFeeling, setFbFeeling] =
    useState<FitFeedbackRecord['feeling']>('slightly_tight');
  const [fbSize, setFbSize] = useState(props.referenceGarment.sizeLabel ?? 'L');
  const [fbConditions, setFbConditions] = useState('内搭薄针织，常规肩线，洗前实穿');
  const [fbPostWash, setFbPostWash] = useState(false);

  const keyParts = KEY_PARTS_BY_CATEGORY[refDraft.category];

  const updateMeasurement = (
    part: MeasurementPartKey,
    patch: {
      value?: number | null;
      unit?: MeasurementUnit | null;
      method?: MeasurementMethodKind;
    },
  ) => {
    const existing = refDraft.measurements[part] ?? {
      value: null,
      unit: 'cm' as MeasurementUnit,
      method: isCircumferentialPart(part)
        ? ('garment_circumference' as MeasurementMethodKind)
        : ('garment_linear' as MeasurementMethodKind),
    };
    setRefDraft({
      ...refDraft,
      measurements: {
        ...refDraft.measurements,
        [part]: { ...existing, ...patch },
      },
    });
  };

  const handleSaveReference = () => {
    props.onSaveReferenceGarment({
      ...refDraft,
      measuredAt: refDraft.measuredAt || new Date().toISOString().slice(0, 10),
    });
    setSavedHint('已保存参考成衣实测（含品牌、款号、测法与洗后记录）。');
  };

  const handleSaveBody = () => {
    props.onSaveBodyProfile({
      ...bodyDraft,
      updatedAt: new Date().toISOString(),
      revision: bodyDraft.revision + 1,
    });
    setSavedHint('已保存自愿人体净尺寸（独立于成衣平铺/围度实测）。');
  };

  const handleSubmitFeedback = () => {
    if (!props.onAddFitFeedback) return;
    props.onAddFitFeedback({
      id: `fb-${Date.now()}`,
      itemId: refDraft.id,
      brand: refDraft.brand,
      sizeLabel: fbSize,
      part: fbPart,
      feeling: fbFeeling,
      measurementConditions: fbConditions.trim() || '常规穿着条件',
      postWash: fbPostWash,
      recordedAt: new Date().toISOString().slice(0, 10),
    });
    setSavedHint('已记录实穿松紧反馈（仅绑定对应款与测量条件，跨品牌需新证据）。');
  };

  return (
    <section className="fst-panel" aria-label="合身档案与参考衣编辑器">
      <header className="fst-header">
        <div>
          <span className="fst-eyebrow">FIT PROFILE · S08 / D1</span>
          <h3>参考成衣与个人合身档案</h3>
        </div>
        <span className="fst-pill fst-pill--owned">
          <ShieldCheck size={12} /> 净尺寸与成衣实测严格分离
        </span>
      </header>

      <div className="fst-tabs" role="tablist" aria-label="合身数据分类">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'reference'}
          className="fst-tab"
          onClick={() => setActiveTab('reference')}
        >
          <Shirt size={14} />
          <span>参考成衣实测</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'body'}
          className="fst-tab"
          onClick={() => setActiveTab('body')}
        >
          <User size={14} />
          <span>自愿人体净尺寸</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'feedback'}
          className="fst-tab"
          onClick={() => setActiveTab('feedback')}
        >
          <ClipboardList size={14} />
          <span>实穿松紧反馈 ({props.feedbackRecords?.length ?? 0})</span>
        </button>
      </div>

      {savedHint && (
        <div className="fst-banner fst-banner--owned" role="status">
          <Check size={15} />
          <span>{savedHint}</span>
        </div>
      )}

      {activeTab === 'reference' && (
        <div className="fst-form-stack">
          <div className="fst-grid-2">
            <label className="fst-field">
              <span>参考衣名称</span>
              <input
                type="text"
                className="fst-input"
                value={refDraft.name}
                onChange={(e) => setRefDraft({ ...refDraft, name: e.target.value })}
                placeholder="例如：自有灰色通勤外套"
              />
            </label>

            <label className="fst-field">
              <span>适用类目</span>
              <select
                className="fst-select"
                value={refDraft.category}
                onChange={(e) =>
                  setRefDraft({ ...refDraft, category: e.target.value as GarmentCategory })
                }
              >
                <option value="coat">外套 (coat)</option>
                <option value="top">上装 (top)</option>
                <option value="bottom">下装 (bottom)</option>
              </select>
            </label>

            <label className="fst-field">
              <span>品牌</span>
              <input
                type="text"
                className="fst-input"
                value={refDraft.brand ?? ''}
                onChange={(e) => setRefDraft({ ...refDraft, brand: e.target.value })}
                placeholder="例如：COS / Uniqlo"
              />
            </label>

            <label className="fst-field">
              <span>款号 / 标签码</span>
              <div className="fst-inline-pair">
                <input
                  type="text"
                  className="fst-input"
                  value={refDraft.styleCode ?? ''}
                  onChange={(e) => setRefDraft({ ...refDraft, styleCode: e.target.value })}
                  placeholder="款号 e.g. CT-2026"
                />
                <input
                  type="text"
                  className="fst-input fst-input--short"
                  value={refDraft.sizeLabel ?? ''}
                  onChange={(e) => setRefDraft({ ...refDraft, sizeLabel: e.target.value })}
                  placeholder="标签码 L"
                />
              </div>
            </label>

            <label className="fst-field">
              <span>测量日期</span>
              <input
                type="date"
                className="fst-input"
                value={refDraft.measuredAt ?? ''}
                onChange={(e) => setRefDraft({ ...refDraft, measuredAt: e.target.value })}
              />
            </label>

            <label className="fst-field">
              <span>面料弹性</span>
              <select
                className="fst-select"
                value={refDraft.fabricStretch}
                onChange={(e) =>
                  setRefDraft({
                    ...refDraft,
                    fabricStretch: e.target.value as FabricStretchLevel,
                  })
                }
              >
                {STRETCH_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="fst-subcard">
            <div className="fst-subcard-head">
              <strong>关键部位成衣实测（留空 = 未知，绝不默认填 0）</strong>
              <small>围度部位务必注明“整圈围度”或“平铺半围”；测法不明时系统不会自动翻倍</small>
            </div>

            <div className="fst-part-rows">
              {keyParts.map((part) => {
                const field = refDraft.measurements[part];
                const defaultMethod: MeasurementMethodKind = isCircumferentialPart(part)
                  ? 'garment_circumference'
                  : 'garment_linear';
                return (
                  <div key={part} className="fst-part-row">
                    <span className="fst-part-name">{PART_LABELS[part]}</span>
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      className="fst-input fst-input--num"
                      value={field?.value ?? ''}
                      placeholder="未知"
                      aria-label={`参考衣${PART_LABELS[part]}数值`}
                      onChange={(e) =>
                        updateMeasurement(part, {
                          value: parseOptionalNumber(e.target.value),
                          unit: field?.unit ?? 'cm',
                          method: field?.method ?? defaultMethod,
                        })
                      }
                    />
                    <select
                      className="fst-select fst-select--unit"
                      value={field?.unit ?? 'cm'}
                      aria-label={`参考衣${PART_LABELS[part]}单位`}
                      onChange={(e) =>
                        updateMeasurement(part, {
                          unit: e.target.value as MeasurementUnit,
                        })
                      }
                    >
                      <option value="cm">cm</option>
                      <option value="inch">inch</option>
                    </select>
                    <select
                      className="fst-select"
                      value={field?.method ?? defaultMethod}
                      aria-label={`参考衣${PART_LABELS[part]}测法`}
                      onChange={(e) =>
                        updateMeasurement(part, {
                          method: e.target.value as MeasurementMethodKind,
                        })
                      }
                    >
                      {isCircumferentialPart(part) ? (
                        <>
                          <option value="garment_circumference">
                            {METHOD_LABELS.garment_circumference}
                          </option>
                          <option value="garment_half_flat">
                            {METHOD_LABELS.garment_half_flat}
                          </option>
                          <option value="unknown">{METHOD_LABELS.unknown}</option>
                        </>
                      ) : (
                        <>
                          <option value="garment_linear">
                            {METHOD_LABELS.garment_linear}
                          </option>
                          <option value="unknown">{METHOD_LABELS.unknown}</option>
                        </>
                      )}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>

          <label className="fst-field">
            <span>洗后变化与实穿备注（S08）</span>
            <input
              type="text"
              className="fst-input"
              value={refDraft.postWashNotes ?? ''}
              onChange={(e) => setRefDraft({ ...refDraft, postWashNotes: e.target.value })}
              placeholder="例如：干洗 2 次后衣长缩 0.5 cm，肩线稳定"
            />
          </label>

          <div className="fst-actions">
            <button
              type="button"
              className="fst-btn fst-btn--primary"
              onClick={handleSaveReference}
            >
              保存参考成衣实测
            </button>
          </div>
        </div>
      )}

      {activeTab === 'body' && (
        <div className="fst-form-stack">
          <div className="fst-banner fst-banner--info">
            <span>
              人体净尺寸完全自愿填写，仅用于独立计算“成衣余量提示”，绝不与参考成衣平铺/围度数值混用相减。
            </span>
          </div>

          <label className="fst-checkbox">
            <input
              type="checkbox"
              checked={bodyDraft.consentGranted}
              onChange={(e) =>
                setBodyDraft({ ...bodyDraft, consentGranted: e.target.checked })
              }
            />
            <span>授权在本地选码计算中使用我自愿填写的人体净尺寸（随时可关闭或清空）。</span>
          </label>

          <div className="fst-grid-2">
            <label className="fst-field">
              <span>身高 (cm)</span>
              <input
                type="number"
                className="fst-input"
                value={bodyDraft.heightCm ?? ''}
                placeholder="选填"
                onChange={(e) =>
                  setBodyDraft({ ...bodyDraft, heightCm: parseOptionalNumber(e.target.value) })
                }
              />
            </label>
            <label className="fst-field">
              <span>体重 (kg)</span>
              <input
                type="number"
                className="fst-input"
                value={bodyDraft.weightKg ?? ''}
                placeholder="选填"
                onChange={(e) =>
                  setBodyDraft({ ...bodyDraft, weightKg: parseOptionalNumber(e.target.value) })
                }
              />
            </label>
            <label className="fst-field">
              <span>净胸围 (cm)</span>
              <input
                type="number"
                className="fst-input"
                value={bodyDraft.chestNetCm ?? ''}
                placeholder="选填"
                onChange={(e) =>
                  setBodyDraft({ ...bodyDraft, chestNetCm: parseOptionalNumber(e.target.value) })
                }
              />
            </label>
            <label className="fst-field">
              <span>净肩宽 (cm)</span>
              <input
                type="number"
                className="fst-input"
                value={bodyDraft.shoulderNetCm ?? ''}
                placeholder="选填"
                onChange={(e) =>
                  setBodyDraft({
                    ...bodyDraft,
                    shoulderNetCm: parseOptionalNumber(e.target.value),
                  })
                }
              />
            </label>
            <label className="fst-field">
              <span>净腰围 (cm)</span>
              <input
                type="number"
                className="fst-input"
                value={bodyDraft.waistNetCm ?? ''}
                placeholder="选填"
                onChange={(e) =>
                  setBodyDraft({ ...bodyDraft, waistNetCm: parseOptionalNumber(e.target.value) })
                }
              />
            </label>
            <label className="fst-field">
              <span>松紧偏好</span>
              <select
                className="fst-select"
                value={bodyDraft.fitPreference}
                onChange={(e) =>
                  setBodyDraft({
                    ...bodyDraft,
                    fitPreference: e.target.value as FitPreference,
                  })
                }
              >
                {FIT_PREF_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="fst-actions">
            <button
              type="button"
              className="fst-btn fst-btn--primary"
              onClick={handleSaveBody}
            >
              保存人体净尺寸档案
            </button>
          </div>
        </div>
      )}

      {activeTab === 'feedback' && (
        <div className="fst-form-stack">
          <div className="fst-banner fst-banner--warn">
            <span>
              肩紧、袖长、裤长等体感反馈仅作用于对应款式与当时测量条件，跨品牌迁移需要新证据。
            </span>
          </div>

          <div className="fst-grid-2">
            <label className="fst-field">
              <span>反馈部位</span>
              <select
                className="fst-select"
                value={fbPart}
                onChange={(e) =>
                  setFbPart(e.target.value as MeasurementPartKey | 'overall')
                }
              >
                <option value="shoulder">肩宽</option>
                <option value="chest">胸围</option>
                <option value="sleeve">袖长</option>
                <option value="length">衣长</option>
                <option value="waist">腰围</option>
                <option value="pantLength">裤长</option>
                <option value="overall">整体版型</option>
              </select>
            </label>

            <label className="fst-field">
              <span>实穿体感</span>
              <select
                className="fst-select"
                value={fbFeeling}
                onChange={(e) =>
                  setFbFeeling(e.target.value as FitFeedbackRecord['feeling'])
                }
              >
                <option value="too_tight">明显偏紧/偏短</option>
                <option value="slightly_tight">略紧/微短</option>
                <option value="just_right">正好合适</option>
                <option value="slightly_loose">略宽松</option>
                <option value="too_loose">明显偏大/偏长</option>
              </select>
            </label>

            <label className="fst-field">
              <span>穿着尺码</span>
              <input
                type="text"
                className="fst-input"
                value={fbSize}
                onChange={(e) => setFbSize(e.target.value)}
              />
            </label>

            <label className="fst-field">
              <span>穿着与测量条件</span>
              <input
                type="text"
                className="fst-input"
                value={fbConditions}
                onChange={(e) => setFbConditions(e.target.value)}
              />
            </label>
          </div>

          <label className="fst-checkbox">
            <input
              type="checkbox"
              checked={fbPostWash}
              onChange={(e) => setFbPostWash(e.target.checked)}
            />
            <span>本次反馈为清洗/水洗后的实穿变化</span>
          </label>

          <div className="fst-actions">
            <button
              type="button"
              className="fst-btn fst-btn--primary"
              disabled={!props.onAddFitFeedback}
              onClick={handleSubmitFeedback}
            >
              添加该款实穿反馈
            </button>
          </div>

          {props.feedbackRecords && props.feedbackRecords.length > 0 && (
            <ul className="fst-feedback-list">
              {props.feedbackRecords.map((rec) => (
                <li key={rec.id}>
                  <strong>
                    {rec.itemId} · {rec.sizeLabel} 码 ·{' '}
                    {rec.part === 'overall' ? '整体' : PART_LABELS[rec.part]} ({rec.feeling})
                  </strong>
                  <small>
                    条件：{rec.measurementConditions} · {rec.recordedAt}
                    {rec.postWash ? ' · 洗后记录' : ''}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
