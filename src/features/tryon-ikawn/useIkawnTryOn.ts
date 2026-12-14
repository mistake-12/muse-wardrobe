/**
 * MUSE-A iKawn Mirror Try-On State Machine & React Hook (A09 / A17)
 *
 * Covers:
 * - M15: Explicit pre-start consent modal; never auto-starts on "看看链接里的图片，不要生成"
 * - M16: Camera-denied graceful fallback to Seedream static photo mode with 0 automatic charges
 * - M17: Strict `isSwapping` lock around `liveSession.set()`, monotonic `swapSeq` stale-frame
 *        rejection, full camera track + session teardown on close/unmount/offline returning to original look version
 * - M18: Old-version saved result viewer with explicit badge and 0 regeneration
 * - S16: In-session voice-command quick-swap stub + Virtual Shopping Shortlist (add/remove/prioritize,
 *        NEVER creates real orders or mutates wardrobe)
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CameraAccessError,
  DEFAULT_IKAWN_CLIENT_MODE,
  IKAWN_LIVE_CALLS_ENABLED,
  createMockMirrorPreviewDataUrl,
  startIkawnMirrorSession,
  type ActiveIkawnMirrorHandle,
  type IkawnBackendApi,
  type IkawnClientMode,
  type IkawnConnectionState,
  type IkawnItemRef,
  type IkawnMirrorSdkModule,
  type MediaStreamLike,
  type MirrorFrameEvent,
  type MockMirrorSession,
} from './ikawnClient.ts';

export type TryOnPhase =
  | 'idle'
  | 'preview_only'
  | 'consent_required'
  | 'connecting'
  | 'live'
  | 'camera_denied'
  | 'static_photo_fallback'
  | 'viewing_saved_result'
  | 'disconnected'
  | 'error';

export type ShortlistPriorityTier = 'high' | 'medium' | 'low';

export interface TryOnSubjectRef {
  personRefId: string;
  label: string;
  sourceKind: 'upload' | 'example_female' | 'example_male';
  safetyVerified: boolean;
}

export interface TryOnSavedResult {
  resultId: string;
  lookVersionId: string;
  lookRevision: number;
  itemId: string;
  skuId: string;
  itemName: string;
  provider: 'ikawn_mirror' | 'seedream_static';
  mode: 'realtime_mirror' | 'static_photo';
  previewUrl: string;
  createdAt: string;
  expiresAt?: string;
  retainedByUser: boolean;
  priceMinor?: number | null;
  colorLabel?: string;
}

export interface VirtualShortlistItem {
  itemId: string;
  skuId: string;
  name: string;
  lookVersionId: string;
  lookRevision: number;
  referenceImage: string;
  sourceKind: 'owned' | 'candidate';
  priceMinor: number | null;
  currency: 'CNY';
  colorLabel?: string;
  priorityRank: number;
  priorityTier: ShortlistPriorityTier;
  addedAt: string;
  note?: string;
}

export type VoiceCommandIntent =
  | { kind: 'swap_garment'; candidate: IkawnItemRef; transcript: string }
  | { kind: 'open_comparison'; transcript: string }
  | { kind: 'add_shortlist'; transcript: string }
  | { kind: 'close_session'; transcript: string }
  | { kind: 'preview_only_no_gen'; transcript: string }
  | { kind: 'unknown'; transcript: string; reason: string };

export interface IkawnTryOnState {
  mode: IkawnClientMode;
  liveCallsEnabled: boolean;
  phase: TryOnPhase;
  connectionState: IkawnConnectionState;
  subject: TryOnSubjectRef;
  activeWorkspaceLookVersionId: string;
  returnedLookVersionId: string | null;
  /** User-requested garment SKU (updates when user selects/requests a swap). */
  requestedSku: IkawnItemRef | null;
  /** Currently confirmed & rendered garment SKU in the live Mirror session. */
  acceptedSku: IkawnItemRef | null;
  /** Decoupled Virtual Shopping Shortlist SKUs (S16; never creates orders). */
  shortlistItems: VirtualShortlistItem[];
  shortlistSkuIds: string[];
  candidates: IkawnItemRef[];
  savedResults: TryOnSavedResult[];
  viewingResultId: string | null;
  /** Explicit consent flags (M15). */
  consentChecked: boolean;
  consentToken: string | null;
  /** Strict mutual exclusion lock around liveSession.set() (M17). */
  isSwapping: boolean;
  /** Monotonically increasing swap sequence number (M17). */
  swapSeq: number;
  acceptedFrameSeq: number;
  currentFrame: MirrorFrameEvent | null;
  lateFramesDropped: number;
  blockedConcurrentSwaps: number;
  /** Telemetry counters for offline verification. */
  generationCount: number;
  realtimeSessionCount: number;
  cameraRequestCount: number;
  staticPhotoChargesCount: number;
  realOrderCount: 0;
  sessionId: string | null;
  remoteStream: MediaStreamLike | null;
  disconnectReason:
    | 'user_closed'
    | 'unmount'
    | 'network_offline'
    | 'camera_denied'
    | 'error'
    | null;
  lastVoiceCommand: VoiceCommandIntent | null;
  statusMessage: string | null;
  errorMessage: string | null;
  comparisonOpen: boolean;
  shortlistOpen: boolean;
}

export interface IkawnTryOnControllerOptions {
  mode?: IkawnClientMode;
  liveCallsEnabled?: boolean;
  explicitLiveUnlock?: boolean;
  subject: TryOnSubjectRef;
  activeWorkspaceLookVersionId: string;
  initialCandidates: IkawnItemRef[];
  initialSavedResults?: TryOnSavedResult[];
  initialShortlist?: VirtualShortlistItem[];
  backendApi?: IkawnBackendApi;
  sdkModule?: IkawnMirrorSdkModule;
  captureCamera?: () => Promise<MediaStreamLike>;
  mockOptions?: {
    swapDelayMs?: number;
    swapGate?: (referenceImage: string, callIndex: number) => Promise<void>;
    now?: () => string;
  };
  onStateChange?: (state: IkawnTryOnState) => void;
}

const NO_GEN_INTENT_PATTERN =
  /(不要生成|别生成|不生成|只看图|看看.*图片|仅看图|先看图|don'?t generate|preview only)/i;

/**
 * M15 guard: detects user utterances that explicitly want image viewing only,
 * forbidding auto-start of camera or any try-on generation.
 */
export function isPreviewOnlyIntent(utterance: string): boolean {
  return NO_GEN_INTENT_PATTERN.test(utterance.trim());
}

/**
 * S16 voice-command quick-swap parser stub (runs fully offline).
 */
export function parseVoiceSwapCommand(
  transcript: string,
  candidates: readonly IkawnItemRef[],
): VoiceCommandIntent {
  const clean = transcript.trim();
  if (!clean) {
    return { kind: 'unknown', transcript, reason: '未识别到语音内容' };
  }
  if (isPreviewOnlyIntent(clean)) {
    return { kind: 'preview_only_no_gen', transcript: clean };
  }
  if (/(关掉|关闭|退出|结束).*(试衣|相机|镜子)|close try/i.test(clean)) {
    return { kind: 'close_session', transcript: clean };
  }
  if (/(对比|并排|比较)/i.test(clean)) {
    return { kind: 'open_comparison', transcript: clean };
  }
  if (/(加入|放进|添加到?).*(虚拟购物车|购物车|心愿|备选|shortlist)/i.test(clean)) {
    return { kind: 'add_shortlist', transcript: clean };
  }

  // Match ordinal ("第二件", "第一件")
  const ordinalMap: Array<[RegExp, number]> = [
    [/(第[一1]件|上一件)/, 0],
    [/(第[二2]件|下一件)/, 1],
    [/(第[三3]件)/, 2],
    [/(第[四4]件)/, 3],
  ];
  for (const [pattern, idx] of ordinalMap) {
    if (pattern.test(clean) && candidates[idx]) {
      return { kind: 'swap_garment', candidate: candidates[idx], transcript: clean };
    }
  }

  // Match by color or item name keyword ("换成藏蓝", "试燕麦色")
  const normalized = clean.toLowerCase();
  const matched = candidates.find((c) => {
    const color = (c.colorLabel ?? '').toLowerCase();
    const name = c.name.toLowerCase();
    const sku = (c.skuId ?? c.itemId).toLowerCase();
    return (
      (color && normalized.includes(color)) ||
      normalized.includes(name) ||
      (sku && normalized.includes(sku)) ||
      (name.includes('藏蓝') && normalized.includes('藏蓝')) ||
      (name.includes('燕麦') && normalized.includes('燕麦')) ||
      (name.includes('灰') && normalized.includes('灰'))
    );
  });

  if (matched) {
    return { kind: 'swap_garment', candidate: matched, transcript: clean };
  }

  return {
    kind: 'unknown',
    transcript: clean,
    reason: '未匹配到候选款式或快捷指令，请说出颜色名称（如“换成藏蓝”）或操作（“并排对比”“关掉试衣间”）。',
  };
}

function resolveSkuKey(item: Pick<IkawnItemRef, 'itemId' | 'skuId'>): string {
  return item.skuId?.trim() || item.itemId;
}

function colorHexForItem(item: IkawnItemRef): string {
  const hint = `${item.colorLabel ?? ''} ${item.name}`;
  if (/藏蓝|navy/i.test(hint)) return '#25395c';
  if (/燕麦|米|oat|beige/i.test(hint)) return '#bfa98d';
  if (/灰|grey|gray/i.test(hint)) return '#6e7275';
  if (/酒红|burgundy|wine/i.test(hint)) return '#7b283c';
  return '#515b39';
}

function reindexShortlist(items: VirtualShortlistItem[]): VirtualShortlistItem[] {
  return items.map((item, idx) => ({ ...item, priorityRank: idx + 1 }));
}

export interface IkawnTryOnController {
  getState(): IkawnTryOnState;
  subscribe(listener: (state: IkawnTryOnState) => void): () => void;
  /** M15: View reference image only without generating or opening camera. */
  inspectImageOnly(item: IkawnItemRef, utterance?: string): void;
  /** Opens pre-start consent modal (never auto-starts live session). */
  requestStartRealtime(item?: IkawnItemRef): void;
  setConsentChecked(checked: boolean): void;
  cancelConsentAndViewImageOnly(): void;
  /** Confirms consent and starts camera + iKawn Mirror session. */
  confirmConsentAndStart(): Promise<{ ok: boolean; reason?: string }>;
  /** M16: Graceful switch to Seedream static photo mode with 0 automatic charges. */
  switchToStaticPhotoFallback(): void;
  /** Explicit user-confirmed static photo generation (never automatic). */
  runExplicitStaticPhotoPreview(item?: IkawnItemRef): { ok: boolean; reason?: string };
  /** M17: Locked in-session garment switch (`liveSession.set({ referenceImage })`). */
  swapGarment(nextItem: IkawnItemRef): Promise<{ ok: boolean; reason?: string; swapSeq?: number }>;
  /** M17: Guards against late/out-of-order frames overwriting current acceptedSku. */
  receiveIncomingFrame(frame: MirrorFrameEvent): { accepted: boolean; reason?: string };
  /** M18: Inspect historical saved try-on result without regenerating. */
  viewSavedResult(resultId: string): { ok: boolean; isOldVersion: boolean };
  retainSavedResult(resultId: string): void;
  captureCurrentFrameAsResult(retainImmediately?: boolean): TryOnSavedResult | null;
  setActiveWorkspaceLookVersion(lookVersionId: string): void;
  /** S16: Voice command stub routed through all safety guards. */
  executeVoiceCommand(transcript: string): Promise<VoiceCommandIntent>;
  /** S16 / A17: Virtual Shopping Shortlist operations (NEVER creates real orders). */
  addToShortlist(item: IkawnItemRef, options?: { priorityTier?: ShortlistPriorityTier; note?: string }): void;
  removeFromShortlist(itemId: string): void;
  moveShortlistItem(itemId: string, direction: 'up' | 'down'): void;
  setShortlistPriorityTier(itemId: string, tier: ShortlistPriorityTier): void;
  setComparisonOpen(open: boolean): void;
  setShortlistOpen(open: boolean): void;
  /** M17 & S16: Releases camera tracks + remote Mirror session and restores look version. */
  closeSession(reason?: 'user_closed' | 'unmount' | 'network_offline'): Promise<void>;
  handleNetworkOffline(): Promise<void>;
  dispose(): Promise<void>;
  /** Test helper to inspect underlying MockMirrorSession when running in mock mode. */
  getActiveMockSession(): MockMirrorSession | null;
}

export function createIkawnTryOnController(
  options: IkawnTryOnControllerOptions,
): IkawnTryOnController {
  const mode: IkawnClientMode = options.mode ?? DEFAULT_IKAWN_CLIENT_MODE;
  const liveCallsEnabled = options.liveCallsEnabled ?? IKAWN_LIVE_CALLS_ENABLED;
  const nowFn = options.mockOptions?.now ?? (() => new Date().toISOString());

  const initialShortlist = reindexShortlist(options.initialShortlist ?? []);

  let state: IkawnTryOnState = {
    mode,
    liveCallsEnabled,
    phase: 'idle',
    connectionState: 'new',
    subject: options.subject,
    activeWorkspaceLookVersionId: options.activeWorkspaceLookVersionId,
    returnedLookVersionId: null,
    requestedSku: options.initialCandidates[0] ?? null,
    acceptedSku: null,
    shortlistItems: initialShortlist,
    shortlistSkuIds: initialShortlist.map((x) => x.skuId),
    candidates: [...options.initialCandidates],
    savedResults: [...(options.initialSavedResults ?? [])],
    viewingResultId: null,
    consentChecked: false,
    consentToken: null,
    isSwapping: false,
    swapSeq: 0,
    acceptedFrameSeq: 0,
    currentFrame: null,
    lateFramesDropped: 0,
    blockedConcurrentSwaps: 0,
    generationCount: 0,
    realtimeSessionCount: 0,
    cameraRequestCount: 0,
    staticPhotoChargesCount: 0,
    realOrderCount: 0,
    sessionId: null,
    remoteStream: null,
    disconnectReason: null,
    lastVoiceCommand: null,
    statusMessage: null,
    errorMessage: null,
    comparisonOpen: false,
    shortlistOpen: false,
  };

  const listeners = new Set<(next: IkawnTryOnState) => void>();
  let activeHandle: ActiveIkawnMirrorHandle | null = null;
  let sessionEpoch = 0;

  const commit = (patch: Partial<IkawnTryOnState>) => {
    state = { ...state, ...patch };
    options.onStateChange?.(state);
    for (const listener of listeners) {
      listener(state);
    }
  };

  const findCandidateByRef = (skuOrItemId: string, referenceImage?: string): IkawnItemRef | null => {
    return (
      state.candidates.find(
        (c) =>
          resolveSkuKey(c) === skuOrItemId ||
          c.itemId === skuOrItemId ||
          (referenceImage && c.referenceImage === referenceImage),
      ) ?? null
    );
  };

  const receiveIncomingFrame = (
    frame: MirrorFrameEvent,
  ): { accepted: boolean; reason?: string } => {
    if (state.phase !== 'live' || !activeHandle || activeHandle.isClosed()) {
      commit({
        lateFramesDropped: state.lateFramesDropped + 1,
        statusMessage: `试衣会话已关闭，已忽略延迟帧 #${frame.swapSeq}。`,
      });
      return { accepted: false, reason: 'SESSION_NOT_LIVE' };
    }

    // M17: Reject any frame older than the latest swap sequence or already accepted sequence.
    if (frame.swapSeq < state.swapSeq || frame.swapSeq < state.acceptedFrameSeq) {
      commit({
        lateFramesDropped: state.lateFramesDropped + 1,
        statusMessage: `已忽略延迟回来的旧款帧 #${frame.swapSeq}（当前最新为 #${state.swapSeq}），未覆盖画面。`,
      });
      return { accepted: false, reason: 'STALE_SWAP_SEQ' };
    }

    const matchedItem =
      (state.requestedSku && resolveSkuKey(state.requestedSku) === frame.skuId
        ? state.requestedSku
        : null) ??
      findCandidateByRef(frame.skuId, frame.referenceImage) ??
      state.acceptedSku;

    commit({
      acceptedFrameSeq: frame.swapSeq,
      acceptedSku: matchedItem,
      currentFrame: frame,
    });
    return { accepted: true };
  };

  const closeSession = async (
    reason: 'user_closed' | 'unmount' | 'network_offline' = 'user_closed',
  ): Promise<void> => {
    sessionEpoch += 1;
    const handleToClose = activeHandle;
    activeHandle = null;

    if (handleToClose) {
      await handleToClose.disconnect();
    }

    const returnLookVersion = state.activeWorkspaceLookVersionId;
    commit({
      phase: 'disconnected',
      connectionState: 'closed',
      isSwapping: false,
      sessionId: null,
      remoteStream: null,
      disconnectReason: reason,
      returnedLookVersionId: returnLookVersion,
      statusMessage:
        reason === 'network_offline'
          ? `检测到网络断开，已自动停止相机并释放 iKawn Mirror 会话，已返回搭配版本 ${returnLookVersion}。`
          : reason === 'unmount'
            ? '离开试衣页，已自动释放相机与远端会话。'
            : `已关闭试衣间并释放相机与会话，返回原搭配版本 ${returnLookVersion}。`,
      errorMessage: null,
    });
  };

  const controller: IkawnTryOnController = {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    inspectImageOnly(item, utterance) {
      // M15: Viewing product image ONLY must NEVER start camera, realtime session, or generation.
      commit({
        phase: 'preview_only',
        requestedSku: item,
        viewingResultId: null,
        errorMessage: null,
        statusMessage: utterance
          ? `已按你的要求仅展示「${item.name}」参考图（未启动相机，生成次数 0）。`
          : `仅查看「${item.name}」原图，未启动实时试衣或生成任务。`,
      });
    },

    requestStartRealtime(item) {
      const target = item ?? state.requestedSku ?? state.candidates[0] ?? null;
      if (!target) {
        commit({
          phase: 'error',
          errorMessage: '请先选择至少一件待试穿的衣物。',
        });
        return;
      }
      // Always gate behind explicit pre-start consent modal first (M15).
      commit({
        phase: 'consent_required',
        requestedSku: target,
        consentChecked: false,
        consentToken: null,
        viewingResultId: null,
        errorMessage: null,
        statusMessage: '开始实时试衣前，请确认试穿对象、目标衣物、隐私说明与额度提示。',
      });
    },

    setConsentChecked(checked) {
      commit({ consentChecked: checked, errorMessage: null });
    },

    cancelConsentAndViewImageOnly() {
      const target = state.requestedSku ?? state.candidates[0] ?? null;
      commit({
        phase: target ? 'preview_only' : 'idle',
        consentChecked: false,
        consentToken: null,
        statusMessage: '已取消实时试衣，仅保留图片预览（未开启相机，生成次数 0）。',
      });
    },

    async confirmConsentAndStart() {
      if (!state.consentChecked) {
        commit({ errorMessage: '请先勾选并确认试衣对象、数据处理与额度说明。' });
        return { ok: false, reason: 'CONSENT_NOT_CHECKED' };
      }
      const target = state.requestedSku ?? state.candidates[0];
      if (!target) {
        commit({ errorMessage: '未选择待试穿衣物。' });
        return { ok: false, reason: 'NO_GARMENT' };
      }

      const consentToken = `consent-${state.subject.personRefId}-${target.lookVersionId}-${Date.now()}`;
      const startEpoch = ++sessionEpoch;
      const initialSeq = state.swapSeq + 1;

      commit({
        phase: 'connecting',
        connectionState: 'connecting',
        consentToken,
        cameraRequestCount: state.cameraRequestCount + 1,
        swapSeq: initialSeq,
        errorMessage: null,
        disconnectReason: null,
        statusMessage:
          mode === 'mock'
            ? '正在本地离线模拟 iKawn Mirror-1 连接（0 真实额度消耗）…'
            : '正在请求相机并连接 iKawn Mirror-1…',
      });

      try {
        const handle = await startIkawnMirrorSession({
          mode,
          liveCallsEnabled,
          explicitLiveUnlock: options.explicitLiveUnlock,
          item: target,
          consentToken,
          backendApi: options.backendApi,
          sdkModule: options.sdkModule,
          captureCamera: options.captureCamera,
          mockOptions: options.mockOptions,
          onRemoteStream: (stream) => {
            if (startEpoch === sessionEpoch) {
              commit({ remoteStream: stream });
            }
          },
          onConnectionStateChange: (connState) => {
            if (startEpoch === sessionEpoch) {
              commit({ connectionState: connState });
            }
          },
          onFrame: (frame) => {
            if (startEpoch === sessionEpoch) {
              receiveIncomingFrame(frame);
            }
          },
        });

        // If user closed/unmounted while connecting, immediately release handle!
        if (startEpoch !== sessionEpoch) {
          await handle.disconnect();
          return { ok: false, reason: 'CLOSED_DURING_CONNECT' };
        }

        activeHandle = handle;
        const initialFrame: MirrorFrameEvent = {
          swapSeq: initialSeq,
          skuId: resolveSkuKey(target),
          itemId: target.itemId,
          itemName: target.name,
          lookVersionId: target.lookVersionId,
          referenceImage: target.referenceImage,
          previewUrl: createMockMirrorPreviewDataUrl({
            itemName: target.name,
            skuId: resolveSkuKey(target),
            lookVersionId: target.lookVersionId,
            swapSeq: initialSeq,
            colorHex: colorHexForItem(target),
          }),
          capturedAt: nowFn(),
          synthetic: mode === 'mock',
        };

        commit({
          phase: 'live',
          connectionState: 'connected',
          sessionId: handle.sessionId,
          remoteStream: handle.remoteStream,
          acceptedSku: target,
          acceptedFrameSeq: initialSeq,
          currentFrame: initialFrame,
          realtimeSessionCount: state.realtimeSessionCount + 1,
          statusMessage:
            mode === 'mock'
              ? `iKawn Mirror-1 离线演示已就绪（当前画面：${target.name}，0 额度消耗）。`
              : `iKawn Mirror-1 实时试衣已连接（当前画面：${target.name}）。`,
        });
        return { ok: true };
      } catch (error) {
        if (error instanceof CameraAccessError) {
          // M16: Camera denied -> graceful switch prompt to Seedream static photo mode, 0 automatic charges.
          commit({
            phase: 'camera_denied',
            connectionState: 'disconnected',
            disconnectReason: 'camera_denied',
            errorMessage: error.message,
            statusMessage:
              '相机未授权，已保留当前搭配上下文并停止会话创建（无自动扣费）。你可改用 Seedream 静态照片试穿。',
          });
          return { ok: false, reason: 'CAMERA_DENIED' };
        }

        const message =
          error instanceof Error ? error.message : '启动 iKawn Mirror 会话失败。';
        commit({
          phase: 'error',
          connectionState: 'failed',
          disconnectReason: 'error',
          errorMessage: message,
        });
        return { ok: false, reason: 'START_FAILED' };
      }
    },

    switchToStaticPhotoFallback() {
      // M16: Entering static photo mode MUST NOT automatically charge or generate!
      commit({
        phase: 'static_photo_fallback',
        errorMessage: null,
        statusMessage:
          '已切换至 Seedream 静态照片试穿入口。尚未发起生成，未产生任何扣费；确认照片与说明后可手动触发。',
      });
    },

    runExplicitStaticPhotoPreview(item) {
      const target = item ?? state.requestedSku ?? state.candidates[0];
      if (!target) {
        return { ok: false, reason: 'NO_GARMENT' };
      }
      if (!state.consentChecked) {
        commit({
          errorMessage: '请先确认照片试穿授权说明，再手动生成静态预览。',
        });
        return { ok: false, reason: 'CONSENT_REQUIRED' };
      }
      const nextGen = state.generationCount + 1;
      const result: TryOnSavedResult = {
        resultId: `seedream-mock-${target.lookVersionId}-${nextGen}`,
        lookVersionId: target.lookVersionId,
        lookRevision: target.lookRevision,
        itemId: target.itemId,
        skuId: resolveSkuKey(target),
        itemName: target.name,
        provider: 'seedream_static',
        mode: 'static_photo',
        previewUrl: createMockMirrorPreviewDataUrl({
          itemName: `${target.name} (静态照片)`,
          skuId: resolveSkuKey(target),
          lookVersionId: target.lookVersionId,
          swapSeq: nextGen,
          colorHex: colorHexForItem(target),
        }),
        createdAt: nowFn(),
        retainedByUser: false,
        priceMinor: target.priceMinor ?? null,
        colorLabel: target.colorLabel,
      };
      commit({
        phase: 'viewing_saved_result',
        requestedSku: target,
        savedResults: [result, ...state.savedResults],
        viewingResultId: result.resultId,
        generationCount: nextGen,
        staticPhotoChargesCount: state.staticPhotoChargesCount + 1,
        errorMessage: null,
        statusMessage: `已完成「${target.name}」Seedream 静态照片预览（AI 外观预览 · 非尺码依据）。`,
      });
      return { ok: true };
    },

    async swapGarment(nextItem) {
      if (state.phase !== 'live' || !activeHandle || activeHandle.isClosed()) {
        // Outside a live session, selecting a garment updates requestedSku only without auto-starting.
        commit({
          requestedSku: nextItem,
          statusMessage: `已选中「${nextItem.name}」为目标试穿款（尚未开启实时试衣）。`,
        });
        return { ok: false, reason: 'SESSION_NOT_LIVE' };
      }

      // M17: Strict mutual-exclusion lock around liveSession.set() prevents concurrent races.
      if (state.isSwapping) {
        commit({
          blockedConcurrentSwaps: state.blockedConcurrentSwaps + 1,
          statusMessage: '上一件衣物正在切换中，请稍候完成本次换装后再点选。',
        });
        return { ok: false, reason: 'SWAP_IN_PROGRESS' };
      }

      const mySeq = state.swapSeq + 1;
      const myEpoch = sessionEpoch;
      const handle = activeHandle;

      commit({
        isSwapping: true,
        swapSeq: mySeq,
        requestedSku: nextItem,
        errorMessage: null,
        statusMessage: `正在实时切换至「${nextItem.name}」（序列 #${mySeq}）…`,
      });

      try {
        await handle.setGarment(nextItem);

        // If session closed or a newer epoch began while awaiting set(), abort state update!
        if (myEpoch !== sessionEpoch || !activeHandle || activeHandle.isClosed()) {
          return { ok: false, reason: 'SESSION_CLOSED_DURING_SWAP', swapSeq: mySeq };
        }

        // Ignore if somehow superseded by a newer sequence.
        if (mySeq < state.swapSeq) {
          commit({ isSwapping: false });
          return { ok: false, reason: 'SUPERSEDED_SWAP_SEQ', swapSeq: mySeq };
        }

        const committedFrame: MirrorFrameEvent = {
          swapSeq: mySeq,
          skuId: resolveSkuKey(nextItem),
          itemId: nextItem.itemId,
          itemName: nextItem.name,
          lookVersionId: nextItem.lookVersionId,
          referenceImage: nextItem.referenceImage,
          previewUrl: createMockMirrorPreviewDataUrl({
            itemName: nextItem.name,
            skuId: resolveSkuKey(nextItem),
            lookVersionId: nextItem.lookVersionId,
            swapSeq: mySeq,
            colorHex: colorHexForItem(nextItem),
          }),
          capturedAt: nowFn(),
          synthetic: mode === 'mock',
        };

        commit({
          isSwapping: false,
          acceptedSku: nextItem,
          acceptedFrameSeq: mySeq,
          currentFrame: committedFrame,
          statusMessage: `已切换至「${nextItem.name}」（画面已确认 #${mySeq}）。`,
        });
        return { ok: true, swapSeq: mySeq };
      } catch (error) {
        if (myEpoch !== sessionEpoch || !activeHandle || activeHandle.isClosed()) {
          return { ok: false, reason: 'SESSION_CLOSED_DURING_SWAP', swapSeq: mySeq };
        }
        commit({
          isSwapping: false,
          errorMessage:
            error instanceof Error ? error.message : '实时切换衣物失败，已保持上一帧。',
        });
        return { ok: false, reason: 'SWAP_FAILED', swapSeq: mySeq };
      }
    },

    receiveIncomingFrame,

    viewSavedResult(resultId) {
      const found = state.savedResults.find((r) => r.resultId === resultId);
      if (!found) {
        commit({ errorMessage: `未找到历史试穿记录 ${resultId}。` });
        return { ok: false, isOldVersion: false };
      }
      const isOldVersion = found.lookVersionId !== state.activeWorkspaceLookVersionId;
      // M18: Viewing previous look version's try-on result NEVER regenerates or consumes quota!
      commit({
        phase: 'viewing_saved_result',
        viewingResultId: found.resultId,
        errorMessage: null,
        statusMessage: isOldVersion
          ? `正在查看旧版本（${found.lookVersionId}）的历史试穿结果，未重新生成；当前搭配为 ${state.activeWorkspaceLookVersionId}。`
          : `正在查看 ${found.lookVersionId} 的已生成试穿结果，未重新生成。`,
      });
      return { ok: true, isOldVersion };
    },

    retainSavedResult(resultId) {
      const updated = state.savedResults.map((r) =>
        r.resultId === resultId ? { ...r, retainedByUser: true } : r,
      );
      commit({
        savedResults: updated,
        statusMessage: '已按你的选择保留此张试穿效果图。',
      });
    },

    captureCurrentFrameAsResult(retainImmediately = true) {
      if (!state.currentFrame || !state.acceptedSku) return null;
      const result: TryOnSavedResult = {
        resultId: `mirror-snap-${state.acceptedSku.lookVersionId}-${state.currentFrame.swapSeq}`,
        lookVersionId: state.acceptedSku.lookVersionId,
        lookRevision: state.acceptedSku.lookRevision,
        itemId: state.acceptedSku.itemId,
        skuId: resolveSkuKey(state.acceptedSku),
        itemName: state.acceptedSku.name,
        provider: 'ikawn_mirror',
        mode: 'realtime_mirror',
        previewUrl: state.currentFrame.previewUrl,
        createdAt: nowFn(),
        retainedByUser: retainImmediately,
        priceMinor: state.acceptedSku.priceMinor ?? null,
        colorLabel: state.acceptedSku.colorLabel,
      };
      const deduped = state.savedResults.filter((r) => r.resultId !== result.resultId);
      commit({
        savedResults: [result, ...deduped],
        statusMessage: retainImmediately
          ? `已保留「${state.acceptedSku.name}」的试穿定格效果。`
          : `已定格「${state.acceptedSku.name}」用于并排对比。`,
      });
      return result;
    },

    setActiveWorkspaceLookVersion(lookVersionId) {
      commit({ activeWorkspaceLookVersionId: lookVersionId });
    },

    async executeVoiceCommand(transcript) {
      const parsed = parseVoiceSwapCommand(transcript, state.candidates);
      commit({ lastVoiceCommand: parsed });

      if (parsed.kind === 'preview_only_no_gen') {
        const target = state.requestedSku ?? state.candidates[0];
        if (target) controller.inspectImageOnly(target, transcript);
        return parsed;
      }

      if (parsed.kind === 'close_session') {
        await closeSession('user_closed');
        return parsed;
      }

      if (parsed.kind === 'open_comparison') {
        if (state.phase === 'live' && state.acceptedSku) {
          controller.captureCurrentFrameAsResult(false);
        }
        commit({
          comparisonOpen: true,
          statusMessage: '已为你打开多款试穿并排对比视图。',
        });
        return parsed;
      }

      if (parsed.kind === 'add_shortlist') {
        const target = state.acceptedSku ?? state.requestedSku ?? state.candidates[0];
        if (target) {
          controller.addToShortlist(target);
          commit({ shortlistOpen: true });
        }
        return parsed;
      }

      if (parsed.kind === 'swap_garment') {
        if (state.phase === 'live') {
          await controller.swapGarment(parsed.candidate);
        } else {
          // Never bypass consent gate via voice command!
          commit({
            requestedSku: parsed.candidate,
            statusMessage: `语音已选中「${parsed.candidate.name}」，请先通过试衣确认再启动实时换装。`,
          });
        }
        return parsed;
      }

      commit({ statusMessage: parsed.reason });
      return parsed;
    },

    addToShortlist(item, opts) {
      const skuId = resolveSkuKey(item);
      const exists = state.shortlistItems.find(
        (x) => x.itemId === item.itemId || x.skuId === skuId,
      );
      if (exists) {
        commit({
          statusMessage: `「${item.name}」已在虚拟购物车中（当前排第 #${exists.priorityRank} 位）。`,
        });
        return;
      }
      const nextItem: VirtualShortlistItem = {
        itemId: item.itemId,
        skuId,
        name: item.name,
        lookVersionId: item.lookVersionId,
        lookRevision: item.lookRevision,
        referenceImage: item.referenceImage,
        sourceKind: item.sourceKind,
        priceMinor: item.priceMinor ?? null,
        currency: item.currency ?? 'CNY',
        colorLabel: item.colorLabel,
        priorityRank: state.shortlistItems.length + 1,
        priorityTier: opts?.priorityTier ?? 'medium',
        addedAt: nowFn(),
        note: opts?.note,
      };
      const nextList = reindexShortlist([...state.shortlistItems, nextItem]);
      commit({
        shortlistItems: nextList,
        shortlistSkuIds: nextList.map((x) => x.skuId),
        statusMessage: `已将「${item.name}」加入虚拟试穿购物车（仅用于对比整理，不会创建真实订单）。`,
      });
    },

    removeFromShortlist(itemId) {
      const nextList = reindexShortlist(
        state.shortlistItems.filter((x) => x.itemId !== itemId && x.skuId !== itemId),
      );
      commit({
        shortlistItems: nextList,
        shortlistSkuIds: nextList.map((x) => x.skuId),
        statusMessage: '已从虚拟试穿购物车移除该商品。',
      });
    },

    moveShortlistItem(itemId, direction) {
      const idx = state.shortlistItems.findIndex(
        (x) => x.itemId === itemId || x.skuId === itemId,
      );
      if (idx < 0) return;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= state.shortlistItems.length) return;
      const copy = [...state.shortlistItems];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      const nextList = reindexShortlist(copy);
      commit({
        shortlistItems: nextList,
        shortlistSkuIds: nextList.map((x) => x.skuId),
        statusMessage: `已将「${moved.name}」优先级调整至第 #${targetIdx + 1} 位。`,
      });
    },

    setShortlistPriorityTier(itemId, tier) {
      const nextList = state.shortlistItems.map((x) =>
        x.itemId === itemId || x.skuId === itemId ? { ...x, priorityTier: tier } : x,
      );
      commit({ shortlistItems: nextList });
    },

    setComparisonOpen(open) {
      commit({ comparisonOpen: open });
    },

    setShortlistOpen(open) {
      commit({ shortlistOpen: open });
    },

    closeSession,

    async handleNetworkOffline() {
      if (state.phase === 'live' || state.phase === 'connecting' || activeHandle) {
        await closeSession('network_offline');
      }
    },

    async dispose() {
      if (activeHandle || state.phase === 'live' || state.phase === 'connecting') {
        await closeSession('unmount');
      }
      listeners.clear();
    },

    getActiveMockSession() {
      return activeHandle?.mockSession ?? null;
    },
  };

  return controller;
}

/**
 * React hook wrapping `createIkawnTryOnController` with automatic unmount
 * and `window` `offline` teardown to release camera tracks and remote sessions.
 */
export function useIkawnTryOn(options: IkawnTryOnControllerOptions) {
  const controllerRef = useRef<IkawnTryOnController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = createIkawnTryOnController(options);
  }
  const controller = controllerRef.current;

  const [state, setState] = useState<IkawnTryOnState>(() => controller.getState());

  useEffect(() => {
    const unsubscribe = controller.subscribe(setState);
    const onOffline = () => {
      void controller.handleNetworkOffline();
    };
    const onPageHide = () => {
      void controller.closeSession('unmount');
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('offline', onOffline);
      window.addEventListener('pagehide', onPageHide);
    }
    return () => {
      unsubscribe();
      if (typeof window !== 'undefined') {
        window.removeEventListener('offline', onOffline);
        window.removeEventListener('pagehide', onPageHide);
      }
      void controller.dispose();
    };
  }, [controller]);

  useEffect(() => {
    controller.setActiveWorkspaceLookVersion(options.activeWorkspaceLookVersionId);
  }, [controller, options.activeWorkspaceLookVersionId]);

  const closeAndReturn = useCallback(
    () => controller.closeSession('user_closed'),
    [controller],
  );

  return {
    state,
    controller,
    inspectImageOnly: controller.inspectImageOnly,
    requestStartRealtime: controller.requestStartRealtime,
    setConsentChecked: controller.setConsentChecked,
    cancelConsentAndViewImageOnly: controller.cancelConsentAndViewImageOnly,
    confirmConsentAndStart: controller.confirmConsentAndStart,
    switchToStaticPhotoFallback: controller.switchToStaticPhotoFallback,
    runExplicitStaticPhotoPreview: controller.runExplicitStaticPhotoPreview,
    swapGarment: controller.swapGarment,
    receiveIncomingFrame: controller.receiveIncomingFrame,
    viewSavedResult: controller.viewSavedResult,
    retainSavedResult: controller.retainSavedResult,
    captureCurrentFrameAsResult: controller.captureCurrentFrameAsResult,
    executeVoiceCommand: controller.executeVoiceCommand,
    addToShortlist: controller.addToShortlist,
    removeFromShortlist: controller.removeFromShortlist,
    moveShortlistItem: controller.moveShortlistItem,
    setShortlistPriorityTier: controller.setShortlistPriorityTier,
    setComparisonOpen: controller.setComparisonOpen,
    setShortlistOpen: controller.setShortlistOpen,
    closeSession: closeAndReturn,
  };
}
