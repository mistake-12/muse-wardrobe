import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Camera,
  CameraOff,
  Check,
  Columns2,
  Eye,
  History,
  Image as ImageIcon,
  Lock,
  Mic,
  Radio,
  Ruler,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import {
  IKAWN_MIRROR_MODEL,
  type IkawnBackendApi,
  type IkawnClientMode,
  type IkawnItemRef,
  type MediaStreamLike,
} from './ikawnClient.ts';
import {
  useIkawnTryOn,
  type TryOnSavedResult,
  type TryOnSubjectRef,
  type VirtualShortlistItem,
} from './useIkawnTryOn.ts';
import TryOnComparisonPanel from './TryOnComparisonPanel.tsx';
import VirtualShortlistDrawer from './VirtualShortlistDrawer.tsx';
import './tryon-ikawn.css';

export interface LiveTryOnMirrorProps {
  mode?: IkawnClientMode;
  subject: TryOnSubjectRef;
  activeWorkspaceLookVersionId: string;
  candidates: IkawnItemRef[];
  savedResults?: TryOnSavedResult[];
  initialShortlist?: VirtualShortlistItem[];
  backendApi?: IkawnBackendApi;
  captureCamera?: () => Promise<MediaStreamLike>;
  onBack?: (returnedLookVersionId: string) => void;
  onOpenFitStudio?: (item: IkawnItemRef) => void;
}

function formatPriceMinor(priceMinor?: number | null, sourceKind?: 'owned' | 'candidate'): string {
  if (sourceKind === 'owned' && (priceMinor === 0 || priceMinor == null)) {
    return '已有衣橱 · ¥0';
  }
  if (priceMinor == null) {
    return '价格待核实';
  }
  const yuan = priceMinor / 100;
  return `¥${priceMinor % 100 === 0 ? yuan.toFixed(0) : yuan.toFixed(2)}`;
}

function skuKey(item: Pick<IkawnItemRef, 'itemId' | 'skuId'>): string {
  return item.skuId?.trim() || item.itemId;
}

export default function LiveTryOnMirror(props: LiveTryOnMirrorProps) {
  const {
    state,
    inspectImageOnly,
    requestStartRealtime,
    setConsentChecked,
    cancelConsentAndViewImageOnly,
    confirmConsentAndStart,
    switchToStaticPhotoFallback,
    runExplicitStaticPhotoPreview,
    swapGarment,
    viewSavedResult,
    retainSavedResult,
    captureCurrentFrameAsResult,
    executeVoiceCommand,
    addToShortlist,
    removeFromShortlist,
    moveShortlistItem,
    setShortlistPriorityTier,
    setComparisonOpen,
    setShortlistOpen,
    closeSession,
  } = useIkawnTryOn({
    mode: props.mode ?? 'mock',
    liveCallsEnabled: false,
    subject: props.subject,
    activeWorkspaceLookVersionId: props.activeWorkspaceLookVersionId,
    initialCandidates: props.candidates,
    initialSavedResults: props.savedResults,
    initialShortlist: props.initialShortlist,
    backendApi: props.backendApi,
    captureCamera: props.captureCamera,
  });

  const [voiceInput, setVoiceInput] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (
      state.mode === 'live' &&
      state.remoteStream &&
      typeof MediaStream !== 'undefined' &&
      state.remoteStream instanceof MediaStream
    ) {
      el.srcObject = state.remoteStream;
    } else {
      el.srcObject = null;
    }
  }, [state.mode, state.remoteStream]);

  const viewingResult =
    state.viewingResultId != null
      ? state.savedResults.find((r) => r.resultId === state.viewingResultId) ?? null
      : null;

  const isViewingOldVersion =
    viewingResult != null &&
    viewingResult.lookVersionId !== state.activeWorkspaceLookVersionId;

  const activeTarget = state.acceptedSku ?? state.requestedSku ?? state.candidates[0] ?? null;

  const handleBack = async () => {
    await closeSession();
    props.onBack?.(state.activeWorkspaceLookVersionId);
  };

  const handleVoiceSubmit = async (transcript: string) => {
    const clean = transcript.trim();
    if (!clean) return;
    await executeVoiceCommand(clean);
    setVoiceInput('');
  };

  const handleTryFromShortlist = (shortlistItem: VirtualShortlistItem) => {
    const match =
      state.candidates.find(
        (c) => c.itemId === shortlistItem.itemId || skuKey(c) === shortlistItem.skuId,
      ) ?? {
        itemId: shortlistItem.itemId,
        skuId: shortlistItem.skuId,
        name: shortlistItem.name,
        sourceKind: shortlistItem.sourceKind,
        referenceImage: shortlistItem.referenceImage,
        lookVersionId: shortlistItem.lookVersionId,
        lookRevision: shortlistItem.lookRevision,
        priceMinor: shortlistItem.priceMinor,
        currency: shortlistItem.currency,
        colorLabel: shortlistItem.colorLabel,
      };
    setShortlistOpen(false);
    if (state.phase === 'live') {
      void swapGarment(match);
    } else {
      requestStartRealtime(match);
    }
  };

  return (
    <section
      className="tik-shell"
      aria-label="iKawn Mirror 实时虚拟试衣工作台"
      data-ikawn-mode={state.mode}
      data-ikawn-live-enabled={String(state.liveCallsEnabled)}
    >
      <header className="tik-header">
        <button
          type="button"
          className="tik-icon-btn"
          aria-label="返回原搭配版本并释放相机"
          onClick={() => void handleBack()}
        >
          <ArrowLeft size={19} />
        </button>

        <div className="tik-header-title">
          <span className="tik-eyebrow">
            IKAWN MIRROR · {IKAWN_MIRROR_MODEL.toUpperCase()} · {state.activeWorkspaceLookVersionId}
          </span>
          <h2>实时虚拟试衣间</h2>
        </div>

        <div className="tik-header-actions">
          <span
            className={`tik-pill ${state.mode === 'mock' ? 'tik-pill--owned' : 'tik-pill--accent'}`}
            title="IKAWN_LIVE_CALLS_ENABLED=false 保护免费额度"
          >
            <ShieldCheck size={12} />
            {state.mode === 'mock' ? '离线演示 · 0 额度' : '实时模式'}
          </span>

          <button
            type="button"
            className="tik-btn tik-btn--compact"
            aria-label={`打开虚拟试穿购物车，当前 ${state.shortlistItems.length} 件`}
            onClick={() => setShortlistOpen(true)}
          >
            <ShoppingBag size={15} />
            <span>心愿车 ({state.shortlistItems.length})</span>
          </button>
        </div>
      </header>

      {/* Mode & View Navigation (never auto-starts camera or generation) */}
      <div className="tik-mode-bar" role="tablist" aria-label="试衣模式切换">
        <button
          type="button"
          role="tab"
          aria-selected={
            state.phase === 'live' ||
            state.phase === 'connecting' ||
            state.phase === 'consent_required' ||
            state.phase === 'idle'
          }
          className="tik-mode-tab"
          onClick={() => {
            if (state.phase === 'live') return;
            requestStartRealtime(state.requestedSku ?? state.candidates[0]);
          }}
        >
          <Radio size={14} />
          <span>iKawn 实时镜面</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={state.phase === 'static_photo_fallback'}
          className="tik-mode-tab"
          onClick={() => switchToStaticPhotoFallback()}
        >
          <ImageIcon size={14} />
          <span>Seedream 静态照片</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={state.comparisonOpen}
          className="tik-mode-tab"
          onClick={() => setComparisonOpen(!state.comparisonOpen)}
        >
          <Columns2 size={14} />
          <span>并排对比 ({state.savedResults.length})</span>
        </button>
      </div>

      {/* Explicit SKU State Separation Ledger (requestedSku vs acceptedSku vs shortlist) */}
      <div className="tik-sku-ledger" aria-label="试衣 SKU 同步状态">
        <div className="tik-sku-cell">
          <span className="tik-sku-label">已请求款式 (requestedSku)</span>
          <strong>{state.requestedSku ? state.requestedSku.name : '未选择'}</strong>
          <small>
            {state.requestedSku
              ? `${skuKey(state.requestedSku)} · ${state.requestedSku.lookVersionId}`
              : '—'}
          </small>
        </div>
        <div className="tik-sku-cell">
          <span className="tik-sku-label">画面已确认 (acceptedSku)</span>
          <strong>{state.acceptedSku ? state.acceptedSku.name : '尚未出图'}</strong>
          <small>
            {state.acceptedSku
              ? `${skuKey(state.acceptedSku)} · 帧 #${state.acceptedFrameSeq}`
              : '帧 #0'}
          </small>
        </div>
        <div className="tik-sku-cell">
          <span className="tik-sku-label">虚拟心愿车 (shortlist)</span>
          <strong>{state.shortlistItems.length} 件待比较</strong>
          <small>独立清单 · 不入库/不下单</small>
        </div>
      </div>

      {/* Mirror Stage */}
      <div
        className="tik-stage"
        aria-live="polite"
        aria-busy={state.isSwapping || state.phase === 'connecting'}
      >
        {/* Top Overlay Badges */}
        <div className="tik-stage-top">
          <span className="tik-stage-badge">
            {state.phase === 'live'
              ? `MIRROR-1 实时中 · 序列 #${state.swapSeq}`
              : state.phase === 'preview_only'
                ? '仅看商品参考图 · 生成次数 0'
                : state.phase === 'viewing_saved_result'
                  ? isViewingOldVersion
                    ? `旧版本结果 (${viewingResult?.lookVersionId}) · 未重新生成`
                    : `历史结果 (${viewingResult?.lookVersionId}) · 未重新生成`
                  : state.phase === 'camera_denied'
                    ? '相机未授权 · 已阻止自动扣费'
                    : state.phase === 'static_photo_fallback'
                      ? 'Seedream 静态照片入口'
                      : '待用户授权后启动'}
          </span>

          {state.lateFramesDropped > 0 && (
            <span className="tik-pill tik-pill--warn">
              已拦截 {state.lateFramesDropped} 帧旧款延迟帧
            </span>
          )}
        </div>

        {/* Stage Content per Phase */}
        {state.phase === 'live' && (
          <div className="tik-stage-live">
            {state.mode === 'live' && state.remoteStream ? (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="tik-video"
              />
            ) : state.currentFrame ? (
              <img
                src={state.currentFrame.previewUrl}
                alt={`iKawn Mirror 离线预览：${state.currentFrame.itemName}`}
                className="tik-preview-img"
              />
            ) : null}

            {state.isSwapping && (
              <div className="tik-swap-lock-overlay" role="status">
                <Lock size={16} />
                <span>
                  正在通过 liveSession.set() 切换至「{state.requestedSku?.name}」，已锁定防连点竞态…
                </span>
              </div>
            )}

            <div className="tik-stage-caption">
              <span>AI 实时外观预览 · 非尺码依据</span>
              <strong>{state.acceptedSku?.name ?? state.requestedSku?.name}</strong>
            </div>
          </div>
        )}

        {(state.phase === 'idle' ||
          state.phase === 'preview_only' ||
          state.phase === 'disconnected') && (
          <div className="tik-stage-idle">
            <div className="tik-stage-idle-icon">
              {state.phase === 'preview_only' ? <Eye size={30} /> : <Camera size={30} />}
            </div>
            <h3>
              {state.phase === 'preview_only'
                ? `正在仅查看「${state.requestedSku?.name ?? '参考衣物'}」原图`
                : state.phase === 'disconnected'
                  ? '实时试衣已安全结束'
                  : '确认对象与说明后再开启实时试衣'}
            </h3>
            <p>
              {state.phase === 'preview_only'
                ? '已遵守「只看图、不生成」指令：未打开相机、未建立 iKawn 会话、生成次数为 0。'
                : state.phase === 'disconnected'
                  ? `摄像头轨道与远端会话均已释放，上下文已回到 ${state.returnedLookVersionId ?? state.activeWorkspaceLookVersionId}。`
                  : `目标人物：${state.subject.label} · 不会自动启动相机，点击下方按钮进入确认弹层。`}
            </p>
            <div className="tik-inline-actions">
              <button
                type="button"
                className="tik-btn tik-btn--primary"
                onClick={() => requestStartRealtime(state.requestedSku ?? state.candidates[0])}
              >
                <Camera size={15} />
                <span>确认并开启 iKawn Mirror</span>
              </button>
              <button
                type="button"
                className="tik-btn"
                onClick={() => {
                  const target = state.requestedSku ?? state.candidates[0];
                  if (target) inspectImageOnly(target, '仅看图不要生成');
                }}
              >
                <Eye size={15} />
                <span>仅看参考图（0 生成）</span>
              </button>
            </div>
          </div>
        )}

        {state.phase === 'connecting' && (
          <div className="tik-stage-idle" role="status">
            <Sparkles size={28} />
            <h3>正在准备 iKawn Mirror-1 会话…</h3>
            <p>仅采集前置视频流（audio: false），离开或断网立即释放资源。</p>
          </div>
        )}

        {state.phase === 'camera_denied' && (
          <div className="tik-stage-degraded" role="alert">
            <CameraOff size={32} />
            <h3>相机权限未开启，未产生任何扣费</h3>
            <p>
              系统在创建实时会话前已检测到相机受限，已中止 iKawn Mirror 请求（实时会话 0 次、自动扣费 0 次）。你可以无缝改用 Seedream 静态照片试穿。
            </p>
            <div className="tik-inline-actions">
              <button
                type="button"
                className="tik-btn tik-btn--accent"
                onClick={() => switchToStaticPhotoFallback()}
              >
                <ImageIcon size={15} />
                <span>改用 Seedream 静态照片试穿</span>
              </button>
              <button
                type="button"
                className="tik-btn"
                onClick={() => requestStartRealtime(state.requestedSku ?? state.candidates[0])}
              >
                <span>重新检查相机</span>
              </button>
            </div>
          </div>
        )}

        {state.phase === 'static_photo_fallback' && (
          <div className="tik-stage-degraded">
            <ImageIcon size={30} />
            <h3>Seedream 静态照片试穿模式</h3>
            <p>
              无需实时相机。当前尚未触发生成，未产生任何扣费（已生成 {state.generationCount} 次）。确认人物照片授权后点击下方按钮手动生成静态预览。
            </p>
            <label className="tik-checkbox">
              <input
                type="checkbox"
                checked={state.consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
              />
              <span>
                我确认使用「{state.subject.label}」与「{state.requestedSku?.name ?? '当前衣物'}」进行单次静态照片预览（AI 外观预览 · 非尺码依据）。
              </span>
            </label>
            <div className="tik-inline-actions">
              <button
                type="button"
                className="tik-btn tik-btn--primary"
                disabled={!state.consentChecked}
                onClick={() => runExplicitStaticPhotoPreview(state.requestedSku ?? undefined)}
              >
                <Sparkles size={15} />
                <span>手动生成静态预览</span>
              </button>
            </div>
          </div>
        )}

        {state.phase === 'viewing_saved_result' && viewingResult && (
          <div className="tik-stage-live">
            <img
              src={viewingResult.previewUrl}
              alt={`${viewingResult.itemName} 历史试穿图`}
              className="tik-preview-img"
            />
            {isViewingOldVersion && (
              <div className="tik-old-version-banner" role="status">
                <History size={15} />
                <span>
                  旧版本结果：此图属于 <strong>{viewingResult.lookVersionId}</strong>（当前搭配已更新至{' '}
                  <strong>{state.activeWorkspaceLookVersionId}</strong>），直接回看未重新生成。
                </span>
              </div>
            )}
            <div className="tik-stage-caption">
              <span>
                {viewingResult.provider === 'ikawn_mirror' ? 'iKawn Mirror 留存帧' : 'Seedream 静态图'} ·
                AI 外观预览 · 非尺码依据
              </span>
              <strong>
                {viewingResult.itemName} ({viewingResult.lookVersionId})
              </strong>
            </div>
          </div>
        )}

        {state.phase === 'error' && (
          <div className="tik-stage-degraded" role="alert">
            <ShieldAlert size={30} />
            <h3>试衣连接中断</h3>
            <p>{state.errorMessage ?? '试衣会话遇到异常，相机资源已释放。'}</p>
            <div className="tik-inline-actions">
              <button
                type="button"
                className="tik-btn tik-btn--primary"
                onClick={() => requestStartRealtime(state.requestedSku ?? state.candidates[0])}
              >
                <span>重新发起确认</span>
              </button>
              <button
                type="button"
                className="tik-btn"
                onClick={() => switchToStaticPhotoFallback()}
              >
                <span>切换静态照片模式</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Status & Error Banners */}
      {state.statusMessage && (
        <div className="tik-banner tik-banner--info" role="status">
          <span>{state.statusMessage}</span>
        </div>
      )}
      {state.errorMessage && state.phase !== 'camera_denied' && state.phase !== 'error' && (
        <div className="tik-banner tik-banner--danger" role="alert">
          <ShieldAlert size={15} />
          <span>{state.errorMessage}</span>
        </div>
      )}

      {/* In-Session Candidate Garment Switcher */}
      <div className="tik-section">
        <div className="tik-section-head">
          <div>
            <h3>同次会话切换候选衣物</h3>
            <small>
              {state.phase === 'live'
                ? '点击立即调用 liveSession.set({ referenceImage })；换装中自动锁定防并发竞态'
                : '点选目标衣物预览参数；不会自动开启相机或计费'}
            </small>
          </div>
          {state.isSwapping && (
            <span className="tik-pill tik-pill--accent">
              <Lock size={11} /> 换装锁定中…
            </span>
          )}
        </div>

        <div className="tik-garment-strip" role="list" aria-label="可切换候选衣物列表">
          {state.candidates.map((item) => {
            const key = skuKey(item);
            const isRequested = state.requestedSku ? skuKey(state.requestedSku) === key : false;
            const isAccepted = state.acceptedSku ? skuKey(state.acceptedSku) === key : false;
            const inShortlist = state.shortlistSkuIds.includes(key);
            return (
              <div
                key={key}
                role="listitem"
                className={`tik-garment-card ${isAccepted ? 'tik-garment-card--accepted' : ''} ${
                  isRequested && !isAccepted ? 'tik-garment-card--requested' : ''
                }`}
              >
                <div className="tik-garment-meta">
                  <span className="tik-version-chip">{item.lookVersionId}</span>
                  <span className="tik-price-chip">
                    {formatPriceMinor(item.priceMinor, item.sourceKind)}
                  </span>
                </div>
                <strong className="tik-garment-name">{item.name}</strong>
                <div className="tik-garment-badges">
                  {isAccepted && (
                    <span className="tik-pill tik-pill--owned">
                      <Check size={11} /> 当前画面
                    </span>
                  )}
                  {isRequested && !isAccepted && (
                    <span className="tik-pill tik-pill--accent">已请求</span>
                  )}
                  {inShortlist && (
                    <span className="tik-pill tik-pill--neutral">已入心愿车</span>
                  )}
                </div>
                <div className="tik-garment-btns">
                  <button
                    type="button"
                    className="tik-btn tik-btn--primary tik-btn--sm"
                    disabled={state.isSwapping}
                    aria-busy={state.isSwapping && isRequested}
                    onClick={() => void swapGarment(item)}
                  >
                    {state.phase === 'live' ? '实时换这件' : '选为目标'}
                  </button>
                  <button
                    type="button"
                    className="tik-btn tik-btn--sm"
                    onClick={() =>
                      inShortlist ? removeFromShortlist(item.itemId) : addToShortlist(item)
                    }
                  >
                    <ShoppingBag size={13} />
                    <span>{inShortlist ? '移出' : '加入心愿车'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* S16 Voice Quick-Swap Stub */}
      <div className="tik-section tik-voice-box">
        <div className="tik-section-head">
          <div>
            <h3>
              <Mic size={14} /> 语音快捷换款指令（离线联调桩）
            </h3>
            <small>支持口令切款、并排对比、加入虚拟购物车与关掉试衣间；受同一换装锁与授权保护</small>
          </div>
        </div>
        <form
          className="tik-voice-form"
          onSubmit={(e) => {
            e.preventDefault();
            void handleVoiceSubmit(voiceInput);
          }}
        >
          <input
            type="text"
            className="tik-input"
            value={voiceInput}
            onChange={(e) => setVoiceInput(e.target.value)}
            placeholder="输入模拟语音口令，例如：换成藏蓝 / 并排对比 / 关掉试衣间"
            aria-label="模拟语音试衣指令"
          />
          <button
            type="submit"
            className="tik-btn tik-btn--primary tik-btn--sm"
            disabled={!voiceInput.trim() || state.isSwapping}
          >
            执行口令
          </button>
        </form>
        <div className="tik-voice-chips">
          {['换成藏蓝', '加入虚拟购物车', '并排对比', '关掉试衣间'].map((cmd) => (
            <button
              key={cmd}
              type="button"
              className="tik-chip-btn"
              disabled={state.isSwapping && cmd.includes('换')}
              onClick={() => void handleVoiceSubmit(cmd)}
            >
              “{cmd}”
            </button>
          ))}
        </div>
      </div>

      {/* M18 Historical Saved Results Strip (Zero Regeneration) */}
      {state.savedResults.length > 0 && (
        <div className="tik-section">
          <div className="tik-section-head">
            <div>
              <h3>历史试穿记录（点击直接回看，不重新生成）</h3>
              <small>旧版本明确标注版本号，仅保存你手动点击保留的效果图</small>
            </div>
          </div>
          <div className="tik-history-strip">
            {state.savedResults.map((res) => {
              const old = res.lookVersionId !== state.activeWorkspaceLookVersionId;
              const selected = state.viewingResultId === res.resultId;
              return (
                <button
                  key={res.resultId}
                  type="button"
                  className={`tik-history-chip ${selected ? 'tik-history-chip--active' : ''}`}
                  onClick={() => viewSavedResult(res.resultId)}
                >
                  <span>
                    {res.itemName} · {res.lookVersionId}
                  </span>
                  {old && <em className="tik-old-tag">旧版</em>}
                  {res.retainedByUser && <em className="tik-retained-tag">已保留</em>}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Primary Session Control Bar */}
      <footer className="tik-footer-bar">
        {state.phase === 'live' && (
          <>
            <button
              type="button"
              className="tik-btn"
              onClick={() => captureCurrentFrameAsResult(true)}
            >
              <Bookmark size={15} />
              <span>保留当前效果</span>
            </button>
            <button
              type="button"
              className="tik-btn tik-btn--danger"
              onClick={() => void closeSession()}
            >
              <X size={15} />
              <span>结束试衣并释放相机</span>
            </button>
          </>
        )}

        {state.phase === 'viewing_saved_result' && viewingResult && (
          <button
            type="button"
            className="tik-btn"
            disabled={viewingResult.retainedByUser}
            onClick={() => retainSavedResult(viewingResult.resultId)}
          >
            <Bookmark size={15} />
            <span>{viewingResult.retainedByUser ? '已保留此效果图' : '保留此效果图'}</span>
          </button>
        )}

        {activeTarget && props.onOpenFitStudio && (
          <button
            type="button"
            className="tik-btn"
            onClick={() => props.onOpenFitStudio?.(activeTarget)}
          >
            <Ruler size={15} />
            <span>去核对「{activeTarget.name}」尺码</span>
          </button>
        )}
      </footer>

      {/* Side-by-Side Comparison Panel */}
      {state.comparisonOpen && (
        <TryOnComparisonPanel
          results={state.savedResults}
          activeWorkspaceLookVersionId={state.activeWorkspaceLookVersionId}
          shortlistSkuIds={state.shortlistSkuIds}
          onSelectResult={(resultId) => viewSavedResult(resultId)}
          onRetainResult={(resultId) => retainSavedResult(resultId)}
          onAddToShortlist={(res) => {
            const cand = state.candidates.find(
              (c) => c.itemId === res.itemId || skuKey(c) === res.skuId,
            );
            if (cand) addToShortlist(cand);
          }}
          onClose={() => setComparisonOpen(false)}
        />
      )}

      {/* M15 Explicit Pre-Start Consent Modal */}
      {state.phase === 'consent_required' && (
        <div
          className="tik-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tik-consent-title"
        >
          <div className="tik-modal">
            <header className="tik-modal-head">
              <h3 id="tik-consent-title">开启 iKawn Mirror 实时试衣前确认</h3>
              <button
                type="button"
                className="tik-icon-btn"
                aria-label="关闭确认弹窗"
                onClick={() => cancelConsentAndViewImageOnly()}
              >
                <X size={18} />
              </button>
            </header>

            <dl className="tik-consent-facts">
              <div>
                <dt>试穿人物</dt>
                <dd>{state.subject.label}</dd>
              </div>
              <div>
                <dt>当前目标衣物</dt>
                <dd>
                  {state.requestedSku?.name} ({state.requestedSku?.lookVersionId})
                </dd>
              </div>
              <div>
                <dt>隐私与数据处理</dt>
                <dd>
                  仅请求前置视频流（不采集麦克风音频）；原始视频流不落盘，仅保存你手动点击保留的效果图。关闭或断网立即释放相机与远端会话。
                </dd>
              </div>
              <div>
                <dt>额度与模式提示</dt>
                <dd>
                  {state.mode === 'mock'
                    ? '当前为离线演示模式（IKAWN_LIVE_CALLS_ENABLED=false），0 真实 iKawn API 调用，不消耗免费额度。'
                    : '实时会话将计入本次 iKawn Mirror 试穿额度；外观效果仅供风格参考，不替代尺码表测量。'}
                </dd>
              </div>
            </dl>

            <label className="tik-checkbox">
              <input
                type="checkbox"
                checked={state.consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
              />
              <span>
                我已核对试穿人物、目标衣物、隐私处理及额度提示，授权本次 iKawn Mirror 试衣预览。
              </span>
            </label>

            <div className="tik-modal-actions">
              <button
                type="button"
                className="tik-btn"
                onClick={() => cancelConsentAndViewImageOnly()}
              >
                仅看商品图（不生成）
              </button>
              <button
                type="button"
                className="tik-btn tik-btn--primary"
                disabled={!state.consentChecked}
                onClick={() => void confirmConsentAndStart()}
              >
                <Camera size={15} />
                <span>确认并开启试衣</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* A17 / S16 Virtual Shopping Shortlist Drawer */}
      <VirtualShortlistDrawer
        open={state.shortlistOpen}
        items={state.shortlistItems}
        activeSkuId={state.acceptedSku ? skuKey(state.acceptedSku) : null}
        onClose={() => setShortlistOpen(false)}
        onRemove={removeFromShortlist}
        onMove={moveShortlistItem}
        onChangePriorityTier={setShortlistPriorityTier}
        onTryItem={handleTryFromShortlist}
      />
    </section>
  );
}
