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

export interface IkawnMirrorSdkModule {
  prepareMirrorRuntime?: () => void | Promise<unknown>;
  createMirrorClient: (options: {
    sessionProvider: (options: { capability: IkawnCapability; queue?: boolean }) => Promise<Record<string, unknown>>;
    onStage?: (event: { stage: string; elapsed_ms?: number }) => void;
    onQueue?: (event: { position?: number; status?: string }) => void;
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
  sessionToken?: string | null;
  sdkSession?: Record<string, unknown> | null;
  initialPayload: IkawnMirrorSetPayload;
  onRemoteStream?: (stream: MediaStream) => void;
  onStage?: (stage: string) => void;
  onQueue?: (position: number | null) => void;
  onError?: (error: unknown) => void;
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

export async function resolveReferenceImage(
  payload: IkawnMirrorSetPayload,
  fetchImageBlob?: (url: string) => Promise<Blob>,
  signal?: AbortSignal,
): Promise<Blob> {
  let blob: Blob;
  if (payload.referenceImage instanceof Blob) blob = payload.referenceImage;
  else {
    const url = payload.referenceImageUrl || (typeof payload.referenceImage === 'string' ? payload.referenceImage : undefined);
    if (!url) throw new Error('IKAWN_REFERENCE_MISSING');
    if (fetchImageBlob) blob = await fetchImageBlob(url);
    else {
      const response = await fetch(url, { signal });
      if (!response.ok) throw new Error('IKAWN_REFERENCE_DOWNLOAD_FAILED');
      blob = await response.blob();
    }
  }
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'].includes(blob.type) || !blob.size || blob.size > 10 * 1024 * 1024) {
    throw new Error('IKAWN_REFERENCE_INVALID');
  }
  return blob;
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

  if (!options.sdkSession) {
    throw new Error('IKAWN_SESSION_DATA_MISSING');
  }
  const sdkUrl = options.sdkUrl || 'https://api.ikawn.com/sdk/mirror.js';
  if (!isAllowedIkawnSdkUrl(sdkUrl)) {
    throw new Error('IKAWN_UNTRUSTED_SDK_URL');
  }

  let localStream: MediaStream | null = null;
  let liveHandle: IkawnLiveHandle | null = null;
  let released = false;

  const release = async () => {
    if (released) return;
    released = true;
    const handle = liveHandle;
    liveHandle = null;
    localStream?.getTracks().forEach((track) => track.stop());
    localStream = null;
    options.onLocalStream?.(null);
    await handle?.disconnect();
  };

  options.signal?.addEventListener(
    'abort',
    () => {
      void release();
    },
    { once: true },
  );

  try {
    const sdk = options.loadSdk
      ? await options.loadSdk(sdkUrl)
      : ((await import(/* @vite-ignore */ sdkUrl)) as IkawnMirrorSdkModule);

    await sdk.prepareMirrorRuntime?.();

    localStream = await (options.captureCamera
      ? options.captureCamera()
      : navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } },
          audio: false,
        }));

    if (released || options.signal?.aborted) {
      localStream.getTracks().forEach((track) => track.stop());
      localStream = null;
      await release();
      throw new DOMException('Aborted', 'AbortError');
    }

    options.onLocalStream?.(localStream);

    const mirror = sdk.createMirrorClient({
      sessionProvider: async () => options.sdkSession!,
      onStage: ({ stage }) => { if (!released) options.onStage?.(stage); },
      onQueue: ({ position }) => { if (!released) options.onQueue?.(position ?? null); },
      onError: (error) => { if (!released) options.onError?.(error); },
    });

    const initialRef = await resolveReferenceImage(options.initialPayload, options.fetchImageBlob, options.signal);

    liveHandle = await mirror.connect(localStream, {
      capability: options.capability || 'tryon',
      referenceImage: initialRef,
      prompt: options.initialPayload.prompt || undefined,
      signal: options.signal,
      onRemoteStream(remoteStream) {
        if (!released) options.onRemoteStream?.(remoteStream);
      },
    });

    if (released || options.signal?.aborted) {
      await liveHandle.disconnect();
      liveHandle = null;
      await release();
      throw new DOMException('Aborted', 'AbortError');
    }

    return {
      mode: 'live_inference',
      async setGarment(nextPayload: IkawnMirrorSetPayload) {
        if (released || !liveHandle) throw new Error('IKAWN_SESSION_RELEASED');
        const nextRef = await resolveReferenceImage(nextPayload, options.fetchImageBlob, options.signal);
        await liveHandle.set({
          ...(nextRef ? { referenceImage: nextRef } : {}),
          ...(nextPayload.prompt ? { prompt: nextPayload.prompt } : {}),
        });
      },
      release,
    };
  } catch (error) {
    await release();
    throw error;
  }
}
