import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Columns2,
  Mic,
  Power,
  Ruler,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Video,
} from 'lucide-react';
import {
  formatFenYuan,
  type FittingRoomMode,
  type GarmentCategory,
  type MuseGarment,
  type MuseOutfit,
  type MuseProduct,
  type RealtimeTryOnExecutionMode,
  type VirtualCartItem,
} from '../types/muse2.ts';
import type { Muse2Client } from '../api/muse2Client.ts';
import {
  startIkawnMirrorSession,
  type ActiveMirrorSessionController,
} from './ikawnAdapter.ts';
import { CATEGORY_LABELS } from './muse2Fixtures.ts';
import { GarmentThumb } from './GarmentThumb.tsx';
import { MuseSheet } from './MuseSheet.tsx';

const QUICK_MIRROR_PROMPTS = [
  '太正式了，换件更松弛休闲的外套',
  '把下装换成高腰垂感阔腿西裤',
  '保留内搭，叠穿深棕色短款皮夹克',
  '换成适合下午小雨的通勤造型',
];

interface SwitchableGarment {
  id: string;
  name: string;
  slot: GarmentCategory | 'full_outfit';
  source: 'owned' | 'taobao' | 'lumi_outfit';
  imageUrl: string;
  priceFen: number | null;
}

const MIRROR_SLOTS: ReadonlyArray<{ id: GarmentCategory | 'full_outfit'; label: string }> = [
  { id: 'coat', label: '外套' },
  { id: 'top', label: '上装' },
  { id: 'bottom', label: '下装' },
  { id: 'shoes', label: '鞋履' },
  { id: 'full_outfit', label: '全套' },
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
  onNotify: (msg: string) => void;
}

export function FittingRoomOverlay({
  open,
  initialMode = 'photo',
  targetProduct,
  targetOutfit,
  garments,
  products,
  virtualCart,
  ikawnBackendReady,
  seedreamBackendReady,
  muse2Client,
  onClose,
  onToggleCartCompare,
  onAddProductToCart,
  onOpenSizeConsultant,
  onAskLumi,
  onOpenLegacyLiveTryon,
  onNotify,
}: FittingRoomOverlayProps) {
  const [mode, setMode] = useState<FittingRoomMode>(initialMode);
  const [personModel, setPersonModel] = useState<'female' | 'male' | 'upload'>('female');
  const [uploadedPreview, setUploadedPreview] = useState('');
  const [photoScope, setPhotoScope] = useState<'outfit' | 'single'>('outfit');
  const [photoConsent, setPhotoConsent] = useState(false);
  const [showBeforePhoto, setShowBeforePhoto] = useState(false);
  const [photoPreviewGenerated, setPhotoPreviewGenerated] = useState(false);

  // iKawn Mirror Realtime State — ALWAYS defaults to Safe Preview (zero quota burn!)
  const [mirrorSlot, setMirrorSlot] = useState<GarmentCategory | 'full_outfit'>(
    targetProduct?.category || 'coat',
  );
  const [activeMirrorItemId, setActiveMirrorItemId] = useState<string>(
    targetProduct?.id || garments[0]?.id || 'oat',
  );
  const [mirrorPrompt, setMirrorPrompt] = useState('');
  const [lastMirrorPrompt, setLastMirrorPrompt] = useState('');
  const [liveQuotaOptIn, setLiveQuotaOptIn] = useState(false);
  const [cameraConsent, setCameraConsent] = useState(false);
  const [mirrorStatus, setMirrorStatus] = useState<'idle' | 'safe_preview' | 'connecting' | 'live'>('safe_preview');
  const [mirrorNotice, setMirrorNotice] = useState(
    '默认处于「安全预览 · 零额度消耗」模式：可自由切换衣橱单品、淘宝商品、口令微调与虚拟购物车，不会调用计费推理。',
  );
  const [switchHistory, setSwitchHistory] = useState<string[]>([]);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controllerRef = useRef<ActiveMirrorSessionController | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const sessionModeRef = useRef<RealtimeTryOnExecutionMode>('safe_preview');

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      if (targetProduct) {
        setMirrorSlot(targetProduct.category || 'coat');
        setActiveMirrorItemId(targetProduct.id);
      }
    }
  }, [open, initialMode, targetProduct]);

  const releaseMirrorSession = async () => {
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

  // Explicit teardown on modal close, mode switch away from realtime, or unmount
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

  const allSwitchableItems = useMemo<SwitchableGarment[]>(() => {
    const ownedEntries = garments
      .filter((g) => g.lifecycleState !== 'archived')
      .map((g) => ({
        id: g.id,
        name: g.name,
        slot: g.category as GarmentCategory | 'full_outfit',
        source: 'owned' as const,
        imageUrl: g.imageUrl || '/assets/garments/oat.png',
        priceFen: 0,
      }));
    const taobaoEntries = products.map((p) => ({
      id: p.id,
      name: p.title,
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
    return [...taobaoEntries, ...ownedEntries, ...outfitEntry];
  }, [garments, products, targetOutfit]);

  const slotItems = useMemo(
    () =>
      mirrorSlot === 'full_outfit'
        ? allSwitchableItems.slice(0, 6)
        : allSwitchableItems.filter((item) => item.slot === mirrorSlot),
    [allSwitchableItems, mirrorSlot],
  );

  const activeMirrorItem =
    allSwitchableItems.find((i) => i.id === activeMirrorItemId) ||
    slotItems[0] ||
    allSwitchableItems[0];

  const activeProductForSize =
    products.find((p) => p.id === activeMirrorItem?.id) || targetProduct || products[0];

  const handleSelectMirrorGarment = async (item: SwitchableGarment) => {
    setActiveMirrorItemId(item.id);
    setSwitchHistory((prev) => [
      `${item.source === 'owned' ? '衣橱' : '淘宝'} · ${item.name.slice(0, 12)}`,
      ...prev.filter((x) => !x.includes(item.name.slice(0, 12))),
    ].slice(0, 6));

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
        setMirrorNotice('单品切换指令已回落至安全预览状态。');
      }
    }
  };

  const handleApplyMirrorPrompt = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setLastMirrorPrompt(trimmed);
    setMirrorPrompt('');

    if (trimmed.includes('休闲') || trimmed.includes('皮衣')) {
      const leather = products.find((p) => p.id === 'prod-brown-leather');
      if (leather) {
        setMirrorSlot('coat');
        setActiveMirrorItemId(leather.id);
      }
    } else if (trimmed.includes('西裤')) {
      setMirrorSlot('bottom');
      setActiveMirrorItemId('trouser');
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
    onNotify(`试衣镜已响应口令：「${trimmed}」`);
  };

  const handleToggleLiveIkawn = async () => {
    if (mirrorStatus === 'live') {
      await releaseMirrorSession();
      setMirrorStatus('safe_preview');
      setMirrorNotice('已主动释放 iKawn Mirror 会话与摄像头资源，切回安全预览模式。');
      return;
    }
    if (!liveQuotaOptIn || !cameraConsent) {
      setMirrorNotice('请先同时勾选「开启真实 iKawn 实时推理（消耗额度）」与「授权前置摄像头」后再启动。');
      return;
    }

    setMirrorStatus('connecting');
    try {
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

      sessionIdRef.current = created.data.sessionId;
      sessionModeRef.current = created.data.executionMode;

      const controller = await startIkawnMirrorSession({
        executionMode: created.data.executionMode,
        liveQuotaConfirmed: created.data.liveQuotaConfirmed,
        cameraConsent: true,
        capability: created.data.capability,
        sdkUrl: created.data.sdkUrl,
        sessionToken: created.data.sessionToken,
        initialPayload: {
          referenceImageUrl: activeMirrorItem?.imageUrl,
          prompt: lastMirrorPrompt || undefined,
          slot: mirrorSlot,
          itemId: activeMirrorItem?.id,
        },
        onRemoteStream: (stream) => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            void videoRef.current.play().catch(() => {});
          }
        },
      });
      controllerRef.current = controller;
      setMirrorStatus(controller.mode === 'live_inference' ? 'live' : 'safe_preview');
      setMirrorNotice(
        controller.mode === 'live_inference'
          ? 'iKawn Mirror 实时试衣镜已连接，切换下方单品将调用 live.set({ referenceImage }) 连续换装。'
          : created.notice || '后端 iKawn Mirror 实时推理未开启，当前保持安全预览模式（零额度消耗）。',
      );
    } catch {
      setMirrorStatus('safe_preview');
      setMirrorNotice('摄像头或 iKawn 实时会话暂不可用，已安全切回预览模式并释放资源。');
    }
  };

  const selectedCartItems = virtualCart.filter((c) => c.selectedForCompare);
  const topCartPick = [...virtualCart]
    .filter((c) => c.source === 'taobao')
    .sort((a, b) => (b.wardrobeGainCount || 0) - (a.wardrobeGainCount || 0))[0];

  const personImage =
    personModel === 'upload' && uploadedPreview
      ? uploadedPreview
      : personModel === 'male'
        ? '/assets/models/male.png'
        : '/assets/models/female.png';

  const compareSnapshots = useMemo(() => {
    const base = [
      {
        id: 'cmp-1',
        title: targetOutfit?.title || '燕麦西装 + 垂感西裤（纯衣橱）',
        badge: '已有 ¥0',
        gain: '衣橱主力套',
        image: '/assets/models/female.png',
        accentGarment: '/assets/garments/oat.png',
        product: undefined as MuseProduct | undefined,
      },
      {
        id: 'cmp-2',
        title: products[0]?.title.slice(0, 14) || '深棕短款皮夹克',
        badge: formatFenYuan(products[0]?.priceFen),
        gain: `+${products[0]?.wardrobeGain.unlockedOutfitCount || 8} 套新穿搭`,
        image: '/images/city.jpg',
        accentGarment: products[0]?.imageUrls[0] || '/assets/garments/navy.png',
        product: products[0],
      },
      {
        id: 'cmp-3',
        title: products[2]?.title.slice(0, 14) || '蓝白细条纹衬衫',
        badge: formatFenYuan(products[2]?.priceFen),
        gain: `+${products[2]?.wardrobeGain.unlockedOutfitCount || 9} 套新穿搭`,
        image: '/images/editorial.jpg',
        accentGarment: products[2]?.imageUrls[0] || '/images/knit.jpg',
        product: products[2],
      },
      {
        id: 'cmp-4',
        title: products[5]?.title.slice(0, 14) || '鼠尾草绿冲锋衣',
        badge: formatFenYuan(products[5]?.priceFen),
        gain: `+${products[5]?.wardrobeGain.unlockedOutfitCount || 6} 套新穿搭`,
        image: '/images/denim.jpg',
        accentGarment: products[5]?.imageUrls[0] || '/images/denim.jpg',
        product: products[5],
      },
    ];
    return base;
  }, [products, targetOutfit]);

  return (
    <MuseSheet
      open={open}
      fullHeight
      title="虚拟试衣间"
      subtitle="三模式共享工作区 · 视觉参考不替代真实尺码判断"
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
      {/* 3-Mode Switcher */}
      <div className="m2-rail" role="tablist" aria-label="试衣间模式" style={{ marginBottom: 12 }}>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'photo'}
          className={`m2-pill wine-active${mode === 'photo' ? ' active' : ''}`}
          onClick={() => setMode('photo')}
        >
          <Sparkles size={12} />
          高清照片 Seedream
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'realtime'}
          className={`m2-pill wine-active${mode === 'realtime' ? ' active' : ''}`}
          onClick={() => setMode('realtime')}
        >
          <Video size={12} />
          实时试衣 iKawn Mirror
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'compare'}
          className={`m2-pill wine-active${mode === 'compare' ? ' active' : ''}`}
          onClick={() => setMode('compare')}
        >
          <Columns2 size={12} />
          多套对比 ({compareSnapshots.length})
        </button>
      </div>

      {/* Truthful Visual-vs-Fit Boundary Link */}
      <div className="m2-alert-bar" style={{ marginTop: 0, marginBottom: 12 }}>
        <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 1 }} />
        <div style={{ flex: 1 }}>
          <span>视觉试穿仅用于审美、配色与廓形氛围判断，松紧合身度请以成衣尺码差值为准。</span>{' '}
          <button
            type="button"
            className="m2-link-btn"
            style={{ display: 'inline', padding: 0, textDecoration: 'underline' }}
            onClick={() => onOpenSizeConsultant(activeProductForSize)}
          >
            打开尺码顾问对比 M/L/XL →
          </button>
        </div>
      </div>

      {/* MODE 1: High-Res Photo Seedream */}
      {mode === 'photo' && (
        <div>
          <div className="m2-fitting-stage">
            <img
              src={showBeforePhoto ? personImage : photoPreviewGenerated ? '/images/editorial.jpg' : personImage}
              alt={photoPreviewGenerated && !showBeforePhoto ? '高清试穿示例效果' : '待试穿人物参考图'}
            />
            <span
              className="m2-badge ink"
              style={{ position: 'absolute', left: 12, top: 12 }}
            >
              {seedreamBackendReady ? 'Seedream 云端可用' : 'Seedream 离线示例 · 未计费'}
            </span>
            {photoPreviewGenerated && (
              <button
                type="button"
                className="m2-btn sm secondary"
                style={{ position: 'absolute', right: 12, top: 12 }}
                onClick={() => setShowBeforePhoto((v) => !v)}
              >
                {showBeforePhoto ? '看试穿效果' : '对比人物原图'}
              </button>
            )}
            {activeMirrorItem && (
              <div className="m2-fitting-garment-pip">
                <GarmentThumb src={activeMirrorItem.imageUrl} alt={activeMirrorItem.name} />
                <small>{activeMirrorItem.name}</small>
              </div>
            )}
          </div>

          <div className="m2-rail" aria-label="人物选择">
            {(
              [
                ['female', 'AI 女模特示例'],
                ['male', 'AI 男模特示例'],
                ['upload', '我的全身照'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`m2-pill${personModel === key ? ' active' : ''}`}
                onClick={() => setPersonModel(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {personModel === 'upload' && (
            <label
              className="m2-btn secondary full"
              style={{ marginTop: 6, marginBottom: 10, cursor: 'pointer' }}
            >
              <Camera size={14} />
              {uploadedPreview ? '更换本地全身照' : '选择本地正面全身照'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                style={{ display: 'none' }}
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

          <div className="m2-rail" aria-label="试穿范围" style={{ marginTop: 6 }}>
            <button
              type="button"
              className={`m2-pill${photoScope === 'outfit' ? ' active' : ''}`}
              onClick={() => setPhotoScope('outfit')}
            >
              整套试穿（以原图重新生成）
            </button>
            <button
              type="button"
              className={`m2-pill${photoScope === 'single' ? ' active' : ''}`}
              onClick={() => setPhotoScope('single')}
            >
              单件替换试穿
            </button>
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 8,
              fontSize: 11,
              color: 'var(--m2-ink-soft)',
              lineHeight: 1.6,
              margin: '10px 0 12px',
            }}
          >
            <input
              type="checkbox"
              checked={photoConsent}
              onChange={(e) => setPhotoConsent(e.target.checked)}
              style={{ marginTop: 3, accentColor: 'var(--m2-wine)' }}
            />
            <span>
              我确认有权使用所选人物图片，理解试穿结果仅作视觉审美参考，不承诺物理尺码合身。
            </span>
          </label>

          <div className="m2-btn-row stretch">
            <button
              type="button"
              className="m2-btn wine"
              disabled={!photoConsent}
              onClick={() => {
                if (seedreamBackendReady && onOpenLegacyLiveTryon) {
                  onOpenLegacyLiveTryon();
                  return;
                }
                setPhotoPreviewGenerated(true);
                setShowBeforePhoto(false);
                onNotify('已加载离线示例效果预览（未消耗 Seedream 生图额度）');
              }}
            >
              <Sparkles size={14} />
              {seedreamBackendReady ? '前往 Seedream 云端生成' : '查看示例上身效果（零计费）'}
            </button>
            <button
              type="button"
              className="m2-btn secondary"
              onClick={() => setMode('compare')}
            >
              加入多套对比
            </button>
          </div>
        </div>
      )}

      {/* MODE 2: Realtime Try-On (iKawn Mirror with Safe Preview Default & Virtual Cart) */}
      {mode === 'realtime' && (
        <div>
          <div className="m2-fitting-stage">
            {mirrorStatus === 'live' ? (
              <video ref={videoRef} autoPlay playsInline muted />
            ) : (
              <img src={personImage} alt="iKawn Mirror 安全预览舞台" />
            )}
            <div
              style={{
                position: 'absolute',
                left: 12,
                top: 12,
                right: 12,
                display: 'flex',
                justifyContent: 'space-between',
                gap: 6,
              }}
            >
              <span className={`m2-badge ${mirrorStatus === 'live' ? 'wine' : 'sage'}`}>
                {mirrorStatus === 'live'
                  ? 'iKawn Mirror · 实时推理中'
                  : 'iKawn Mirror · 安全预览（零额度消耗）'}
              </span>
              {mirrorStatus === 'live' && (
                <button
                  type="button"
                  className="m2-btn sm primary"
                  onClick={() => void handleToggleLiveIkawn()}
                >
                  <Power size={12} />
                  结束释放
                </button>
              )}
            </div>

            {activeMirrorItem && (
              <div className="m2-fitting-garment-pip">
                <GarmentThumb src={activeMirrorItem.imageUrl} alt={activeMirrorItem.name} />
                <small>{activeMirrorItem.name}</small>
                <span style={{ fontSize: 9, color: 'var(--m2-wine)', fontWeight: 600 }}>
                  {activeMirrorItem.source === 'owned' ? '衣橱已有' : formatFenYuan(activeMirrorItem.priceFen)}
                </span>
              </div>
            )}
          </div>

          <div className="m2-alert-bar sage" style={{ marginTop: 0 }}>
            <Video size={14} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>{mirrorNotice}</span>
          </div>

          {/* Continuous Garment Switcher across Slots */}
          <div className="m2-section-bar" style={{ marginTop: 10 }}>
            <h2 style={{ fontSize: 14 }}>连续换装槽位（live.set 切换）</h2>
            <span style={{ fontSize: 11, color: 'var(--m2-muted)' }}>衣橱 + 淘宝 + Lumi</span>
          </div>
          <div className="m2-rail" aria-label="换装品类槽位">
            {MIRROR_SLOTS.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`m2-pill${mirrorSlot === s.id ? ' active' : ''}`}
                onClick={() => setMirrorSlot(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="m2-mixed-strip" aria-label="可切换服装列表" style={{ marginBottom: 10 }}>
            {slotItems.map((item) => {
              const isSelected = activeMirrorItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => void handleSelectMirrorGarment(item)}
                  style={{
                    flex: 'none',
                    width: 96,
                    padding: 6,
                    borderRadius: 13,
                    border: `1.5px solid ${isSelected ? 'var(--m2-wine)' : 'var(--m2-line)'}`,
                    background: isSelected ? 'var(--m2-wine-soft)' : 'var(--m2-stone)',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ height: 68 }}>
                    <GarmentThumb src={item.imageUrl} alt={item.name} />
                  </div>
                  <strong
                    style={{
                      display: 'block',
                      fontSize: 10,
                      marginTop: 5,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {item.name}
                  </strong>
                  <span style={{ fontSize: 9, color: item.source === 'owned' ? 'var(--m2-sage)' : 'var(--m2-wine)', fontWeight: 600 }}>
                    {item.source === 'owned' ? '已有 · ¥0' : `${formatFenYuan(item.priceFen)} 淘宝`}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Voice / Text Prompt Adjustment */}
          <div className="m2-card paper" style={{ padding: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 7 }}>
              <strong style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>
                <Mic size={13} style={{ color: 'var(--m2-wine)' }} />
                实时语音 / 口令微调
              </strong>
              {lastMirrorPrompt && <span className="m2-badge wine">已应用</span>}
            </div>
            <div className="m2-rail" style={{ paddingBottom: 6 }}>
              {QUICK_MIRROR_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="m2-chip-toggle"
                  onClick={() => void handleApplyMirrorPrompt(q)}
                >
                  {q}
                </button>
              ))}
            </div>
            <form
              style={{ display: 'flex', gap: 7, marginTop: 6 }}
              onSubmit={(e) => {
                e.preventDefault();
                void handleApplyMirrorPrompt(mirrorPrompt);
              }}
            >
              <input
                className="m2-input"
                aria-label="输入试衣镜微调指令"
                placeholder="例如：太正式了换件休闲的…"
                value={mirrorPrompt}
                onChange={(e) => setMirrorPrompt(e.target.value)}
              />
              <button type="submit" className="m2-btn primary">
                调整
              </button>
            </form>
            {!!switchHistory.length && (
              <p className="m2-subtitle" style={{ marginTop: 7, fontSize: 10 }}>
                本次连续试穿轨迹：{switchHistory.join(' → ')}
              </p>
            )}
          </div>

          {/* Pre-Purchase Virtual Shopping Cart */}
          <section className="m2-card featured" aria-label="购物前虚拟购物车">
            <div className="m2-card-head" style={{ marginBottom: 8 }}>
              <div>
                <span className="m2-eyebrow">VIRTUAL CART · 购物前虚拟购物车</span>
                <h3 style={{ fontSize: 14 }}>多件候选连试 &amp; 购买优先级建议</h3>
              </div>
              <span className="m2-badge wine m2-tabular">
                <ShoppingBag size={11} />
                已勾选 {selectedCartItems.length}/{virtualCart.length}
              </span>
            </div>

            <div style={{ display: 'grid', gap: 7 }}>
              {virtualCart.map((cartItem) => (
                <div
                  key={cartItem.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 9,
                    padding: 8,
                    borderRadius: 12,
                    background: 'var(--m2-paper)',
                    border: '1px solid var(--m2-line)',
                  }}
                >
                  <button
                    type="button"
                    aria-label={`勾选对比 ${cartItem.name}`}
                    className={`m2-milestone-dot${cartItem.selectedForCompare ? ' done' : ''}`}
                    style={{ marginTop: 0 }}
                    onClick={() => onToggleCartCompare(cartItem.id)}
                  >
                    <Check size={11} />
                  </button>
                  <div style={{ width: 40, height: 40, flexShrink: 0 }}>
                    <GarmentThumb src={cartItem.imageUrl} alt={cartItem.name} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong style={{ display: 'block', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {cartItem.name}
                    </strong>
                    <small style={{ fontSize: 10, color: 'var(--m2-muted)' }}>
                      {cartItem.source === 'owned'
                        ? '已有参照单品 · ¥0'
                        : `${formatFenYuan(cartItem.priceFen)} · +${cartItem.wardrobeGainCount || 6} 套新穿搭`}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="m2-btn sm secondary"
                    onClick={() => {
                      const rawId = cartItem.id.replace(/^cart-(?:owned-)?/, '');
                      const matched =
                        allSwitchableItems.find((item) => item.id === rawId) ||
                        allSwitchableItems.find((item) => item.name.includes(cartItem.name.slice(0, 4)));
                      const nextItem = matched || {
                        id: cartItem.id,
                        name: cartItem.name,
                        slot: cartItem.slot,
                        source: cartItem.source,
                        imageUrl: cartItem.imageUrl,
                        priceFen: cartItem.priceFen,
                      };
                      setMirrorSlot(nextItem.slot);
                      void handleSelectMirrorGarment(nextItem);
                    }}
                  >
                    试穿
                  </button>
                </div>
              ))}
            </div>

            {topCartPick && (
              <p className="m2-subtitle" style={{ marginTop: 9, color: 'var(--m2-ink-soft)' }}>
                <strong>Lumi 优先级点评：</strong>
                优先考虑「{topCartPick.name}」（{formatFenYuan(topCartPick.priceFen)}，衣橱增益 +{topCartPick.wardrobeGainCount} 套），性价比与实穿复用率最高。
              </p>
            )}

            <div className="m2-btn-row stretch">
              <button
                type="button"
                className="m2-btn sm primary"
                onClick={() => setMode('compare')}
              >
                对比已选 {selectedCartItems.length} 件
              </button>
              <button
                type="button"
                className="m2-btn sm ghost"
                onClick={() => {
                  onClose();
                  onAskLumi(
                    `帮我比较虚拟购物车里的 ${selectedCartItems.map((i) => i.name).join('、')}，按预算和衣橱增益给出购买顺序建议。`,
                  );
                }}
              >
                让 Lumi 排优先级
              </button>
            </div>
          </section>

          {/* Guarded Live iKawn Quota Opt-In (Strictly OFF by default) */}
          <section className="m2-card paper" aria-label="iKawn 真实推理额度保护开关">
            <strong style={{ fontSize: 12, display: 'block', marginBottom: 6 }}>
              高级选项 · 真实 iKawn Mirror 推理开关（默认关闭）
            </strong>
            <label style={{ display: 'flex', gap: 8, fontSize: 11, color: 'var(--m2-ink-soft)', marginBottom: 7 }}>
              <input
                type="checkbox"
                checked={liveQuotaOptIn}
                onChange={(e) => setLiveQuotaOptIn(e.target.checked)}
                style={{ marginTop: 2, accentColor: 'var(--m2-wine)' }}
              />
              <span>开启真实 iKawn 实时推理（消耗额度）</span>
            </label>
            <label style={{ display: 'flex', gap: 8, fontSize: 11, color: 'var(--m2-ink-soft)', marginBottom: 10 }}>
              <input
                type="checkbox"
                checked={cameraConsent}
                onChange={(e) => setCameraConsent(e.target.checked)}
                style={{ marginTop: 2, accentColor: 'var(--m2-wine)' }}
              />
              <span>授权使用本机前置摄像头（关闭窗口或切页时自动断开并释放）</span>
            </label>
            <button
              type="button"
              className="m2-btn full secondary"
              disabled={!liveQuotaOptIn || !cameraConsent || mirrorStatus === 'connecting'}
              onClick={() => void handleToggleLiveIkawn()}
            >
              <Video size={14} />
              {mirrorStatus === 'live'
                ? '停止实时推理并释放摄像头'
                : ikawnBackendReady
                  ? '连接真实 iKawn Mirror 试衣镜'
                  : '检查实时试衣服务（后端未开启时保持安全预览）'}
            </button>
          </section>
        </div>
      )}

      {/* MODE 3: Multi-Look Comparison & History */}
      {mode === 'compare' && (
        <div>
          <p className="m2-subtitle" style={{ marginTop: 0, marginBottom: 12 }}>
            并排对比纯衣橱组合与淘宝候选单品的上身氛围、价格与衣橱增益，避免冲动下单。
          </p>
          <div className="m2-fitting-compare-grid">
            {compareSnapshots.map((snap) => (
              <article className="m2-compare-slot" key={snap.id}>
                <div style={{ position: 'relative' }}>
                  <img src={snap.image} alt={snap.title} />
                  <span
                    className="m2-badge ink"
                    style={{ position: 'absolute', left: 8, top: 8 }}
                  >
                    {snap.badge}
                  </span>
                </div>
                <div style={{ padding: 10 }}>
                  <strong style={{ display: 'block', fontSize: 12, lineHeight: 1.4 }}>{snap.title}</strong>
                  <span className="m2-badge wine" style={{ marginTop: 6 }}>{snap.gain}</span>
                  <div className="m2-btn-row" style={{ marginTop: 8 }}>
                    {snap.product && (
                      <button
                        type="button"
                        className="m2-btn sm secondary"
                        style={{ flex: 1 }}
                        onClick={() => onOpenSizeConsultant(snap.product)}
                      >
                        尺码
                      </button>
                    )}
                    <button
                      type="button"
                      className="m2-btn sm primary"
                      style={{ flex: 1 }}
                      onClick={() => {
                        if (snap.product) onAddProductToCart(snap.product);
                        setMode('realtime');
                        if (snap.product) setActiveMirrorItemId(snap.product.id);
                      }}
                    >
                      连试
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
          <div className="m2-btn-row" style={{ marginTop: 14 }}>
            <button
              type="button"
              className="m2-btn full wine"
              onClick={() => {
                onClose();
                onAskLumi('请帮我对比「深棕短款皮夹克 ¥469」和「蓝白细条纹衬衫 ¥169」，告诉我先买哪一件对衣橱提升最大。');
              }}
            >
              让 Lumi 输出横向选购结论
            </button>
          </div>
        </div>
      )}
    </MuseSheet>
  );
}
