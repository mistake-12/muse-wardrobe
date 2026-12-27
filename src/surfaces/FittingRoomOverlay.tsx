import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
  GarmentCategory,
  MuseGarment,
  MuseOutfit,
  MuseProduct,
  RealtimeTryOnExecutionMode,
  VirtualCartItem,
} from '../types/muse2.ts';
import { ApiError } from '../api/client.ts';
import type { Muse2Client } from '../api/muse2Client.ts';
import {
  startIkawnMirrorSession,
  resolveReferenceImage,
  type ActiveMirrorSessionController,
} from './ikawnAdapter.ts';
import { GarmentThumb } from './GarmentThumb.tsx';
import { MuseSheet } from './MuseSheet.tsx';
import { cleanGarmentDisplayTitle, isClothingProductTitle } from '../generative/cards/ProductCard.tsx';

const QUICK_MIRROR_PROMPTS = [
  '换件更休闲的外套',
  '下装换成垂感西裤',
  '更适合微凉通勤',
];

interface SwitchableGarment {
  id: string;
  name: string;
  slot: GarmentCategory | 'full_outfit';
  source: 'owned' | 'taobao' | 'lumi_outfit';
  imageUrl: string;
  priceFen: number | null;
}

interface CompareLook {
  id: string;
  title: string;
  cue: string;
  image: string;
  accentGarment?: string;
  product?: MuseProduct;
}

const MIRROR_SLOTS: ReadonlyArray<{ id: GarmentCategory | 'full_outfit'; label: string }> = [
  { id: 'coat', label: '外套' },
  { id: 'top', label: '上装' },
  { id: 'bottom', label: '下装' },
  { id: 'shoes', label: '鞋履' },
];

export interface FittingRoomOverlayProps {
  open: boolean;
  initialMode?: FittingRoomMode;
  targetProduct?: MuseProduct | null;
  targetOutfit?: MuseOutfit | null;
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
  onOpenLegacyLiveTryon?: () => void;
  photoTryonContent?: ReactNode;
  onNotify: (msg: string) => void;
}

export function FittingRoomOverlay({
  open,
  initialMode = 'photo',
  targetProduct,
  targetOutfit,
  garments,
  products,
  ikawnBackendReady,
  seedreamBackendReady,
  muse2Client,
  onClose,
  onOpenSizeConsultant,
  onAskLumi,
  onOpenLegacyLiveTryon,
  photoTryonContent,
  onNotify,
}: FittingRoomOverlayProps) {
  const [mode, setMode] = useState<FittingRoomMode>(initialMode);
  const [personModel, setPersonModel] = useState<'female' | 'male' | 'upload'>('female');
  const [uploadedPreview, setUploadedPreview] = useState('');
  const [photoScope, setPhotoScope] = useState<'outfit' | 'single'>('outfit');
  const [photoView, setPhotoView] = useState<'after' | 'split' | 'before'>('after');
  const [photoSplitPct, setPhotoSplitPct] = useState(50);
  const [photoPreviewGenerated, setPhotoPreviewGenerated] = useState(false);

  // Realtime Mirror State
  const defaultGarmentId =
    targetProduct?.id ||
    targetOutfit?.items?.find((i) => i.slot === 'coat')?.refId ||
    targetOutfit?.items?.[0]?.refId ||
    garments.find((g) => g.category === 'coat')?.id ||
    garments[0]?.id ||
    'oat';

  const [mirrorSlot, setMirrorSlot] = useState<GarmentCategory | 'full_outfit'>(
    targetProduct?.category || 'coat',
  );
  const [activeMirrorItemId, setActiveMirrorItemId] = useState<string>(defaultGarmentId);
  const [mirrorPrompt, setMirrorPrompt] = useState('');
  const [lastMirrorPrompt, setLastMirrorPrompt] = useState('');
  const [mirrorError, setMirrorError] = useState('');
  const [mirrorStage, setMirrorStage] = useState('');
  const mirrorAbortRef = useRef<AbortController | null>(null);
  const [mirrorStatus, setMirrorStatus] = useState<'idle' | 'safe_preview' | 'connecting' | 'live'>('safe_preview');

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
  const sessionModeRef = useRef<RealtimeTryOnExecutionMode>('safe_preview');

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      if (targetProduct) {
        setPhotoScope('single');
        setMirrorSlot(targetProduct.category || 'coat');
        setActiveMirrorItemId(targetProduct.id);
      } else {
        setPhotoScope('outfit');
        const firstOutfitItem =
          targetOutfit?.items?.find((i) => i.slot === 'coat') || targetOutfit?.items?.[0];
        if (firstOutfitItem) {
          setMirrorSlot(firstOutfitItem.slot);
          setActiveMirrorItemId(firstOutfitItem.refId);
        }
      }
    }
  }, [open, initialMode, targetProduct?.id, targetOutfit?.id]);

  const releaseMirrorSession = async () => {
    mirrorAbortRef.current?.abort();
    mirrorAbortRef.current = null;
    const activeCtrl = controllerRef.current;
    controllerRef.current = null;
    if (activeCtrl) {
      await activeCtrl.release().catch(() => {});
    }
    if (sessionIdRef.current) {
      const sid = sessionIdRef.current;
      const execMode = sessionModeRef.current;
      sessionIdRef.current = null;
      await muse2Client.endRealtimeTryonSession(sid, execMode).catch(() => {});
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!open || mode !== 'realtime') {
      void releaseMirrorSession();
      if (mirrorStatus === 'live' || mirrorStatus === 'connecting') {
        setMirrorStatus('safe_preview');
      }
    }
    return () => {
      void releaseMirrorSession();
    };
  }, [open, mode]);

  const cleanProducts = useMemo(() => {
    const filtered = products.filter((p) => isClothingProductTitle(p.title));
    return filtered.length > 0 ? filtered : products;
  }, [products]);

  const allSwitchableItems = useMemo<SwitchableGarment[]>(() => {
    const ownedEntries = garments
      .filter((g) => g.lifecycleState !== 'archived')
      .map((g) => ({
        id: g.id,
        name: g.name.replace(/^体验\s*·\s*/, ''),
        slot: g.category as GarmentCategory | 'full_outfit',
        source: 'owned' as const,
        imageUrl: g.imageUrl || '/assets/garments/oat.png',
        priceFen: 0,
      }));
    const recEntries = cleanProducts.slice(0, 12).map((p) => ({
      id: p.id,
      name: cleanGarmentDisplayTitle(p.title, 16),
      slot: (p.category || 'coat') as GarmentCategory | 'full_outfit',
      source: 'taobao' as const,
      imageUrl: p.imageUrls[0] || '/assets/garments/navy.png',
      priceFen: p.priceFen,
    }));
    const outfitEntry = targetOutfit
      ? [
          {
            id: targetOutfit.id,
            name: targetOutfit.title,
            slot: 'full_outfit' as const,
            source: 'lumi_outfit' as const,
            imageUrl: targetOutfit.items[0]?.imageUrl || '/assets/garments/oat.png',
            priceFen: targetOutfit.addedBudgetFen,
          },
        ]
      : [];
    return [...ownedEntries, ...recEntries, ...outfitEntry];
  }, [garments, cleanProducts, targetOutfit]);

  const slotItems = useMemo(
    () =>
      mirrorSlot === 'full_outfit'
        ? allSwitchableItems.slice(0, 8)
        : allSwitchableItems.filter((item) => item.slot === mirrorSlot),
    [allSwitchableItems, mirrorSlot],
  );

  const activeMirrorItem =
    allSwitchableItems.find((i) => i.id === activeMirrorItemId) ||
    slotItems[0] ||
    allSwitchableItems[0];

  // Pieces included in the current full-outfit photo try-on
  const currentOutfitPieces = useMemo<SwitchableGarment[]>(() => {
    const rawItems = targetOutfit?.items || [];
    if (rawItems.length > 0) {
      return rawItems.map((it) => {
        const matched = allSwitchableItems.find(
          (g) => g.id === it.refId || g.name === it.name.replace(/^体验\s*·\s*/, ''),
        );
        return {
          id: it.refId,
          name: it.name.replace(/^体验\s*·\s*/, ''),
          slot: it.slot,
          source: it.source === 'owned' ? 'owned' : 'taobao',
          imageUrl: it.imageUrl || matched?.imageUrl || '/assets/garments/oat.png',
          priceFen: it.priceFen ?? 0,
        };
      });
    }
    const slots: GarmentCategory[] = ['coat', 'top', 'bottom', 'shoes', 'bag'];
    return slots
      .map((sl) => allSwitchableItems.find((g) => g.source === 'owned' && g.slot === sl))
      .filter((x): x is SwitchableGarment => Boolean(x));
  }, [targetOutfit, allSwitchableItems]);

  const activeProductForSize =
    cleanProducts.find((p) => p.id === activeMirrorItem?.id) ||
    targetProduct ||
    cleanProducts[0];

  const handleSelectMirrorGarment = async (item: SwitchableGarment) => {
    setActiveMirrorItemId(item.id);

    const payload = {
      referenceImageUrl: item.imageUrl,
      slot: item.slot,
      itemId: item.id,
      prompt: lastMirrorPrompt || undefined,
    };

    if (controllerRef.current) {
      try {
        await controllerRef.current.setGarment(payload);
        if (sessionIdRef.current) {
          await muse2Client.switchRealtimeTryonGarment(
            sessionIdRef.current,
            payload,
            sessionModeRef.current,
          );
        }
      } catch {
        const message = '这件衣服未成功发送到 AI 换装服务，请换一张可读取的衣服图片后重试';
        setMirrorError(message);
        onNotify(message);
      }
    }
  };

  const handleApplyMirrorPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setLastMirrorPrompt(trimmed);
    setMirrorPrompt('');

    if (trimmed.includes('休闲') || trimmed.includes('外套')) {
      const coat = allSwitchableItems.find((i) => i.slot === 'coat' && i.id !== activeMirrorItem?.id);
      if (coat) {
        setMirrorSlot('coat');
        setActiveMirrorItemId(coat.id);
      }
    } else if (trimmed.includes('西裤') || trimmed.includes('下装')) {
      const bottom = allSwitchableItems.find((i) => i.slot === 'bottom');
      if (bottom) {
        setMirrorSlot('bottom');
        setActiveMirrorItemId(bottom.id);
      }
    }

    if (controllerRef.current) {
      await controllerRef.current
        .setGarment({
          referenceImageUrl: activeMirrorItem?.imageUrl,
          prompt: trimmed,
          slot: mirrorSlot,
          itemId: activeMirrorItem?.id,
        })
        .catch(() => {});
    }
    onNotify(`已按「${trimmed}」调整试穿造型`);
  };

  const handleToggleCamera = async () => {
    if (mirrorStatus === 'live' || mirrorStatus === 'connecting') {
      await releaseMirrorSession();
      setMirrorStatus('safe_preview');
      onNotify('已关闭实时摄像头');
      return;
    }

    setMirrorError('');
    setMirrorStatus('connecting');
    setMirrorStage('检查衣服图片…');
    const abort = new AbortController();
    mirrorAbortRef.current = abort;
    const timeout = setTimeout(() => abort.abort('timeout'), 90000);
    try {
      // Validate the actual garment before allocating a paid session.
      const reference = await resolveReferenceImage({ referenceImageUrl: activeMirrorItem?.imageUrl }, undefined, abort.signal);
      if (abort.signal.aborted) return;
      setMirrorStage('创建 iKawn 换装会话…');
      const created = await muse2Client.createRealtimeTryonSession({
        executionMode: 'live_inference',
        liveQuotaConfirmed: true,
        cameraConsent: true,
        capability: 'tryon',
        slot: mirrorSlot,
        itemId: activeMirrorItem?.id || null,
        referenceImageUrl: activeMirrorItem?.imageUrl || null,
        prompt: lastMirrorPrompt || null,
      });

      if (created.data.executionMode !== 'live_inference') {
        throw new Error('IKAWN_NOT_CONFIGURED');
      }
      if (abort.signal.aborted) {
        await muse2Client.endRealtimeTryonSession(created.data.sessionId, created.data.executionMode).catch(() => {});
        return;
      }
      sessionIdRef.current = created.data.sessionId;
      sessionModeRef.current = created.data.executionMode;

      const controller = await startIkawnMirrorSession({
        executionMode: created.data.executionMode,
        liveQuotaConfirmed: created.data.liveQuotaConfirmed,
        cameraConsent: true,
        capability: created.data.capability,
        sdkUrl: created.data.sdkUrl,
        sessionToken: created.data.sessionToken,
        sdkSession: created.data.sdkSession,
        signal: abort.signal,
        onStage: (stage) => {
          const labels: Record<string, string> = {
            creating_session: '正在分配换装服务…', session_created: '换装会话已创建…',
            connecting_stream: '连接 AI 视频服务…', transport_ready: '视频通道已连接…',
            input_ready: '摄像头已接通，准备上传衣服…', output_connected: 'AI 视频已连接…',
            uploading_reference: '上传所选衣服图片…', applying_prompt: '应用换装指令…',
            reference_accepted: '衣服图片已接收…', prompt_accepted: '换装指令已接收…',
            waiting_for_frames: '等待 AI 换装画面…',
          };
          if (!abort.signal.aborted) setMirrorStage(labels[stage] || '等待 AI 视频服务…');
        },
        onQueue: (position) => { if (!abort.signal.aborted) setMirrorStage(position == null ? '等待服务空位…' : `正在排队，位置 ${position}`); },
        onError: () => { if (!abort.signal.aborted) setMirrorError('AI 视频服务报告连接异常，请取消本次连接后重试'); },
        initialPayload: {
          referenceImage: reference,
          referenceImageUrl: activeMirrorItem?.imageUrl,
          prompt: lastMirrorPrompt || undefined,
          slot: mirrorSlot,
          itemId: activeMirrorItem?.id,
        },
        onRemoteStream: (stream) => {
          if (!abort.signal.aborted && videoRef.current) {
            videoRef.current.srcObject = stream;
            void videoRef.current.play().catch(() => {});
          }
        },
      });
      if (abort.signal.aborted) { await controller.release(); return; }
      controllerRef.current = controller;
      setMirrorStatus(controller.mode === 'live_inference' ? 'live' : 'safe_preview');
      setMirrorStage('AI 视频已连接，可点击下方单品切换衣服');
      onNotify(
        controller.mode === 'live_inference'
          ? '实时试衣镜已开启，点击下方单品即可换装'
          : '当前为预览模式，切换下方单品即可查看搭配',
      );
    } catch (error) {
      if (mirrorAbortRef.current !== abort) return;
      await releaseMirrorSession();
      setMirrorStatus('safe_preview');
      const message = abort.signal.reason === 'timeout'
        ? 'AI 换装连接超过 90 秒，已停止。请记录上方最后的连接阶段'
        : error instanceof Error && error.message.startsWith('IKAWN_REFERENCE_')
        ? '所选衣服图片无法读取或不是有效图片，请换一件有图片的上衣再试'
        : error instanceof ApiError ? error.message
        : error instanceof Error && error.name === 'NotAllowedError'
          ? '摄像头权限被拒绝，请在浏览器地址栏允许相机访问'
        : error instanceof Error && error.name === 'NotFoundError'
          ? '未找到摄像头，请检查设备连接'
        : error instanceof Error && error.message === 'IKAWN_NOT_CONFIGURED'
          ? '实时试衣未启用，请检查后端 iKawn 配置'
        : 'iKawn 实时连接失败，请检查浏览器网络与 SDK 连接';
      setMirrorError(message);
      onNotify(message);
    } finally {
      clearTimeout(timeout);
    }
  };

  const personImage =
    personModel === 'upload' && uploadedPreview
      ? uploadedPreview
      : personModel === 'male'
        ? '/assets/models/male.png'
        : '/assets/models/female.png';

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
    const title = activeMirrorItem?.name || targetOutfit?.title || '当前试穿方案';
    const snapId = `snap-${Date.now()}`;
    const snap: CompareLook = {
      id: snapId,
      title,
      cue: activeMirrorItem?.source === 'owned' ? '衣橱搭配' : '刚存快照',
      image: photoPreviewGenerated ? '/images/editorial.jpg' : personImage,
      accentGarment: activeMirrorItem?.imageUrl,
      product: cleanProducts.find((p) => p.id === activeMirrorItem?.id),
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
      <div className="m2-fit-seg" role="tablist" aria-label="试衣间模式">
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
      {mode === 'photo' && photoTryonContent}
      {mode === 'photo' && !photoTryonContent && (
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
                    : personImage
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

            {photoView !== 'split' &&
              (photoScope === 'single' ? (
                activeMirrorItem && (
                  <div className="m2-fitting-garment-pip">
                    <GarmentThumb src={activeMirrorItem.imageUrl} alt={activeMirrorItem.name} />
                    <small>{activeMirrorItem.name}</small>
                  </div>
                )
              ) : (
                currentOutfitPieces.length > 0 && (
                  <div className="m2-fitting-outfit-pip" aria-label={`当前整套共 ${currentOutfitPieces.length} 件单品`}>
                    <div className="m2-fitting-outfit-pip-thumbs">
                      {currentOutfitPieces.slice(0, 3).map((piece) => (
                        <div className="m2-fitting-outfit-pip-thumb" key={piece.id}>
                          <GarmentThumb src={piece.imageUrl} alt={piece.name} />
                        </div>
                      ))}
                    </div>
                    <small>整套 {currentOutfitPieces.length} 件</small>
                  </div>
                )
              ))}
          </div>

          {/* Preview & Pick Garments to Try On (consistent with Realtime Mirror) */}
          <div className="m2-fit-preview-section">
            <div className="m2-fit-preview-head">
              <span>
                {photoScope === 'outfit'
                  ? `本次试穿搭配（${currentOutfitPieces.length} 件）`
                  : '选择要替换试穿的单品'}
              </span>
              {photoScope === 'outfit' && (
                <small>点任意单品可单独替换</small>
              )}
            </div>

            {photoScope === 'single' && (
              <div className="m2-fit-slot-row" role="tablist" aria-label="按品类选择单品">
                {MIRROR_SLOTS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="tab"
                    aria-selected={mirrorSlot === s.id}
                    className={mirrorSlot === s.id ? 'active' : ''}
                    onClick={() => setMirrorSlot(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            <div className="m2-fit-garment-rail" aria-label="预览试穿衣物">
              {(photoScope === 'outfit' ? currentOutfitPieces : slotItems).map((item) => {
                const isSelected =
                  photoScope === 'single' && activeMirrorItem?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`m2-fit-garment-card${isSelected ? ' active' : ''}`}
                    onClick={() => {
                      if (photoScope === 'outfit') {
                        setPhotoScope('single');
                        if (item.slot !== 'full_outfit') setMirrorSlot(item.slot);
                      }
                      void handleSelectMirrorGarment(item);
                    }}
                  >
                    <div className="m2-fit-garment-thumb">
                      <GarmentThumb src={item.imageUrl} alt={item.name} cover={item.source !== 'owned'} />
                    </div>
                    <strong>{item.name}</strong>
                    <span>{item.source === 'owned' ? '衣橱' : '推荐'}</span>
                  </button>
                );
              })}
            </div>
          </div>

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
                  onClick={() => setPhotoScope('outfit')}
                >
                  穿整套
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={photoScope === 'single'}
                  className={photoScope === 'single' ? 'active' : ''}
                  onClick={() => setPhotoScope('single')}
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
                  onOpenLegacyLiveTryon();
                  return;
                }
                onNotify('当前为演示模式，请连接照片试穿服务后生成真实结果');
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
        <div className="m2-fit-panel">
          {mirrorStage && <p role="status" aria-live="polite">{mirrorStage}</p>}
          {mirrorError && <p role="alert">{mirrorError}</p>}
          <div className="m2-fitting-stage">
            <video ref={videoRef} autoPlay playsInline muted
              style={{ display: mirrorStatus === 'live' ? undefined : 'none' }} />
            {mirrorStatus !== 'live' && (
              <img className="m2-fit-stage-img" src={personImage} alt="试穿预览" />
            )}

            <div className="m2-fit-stage-topbar">
              <button
                type="button"
                className={`m2-fit-cam-pill${mirrorStatus === 'live' ? ' live' : ''}`}
                aria-busy={mirrorStatus === 'connecting'}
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

            {activeMirrorItem && (
              <div className="m2-fitting-garment-pip">
                <GarmentThumb src={activeMirrorItem.imageUrl} alt={activeMirrorItem.name} cover />
                <small>{activeMirrorItem.name}</small>
              </div>
            )}
          </div>

          {/* Clean Category Filter + Horizontal Garment Strip */}
          <div className="m2-fit-slot-row" role="tablist" aria-label="按品类换装">
            {MIRROR_SLOTS.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={mirrorSlot === s.id}
                className={mirrorSlot === s.id ? 'active' : ''}
                onClick={() => setMirrorSlot(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="m2-fit-garment-rail" aria-label="点击切换试穿单品">
            {slotItems.map((item) => {
              const isSelected = activeMirrorItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`m2-fit-garment-card${isSelected ? ' active' : ''}`}
                  onClick={() => void handleSelectMirrorGarment(item)}
                >
                  <div className="m2-fit-garment-thumb">
                    <GarmentThumb src={item.imageUrl} alt={item.name} cover />
                  </div>
                  <strong>{item.name}</strong>
                  <span>{item.source === 'owned' ? '衣橱' : '推荐'}</span>
                </button>
              );
            })}
          </div>

          {/* Lightweight 1-Line Prompt Adjust Bar */}
          <div className="m2-fit-adjust-box">
            <div className="m2-fit-quick-chips">
              {QUICK_MIRROR_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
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
                placeholder="说一句想怎么调，比如：换件宽松外套…"
                value={mirrorPrompt}
                onChange={(e) => setMirrorPrompt(e.target.value)}
              />
              <button type="submit" aria-label="应用微调" disabled={!mirrorPrompt.trim()}>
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
                if (chosenLook.product) {
                  setActiveMirrorItemId(chosenLook.product.id);
                }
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
