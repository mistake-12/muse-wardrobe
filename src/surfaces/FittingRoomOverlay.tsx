import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Columns2,
  Plus,
  Power,
  Ruler,
  Send,
  Sparkles,
  Video,
} from 'lucide-react';
import type {
  FittingRoomMode,
  MuseGarment,
  MuseProduct,
  VirtualCartItem,
} from '../types/muse2.ts';
import type { Muse2Client } from '../api/muse2Client.ts';
import {
  startIkawnMirrorSession,
  type ActiveMirrorSessionController,
} from './ikawnAdapter.ts';
import { MuseSheet } from './MuseSheet.tsx';
import { cleanGarmentDisplayTitle, isClothingProductTitle } from '../generative/cards/ProductCard.tsx';

import { FittingBadge, FittingLookPicker } from './FittingLookPicker.tsx';
import {
  closetPiece, describeMirror, fitSlots, fittingLooks, lookKey, productPiece, replacePiece, selectedPhoto, selectLook, wornPieces,
  type FitLook, type FitSelection,
} from './fittingLook.ts';
import { GarmentImageError, mirrorPayload } from './mirrorReference.ts';

const QUICK_MIRROR_PROMPTS = [
  '敞开外套露出内搭',
  '把上衣塞进腰间',
  '袖口稍微挽起',
];

interface CompareLook {
  id: string;
  title: string;
  cue: string;
  image: string;
  accentGarment?: string;
  product?: MuseProduct;
  selection?: FitSelection;
}

export interface FittingRoomOverlayProps {
  open: boolean;
  initialMode?: FittingRoomMode;
  targetProduct?: MuseProduct | null;
  targetOutfit?: FitLook | null;
  outfitChoices?: FitLook[];
  resolvePhotoUrl?: (assetId: string) => Promise<string>;
  garments: MuseGarment[];
  products: MuseProduct[];
  virtualCart: VirtualCartItem[];
  ikawnBackendReady: boolean;
  seedreamBackendReady: boolean;
  muse2Client: Muse2Client;
  onClose: () => void;
  onToggleCartCompare: (cartId: string) => void;
  onAddProductToCart: (product: MuseProduct) => void;
  onOpenSizeConsultant: (product?: MuseProduct) => void;
  onAskLumi: (prompt: string) => void;
  onOpenLegacyLiveTryon?: (selection: FitSelection) => void;
  onNotify: (msg: string) => void;
}

function mirrorMessage(error: unknown) {
  if (error instanceof GarmentImageError) return error.message;
  const e = error as { name?: string; message?: string; detail?: {code?: string} };
  if (e?.message === 'IKAWN_NO_GARMENT') return '请先选一套搭配或一件衣物。';
  if (e?.message === 'IKAWN_PHOTO_UNAVAILABLE') return '这张试穿图已失效或暂时无法读取，请重新生成或换套装。';
  if (e?.name === 'NotAllowedError' || e?.name === 'SecurityError')
    return '摄像头权限被拒绝。请在浏览器地址栏的站点设置中允许摄像头，再重试。';
  if (e?.name === 'NotFoundError') return '未找到摄像头，请连接设备后重试。';
  if (e?.name === 'NotReadableError') return '摄像头可能被占用，请关闭其他视频应用后重试。';
  if (e?.name === 'ApiError') return e.detail?.code?.startsWith('realtime_') && e.message ? e.message :
    '试衣会话创建失败，请刷新页面并检查后端连接。';
  if (e?.message === 'IKAWN_SDK_UNAVAILABLE') return '无法加载 iKawn 试衣组件，请检查网络后重试。';
  if (e?.message === 'IKAWN_GARMENT_UNAVAILABLE') return '无法读取这件衣物的图片，请刷新或换一件再试。';
  if (e?.message === 'IKAWN_PROVIDER_MISSING') return '后端未返回试衣连接参数，请检查服务版本。';
  return '实时试衣连接中断，请检查网络后重试。';
}

export function FittingRoomOverlay({
  open,
  initialMode = 'photo',
  targetProduct,
  targetOutfit,
  outfitChoices = [],
  resolvePhotoUrl,
  garments,
  products,
  ikawnBackendReady,
  seedreamBackendReady,
  muse2Client,
  onClose,
  onOpenSizeConsultant,
  onAskLumi,
  onOpenLegacyLiveTryon,
  onNotify,
}: FittingRoomOverlayProps) {
  const [mode, setMode] = useState<FittingRoomMode>(initialMode);
  const [personModel, setPersonModel] = useState<'female' | 'male' | 'upload'>('female');
  const [uploadedPreview, setUploadedPreview] = useState('');
  const [photoView, setPhotoView] = useState<'after' | 'split' | 'before'>('after');
  const [photoSplitPct, setPhotoSplitPct] = useState(50);
  const [photoPreviewGenerated, setPhotoPreviewGenerated] = useState(false);

  // One selection drives the photograph, mirror preview and the actual SDK input.
  const cleanProducts = useMemo(() => {
    const filtered = products.filter((p) => isClothingProductTitle(p.title));
    return filtered.length > 0 ? filtered : products;
  }, [products]);
  const catalog = useMemo(() => [
    ...garments.filter(g => g.lifecycleState !== 'archived').map(closetPiece),
    ...cleanProducts.map(p => ({ ...productPiece(p), name: cleanGarmentDisplayTitle(p.title, 16) })),
  ], [garments, cleanProducts]);
  const choices = useMemo(() => {
    if (!open) return [];
    const fallback: FitLook = { id: 'closet', title: '衣橱搭配',
      items: fitSlots.flatMap(slot => catalog.filter(p => p.source === 'owned' && p.slot === slot).slice(0, 1)) };
    const base = targetOutfit?.items.length ? targetOutfit : fallback;
    return fittingLooks([base, ...outfitChoices], catalog);
  }, [open, targetOutfit, outfitChoices, catalog]);
  const startingLook = choices[0] || { id: 'empty', title: '选择衣物', items: [] };
  const [selection, setSelection] = useState<FitSelection>(() => selectLook(startingLook));
  const photoScope = selection.scope;
  const activeMirrorItem = selection.look.items.find(item => item.slot === selection.slot);
  const currentItems = wornPieces(selection);
  const photo = selectedPhoto(selection);
  const [freshPhoto, setFreshPhoto] = useState<{ id: string; url: string } | null>(null);
  const photoImage = photo && (freshPhoto?.id === photo.assetId ? freshPhoto.url : photo.imageUrl);
  const [switching, setSwitching] = useState(false);
  const updateRef = useRef<AbortSignal | null>(null);
  const modeRef = useRef<HTMLDivElement>(null);
  const activeProductForSize = cleanProducts.find(p => p.id === activeMirrorItem?.refId) || targetProduct || cleanProducts[0];
  const [mirrorPrompt, setMirrorPrompt] = useState('');
  const [lastMirrorPrompt, setLastMirrorPrompt] = useState('');
  const [mirrorStatus, setMirrorStatus] = useState<'safe_preview' | 'connecting' | 'live'>('safe_preview');
  const [mirrorNote, setMirrorNote] = useState('');
  const [remoteReady, setRemoteReady] = useState(false);
  const attemptRef = useRef<AbortController | null>(null);

  // Interactive A/B Comparison State
  const [customSnapshots, setCustomSnapshots] = useState<CompareLook[]>([]);
  const [compareLayout, setCompareLayout] = useState<'side' | 'split'>('side');
  const [compareSplitPct, setCompareSplitPct] = useState(50);
  const [slotAId, setSlotAId] = useState<string>('cmp-1');
  const [slotBId, setSlotBId] = useState<string>('cmp-2');
  const [activeCompareTarget, setActiveCompareTarget] = useState<'A' | 'B'>('B');
  const [preferredSlot, setPreferredSlot] = useState<'A' | 'B'>('A');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controllerRef = useRef<ActiveMirrorSessionController | null>(null);
  const sessionIdRef = useRef<string | null>(null);

  // The parent remaps live data frequently. Take a snapshot only when opening the sheet.
  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    let next = selectLook(startingLook);
    if (targetProduct) {
      next = { ...replacePiece(next, productPiece(targetProduct)), scope: 'single' };
    }
    setSelection(next);
    setPhotoPreviewGenerated(false);
    setPhotoView('after');
    setMirrorPrompt('');
    setLastMirrorPrompt('');
  }, [open]);

  useEffect(() => {
    if (!open || !photo || !resolvePhotoUrl) return;
    let cancelled = false;
    const id = photo.assetId;
    void resolvePhotoUrl(id).then(url => {
      if (!cancelled) setFreshPhoto({ id, url });
    }).catch(() => {
      if (!cancelled) setFreshPhoto({ id, url: '' });
    });
    return () => { cancelled = true; };
  }, [open, photo?.assetId]);

  useEffect(() => {
    const body = modeRef.current?.closest('.m2-overlay-body');
    if (body) body.scrollTop = 0;
  }, [mode, open]);

  const releaseMirrorSession = async () => {
    const controller = controllerRef.current;
    const attempt = attemptRef.current;
    const sid = sessionIdRef.current;
    attemptRef.current = null;
    updateRef.current = null;
    setSwitching(false);
    controllerRef.current = null;
    sessionIdRef.current = null;
    attempt?.abort();
    if (videoRef.current) videoRef.current.srcObject = null;
    await Promise.allSettled([
      controller?.release(),
      sid ? muse2Client.endRealtimeTryonSession(sid, 'live_inference') : undefined,
    ]);
  };

  useEffect(() => {
    setMirrorStatus('safe_preview');
    setMirrorNote('');
    setRemoteReady(false);
    return () => { void releaseMirrorSession(); };
  }, [open, mode]);

  useEffect(() => {
    if (!open || mode !== 'realtime') return;
    const stop = () => {
      void releaseMirrorSession();
      setRemoteReady(false);
      setMirrorStatus('safe_preview');
      setMirrorNote('');
    };
    window.addEventListener('pagehide', stop);
    return () => window.removeEventListener('pagehide', stop);
  }, [open, mode]);

  const applySelection = async (next: FitSelection, adjustment = '') => {
    if (mirrorStatus === 'connecting' || updateRef.current) return;
    const original = !next.look.photo && choices.find(c => c.photo && c.id === next.look.id && lookKey(c) === lookKey(next.look));
    if (original) next = { ...next, look: original };
    const controller = controllerRef.current;
    const signal = attemptRef.current?.signal;
    const sid = sessionIdRef.current;
    if (controller && signal && sid) {
      updateRef.current = signal;
      setSwitching(true);
      setMirrorNote('正在更新试穿搭配…');
      try {
        // A prompt-only update keeps the reference already attached to this stream.
        const payload = adjustment && next.look === selection.look && next.scope === selection.scope && next.slot === selection.slot
          ? describeMirror(next, adjustment)
          : await mirrorPayload(next, adjustment, signal, resolvePhotoUrl);
        signal.throwIfAborted();
        await controller.setGarment(payload);
        signal.throwIfAborted();
        // The image belongs to the SDK. History receives only non-binary metadata.
        await muse2Client.switchRealtimeTryonGarment(sid, {
          slot: payload.slot, itemId: payload.itemId, prompt: payload.prompt,
        }, 'live_inference');
        signal.throwIfAborted();
      } catch (error) {
        if (!signal.aborted) setMirrorNote(mirrorMessage(error));
        return;
      } finally {
        if (updateRef.current === signal) {
          updateRef.current = null;
          setSwitching(false);
        }
      }
    }
    setSelection(next);
    setPhotoPreviewGenerated(false);
    setPhotoView('after');
    setLastMirrorPrompt(adjustment);
    setMirrorNote('');
  };

  const handleApplyMirrorPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setMirrorPrompt('');
    await applySelection(selection, trimmed);
  };

  const handleToggleCamera = async () => {
    if (attemptRef.current) {
      void releaseMirrorSession();
      setRemoteReady(false);
      setMirrorStatus('safe_preview');
      setMirrorNote('');
      return;
    }
    if (!muse2Client.isLive || !ikawnBackendReady) {
      setMirrorNote('实时试衣服务尚未连接。请检查后端的 iKawn 配置，然后刷新。');
      return;
    }
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setMirrorNote('此页面无法访问摄像头，请使用浏览器打开 localhost 或 HTTPS 网址。');
      return;
    }
    if (!currentItems.length) {
      setMirrorNote('请先选一套搭配或一件衣物。');
      return;
    }
    if (!window.confirm('开启实时换装？摄像头画面和所选参考图（含切换时选用的照片试穿成图）将交给 iKawn 处理，连接后会消耗实时试衣额度。可随时关闭。')) return;
    const attempt = new AbortController();
    const { signal } = attempt;
    attemptRef.current = attempt;
    const active = () => attemptRef.current === attempt && !signal.aborted;
    setRemoteReady(false);
    setMirrorStatus('connecting');
    setMirrorNote(photo ? '正在读取照片试穿成图…' : '正在准备所选衣物…');
    let remoteSeen = false;
    let providerError: unknown;
    const failAttempt = (error: unknown) => {
      if (!active()) return;
      void releaseMirrorSession();
      setRemoteReady(false);
      setMirrorStatus('safe_preview');
      setMirrorNote(mirrorMessage(providerError ?? error));
    };
    try {
      const initialPayload = await mirrorPayload(selection, lastMirrorPrompt, signal, resolvePhotoUrl);
      if (!active()) return;
      setMirrorNote('正在准备试衣镜，请允许浏览器使用摄像头。');
      const controller = await startIkawnMirrorSession({
        executionMode: 'live_inference', liveQuotaConfirmed: true, cameraConsent: true,
        capability: 'tryon', signal,
        initialPayload,
        async sessionProvider({ capability, queue }) {
          // Do not allocate a paid session until the SDK, image and camera are ready.
          if (!active()) throw new DOMException('Aborted', 'AbortError');
          setMirrorNote('摄像头已授权，正在连接 iKawn…');
          try {
            const { data, provenance } = await muse2Client.createRealtimeTryonSession({
              executionMode: 'live_inference', liveQuotaConfirmed: true, cameraConsent: true,
              capability, queue, slot: initialPayload.slot ?? 'full_outfit',
              itemId: initialPayload.itemId ?? null, prompt: initialPayload.prompt ?? null,
            });
            if (provenance !== 'live' || data.executionMode !== 'live_inference')
              throw new Error('IKAWN_PROVIDER_MISSING');
            if (!active()) {
              await muse2Client.endRealtimeTryonSession(data.sessionId, data.executionMode);
              throw new DOMException('Aborted', 'AbortError');
            }
            sessionIdRef.current = data.sessionId;
            if (!data.sdkSession) throw new Error('IKAWN_PROVIDER_MISSING');
            return data.sdkSession;
          } catch (err) {
            providerError = err;
            throw err;
          }
        },
        onQueue: info => {
          if (active()) setMirrorNote(info.status === 'admitted' ? '已排到，正在连接…' :
            '正在排队' + (info.position ? '，当前第 ' + info.position + ' 位' : '') + '。可取消连接。');
        },
        onError: failAttempt,
        onRemoteStream: stream => {
          if (!active() || !videoRef.current) return;
          remoteSeen = true;
          const video = videoRef.current;
          video.srcObject = stream;
          video.muted = true;
          setRemoteReady(true);
          setMirrorNote('');
          void video.play().catch(() => {
            if (active() && video.srcObject === stream) {
              video.controls = true;
              setMirrorNote('浏览器暂停了播放，请点击视频播放按钮。');
            }
          });
        },
      });
      if (!active()) { await controller.release(); return; }
      controllerRef.current = controller;
      setMirrorStatus('live');
      if (!remoteSeen) setMirrorNote('已连接，正在等待第一帧试穿画面…');
    } catch (error) { failAttempt(error); }
  };

  const personImage =
    personModel === 'upload' && uploadedPreview
      ? uploadedPreview
      : personModel === 'male'
        ? '/assets/models/male.png'
        : '/assets/models/female.png';

  const selectionBusy = switching || mirrorStatus === 'connecting';
  const picker = (
    <FittingLookPicker selection={selection} choices={choices} catalog={catalog}
      disabled={selectionBusy} onChange={next => void applySelection(next)} />
  );
  const compareSnapshots = useMemo<CompareLook[]>(() => {
    const p0 = cleanProducts[0];
    const p1 = cleanProducts[1];
    const p2 = cleanProducts[2];
    const base: CompareLook[] = [
      {
        id: 'cmp-1',
        title: targetOutfit?.title || '燕麦西装 + 垂感西裤',
        cue: '衣橱主力套',
        image: '/assets/models/female.png',
        accentGarment: '/assets/garments/oat.png',
      },
      {
        id: 'cmp-2',
        title: cleanGarmentDisplayTitle(p0?.title, 14) || '深棕短款皮夹克',
        cue: `可搭 +${p0?.wardrobeGain?.unlockedOutfitCount || 6} 套`,
        image: p0?.imageUrls[0] || '/assets/garments/navy.png',
        accentGarment: p0?.imageUrls[0] || '/assets/garments/navy.png',
        product: p0,
      },
      {
        id: 'cmp-3',
        title: cleanGarmentDisplayTitle(p1?.title, 14) || '午夜蓝羊毛西装',
        cue: `可搭 +${p1?.wardrobeGain?.unlockedOutfitCount || 7} 套`,
        image: p1?.imageUrls[0] || '/assets/garments/oat.png',
        accentGarment: p1?.imageUrls[0] || '/assets/garments/oat.png',
        product: p1,
      },
      {
        id: 'cmp-4',
        title: cleanGarmentDisplayTitle(p2?.title, 14) || '简约条纹衬衫',
        cue: `可搭 +${p2?.wardrobeGain?.unlockedOutfitCount || 5} 套`,
        image: p2?.imageUrls[0] || '/assets/garments/white.png',
        accentGarment: p2?.imageUrls[0] || '/assets/garments/white.png',
        product: p2,
      },
    ];
    return [...customSnapshots, ...base];
  }, [cleanProducts, targetOutfit, customSnapshots]);

  const lookA = compareSnapshots.find((s) => s.id === slotAId) || compareSnapshots[0];
  const lookB =
    compareSnapshots.find((s) => s.id === slotBId && s.id !== lookA?.id) ||
    compareSnapshots.find((s) => s.id !== lookA?.id) ||
    compareSnapshots[0];
  const chosenLook = preferredSlot === 'A' ? lookA : lookB;

  const handleSaveCurrentToCompare = (goToCompare = false) => {
    const title = photoScope === 'outfit' ? currentItems.map(p => p.name).join(' + ') : activeMirrorItem?.name || '当前试穿方案';
    const snapId = `snap-${Date.now()}`;
    const snap: CompareLook = {
      id: snapId,
      title,
      cue: activeMirrorItem?.source === 'owned' ? '衣橱搭配' : '刚存快照',
      image: photoImage || (photoPreviewGenerated ? '/images/editorial.jpg' : personImage),
      selection,
      accentGarment: activeMirrorItem?.imageUrl || undefined,
      product: cleanProducts.find((p) => p.id === activeMirrorItem?.refId),
    };
    setCustomSnapshots((prev) => [snap, ...prev].slice(0, 4));
    setSlotBId(snapId);
    onNotify(`已加入对比：${title}`);
    if (goToCompare) setMode('compare');
  };

  return (
    <MuseSheet
      open={open}
      fullHeight
      title="虚拟试衣间"
      subtitle="选人物、换单品，并排对比上身氛围"
      onClose={onClose}
      headerAction={
        <button
          type="button"
          className="m2-btn sm soft"
          onClick={() => onOpenSizeConsultant(activeProductForSize)}
        >
          <Ruler size={12} />
          查尺码
        </button>
      }
    >
      {/* Clean Non-Clipping 3-Mode Segmented Switcher */}
      <div className="m2-fit-seg" role="tablist" aria-label="试衣间模式" ref={modeRef}>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'photo'}
          className={mode === 'photo' ? 'active' : ''}
          onClick={() => setMode('photo')}
        >
          <Sparkles size={13} />
          照片试穿
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'realtime'}
          className={mode === 'realtime' ? 'active' : ''}
          onClick={() => setMode('realtime')}
        >
          <Video size={13} />
          实时换装
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'compare'}
          className={mode === 'compare' ? 'active' : ''}
          onClick={() => setMode('compare')}
        >
          <Columns2 size={13} />
          效果对比 ({compareSnapshots.length})
        </button>
      </div>

      {/* MODE 1: Clean Photo Try-On */}
      {mode === 'photo' && (
        <div className="m2-fit-panel">
          <div className="m2-fitting-stage">
            {photoPreviewGenerated && photoView === 'split' ? (
              <div className="live-split-compare" aria-label="左右拖动对比试穿前后">
                <img
                  className="m2-fit-stage-img"
                  src="/images/editorial.jpg"
                  alt="试穿后效果"
                />
                <div
                  className="live-split-before-wrap"
                  style={{ clipPath: `inset(0 ${100 - photoSplitPct}% 0 0)` }}
                >
                  <img
                    className="m2-fit-stage-img"
                    src={personImage}
                    alt="试穿前原图"
                  />
                </div>
                <div
                  className="live-split-divider"
                  style={{ left: `${photoSplitPct}%` }}
                  aria-hidden="true"
                >
                  <span className="live-split-knob">⇄</span>
                </div>
                <span className="live-split-tag left">原图</span>
                <span className="live-split-tag right">试穿后</span>
                <input
                  type="range"
                  min={8}
                  max={92}
                  value={photoSplitPct}
                  aria-label="左右拖动对比原图与试穿效果"
                  className="live-split-range"
                  onChange={(e) => setPhotoSplitPct(Number(e.target.value))}
                />
              </div>
            ) : (
              <img
                className="m2-fit-stage-img"
                src={
                  photoPreviewGenerated && photoView !== 'before'
                    ? '/images/editorial.jpg'
                    : photoImage || personImage
                }
                alt={photoPreviewGenerated && photoView !== 'before' ? '高清试穿效果' : '待试穿人物'}
              />
            )}

            {photoPreviewGenerated && (
              <div className="live-stage-view-pills" role="tablist" aria-label="试穿前后对比">
                {(
                  [
                    ['after', '效果'],
                    ['split', '滑屏对比'],
                    ['before', '原图'],
                  ] as const
                ).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    aria-selected={photoView === v}
                    className={photoView === v ? 'active' : ''}
                    onClick={() => setPhotoView(v)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {photoView !== 'split' && <FittingBadge selection={selection} />}
          </div>

          {picker}
          <button className="m2-fit-live-link" type="button" disabled={!currentItems.length} onClick={() => setMode('realtime')}>
            <Video size={15} />{photo ? '用这张图实时试穿' : photoScope === 'outfit' ? '用这套实时试穿' : '用这件实时试穿'}
          </button>

          {/* Single Unified Control Card (replaces 2 black pill rows + warning + checkbox) */}
          <div className="live-control-card">
            <div className="live-control-row">
              <span className="live-control-label">人物</span>
              <div className="live-seg-group" role="tablist" aria-label="选择试穿人物">
                {(
                  [
                    ['female', '女模特'],
                    ['male', '男模特'],
                    ['upload', '我的照片'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={personModel === key}
                    className={personModel === key ? 'active' : ''}
                    onClick={() => setPersonModel(key)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {personModel === 'upload' && (
              <label className="live-upload-inline">
                <Camera size={14} />
                <span>{uploadedPreview ? '更换本地全身照' : '选择正面全身照'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const reader = new FileReader();
                      reader.onload = () => setUploadedPreview(String(reader.result || ''));
                      reader.readAsDataURL(f);
                    }
                    e.target.value = '';
                  }}
                />
              </label>
            )}

            <div className="live-control-row">
              <span className="live-control-label">范围</span>
              <div className="live-seg-group" role="tablist" aria-label="试穿范围">
                <button
                  type="button"
                  role="tab"
                  aria-selected={photoScope === 'outfit'}
                  className={photoScope === 'outfit' ? 'active' : ''}
                  onClick={() => void applySelection({ ...selection, scope: 'outfit' })}
                >
                  穿整套
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={photoScope === 'single'}
                  className={photoScope === 'single' ? 'active' : ''}
                  onClick={() => void applySelection({ ...selection, scope: 'single' })}
                >
                  换单件
                </button>
              </div>
            </div>
          </div>

          <div className="m2-btn-row stretch">
            <button
              type="button"
              className="m2-btn wine"
              onClick={() => {
                if (seedreamBackendReady && onOpenLegacyLiveTryon) {
                  onOpenLegacyLiveTryon(selection);
                  return;
                }
                setPhotoPreviewGenerated(true);
                setPhotoView('after');
                onNotify('已生成上身预览，可点击「滑屏对比」查看变化');
              }}
            >
              <Sparkles size={14} />
              生成上身效果
            </button>
            <button
              type="button"
              className="m2-btn secondary"
              onClick={() => handleSaveCurrentToCompare(true)}
            >
              加入对比
            </button>
          </div>

          <p className="live-tryon-footnote">
            视觉试穿仅用于搭配风格参考，合身度可点右上角「查尺码」确认。
          </p>
        </div>
      )}

      {/* MODE 2: Streamlined Realtime Garment Switcher */}
      {mode === 'realtime' && (
        <div className="m2-fit-panel m2-fit-mirror">
          <div className="m2-fitting-stage">
            {/* The SDK can emit its first stream before connect() resolves. */}
            <video ref={videoRef} autoPlay playsInline muted
              style={{ display: remoteReady ? 'block' : 'none' }} />
            {!remoteReady && <img className={`m2-fit-stage-img${photoImage ? ' m2-fit-reference' : ''}`}
              src={photoImage || personImage} alt={photoImage ? '照片试穿成图' : '试穿预览'} />}
            {mirrorNote && <div role="status" className="m2-mirror-status">{mirrorNote}</div>}

            <div className="m2-fit-stage-topbar">
              <button
                type="button"
                className={`m2-fit-cam-pill${mirrorStatus === 'live' ? ' live' : ''}`}
                onClick={() => void handleToggleCamera()}
              >
                {mirrorStatus === 'live' ? <Power size={12} /> : <Video size={12} />}
                {mirrorStatus === 'live'
                  ? '关闭摄像头'
                  : mirrorStatus === 'connecting'
                    ? '取消连接'
                    : '开启摄像头'}
              </button>

              <button
                type="button"
                className="m2-fit-cam-pill"
                onClick={() => handleSaveCurrentToCompare(false)}
              >
                <Plus size={12} />
                存为对比
              </button>
            </div>

            <FittingBadge selection={selection} />
          </div>
          {photo && (
            <div className="m2-fit-photo-source">
              {photoImage && <img src={photoImage} alt="试穿参考图" />}
              <div><strong>使用照片试穿成图</strong><small>只参考穿搭，保留镜头中的你</small></div>
            </div>
          )}
          {picker}

          {/* Lightweight 1-Line Prompt Adjust Bar */}
          <div className="m2-fit-adjust-box">
            <div className="m2-fit-quick-chips">
              {QUICK_MIRROR_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={selectionBusy}
                  onClick={() => void handleApplyMirrorPrompt(q)}
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              className="m2-fit-adjust-form"
              onSubmit={(e) => {
                e.preventDefault();
                void handleApplyMirrorPrompt(mirrorPrompt);
              }}
            >
              <input
                aria-label="输入试穿微调想法"
                  placeholder="例如，敞开外套露出内搭…"
                value={mirrorPrompt}
                onChange={(e) => setMirrorPrompt(e.target.value)}
              />
              <button type="submit" aria-label="应用微调" disabled={selectionBusy || !mirrorPrompt.trim()}>
                <Send size={14} />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODE 3: Interactive A/B Visual Comparison (Side-by-Side + Split Slider) */}
      {mode === 'compare' && lookA && lookB && (
        <div className="m2-fit-panel">
          {/* Layout Switcher: Side-by-Side vs Split Curtain */}
          <div className="m2-cmp-toolbar">
            <div className="live-seg-group" role="tablist" aria-label="对比方式">
              <button
                type="button"
                role="tab"
                aria-selected={compareLayout === 'side'}
                className={compareLayout === 'side' ? 'active' : ''}
                onClick={() => setCompareLayout('side')}
              >
                左右并排
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={compareLayout === 'split'}
                className={compareLayout === 'split' ? 'active' : ''}
                onClick={() => setCompareLayout('split')}
              >
                滑屏叠图
              </button>
            </div>
            <span className="m2-cmp-hint">点下方缩略图可替换 {activeCompareTarget}</span>
          </div>

          {compareLayout === 'side' ? (
            <div className="m2-cmp-ab-grid">
              {(
                [
                  ['A', lookA],
                  ['B', lookB],
                ] as const
              ).map(([slot, look]) => {
                const isPreferred = preferredSlot === slot;
                return (
                  <button
                    key={slot}
                    type="button"
                    className={`m2-cmp-ab-card${isPreferred ? ' is-preferred' : ''}`}
                    onClick={() => {
                      setPreferredSlot(slot);
                      setActiveCompareTarget(slot);
                    }}
                  >
                    <div className="m2-cmp-ab-photo">
                      <img key={look.id} src={look.image} alt={look.title} referrerPolicy="no-referrer" />
                      <span className={`m2-cmp-slot-badge${isPreferred ? ' active' : ''}`}>
                        {isPreferred ? <Check size={10} /> : null}
                        方案 {slot}
                      </span>
                    </div>
                    <div className="m2-cmp-ab-meta">
                      <strong>{look.title}</strong>
                      <span>{look.cue}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="m2-fitting-stage" style={{ aspectRatio: 0.78 }}>
              <div className="live-split-compare" aria-label="左右拖动对比方案 A 与方案 B">
                <img key={lookB.id} className="m2-fit-stage-img" src={lookB.image} alt={lookB.title} referrerPolicy="no-referrer" />
                <div
                  className="live-split-before-wrap"
                  style={{ clipPath: `inset(0 ${100 - compareSplitPct}% 0 0)` }}
                >
                  <img key={lookA.id} className="m2-fit-stage-img" src={lookA.image} alt={lookA.title} referrerPolicy="no-referrer" />
                </div>
                <div
                  className="live-split-divider"
                  style={{ left: `${compareSplitPct}%` }}
                  aria-hidden="true"
                >
                  <span className="live-split-knob">⇄</span>
                </div>
                <span className="live-split-tag left">A · {lookA.title.slice(0, 8)}</span>
                <span className="live-split-tag right">B · {lookB.title.slice(0, 8)}</span>
                <input
                  type="range"
                  min={8}
                  max={92}
                  value={compareSplitPct}
                  aria-label="左右拖动对比两套造型"
                  className="live-split-range"
                  onChange={(e) => setCompareSplitPct(Number(e.target.value))}
                />
              </div>
            </div>
          )}

          {/* Candidate Picker Strip to swap A or B */}
          <div className="m2-cmp-picker-head">
            <span>选择要替换的对比位</span>
            <div className="m2-cmp-target-pills">
              <button
                type="button"
                className={activeCompareTarget === 'A' ? 'active' : ''}
                onClick={() => setActiveCompareTarget('A')}
              >
                替换 A
              </button>
              <button
                type="button"
                className={activeCompareTarget === 'B' ? 'active' : ''}
                onClick={() => setActiveCompareTarget('B')}
              >
                替换 B
              </button>
            </div>
          </div>

          <div className="m2-fit-garment-rail" aria-label="选择对比方案">
            {compareSnapshots.map((snap) => {
              const isA = snap.id === lookA.id;
              const isB = snap.id === lookB.id;
              return (
                <button
                  key={snap.id}
                  type="button"
                  className={`m2-fit-garment-card${isA || isB ? ' active' : ''}`}
                  onClick={() => {
                    if (activeCompareTarget === 'A') {
                      if (snap.id !== lookB.id) setSlotAId(snap.id);
                    } else {
                      if (snap.id !== lookA.id) setSlotBId(snap.id);
                    }
                  }}
                >
                  <div className="m2-fit-garment-thumb" style={{ position: 'relative' }}>
                    <img
                      key={snap.id}
                      src={snap.image}
                      alt={snap.title}
                      referrerPolicy="no-referrer"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        objectPosition: 'center top',
                        borderRadius: 9,
                      }}
                    />
                    {(isA || isB) && (
                      <span className="m2-cmp-mini-tag">{isA ? 'A' : 'B'}</span>
                    )}
                  </div>
                  <strong>{snap.title}</strong>
                  <span>{snap.cue}</span>
                </button>
              );
            })}
          </div>

          <div className="m2-btn-row stretch">
            <button
              type="button"
              className="m2-btn wine"
              onClick={() => {
                if (chosenLook.selection) void applySelection(chosenLook.selection);
                else if (chosenLook.product)
                  void applySelection({ ...replacePiece(selection, productPiece(chosenLook.product)), scope: 'single' });
                else void applySelection(selectLook(startingLook));
                setMode('realtime');
                onNotify(`已切回试穿「${chosenLook.title}」`);
              }}
            >
              <Sparkles size={14} />
              去试穿方案 {preferredSlot}
            </button>
            <button
              type="button"
              className="m2-btn secondary"
              onClick={() => {
                onClose();
                onAskLumi(
                  `请帮我对比「${lookA.title}」和「${lookB.title}」，结合我的衣橱告诉我哪一套更适合日常实穿？`,
                );
              }}
            >
              让 Lumi 帮我选
            </button>
          </div>
        </div>
      )}
    </MuseSheet>
  );
}
