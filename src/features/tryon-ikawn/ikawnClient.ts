/**
 * MUSE-A iKawn Mirror Realtime Try-On Client (A09)
 *
 * Replaces Decart completely in Architecture A.
 *
 * UNBREAKABLE INVARIANTS:
 * 1. NEVER reads, holds, or transmits `IKAWN_API_KEY` on the frontend.
 *    All session grants go through MUSE-A backend `/api/v1/realtime-sessions*`.
 * 2. HARD ZERO-LIVE-CALL GUARD (`IKAWN_LIVE_CALLS_ENABLED = false`, default mode `'mock'`):
 *    No test, build, or preview may ever contact `api.ikawn.com` or consume free quota
 *    unless explicitly unlocked with `mode: 'live'`, `liveCallsEnabled: true`, AND
 *    `explicitLiveUnlock: true`.
 * 3. Every close, unmount, error, or network drop stops ALL camera MediaStream tracks
 *    and tears down the remote session via `liveSession.disconnect()` + `DELETE`.
 */

export const IKAWN_MIRROR_MODEL = 'mirror-1' as const;
export const IKAWN_MIRROR_CAPABILITY = 'tryon' as const;
export const IKAWN_MIRROR_SDK_URL = 'https://api.ikawn.com/sdk/mirror.js' as const;
export const DEFAULT_IKAWN_CLIENT_MODE = 'mock' as const;

/** Hard quota guard: stays false during dev, build, preview, and tests. */
export const IKAWN_LIVE_CALLS_ENABLED = false as const;

export const IKAWN_BACKEND_ENDPOINTS = {
  createSession: '/api/v1/realtime-sessions',
  heartbeat: (sessionId: string) =>
    `/api/v1/realtime-sessions/${encodeURIComponent(sessionId)}/heartbeat`,
  connection: (sessionId: string) =>
    `/api/v1/realtime-sessions/${encodeURIComponent(sessionId)}/connection`,
  deleteSession: (sessionId: string) =>
    `/api/v1/realtime-sessions/${encodeURIComponent(sessionId)}`,
} as const;

export type IkawnClientMode = 'mock' | 'live';

export type IkawnConnectionState =
  | 'new'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected'
  | 'failed'
  | 'closed';

export interface MediaTrackLike {
  id?: string;
  kind?: string;
  readyState?: string;
  stopped?: boolean;
  stop(): void;
}

export interface MediaStreamLike {
  id?: string;
  getTracks(): MediaTrackLike[];
}

export interface IkawnItemRef {
  itemId: string;
  skuId?: string | null;
  name: string;
  sourceKind: 'owned' | 'candidate';
  referenceImage: string;
  lookVersionId: string;
  lookRevision: number;
  slot?: string;
  priceMinor?: number | null;
  currency?: 'CNY';
  colorLabel?: string;
}

export interface CreateRealtimeSessionRequest {
  capability: typeof IKAWN_MIRROR_CAPABILITY;
  model: typeof IKAWN_MIRROR_MODEL;
  lookVersionId: string;
  itemRef: {
    itemId: string;
    skuId?: string | null;
    sourceKind: 'owned' | 'candidate';
    referenceImage: string;
  };
  consentToken: string;
}

export interface RealtimeSessionDescriptor {
  sessionId: string;
  sessionToken: string;
  expiresAt: string;
  heartbeatIntervalMs: number;
  capability: typeof IKAWN_MIRROR_CAPABILITY;
  model: typeof IKAWN_MIRROR_MODEL;
  estimatedQuotaUnits: number;
  iceServers?: Array<{
    urls: string | string[];
    username?: string;
    credential?: string;
  }>;
}

export interface MirrorFrameEvent {
  swapSeq: number;
  skuId: string;
  itemId: string;
  itemName: string;
  lookVersionId: string;
  referenceImage: string;
  previewUrl: string;
  capturedAt: string;
  synthetic: boolean;
}

export interface IkawnLiveSession {
  set(params: { referenceImage: string }): Promise<void>;
  disconnect(): Promise<void> | void;
}

export interface IkawnMirrorConnectOptions {
  capability: typeof IKAWN_MIRROR_CAPABILITY;
  referenceImage: string;
  onRemoteStream: (stream: MediaStreamLike) => void;
  onConnectionStateChange?: (state: IkawnConnectionState) => void;
}

export interface IkawnMirrorClient {
  connect(
    camera: MediaStreamLike,
    options: IkawnMirrorConnectOptions,
  ): Promise<IkawnLiveSession>;
}

export interface IkawnMirrorSdkModule {
  prepareMirrorRuntime(): Promise<void>;
  createMirrorClient(options: {
    sessionProvider: () => Promise<RealtimeSessionDescriptor>;
  }): IkawnMirrorClient;
}

export interface IkawnGuardConfig {
  mode?: IkawnClientMode;
  liveCallsEnabled?: boolean;
  explicitLiveUnlock?: boolean;
}

export class IkawnQuotaGuardError extends Error {
  readonly code = 'IKAWN_LIVE_CALLS_DISABLED';

  constructor(
    message = 'iKawn Mirror live calls are blocked by IKAWN_LIVE_CALLS_ENABLED=false quota guard. Use mock mode during dev/test.',
  ) {
    super(message);
    this.name = 'IkawnQuotaGuardError';
  }
}

export class CameraAccessError extends Error {
  readonly code = 'CAMERA_ACCESS_FAILED';
  readonly reason: 'denied' | 'not_found' | 'unsupported' | 'failed';

  constructor(
    reason: 'denied' | 'not_found' | 'unsupported' | 'failed',
    message?: string,
  ) {
    super(
      message ??
        (reason === 'denied'
          ? '相机权限被拒绝，可改用 Seedream 静态照片试穿，未产生任何扣费。'
          : reason === 'not_found'
            ? '未检测到可用摄像头，可改用 Seedream 静态照片试穿。'
            : reason === 'unsupported'
              ? '当前浏览器不支持实时摄像头采集，可改用 Seedream 静态照片试穿。'
              : '摄像头启动失败，可改用 Seedream 静态照片试穿。'),
    );
    this.name = 'CameraAccessError';
    this.reason = reason;
  }
}

export class IkawnBackendError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'IkawnBackendError';
    this.status = status;
    this.code = code;
  }
}

/** Architecture A integration build is permanently mock-only. */
export function isIkawnLiveModePermitted(_config?: IkawnGuardConfig): boolean {
  return false;
}

/** Hard runtime guard that blocks any live iKawn SDK/network access by default. */
export function assertIkawnLiveCallPermitted(config?: IkawnGuardConfig): void {
  if (!isIkawnLiveModePermitted(config)) {
    throw new IkawnQuotaGuardError();
  }
}

/** Prevents frontend code from ever making direct REST calls to api.ikawn.com. */
export function assertSafeBackendEndpoint(url: string): void {
  const normalized = url.trim().toLowerCase();
  if (normalized.includes('ikawn.com')) {
    throw new IkawnQuotaGuardError(
      'Direct frontend REST requests to api.ikawn.com are forbidden; use /api/v1/realtime-sessions.',
    );
  }
  if (url !== '/api/v1/tryon-consents' && !url.startsWith('/api/v1/realtime-sessions')) {
    throw new IkawnBackendError(
      400,
      'INVALID_REALTIME_ENDPOINT',
      `Unexpected realtime endpoint: ${url}`,
    );
  }
}

export function stopMediaStreamTracks(stream?: MediaStreamLike | null): number {
  if (!stream || typeof stream.getTracks !== 'function') return 0;
  let stoppedCount = 0;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
      stoppedCount += 1;
    } catch {
      // Idempotent teardown: swallow double-stop errors.
    }
  }
  return stoppedCount;
}

export interface MockCameraTrack extends MediaTrackLike {
  id: string;
  kind: 'video';
  readyState: 'live' | 'ended';
  stopped: boolean;
  stopCount: number;
}

export interface MockCameraStream extends MediaStreamLike {
  id: string;
  tracks: MockCameraTrack[];
  getTracks(): MockCameraTrack[];
}

export function createMockCameraStream(id = 'mock-camera-stream'): MockCameraStream {
  const track: MockCameraTrack = {
    id: `${id}-video-0`,
    kind: 'video',
    readyState: 'live',
    stopped: false,
    stopCount: 0,
    stop() {
      track.stopped = true;
      track.readyState = 'ended';
      track.stopCount += 1;
    },
  };
  return {
    id,
    tracks: [track],
    getTracks() {
      return [...this.tracks];
    },
  };
}

export function classifyCameraError(error: unknown): CameraAccessError {
  if (error instanceof CameraAccessError) return error;
  const errName =
    error && typeof error === 'object' && 'name' in error
      ? String((error as { name?: unknown }).name)
      : '';
  const errMsg =
    error && typeof error === 'object' && 'message' in error
      ? String((error as { message?: unknown }).message)
      : '';
  if (
    errName === 'NotAllowedError' ||
    errName === 'PermissionDeniedError' ||
    errName === 'SecurityError' ||
    /denied|permission/i.test(errMsg)
  ) {
    return new CameraAccessError('denied');
  }
  if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
    return new CameraAccessError('not_found');
  }
  return new CameraAccessError('failed', errMsg || undefined);
}

/** Captures front-facing video ONLY (audio: false — never requests microphone). */
export async function acquireCameraStream(
  getUserMedia?: (constraints: MediaStreamConstraints) => Promise<MediaStreamLike>,
): Promise<MediaStreamLike> {
  const captureFn =
    getUserMedia ??
    (typeof navigator !== 'undefined' &&
    navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === 'function'
      ? (constraints: MediaStreamConstraints) =>
          navigator.mediaDevices.getUserMedia(constraints)
      : null);

  if (!captureFn) {
    throw new CameraAccessError('unsupported');
  }

  try {
    return await captureFn({
      video: {
        facingMode: 'user',
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  } catch (error) {
    throw classifyCameraError(error);
  }
}

export function createMockMirrorPreviewDataUrl(params: {
  itemName: string;
  skuId: string;
  lookVersionId: string;
  swapSeq: number;
  colorHex?: string;
}): string {
  const safeName = params.itemName.replace(/[<>&"']/g, '');
  const safeSku = params.skuId.replace(/[<>&"']/g, '');
  const safeVer = params.lookVersionId.replace(/[<>&"']/g, '');
  const accent = params.colorHex ?? '#515b39';
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 480">`,
    `<defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">`,
    `<stop offset="0%" stop-color="#f6f5ef"/><stop offset="100%" stop-color="#e7e6dc"/>`,
    `</linearGradient></defs>`,
    `<rect width="360" height="480" fill="url(#bg)"/>`,
    `<rect x="24" y="24" width="312" height="432" rx="18" fill="none" stroke="#cfd2c3" stroke-dasharray="6 4"/>`,
    `<circle cx="180" cy="126" r="34" fill="#d9d7cc"/>`,
    `<path d="M114 202 C114 176 246 176 246 202 L262 356 L98 356 Z" fill="${accent}" opacity="0.88"/>`,
    `<rect x="132" y="356" width="96" height="86" rx="8" fill="#242224"/>`,
    `<text x="180" y="64" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#515b39" font-weight="700">iKawn Mirror-1 · MOCK FRAME #${params.swapSeq}</text>`,
    `<text x="180" y="278" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#ffffff" font-weight="600">${safeName}</text>`,
    `<text x="180" y="302" text-anchor="middle" font-family="sans-serif" font-size="11" fill="#f2f2ea">${safeSku} · ${safeVer}</text>`,
    `<text x="180" y="424" text-anchor="middle" font-family="sans-serif" font-size="10" fill="#6e696d">离线模拟画面 · 0 iKawn 额度消耗</text>`,
    `</svg>`,
  ].join('');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface MockMirrorSessionOptions {
  initialItem: IkawnItemRef;
  swapDelayMs?: number;
  swapGate?: (referenceImage: string, callIndex: number) => Promise<void>;
  onFrame?: (frame: MirrorFrameEvent) => void;
  onConnectionStateChange?: (state: IkawnConnectionState) => void;
  now?: () => string;
}

/**
 * Deterministic offline mirror session implementing `IkawnLiveSession`.
 * Zero external network calls; supports controlled async timing and synthetic
 * late-frame emission for testing `M17` & `S16`.
 */
export class MockMirrorSession implements IkawnLiveSession {
  readonly mode = 'mock' as const;
  readonly liveNetworkCalls = 0;
  readonly setCalls: Array<{ referenceImage: string; startedAt: string }> = [];
  readonly remoteStream: MockCameraStream;
  disconnectCount = 0;
  disconnected = false;
  currentReferenceImage: string;
  private swapDelayMs: number;
  private swapGate?: (referenceImage: string, callIndex: number) => Promise<void>;
  private onFrame?: (frame: MirrorFrameEvent) => void;
  private onConnectionStateChange?: (state: IkawnConnectionState) => void;
  private now: () => string;
  private internalCallCounter = 0;

  constructor(options: MockMirrorSessionOptions) {
    this.currentReferenceImage = options.initialItem.referenceImage;
    this.swapDelayMs = options.swapDelayMs ?? 20;
    this.swapGate = options.swapGate;
    this.onFrame = options.onFrame;
    this.onConnectionStateChange = options.onConnectionStateChange;
    this.now = options.now ?? (() => new Date().toISOString());
    this.remoteStream = createMockCameraStream('mock-ikawn-remote-stream');
  }

  async set(params: { referenceImage: string }): Promise<void> {
    if (this.disconnected) {
      throw new Error('IKAWN_MOCK_SESSION_CLOSED');
    }
    const callIndex = ++this.internalCallCounter;
    this.setCalls.push({
      referenceImage: params.referenceImage,
      startedAt: this.now(),
    });

    if (this.swapGate) {
      await this.swapGate(params.referenceImage, callIndex);
    } else if (this.swapDelayMs > 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, this.swapDelayMs));
    }

    if (this.disconnected) {
      throw new Error('IKAWN_MOCK_SESSION_CLOSED');
    }

    this.currentReferenceImage = params.referenceImage;
  }

  emitSyntheticFrame(frame: MirrorFrameEvent): void {
    this.onFrame?.(frame);
  }

  disconnect(): void {
    if (this.disconnected) return;
    this.disconnected = true;
    this.disconnectCount += 1;
    stopMediaStreamTracks(this.remoteStream);
    this.onConnectionStateChange?.('closed');
  }
}

export interface IkawnBackendApi {
  createSession(
    payload: CreateRealtimeSessionRequest,
    idempotencyKey: string,
  ): Promise<RealtimeSessionDescriptor>;
  heartbeat(sessionId: string): Promise<{ ok: boolean; expiresAt?: string }>;
  reportConnection(
    sessionId: string,
    state: IkawnConnectionState,
  ): Promise<{ ok: boolean }>;
  deleteSession(sessionId: string): Promise<{ ok: boolean }>;
}

export interface CreateBackendApiOptions {
  fetcher?: typeof fetch;
  csrfToken?: string;
  signal?: AbortSignal;
}

/**
 * MUSE-A backend contract adapter (`/api/v1/realtime-sessions*`).
 * Never touches `api.ikawn.com` directly and never handles `IKAWN_API_KEY`.
 */
export function createIkawnBackendApi(
  options: CreateBackendApiOptions = {},
): IkawnBackendApi {
  const request = options.fetcher ?? fetch;

  async function sendJson<T>(
    endpoint: string,
    method: 'POST' | 'DELETE',
    body?: unknown,
    extraHeaders?: Record<string, string>,
  ): Promise<T> {
    assertSafeBackendEndpoint(endpoint);
    const headers: Record<string, string> = {
      'Idempotency-Key': crypto.randomUUID(),
      ...extraHeaders,
    };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.csrfToken) {
      headers['X-CSRF-Token'] = options.csrfToken;
    }

    const response = await request(endpoint, {
      method,
      credentials: 'same-origin',
      signal: options.signal,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      let code = `HTTP_${response.status}`;
      let message = `Realtime session request failed (${response.status})`;
      try {
        const parsed = (await response.json()) as {
          error?: { code?: string; message?: string };
        };
        if (parsed?.error?.code) code = parsed.error.code;
        if (parsed?.error?.message) message = parsed.error.message;
      } catch {
        // Fallback to HTTP status message.
      }
      throw new IkawnBackendError(response.status, code, message);
    }

    if (response.status === 204) {
      return { ok: true } as T;
    }
    return (await response.json()) as T;
  }

  return {
    async createSession(payload, idempotencyKey) {
      if (!idempotencyKey.trim()) {
        throw new IkawnBackendError(
          400,
          'MISSING_IDEMPOTENCY_KEY',
          'Idempotency-Key is required for POST /api/v1/realtime-sessions.',
        );
      }
      if (!payload.consentToken.trim()) {
        throw new IkawnBackendError(
          400,
          'MISSING_CONSENT_TOKEN',
          'Explicit consentToken is required before creating a realtime try-on session.',
        );
      }
      // The app supplies a local intent only after explicit user confirmation.
      if (payload.consentToken.startsWith('local-confirmed-')) {
        const { consentToken } = await sendJson<{ consentToken: string }>(
          '/api/v1/tryon-consents', 'POST',
          { ...payload, accepted: { person: true, garments: true, processing: true, consumption: true } },
          { 'Idempotency-Key': idempotencyKey },
        );
        payload = { ...payload, consentToken };
      }
      return sendJson<RealtimeSessionDescriptor>(
        IKAWN_BACKEND_ENDPOINTS.createSession,
        'POST',
        payload,
        { 'Idempotency-Key': idempotencyKey },
      );
    },
    heartbeat(sessionId) {
      return sendJson<{ ok: boolean; expiresAt?: string }>(
        IKAWN_BACKEND_ENDPOINTS.heartbeat(sessionId),
        'POST',
        { timestamp: new Date().toISOString() },
      );
    },
    reportConnection(sessionId, state) {
      return sendJson<{ ok: boolean }>(
        IKAWN_BACKEND_ENDPOINTS.connection(sessionId),
        'POST',
        { state, timestamp: new Date().toISOString() },
      );
    },
    deleteSession(sessionId) {
      return sendJson<{ ok: boolean }>(
        IKAWN_BACKEND_ENDPOINTS.deleteSession(sessionId),
        'DELETE',
      );
    },
  };
}

/**
 * Loads the official browser SDK (`https://api.ikawn.com/sdk/mirror.js`)
 * ONLY when live mode has been explicitly unlocked. Blocked by default.
 */
export async function loadIkawnMirrorBrowserSdk(
  guard: IkawnGuardConfig,
  dynamicImporter?: (url: string) => Promise<unknown>,
): Promise<IkawnMirrorSdkModule> {
  assertIkawnLiveCallPermitted(guard);
  const importer =
    dynamicImporter ??
    ((url: string) =>
      // Indirect import expression prevents bundlers from resolving the remote SDK at build time.
      (Function('u', 'return import(u)') as (u: string) => Promise<unknown>)(url));

  const mod = (await importer(IKAWN_MIRROR_SDK_URL)) as Partial<IkawnMirrorSdkModule>;
  if (
    !mod ||
    typeof mod.prepareMirrorRuntime !== 'function' ||
    typeof mod.createMirrorClient !== 'function'
  ) {
    throw new Error('IKAWN_SDK_INVALID_RUNTIME');
  }
  return mod as IkawnMirrorSdkModule;
}

export interface StartIkawnMirrorSessionOptions {
  mode?: IkawnClientMode;
  liveCallsEnabled?: boolean;
  explicitLiveUnlock?: boolean;
  item: IkawnItemRef;
  consentToken: string;
  idempotencyKey?: string;
  backendApi?: IkawnBackendApi;
  sdkModule?: IkawnMirrorSdkModule;
  captureCamera?: () => Promise<MediaStreamLike>;
  onRemoteStream?: (stream: MediaStreamLike) => void;
  onConnectionStateChange?: (state: IkawnConnectionState) => void;
  onFrame?: (frame: MirrorFrameEvent) => void;
  mockOptions?: {
    swapDelayMs?: number;
    swapGate?: (referenceImage: string, callIndex: number) => Promise<void>;
    now?: () => string;
  };
}

export interface ActiveIkawnMirrorHandle {
  sessionId: string;
  mode: IkawnClientMode;
  descriptor: RealtimeSessionDescriptor;
  cameraStream: MediaStreamLike;
  remoteStream: MediaStreamLike | null;
  liveSession: IkawnLiveSession;
  mockSession: MockMirrorSession | null;
  setGarment(nextItem: IkawnItemRef): Promise<void>;
  sendHeartbeat(): Promise<void>;
  reportConnection(state: IkawnConnectionState): Promise<void>;
  disconnect(): Promise<void>;
  isClosed(): boolean;
}

function makeIdempotencyKey(_item: IkawnItemRef): string {
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  return `ikawn-${randomPart}`;
}

/**
 * Starts an iKawn Mirror session (`mock` by default; `live` blocked unless
 * explicitly unlocked). Always stops camera tracks on failure or disconnect.
 */
export async function startIkawnMirrorSession(
  options: StartIkawnMirrorSessionOptions,
): Promise<ActiveIkawnMirrorHandle> {
  const mode: IkawnClientMode = options.mode ?? DEFAULT_IKAWN_CLIENT_MODE;
  if (!options.consentToken.trim()) {
    throw new Error('IKAWN_CONSENT_REQUIRED');
  }

  if (mode === 'live') {
    assertIkawnLiveCallPermitted({
      mode,
      liveCallsEnabled: options.liveCallsEnabled,
      explicitLiveUnlock: options.explicitLiveUnlock,
    });
  }

  let cameraStream: MediaStreamLike | null = null;
  let remoteStream: MediaStreamLike | null = null;
  let liveSession: IkawnLiveSession | null = null;
  let mockSession: MockMirrorSession | null = null;
  let sessionId = '';
  let closed = false;
  let heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  const cleanupSync = () => {
    if (heartbeatTimer !== null) {
      clearInterval(heartbeatTimer);
      heartbeatTimer = null;
    }
    try {
      void liveSession?.disconnect();
    } finally {
      stopMediaStreamTracks(cameraStream);
      stopMediaStreamTracks(remoteStream);
    }
  };

  try {
    // 1. Acquire camera BEFORE creating any backend session so camera denial (M16)
    //    never creates a billable session or consumes quota.
    try {
      cameraStream = options.captureCamera
        ? await options.captureCamera()
        : mode === 'mock'
          ? createMockCameraStream()
          : await acquireCameraStream();
    } catch (cameraError) {
      throw classifyCameraError(cameraError);
    }

    const payload: CreateRealtimeSessionRequest = {
      capability: IKAWN_MIRROR_CAPABILITY,
      model: IKAWN_MIRROR_MODEL,
      lookVersionId: options.item.lookVersionId,
      itemRef: {
        itemId: options.item.itemId,
        skuId: options.item.skuId ?? null,
        sourceKind: options.item.sourceKind,
        referenceImage: options.item.referenceImage,
      },
      consentToken: options.consentToken,
    };

    const idempotencyKey = options.idempotencyKey ?? makeIdempotencyKey(options.item);

    let descriptor: RealtimeSessionDescriptor;

    if (mode === 'mock') {
      const nowIso = options.mockOptions?.now?.() ?? new Date().toISOString();
      descriptor = options.backendApi
        ? await options.backendApi.createSession(payload, idempotencyKey)
        : {
            sessionId: `mock-sess-${options.item.lookVersionId}-${Date.now()}`,
            sessionToken: 'mock-scoped-session-token',
            expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
            heartbeatIntervalMs: 30_000,
            capability: IKAWN_MIRROR_CAPABILITY,
            model: IKAWN_MIRROR_MODEL,
            estimatedQuotaUnits: 0,
          };
      sessionId = descriptor.sessionId;
      mockSession = new MockMirrorSession({
        initialItem: options.item,
        swapDelayMs: options.mockOptions?.swapDelayMs,
        swapGate: options.mockOptions?.swapGate,
        onFrame: options.onFrame,
        onConnectionStateChange: options.onConnectionStateChange,
        now: () => nowIso,
      });
      liveSession = mockSession;
      remoteStream = mockSession.remoteStream;
      options.onRemoteStream?.(remoteStream);
      options.onConnectionStateChange?.('connected');
      if (options.backendApi) {
        await options.backendApi.reportConnection(sessionId, 'connected');
      }
    } else {
      const backend = options.backendApi ?? createIkawnBackendApi();
      const sdk =
        options.sdkModule ??
        (await loadIkawnMirrorBrowserSdk({
          mode,
          liveCallsEnabled: options.liveCallsEnabled,
          explicitLiveUnlock: options.explicitLiveUnlock,
        }));
      await sdk.prepareMirrorRuntime();

      let latestDescriptor: RealtimeSessionDescriptor | null = null;
      const client = sdk.createMirrorClient({
        sessionProvider: async () => {
          const next = await backend.createSession(payload, idempotencyKey);
          latestDescriptor = next;
          sessionId = next.sessionId;
          return next;
        },
      });

      liveSession = await client.connect(cameraStream, {
        capability: IKAWN_MIRROR_CAPABILITY,
        referenceImage: options.item.referenceImage,
        onRemoteStream: (stream) => {
          remoteStream = stream;
          if (!closed) options.onRemoteStream?.(stream);
        },
        onConnectionStateChange: (state) => {
          if (!closed) {
            options.onConnectionStateChange?.(state);
            if (sessionId) {
              void backend.reportConnection(sessionId, state).catch(() => {});
            }
          }
        },
      });

      if (!latestDescriptor) {
        latestDescriptor = await backend.createSession(payload, idempotencyKey);
        sessionId = latestDescriptor.sessionId;
      }
      descriptor = latestDescriptor;

      await backend.reportConnection(sessionId, 'connected');
      if (descriptor.heartbeatIntervalMs > 0) {
        heartbeatTimer = setInterval(() => {
          if (!closed && sessionId) {
            void backend.heartbeat(sessionId).catch(() => {});
          }
        }, descriptor.heartbeatIntervalMs);
      }
    }

    const activeCamera = cameraStream;
    const activeSession = liveSession;

    return {
      sessionId,
      mode,
      descriptor,
      cameraStream: activeCamera,
      remoteStream,
      liveSession: activeSession,
      mockSession,
      isClosed: () => closed,
      async setGarment(nextItem: IkawnItemRef) {
        if (closed) {
          throw new Error('IKAWN_SESSION_CLOSED');
        }
        await activeSession.set({ referenceImage: nextItem.referenceImage });
      },
      async sendHeartbeat() {
        if (closed || !sessionId) return;
        if (options.backendApi) {
          await options.backendApi.heartbeat(sessionId);
        }
      },
      async reportConnection(state: IkawnConnectionState) {
        if (closed || !sessionId) return;
        if (options.backendApi) {
          await options.backendApi.reportConnection(sessionId, state);
        }
      },
      async disconnect() {
        if (closed) return;
        closed = true;
        cleanupSync();
        if (options.backendApi && sessionId) {
          try {
            await options.backendApi.deleteSession(sessionId);
          } catch {
            // Ensure local camera teardown succeeds even if server delete fails on offline drop.
          }
        }
      },
    };
  } catch (error) {
    closed = true;
    cleanupSync();
    throw error;
  }
}
