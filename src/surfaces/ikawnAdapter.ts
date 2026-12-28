import type {
  IkawnCapability,
  IkawnMirrorSetPayload,
  RealtimeTryOnExecutionMode,
} from '../types/muse2.ts';

/**
 * Official iKawn Mirror Web SDK runtime contract (`https://api.ikawn.com/sdk/mirror.js`).
 *
 * Security & Zero-Quota-Burn Guarantee:
 * - Never embeds any raw `IKAWN_API_KEY` in frontend code; live tokens come strictly
 *   from authenticated server sessions (`POST /api/v1/realtime-tryon-sessions`).
 * - Defaults to `safe_preview` (dry-run mode) which NEVER imports the remote SDK or
 *   initiates billable inference streams unless BOTH `executionMode === 'live_inference'`
 *   AND `liveQuotaConfirmed === true` AND `cameraConsent === true`.
 * - Explicitly disconnects the live handle and stops every local camera MediaStreamTrack
 *   on close, mode switch, or component unmount.
 */
export interface IkawnLiveHandle {
  set(params: { referenceImage?: Blob | File | string; prompt?: string }): Promise<void>;
  disconnect(): Promise<void> | void;
}

export interface IkawnMirrorClient {
  connect(
    cameraStream: MediaStream,
    options: {
      capability: IkawnCapability;
      referenceImage?: Blob | File | string;
      prompt?: string;
      signal?: AbortSignal;
      onRemoteStream: (stream: MediaStream) => void;
    },
  ): Promise<IkawnLiveHandle>;
}

export type MirrorProvider = (request: { capability: IkawnCapability; queue: boolean }) => Promise<Record<string, unknown>>;
export interface IkawnMirrorSdkModule {
  prepareMirrorRuntime?: () => void | Promise<unknown>;
  createMirrorClient: (options: {
    sessionProvider: MirrorProvider;
    onQueue?: (info: { position?: number; status?: string }) => void;
    onError?: (error: unknown) => void;
  }) => IkawnMirrorClient;
}

export interface ActiveMirrorSessionController {
  mode: RealtimeTryOnExecutionMode;
  setGarment(payload: IkawnMirrorSetPayload): Promise<void>;
  release(): Promise<void>;
}

export interface StartIkawnMirrorOptions {
  executionMode: RealtimeTryOnExecutionMode;
  liveQuotaConfirmed: boolean;
  cameraConsent: boolean;
  capability?: IkawnCapability;
  sdkUrl?: string | null;
  sessionProvider?: MirrorProvider;
  onQueue?: (info: { position?: number; status?: string }) => void;
  onError?: (error: unknown) => void;
  initialPayload: IkawnMirrorSetPayload;
  onRemoteStream?: (stream: MediaStream) => void;
  onLocalStream?: (stream: MediaStream | null) => void;
  signal?: AbortSignal;
  loadSdk?: (sdkUrl: string) => Promise<IkawnMirrorSdkModule>;
  captureCamera?: () => Promise<MediaStream>;
  fetchImageBlob?: (url: string) => Promise<Blob>;
}

const ALLOWED_SDK_HOSTS = ['api.ikawn.com', 'platform.ikawn.com', 'cdn.ikawn.com'];

export function isAllowedIkawnSdkUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      ALLOWED_SDK_HOSTS.some((h) => parsed.hostname === h || parsed.hostname.endsWith(`.${h}`))
    );
  } catch {
    return false;
  }
}

async function resolveReferenceImage(
  payload: IkawnMirrorSetPayload,
  fetchImageBlob?: (url: string) => Promise<Blob>,
): Promise<Blob | File | string | undefined> {
  if (payload.referenceImage instanceof Blob) return payload.referenceImage;
  const url = payload.referenceImageUrl || (typeof payload.referenceImage === 'string' ? payload.referenceImage : undefined);
  if (!url) return undefined;
  if (fetchImageBlob) return fetchImageBlob(url);
  return fetchGarmentImage(url);
}

export async function fetchGarmentImage(url: string, signal?: AbortSignal): Promise<Blob> {
  try {
    const res = await fetch(url, { credentials: 'same-origin', referrerPolicy: 'no-referrer', signal });
    if (res.ok) {
      const image = await res.blob();
      if (image.size > 0 && image.type.startsWith('image/')) return image;
    }
  } catch { /* Avoid including signed URLs in user-facing errors. */ }
  throw new Error('IKAWN_GARMENT_UNAVAILABLE');
}

export async function startIkawnMirrorSession(
  options: StartIkawnMirrorOptions,
): Promise<ActiveMirrorSessionController> {
  // Hard safety guard: never touch remote SDK or burn quota in Safe Preview or without explicit opt-in.
  if (
    options.executionMode !== 'live_inference' ||
    !options.liveQuotaConfirmed ||
    !options.cameraConsent
  ) {
    let released = false;
    return {
      mode: 'safe_preview',
      async setGarment() {
        if (released) throw new Error('IKAWN_SESSION_RELEASED');
      },
      async release() {
        released = true;
        options.onLocalStream?.(null);
      },
    };
  }

  if (!options.sessionProvider) throw new Error('IKAWN_PROVIDER_MISSING');
  const sdkUrl = options.sdkUrl || 'https://api.ikawn.com/sdk/mirror.js';
  if (!isAllowedIkawnSdkUrl(sdkUrl)) throw new Error('IKAWN_UNTRUSTED_SDK_URL');

  let camera: MediaStream | undefined;
  let handle: IkawnLiveHandle | undefined;
  let released = false;
  const check = () => {
    if (released || options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  };
  const abort = () => { void release().catch(() => {}); };
  async function release() {
    // Also drain handles that resolve after a prompt or connection was cancelled.
    const stream = camera, live = handle;
    camera = undefined;
    handle = undefined;
    options.signal?.removeEventListener('abort', abort);
    stream?.getTracks().forEach(track => track.stop());
    if (!released) options.onLocalStream?.(null);
    released = true;
    await live?.disconnect();
  }
  options.signal?.addEventListener('abort', abort, { once: true });

  try {
    check();
    let sdk: IkawnMirrorSdkModule;
    try {
      sdk = options.loadSdk ? await options.loadSdk(sdkUrl)
        : await import(/* @vite-ignore */ sdkUrl) as IkawnMirrorSdkModule;
      await sdk.prepareMirrorRuntime?.();
    } catch { throw new Error('IKAWN_SDK_UNAVAILABLE'); }
    check();
    const initialRef = await resolveReferenceImage(options.initialPayload, options.fetchImageBlob);
    check();
    if (!options.captureCamera && !navigator.mediaDevices?.getUserMedia)
      throw new Error('IKAWN_CAMERA_UNSUPPORTED');
    camera = await (options.captureCamera ? options.captureCamera() :
      navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      }));
    check();
    options.onLocalStream?.(camera);
    const provide = options.sessionProvider;
    let session: ReturnType<MirrorProvider> | undefined;
    const mirror = sdk.createMirrorClient({
      sessionProvider(request) {
        check();
        // Reuse one backend allocation when the SDK retries or admits a queued user.
        return session ??= provide(request);
      },
      onQueue: info => { if (!released) options.onQueue?.(info); },
      onError: error => { if (!released) options.onError?.(error); },
    });
    handle = await mirror.connect(camera, {
      capability: options.capability || 'tryon',
      referenceImage: initialRef,
      prompt: options.initialPayload.prompt || undefined,
      signal: options.signal,
      onRemoteStream(stream) {
        if (!released && !options.signal?.aborted) options.onRemoteStream?.(stream);
      },
    });
    check();
    return {
      mode: 'live_inference',
      async setGarment(payload) {
        check();
        const nextRef = await resolveReferenceImage(payload, options.fetchImageBlob);
        check();
        await handle!.set({
          ...(nextRef ? { referenceImage: nextRef } : {}),
          ...(payload.prompt != null ? { prompt: payload.prompt } : {}),
        });
      },
      release,
    };
  } catch (error) {
    await release().catch(() => {});
    throw error;
  }
}
