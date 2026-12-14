import { useState } from 'react';
import { Bookmark, Columns2, History, ShoppingBag, X } from 'lucide-react';
import type { TryOnSavedResult } from './useIkawnTryOn.ts';

export interface TryOnComparisonPanelProps {
  results: TryOnSavedResult[];
  activeWorkspaceLookVersionId: string;
  shortlistSkuIds: string[];
  onSelectResult: (resultId: string) => void;
  onRetainResult: (resultId: string) => void;
  onAddToShortlist?: (result: TryOnSavedResult) => void;
  onClose: () => void;
}

function formatMinor(priceMinor?: number | null): string {
  if (priceMinor == null) return '价格待核实';
  if (priceMinor === 0) return '已有 · ¥0';
  const yuan = priceMinor / 100;
  return `¥${priceMinor % 100 === 0 ? yuan.toFixed(0) : yuan.toFixed(2)}`;
}

export default function TryOnComparisonPanel(props: TryOnComparisonPanelProps) {
  const [leftId, setLeftId] = useState<string>(() => props.results[0]?.resultId ?? '');
  const [rightId, setRightId] = useState<string>(
    () => props.results[1]?.resultId ?? props.results[0]?.resultId ?? '',
  );

  const left =
    props.results.find((r) => r.resultId === leftId) ?? props.results[0] ?? null;
  const right =
    props.results.find((r) => r.resultId === rightId) ??
    props.results[1] ??
    props.results[0] ??
    null;

  const canComputePriceDiff =
    left != null &&
    right != null &&
    left.resultId !== right.resultId &&
    typeof left.priceMinor === 'number' &&
    typeof right.priceMinor === 'number';

  const priceDeltaMinor = canComputePriceDiff
    ? (left.priceMinor as number) - (right.priceMinor as number)
    : null;

  return (
    <section
      className="tik-compare-panel"
      aria-label="试穿效果并排对比"
    >
      <header className="tik-section-head">
        <div>
          <h3>
            <Columns2 size={15} /> 多款试穿并排对比（直接回看已有结果，0 额外生成）
          </h3>
          <small>支持跨版本对照；旧版本清晰标出版本号，不会自动覆盖当前搭配</small>
        </div>
        <button
          type="button"
          className="tik-icon-btn"
          aria-label="关闭并排对比面板"
          onClick={props.onClose}
        >
          <X size={17} />
        </button>
      </header>

      {props.results.length === 0 ? (
        <div className="tik-empty-box">
          <p>暂无已生成的试穿画面。开启 iKawn Mirror 定格当前画面，或完成静态照片预览后即可在此并排比较。</p>
        </div>
      ) : (
        <>
          {props.results.length >= 2 && (
            <div className="tik-compare-selectors">
              <label>
                <span>左侧版本</span>
                <select
                  className="tik-select"
                  value={left?.resultId ?? ''}
                  onChange={(e) => setLeftId(e.target.value)}
                >
                  {props.results.map((r) => (
                    <option key={r.resultId} value={r.resultId}>
                      {r.itemName} ({r.lookVersionId})
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span>右侧版本</span>
                <select
                  className="tik-select"
                  value={right?.resultId ?? ''}
                  onChange={(e) => setRightId(e.target.value)}
                >
                  {props.results.map((r) => (
                    <option key={r.resultId} value={r.resultId}>
                      {r.itemName} ({r.lookVersionId})
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {priceDeltaMinor !== null && (
            <div className="tik-banner tik-banner--owned">
              <span>
                价格差值：左侧比右侧{' '}
                <strong>
                  {priceDeltaMinor === 0
                    ? '同价'
                    : priceDeltaMinor < 0
                      ? `便宜 ¥${Math.abs(priceDeltaMinor) / 100}`
                      : `贵 ¥${priceDeltaMinor / 100}`}
                </strong>
                （仅比较双方均有明确参考价的候选，不改动原锁定衣物）。
              </span>
            </div>
          )}

          <div className="tik-compare-grid">
            {[left, right]
              .filter((item, idx, arr): item is TryOnSavedResult => {
                if (!item) return false;
                if (idx === 1 && arr[0]?.resultId === item.resultId && props.results.length === 1) {
                  return false;
                }
                return true;
              })
              .map((res, idx) => {
                const isOld = res.lookVersionId !== props.activeWorkspaceLookVersionId;
                const inShortlist = props.shortlistSkuIds.includes(res.skuId);
                return (
                  <article
                    key={`${res.resultId}-${idx}`}
                    className={`tik-compare-card ${isOld ? 'tik-compare-card--old' : ''}`}
                  >
                    <div className="tik-compare-card-top">
                      <span className="tik-version-chip">{res.lookVersionId}</span>
                      {isOld ? (
                        <span className="tik-pill tik-pill--warn">
                          <History size={11} /> 旧版本 · 未重新生成
                        </span>
                      ) : (
                        <span className="tik-pill tik-pill--owned">当前版本</span>
                      )}
                    </div>

                    <div className="tik-compare-frame">
                      <img
                        src={res.previewUrl}
                        alt={`${res.itemName} ${res.lookVersionId} 对比图`}
                      />
                    </div>

                    <div className="tik-compare-info">
                      <strong>{res.itemName}</strong>
                      <div className="tik-compare-sub">
                        <span>{formatMinor(res.priceMinor)}</span>
                        <span>
                          {res.provider === 'ikawn_mirror' ? 'iKawn Mirror' : 'Seedream 静态'}
                        </span>
                      </div>
                      <small className="tik-ai-note">AI 外观预览 · 非尺码依据</small>
                    </div>

                    <div className="tik-garment-btns">
                      <button
                        type="button"
                        className="tik-btn tik-btn--sm"
                        onClick={() => props.onSelectResult(res.resultId)}
                      >
                        大图回看
                      </button>
                      <button
                        type="button"
                        className="tik-btn tik-btn--sm"
                        disabled={res.retainedByUser}
                        onClick={() => props.onRetainResult(res.resultId)}
                      >
                        <Bookmark size={12} />
                        <span>{res.retainedByUser ? '已保留' : '保留'}</span>
                      </button>
                      {props.onAddToShortlist && (
                        <button
                          type="button"
                          className="tik-btn tik-btn--sm"
                          disabled={inShortlist}
                          onClick={() => props.onAddToShortlist?.(res)}
                        >
                          <ShoppingBag size={12} />
                          <span>{inShortlist ? '已在车内' : '加心愿车'}</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
          </div>
        </>
      )}
    </section>
  );
}
