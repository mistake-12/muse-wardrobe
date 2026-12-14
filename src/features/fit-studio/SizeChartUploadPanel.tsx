import { useEffect, useState } from 'react';
import { AlertTriangle, FileSpreadsheet, ImageUp, RefreshCw, ShieldAlert } from 'lucide-react';
import {
  KEY_PARTS_BY_CATEGORY,
  METHOD_LABELS,
  PART_LABELS,
  isCircumferentialPart,
  type FitSkuRef,
  type MeasurementMethodKind,
  type MeasurementPartKey,
  type MeasurementUnit,
  type MerchantSizeChart,
  type MerchantSizeRow,
} from './fitMath.ts';
import './fit-studio.css';

export interface SizeChartUploadPanelProps {
  currentSku: FitSkuRef;
  reason: 'missing_chart' | 'stale_sku_mismatch' | 'method_unknown';
  previousChartTitle?: string;
  onUploadChartImage?: (file: File, sku: FitSkuRef) => Promise<void> | void;
  onSubmitManualChart: (chart: MerchantSizeChart) => void;
  onConfirmUnknownMethod?: (confirmedMethod: 'garment_circumference' | 'garment_half_flat') => void;
  onRequestFetchChart?: (sku: FitSkuRef) => void;
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function parseNum(raw: string): number | null {
  const clean = raw.trim();
  if (!clean) return null;
  const n = Number(clean);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Size Chart Recovery & Method Clarification Panel (M20 / M21 / M22).
 * - M20: Missing chart recovery via merchant detail image upload or manual structured input.
 * - M21: Explicit user confirmation for ambiguous circumferential method (never auto-doubles).
 * - M22: Explains why old SKU chart was invalidated and requests current SKU's chart.
 */
export default function SizeChartUploadPanel(props: SizeChartUploadPanelProps) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const [manualOpen, setManualOpen] = useState(props.reason === 'missing_chart');
  const [unit, setUnit] = useState<MeasurementUnit>('cm');
  const [circumferenceMethod, setCircumferenceMethod] =
    useState<MeasurementMethodKind>('garment_circumference');
  const [sizeLabel, setSizeLabel] = useState('L');
  const [adjacentLabel, setAdjacentLabel] = useState('M');
  const [primaryValues, setPrimaryValues] = useState<Record<string, string>>({});
  const [adjacentValues, setAdjacentValues] = useState<Record<string, string>>({});

  const keyParts = KEY_PARTS_BY_CATEGORY[props.currentSku.category];

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl('');
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  const handleFilePick = (file?: File) => {
    if (!file) return;
    if (!ALLOWED_MIME_TYPES.includes(file.type) || file.size > MAX_UPLOAD_BYTES) {
      setUploadError('请上传不超过 10 MB 的 JPG、PNG 或 WebP 尺码表截图。');
      return;
    }
    setUploadError(null);
    setSelectedFile(file);
  };

  const handleTriggerUpload = async () => {
    if (!selectedFile || !props.onUploadChartImage) return;
    setUploading(true);
    setUploadError(null);
    try {
      await props.onUploadChartImage(selectedFile, props.currentSku);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : '尺码图上传解析失败，可改用下方手动补录。');
    } finally {
      setUploading(false);
    }
  };

  const buildRow = (
    label: string,
    values: Record<string, string>,
  ): MerchantSizeRow | null => {
    const cleanLabel = label.trim();
    if (!cleanLabel) return null;
    const measurements: MerchantSizeRow['measurements'] = {};
    let hasAny = false;
    for (const part of keyParts) {
      const parsed = parseNum(values[part] ?? '');
      if (parsed !== null) {
        hasAny = true;
        measurements[part] = {
          value: parsed,
          unit,
          method: isCircumferentialPart(part) ? circumferenceMethod : 'garment_linear',
        };
      }
    }
    if (!hasAny) return null;
    return { sizeLabel: cleanLabel, measurements };
  };

  const handleManualSubmit = () => {
    const rows: MerchantSizeRow[] = [];
    const rAdj = buildRow(adjacentLabel, adjacentValues);
    const rMain = buildRow(sizeLabel, primaryValues);
    if (rAdj) rows.push(rAdj);
    if (rMain) rows.push(rMain);

    if (rows.length === 0) {
      setUploadError('请至少填写一个尺码的关键部位数值（例如胸围或衣长）。');
      return;
    }

    setUploadError(null);
    props.onSubmitManualChart({
      chartId: `manual-chart-${props.currentSku.itemId}-${Date.now()}`,
      chartRevision: 1,
      itemId: props.currentSku.itemId,
      skuId: props.currentSku.skuId ?? null,
      productTitle: props.currentSku.productTitle,
      category: props.currentSku.category,
      sourceKind: 'user_uploaded_photo',
      sourceLabel: '用户手动补录尺码表',
      defaultUnit: unit,
      defaultCircumferenceMethod: circumferenceMethod,
      updatedAt: new Date().toISOString(),
      rows,
    });
  };

  return (
    <section className="fst-panel fst-panel--recovery" aria-label="尺码表补图与测法核对面板">
      <header className="fst-header">
        <div>
          <span className="fst-eyebrow">
            {props.reason === 'stale_sku_mismatch'
              ? 'M22 · SKU SWITCH CHART INVALIDATED'
              : props.reason === 'method_unknown'
                ? 'M21 · MEASUREMENT METHOD GUARD'
                : 'M20 · MISSING SIZE CHART RECOVERY'}
          </span>
          <h3>
            {props.reason === 'stale_sku_mismatch'
              ? '款式已切换，旧尺码表已失效'
              : props.reason === 'method_unknown'
                ? '围度测法未标明，禁止自动翻倍'
                : '当前商品缺少尺码表 — 支持补图或录入'}
          </h3>
        </div>
      </header>

      {props.reason === 'stale_sku_mismatch' && (
        <div className="fst-banner fst-banner--danger" role="alert">
          <ShieldAlert size={16} />
          <span>
            当前正在查看「<strong>{props.currentSku.productTitle}</strong>」({props.currentSku.itemId})；此前加载的尺码表属于旧款
            {props.previousChartTitle ? `「${props.previousChartTitle}」` : ''}，已自动作废，不能沿用原尺码结论。
          </span>
        </div>
      )}

      {props.reason === 'missing_chart' && (
        <div className="fst-banner fst-banner--warn" role="status">
          <AlertTriangle size={16} />
          <span>
            「<strong>{props.currentSku.productTitle}</strong>」未返回结构化商家尺码表。为避免误判，系统不会给出确定尺码；请上传商品详情页尺码截图或手动填写原表数值。
          </span>
        </div>
      )}

      {props.reason === 'method_unknown' && (
        <div className="fst-method-clarify" role="alert">
          <p>
            商家表中的围度数值未注明是“整圈围度”还是“平铺半围（单面）”。按安全规则，系统绝不自动将 56 cm 翻倍为 112 cm。核对详情页原图后，请手动确认：
          </p>
          {props.onConfirmUnknownMethod && (
            <div className="fst-actions">
              <button
                type="button"
                className="fst-btn fst-btn--primary"
                onClick={() => props.onConfirmUnknownMethod?.('garment_half_flat')}
              >
                原表标明为：平铺半围（单面 × 2）
              </button>
              <button
                type="button"
                className="fst-btn"
                onClick={() => props.onConfirmUnknownMethod?.('garment_circumference')}
              >
                原表标明为：整圈围度
              </button>
            </div>
          )}
        </div>
      )}

      {/* Fetch & Image Upload Actions */}
      <div className="fst-upload-box">
        <div className="fst-upload-actions">
          {props.onRequestFetchChart && (
            <button
              type="button"
              className="fst-btn"
              onClick={() => props.onRequestFetchChart?.(props.currentSku)}
            >
              <RefreshCw size={14} />
              <span>尝试拉取当前款详情图尺码表</span>
            </button>
          )}

          <label className="fst-file-btn">
            <ImageUp size={15} />
            <span>{selectedFile ? '更换尺码表截图' : '上传商品尺码表截图'}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                handleFilePick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>

          <button
            type="button"
            className="fst-btn"
            onClick={() => setManualOpen(!manualOpen)}
          >
            <FileSpreadsheet size={14} />
            <span>{manualOpen ? '收起手动录入' : '手动补录商家表'}</span>
          </button>
        </div>

        {previewUrl && (
          <div className="fst-upload-preview">
            <img src={previewUrl} alt="已上传的商家尺码表证据图" />
            <div className="fst-actions">
              <button
                type="button"
                className="fst-btn fst-btn--primary"
                disabled={uploading || !props.onUploadChartImage}
                onClick={() => void handleTriggerUpload()}
              >
                {uploading ? '正在识别尺码表…' : '提交尺码截图解析'}
              </button>
            </div>
          </div>
        )}
      </div>

      {uploadError && (
        <div className="fst-banner fst-banner--danger" role="alert">
          <span>{uploadError}</span>
        </div>
      )}

      {/* Structured Manual Entry with Explicit Measurement Method Selection */}
      {manualOpen && (
        <div className="fst-subcard">
          <div className="fst-subcard-head">
            <strong>手动补录当前款尺码表（绑定 {props.currentSku.itemId}）</strong>
            <small>未填写部位将保留为“未知”并单独列出；围度测法如不确定请保持“测法未标明”</small>
          </div>

          <div className="fst-grid-2">
            <label className="fst-field">
              <span>原表单位</span>
              <select
                className="fst-select"
                value={unit}
                onChange={(e) => setUnit(e.target.value as MeasurementUnit)}
              >
                <option value="cm">厘米 (cm)</option>
                <option value="inch">英寸 (inch)</option>
              </select>
            </label>

            <label className="fst-field">
              <span>围度测法标注（胸/腰/臀围）</span>
              <select
                className="fst-select"
                value={circumferenceMethod}
                onChange={(e) =>
                  setCircumferenceMethod(e.target.value as MeasurementMethodKind)
                }
              >
                <option value="garment_circumference">
                  {METHOD_LABELS.garment_circumference}
                </option>
                <option value="garment_half_flat">
                  {METHOD_LABELS.garment_half_flat}
                </option>
                <option value="unknown">
                  {METHOD_LABELS.unknown}（系统将拒绝自动翻倍）
                </option>
              </select>
            </label>
          </div>

          <div className="fst-manual-rows">
            <div className="fst-manual-row-group">
              <label className="fst-field">
                <span>相邻码标签</span>
                <input
                  type="text"
                  className="fst-input fst-input--short"
                  value={adjacentLabel}
                  onChange={(e) => setAdjacentLabel(e.target.value)}
                />
              </label>
              {keyParts.map((part: MeasurementPartKey) => (
                <label key={`adj-${part}`} className="fst-field">
                  <span>{PART_LABELS[part]}</span>
                  <input
                    type="number"
                    step="0.5"
                    className="fst-input fst-input--num"
                    placeholder="未知"
                    value={adjacentValues[part] ?? ''}
                    onChange={(e) =>
                      setAdjacentValues({ ...adjacentValues, [part]: e.target.value })
                    }
                  />
                </label>
              ))}
            </div>

            <div className="fst-manual-row-group">
              <label className="fst-field">
                <span>目标码标签</span>
                <input
                  type="text"
                  className="fst-input fst-input--short"
                  value={sizeLabel}
                  onChange={(e) => setSizeLabel(e.target.value)}
                />
              </label>
              {keyParts.map((part: MeasurementPartKey) => (
                <label key={`main-${part}`} className="fst-field">
                  <span>{PART_LABELS[part]}</span>
                  <input
                    type="number"
                    step="0.5"
                    className="fst-input fst-input--num"
                    placeholder="未知"
                    value={primaryValues[part] ?? ''}
                    onChange={(e) =>
                      setPrimaryValues({ ...primaryValues, [part]: e.target.value })
                    }
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="fst-actions">
            <button
              type="button"
              className="fst-btn fst-btn--primary"
              onClick={handleManualSubmit}
            >
              保存并重新计算合身差值
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
