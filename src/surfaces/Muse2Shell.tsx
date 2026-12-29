import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCheck,
  Ruler,
  Sparkles,
  Video,
} from 'lucide-react';
import StyleStudio, { type CanvasLayout } from '../components/StyleStudio.tsx';
import WardrobePicker from '../components/WardrobePicker.tsx';
import { WardrobeSheet } from '../components/MobileChrome.tsx';
import { ItemImage } from '../App.tsx';
import {
  garments as demoLegacyGarments,
  initialOutfit,
  slotNames,
  type Garment,
  type Outfit,
  type Slot,
} from '../data.ts';
import {
  hasSceneChanges,
  hydrateSceneState,
  rememberCurrentScene,
  restoreSceneRecommendation,
  switchScene,
  type SceneState,
} from '../sceneOutfits.ts';
import { createMuse2Client } from '../api/muse2Client.ts';
import type {
  DiscoverFeedItem,
  FitFeedbackTag,
  FitProfile,
  FittingRoomMode,
  GarmentLifecycleState,
  Muse2Tab,
  MuseGarment,
  MuseOutfit,
  MuseProduct,
  ProactiveSchedule,
  StyleGrowthPlan,
  StyleProfile,
  StyleQuizReaction,
  VirtualCartItem,
} from '../types/muse2.ts';
import {
  CATEGORY_LABELS,
  computeWardrobeDiagnosis,
  createInitialDiscoverFeed,
  createInitialFitProfile,
  createInitialMuse2Garments,
  createInitialProducts,
  createInitialSchedules,
  createInitialStyleProfile,
  createInitialVirtualCart,
  createTodayBriefing,
  createTokyoTravelCapsule,
  createWeeklyCalendar,
} from './muse2Fixtures.ts';
import { MuseTabBar } from './MuseTabBar.tsx';
import { TodayHub } from './TodayHub.tsx';
import { DiscoverHub } from './DiscoverHub.tsx';
import { LumiHub } from './LumiHub.tsx';
import { WardrobeHub } from './WardrobeHub.tsx';
import { PersonalStyling, StylingLook } from './PersonalStyling.tsx';
import { demoStyling, hasStyling, stylingOutfit } from '../personalStyling.ts';
import { ProfileHub } from './ProfileHub.tsx';
import { FittingRoomOverlay } from './FittingRoomOverlay.tsx';
import { closetLook } from './fittingLook.ts';
import { SizeConsultantModal } from './SizeConsultantModal.tsx';
import { ProductAfterBuyingSheet } from './ProductAfterBuyingSheet.tsx';
import './surfaces.css';

type DemoScreen = Muse2Tab | 'outfit';

function toLegacyGarment(g: MuseGarment): Garment {
  const existing = demoLegacyGarments.find((x) => x.id === g.id);
  if (existing) return existing;
  return {
    id: g.id,
    name: g.name,
    en: g.brand || 'From your wardrobe',
    category: CATEGORY_LABELS[g.category] as Garment['category'],
    color: g.color || '自选',
    price: g.purchasePriceFen ? Math.round(g.purchasePriceFen / 100) : 0,
    image: g.imageUrl,
    owned: true,
    reason: g.fitNotes || '来自你的数字衣橱',
    style: '我的风格',
    material: g.material || '待补充',
  };
}

function parseInitialTab(): Muse2Tab {
  const raw = new URLSearchParams(location.search).get('screen');
  if (raw === 'discover') return 'discover';
  if (raw === 'lumi' || raw === 'ai') return 'lumi';
  if (raw === 'wardrobe' || raw === 'closet') return 'wardrobe';
  if (raw === 'profile' || raw === 'mine') return 'profile';
  return 'today';
}

export interface Muse2DemoShellProps {
  canReturnToLive: boolean;
  onReconnect: () => void;
}

export function Muse2DemoShell({
  canReturnToLive,
  onReconnect,
}: Muse2DemoShellProps) {
  const muse2Client = useMemo(() => createMuse2Client({ api: null, capabilities: null }), []);
  const [screen, setScreen] = useState<DemoScreen>(parseInitialTab);
  const [sceneState, setSceneState] = useState<SceneState & { locks: Slot[]; confirmedLook?: { day: string; signature: string } }>(() =>
    hydrateSceneState({
      outfit: { ...initialOutfit },
      scene: '轻松日常',
      locks: [],
    }),
  );

  // Core 6 Business Objects State
  const [garments, setGarments] = useState<MuseGarment[]>(() => createInitialMuse2Garments());
  const [products] = useState<MuseProduct[]>(() => createInitialProducts());
  const [discoverFeed] = useState<DiscoverFeedItem[]>(() => createInitialDiscoverFeed(createInitialProducts()));
  const [savedDiscoverIds, setSavedDiscoverIds] = useState<string[]>([
    'feed-commute-fusion',
    'feed-vintage-fusion',
    'feed-prod-striped',
    'feed-prod-leather',
  ]);
  const [briefingBundle] = useState(() => createTodayBriefing());
  const [weeklyCalendar] = useState(() => createWeeklyCalendar());
  const [travelCapsule] = useState(() => createTokyoTravelCapsule());
  const [styleProfile, setStyleProfile] = useState<StyleProfile>(() => createInitialStyleProfile());
  const [fitProfile, setFitProfile] = useState<FitProfile>(() => createInitialFitProfile());
  const [schedules, setSchedules] = useState<ProactiveSchedule[]>(() => createInitialSchedules(createInitialProducts()));
  const [virtualCart, setVirtualCart] = useState<VirtualCartItem[]>(() =>
    createInitialVirtualCart(createInitialMuse2Garments(), createInitialProducts()),
  );
  const [recordedWearFeedback, setRecordedWearFeedback] = useState<string[]>([]);
  const [savedLookCount, setSavedLookCount] = useState(3);
  const [dreamBusy, setDreamBusy] = useState(false);
  const [dreamNotice, setDreamNotice] = useState('');

  // Cross-tab & Global Overlays State
  const [lumiPrompt, setLumiPrompt] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerSlot, setPickerSlot] = useState<Slot>('coat');
  const [pickerMode, setPickerMode] = useState<'single' | 'outfit'>('outfit');
  const [addSingleOpen, setAddSingleOpen] = useState(false);
  const [newGarmentName, setNewGarmentName] = useState('');
  const [newGarmentCategory, setNewGarmentCategory] = useState<Slot>('coat');
  const [newGarmentColor, setNewGarmentColor] = useState('燕麦色');

  const [fittingRoom, setFittingRoom] = useState<{
    open: boolean;
    mode: FittingRoomMode;
    product?: MuseProduct | null;
    outfit?: MuseOutfit | null;
    alternatives?: MuseOutfit[];
  }>({ open: false, mode: 'photo' });

  const [sizeModal, setSizeModal] = useState<{
    open: boolean;
    product?: MuseProduct | null;
  }>({ open: false });

  const [afterBuyingSheet, setAfterBuyingSheet] = useState<{
    open: boolean;
    product: MuseProduct | null;
  }>({ open: false, product: null });

  const [toast, setToast] = useState('');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scroller = useRef<HTMLDivElement>(null);

  const notify = (message: string) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 3200);
  };

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  useEffect(() => {
    scroller.current?.scrollTo({ top: 0, behavior: 'instant' });
    const url = new URL(location.href);
    url.searchParams.set('screen', screen);
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  }, [screen]);

  const legacyItems = useMemo(() => garments.map(toLegacyGarment), [garments]);
  const diagnosis = useMemo(() => computeWardrobeDiagnosis(garments), [garments]);

  const currentTab: Muse2Tab = screen === 'outfit' ? 'today' : screen;

  const suggestion = hasStyling(styleProfile.baseProfile) ? {
    pieces: demoStyling(styleProfile.baseProfile, garments),
    onApply: () => {
      setSceneState((prev) => rememberCurrentScene({
        ...prev, outfit: stylingOutfit(demoStyling(styleProfile.baseProfile, garments), prev.outfit, prev.locks),
      }));
      setScreen('today');
      notify('已更新今日搭配，保留锁定单品');
    },
  } : undefined;

  const navigateTab = (tab: Muse2Tab) => {
    setScreen(tab);
  };

  const askLumi = (prompt?: string) => {
    if (prompt) setLumiPrompt(prompt);
    setScreen('lumi');
  };

  const openFittingRoom = (opts?: {
    mode?: FittingRoomMode;
    product?: MuseProduct;
    outfit?: MuseOutfit;
    alternatives?: MuseOutfit[];
  }) => {
    setFittingRoom({
      open: true,
      mode: opts?.mode || 'photo',
      product: opts?.product || null,
      outfit: opts?.outfit || null,
      alternatives: opts?.alternatives,
    });
  };

  const openSizeConsultant = (product?: MuseProduct) => {
    setSizeModal({ open: true, product: product || products[0] });
  };

  const openProductGain = (product: MuseProduct) => {
    setAfterBuyingSheet({ open: true, product });
  };

  const adoptMuseOutfit = (target?: MuseOutfit) => {
    if (target) {
      const nextOutfit: Outfit = { ...sceneState.outfit };
      for (const piece of target.items) {
        if (piece.source === 'owned' && garments.some((g) => g.id === piece.refId)) {
          nextOutfit[piece.slot] = piece.refId;
        }
      }
      setSceneState((prev) =>
        rememberCurrentScene({
          ...prev,
          outfit: nextOutfit,
          confirmedLook: {
            day: new Date().toISOString().slice(0, 10),
            signature: JSON.stringify([nextOutfit, prev.scene]),
          },
        }),
      );
      setSavedLookCount((c) => c + 1);
      notify(`已采纳「${target.title}」到今日穿搭并保存`);
    } else {
      setSceneState((prev) => ({
        ...prev,
        confirmedLook: {
          day: new Date().toISOString().slice(0, 10),
          signature: JSON.stringify([prev.outfit, prev.scene]),
        },
      }));
      setSavedLookCount((c) => c + 1);
      notify('已定好今日搭配，并保存到我的档案');
    }
  };

  const handleUpdateLifecycle = (
    garmentId: string,
    lifecycleState: GarmentLifecycleState,
    wearDelta = 0,
  ) => {
    setGarments((prev) =>
      prev.map((g) =>
        g.id === garmentId
          ? {
              ...g,
              lifecycleState,
              wearCount: g.wearCount + wearDelta,
              lastWornAt: wearDelta > 0 ? new Date().toISOString() : g.lastWornAt,
              revision: g.revision + 1,
            }
          : g,
      ),
    );
    notify(wearDelta > 0 ? '已记录 1 次实穿，衣橱数据已更新' : '衣物状态已更新');
  };

  const handleBatchIntake = (items: Array<Omit<MuseGarment, 'id' | 'revision'>>) => {
    const created: MuseGarment[] = items.map((item, i) => ({
      ...item,
      id: `batch-${Date.now()}-${i}`,
      revision: 1,
    }));
    setGarments((prev) => [...created, ...prev]);
    notify(`已确认入库 ${created.length} 件单品到衣橱`);
  };

  const handleAddSingleGarment = () => {
    if (!newGarmentName.trim()) return;
    const created: MuseGarment = {
      id: `manual-${Date.now()}`,
      name: newGarmentName.trim(),
      category: newGarmentCategory,
      color: newGarmentColor || '自选',
      material: '棉质混纺',
      imageUrl: `/assets/garments/${
        newGarmentCategory === 'coat'
          ? 'oat'
          : newGarmentCategory === 'top'
            ? 'tee'
            : newGarmentCategory === 'bottom'
              ? 'trouser'
              : newGarmentCategory === 'shoes'
                ? 'shoe'
                : 'bag'
      }.png`,
      lifecycleState: 'active',
      wearCount: 0,
      source: 'manual',
      revision: 1,
    };
    setGarments((prev) => [created, ...prev]);
    setNewGarmentName('');
    setAddSingleOpen(false);
    notify(`已加入衣橱：${created.name}`);
  };

  const handleMemoryAction = (
    memoryId: string,
    action: 'confirm' | 'dismiss' | 'correct',
    statement?: string,
  ) => {
    setStyleProfile((prev) => ({
      ...prev,
      revision: prev.revision + 1,
      memories: prev.memories.map((m) => {
        if (m.id !== memoryId) return m;
        if (action === 'dismiss') return { ...m, status: 'revoked', revokedAt: new Date().toISOString() };
        if (action === 'confirm') return { ...m, kind: 'explicit', status: 'active', confidence: 1 };
        return {
          ...m,
          kind: 'explicit',
          status: 'active',
          confidence: 1,
          statement: statement || m.statement,
        };
      }),
      updatedAt: new Date().toISOString(),
    }));
    notify(
      action === 'confirm'
        ? '已确认为你的长期显式偏好'
        : action === 'dismiss'
          ? '已删除该条记忆，不再影响后续推荐'
          : '已按你的原话纠正记忆',
    );
  };

  const handleTriggerDream = async () => {
    setDreamBusy(true);
    const res = await muse2Client.triggerDreamConsolidation(styleProfile);
    setStyleProfile(res.data.profile);
    setDreamNotice(res.data.summary);
    setDreamBusy(false);
    notify(res.data.summary);
  };

  const handleSubmitQuiz = async (
    answers: Array<{ cardId: string; styleTag: string; reaction: StyleQuizReaction }>,
  ) => {
    const res = await muse2Client.submitStyleQuiz(styleProfile, answers);
    setStyleProfile(res.data);
    notify('风格人格测试完成，已更新你的 Style DNA');
  };

  const handleToggleMilestone = (plan: StyleGrowthPlan, milestoneId: string) => {
    const nextPlan: StyleGrowthPlan = {
      ...plan,
      milestones: plan.milestones.map((m) =>
        m.id === milestoneId ? { ...m, completed: !m.completed } : m,
      ),
      updatedAt: new Date().toISOString(),
    };
    setStyleProfile((prev) => ({ ...prev, growthPlan: nextPlan }));
    notify('已更新 3 个月风格成长进度');
  };

  const handleToggleSchedule = async (schedule: ProactiveSchedule) => {
    const res = await muse2Client.toggleSchedule(schedule);
    setSchedules((prev) => prev.map((s) => (s.id === schedule.id ? res.data : s)));
    notify(res.data.paused ? `已暂停「${schedule.title}」` : `已恢复「${schedule.title}」`);
  };

  const handleRunScheduleNow = async (schedule: ProactiveSchedule) => {
    const res = await muse2Client.runScheduleNow(schedule);
    setSchedules((prev) => prev.map((s) => (s.id === schedule.id ? res.data.schedule : s)));
    notify(res.data.runSummary);
  };

  const handleCreateSchedule = async (input: {
    kind: ProactiveSchedule['kind'];
    title: string;
    goal: string;
    cadenceLabel: string;
    budgetCapFen?: number | null;
    constraints?: string[];
  }) => {
    const res = await muse2Client.createSchedule(input);
    setSchedules((prev) => [res.data, ...prev]);
    notify(`已创建主动任务：${res.data.title}`);
  };

  const handleSaveBody = async (
    measurements: FitProfile['bodyMeasurements'],
    fitPreference: FitProfile['fitPreference'],
  ) => {
    const res = await muse2Client.saveBodyMeasurements(fitProfile, measurements, fitPreference);
    setFitProfile(res.data);
    notify('已更新身体档案与松紧偏好');
  };

  const handleAddReference = async (
    ref: Omit<FitProfile['referenceGarments'][number], 'id'>,
  ) => {
    const res = await muse2Client.addReferenceGarment(fitProfile, ref);
    setFitProfile(res.data);
    notify(`已添加最合身参考衣：${ref.name}`);
  };

  const handleSubmitFitFeedback = async (entry: {
    garmentOrProductId: string;
    itemName: string;
    sizeLabel: string | null;
    tags: FitFeedbackTag[];
    notes?: string;
  }) => {
    const res = await muse2Client.submitFitFeedback(fitProfile, entry);
    setFitProfile(res.data);
    notify('合身反馈已回写 FitProfile，未来尺码推荐将自动校准');
  };

  const handleAddProductToCart = (product: MuseProduct) => {
    setVirtualCart((prev) => {
      if (prev.some((c) => c.name.includes(product.title.slice(0, 6)))) return prev;
      return [
        {
          id: `cart-${product.id}`,
          source: 'taobao',
          slot: product.category || 'coat',
          name: product.title.slice(0, 14),
          imageUrl: product.imageUrls[0],
          priceFen: product.priceFen,
          productUrl: product.url,
          wardrobeGainCount: product.wardrobeGain.unlockedOutfitCount,
          selectedForCompare: true,
        },
        ...prev,
      ];
    });
    notify(`已加入购物前虚拟购物车：${product.title.slice(0, 12)}`);
  };

  const todayConfirmed =
    sceneState.confirmedLook?.day === new Date().toISOString().slice(0, 10) &&
    sceneState.confirmedLook?.signature === JSON.stringify([sceneState.outfit, sceneState.scene]);

  return (
    <div className="presentation">
      {/* Desktop Editorial Presentation Sidebar */}
      <aside className="demo-pane">
        <a
          className="desktop-wordmark"
          href="#"
          onClick={(e) => {
            e.preventDefault();
            navigateTab('today');
          }}
        >
          muse<span>.</span>
        </a>
        <span className="desktop-label">MUSE 2.0 · PERSONAL AI STYLIST</span>
        <h1>
          今天穿什么，
          <br />
          <em>Lumi 替你想好。</em>
        </h1>
        <p>
          五大一级入口与三大共享工作区。
          <br />
          长期记忆、多模态对话、衣橱增益与安全试衣。
        </p>
        <div className="demo-divider" />
        <div className="demo-steps">
          {[
            { tab: 'today' as Muse2Tab, title: '今日 Today', detail: '07:00 晨间助理 · 三场景画布 · 7天日历' },
            { tab: 'discover' as Muse2Tab, title: '发现 Discover', detail: '探索滑块 · 小红书×淘宝热点 · 衣橱增益' },
            { tab: 'lumi' as Muse2Tab, title: 'Lumi Agent', detail: '11种动态卡片 · 多模态分享 · 深度研究' },
            { tab: 'wardrobe' as Muse2Tab, title: '衣橱 Wardrobe', detail: 'AI 体检 · ¥300 改造 · 批量录衣与周期' },
            { tab: 'profile' as Muse2Tab, title: '我的 Profile', detail: 'Style DNA · 五层记忆 · 长期委托中心' },
          ].map((step, i) => (
            <button
              key={step.tab}
              type="button"
              className={currentTab === step.tab ? 'active' : ''}
              onClick={() => navigateTab(step.tab)}
            >
              <span className="demo-step-number">0{i + 1}</span>
              <div>
                <b>{step.title}</b>
                <small>{step.detail}</small>
              </div>
              <ArrowRight size={17} />
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button
            type="button"
            className="m2-btn sm wine"
            style={{ flex: 1 }}
            onClick={() => openFittingRoom({ mode: 'realtime' })}
          >
            <Video size={13} />
            试衣间
          </button>
          <button
            type="button"
            className="m2-btn sm secondary"
            style={{ flex: 1 }}
            onClick={() => openSizeConsultant()}
          >
            <Ruler size={13} />
            尺码顾问
          </button>
        </div>

        <p className="desktop-footnote" style={{ marginTop: 14 }}>
          当前为离线可交互演示模式（零付费模型调用）。
          <br />
          <button
            type="button"
            onClick={onReconnect}
            style={{ color: 'var(--m2-wine)', textDecoration: 'underline', marginTop: 4 }}
          >
            {canReturnToLive ? '返回我的云端衣橱' : '尝试重新连接本地业务服务'}
          </button>
        </p>
      </aside>

      {/* Mobile Phone Stage */}
      <div className="device-area">
        <div className="phone">
          <div className="device-status">
            <span>9:41</span>
            <i />
            <span>
              <span className="signal">▮▮▮</span>
              <span className="battery" />
            </span>
          </div>

          <div
            ref={scroller}
            className={`app-content page-${screen}`}
            style={screen === 'lumi' ? { padding: 0, overflow: 'hidden' } : undefined}
          >
            {screen === 'today' && (
              <TodayHub
                recommendations={suggestion && <section className="ps-card" aria-label="演示穿搭推荐">
                  <StylingLook {...suggestion} />
                </section>}
                live={false}
                provenance="demo_sample"
                briefing={briefingBundle.weather}
                alternatives={briefingBundle.alternatives}
                weeklyCalendar={weeklyCalendar}
                travelCapsule={travelCapsule}
                outfit={sceneState.outfit}
                items={legacyItems}
                scene={sceneState.scene}
                layout={sceneState.canvasLayout}
                confirmed={todayConfirmed}
                customized={hasSceneChanges(sceneState)}
                renderItem={(g, cls) => <ItemImage item={g} className={cls} />}
                onPick={(slot) => {
                  setPickerSlot(slot || 'coat');
                  setPickerMode(slot ? 'single' : 'outfit');
                  setPickerOpen(true);
                }}
                onEdit={() => setScreen('outfit')}
                onSave={() => navigateTab('profile')}
                onConfirm={() => adoptMuseOutfit()}
                onTryOn={(targetOutfit) => openFittingRoom({ mode: 'photo', outfit: targetOutfit })}
                onCloset={() => navigateTab('wardrobe')}
                onScene={(nextScene) => setSceneState((prev) => switchScene(prev, nextScene))}
                onRestoreScene={() => {
                  setSceneState((prev) => restoreSceneRecommendation(prev));
                  notify(`已恢复「${sceneState.scene}」场景推荐`);
                }}
                onInspiration={() => navigateTab('discover')}
                onAskLumi={askLumi}
                onOpenSizeConsultant={() => openSizeConsultant()}
                onAdoptBriefingOutfit={adoptMuseOutfit}
                onSubmitWearFeedback={(id, label) => {
                  setRecordedWearFeedback((prev) => (prev.includes(id) ? prev : [...prev, id]));
                  notify(`已记入实穿反馈：「${label}」`);
                }}
                recordedFeedbackIds={recordedWearFeedback}
                aiStatus="MUSE 2.0 演示 · 支持 11 种动态卡片与多模态输入"
              />
            )}

            {screen === 'outfit' && (
              <StyleStudio
                initialMode="canvas"
                onHome={() => setScreen('today')}
                outfit={sceneState.outfit}
                items={legacyItems}
                locked={sceneState.locks}
                favorites={[]}
                renderItem={(g, cls) => <ItemImage item={g} className={cls} />}
                onChange={(id, slot) =>
                  setSceneState((prev) =>
                    rememberCurrentScene({
                      ...prev,
                      outfit: { ...prev.outfit, [slot]: id },
                    }),
                  )
                }
                onToggleLock={(slot) =>
                  setSceneState((prev) => ({
                    ...prev,
                    locks: prev.locks.includes(slot)
                      ? prev.locks.filter((s) => s !== slot)
                      : [...prev.locks, slot],
                  }))
                }
                onPickSlot={(slot) => {
                  setPickerSlot(slot);
                  setPickerMode('single');
                  setPickerOpen(true);
                }}
                layout={sceneState.canvasLayout}
                onLayoutChange={(next: CanvasLayout) =>
                  setSceneState((prev) => rememberCurrentScene({ ...prev, canvasLayout: next }))
                }
                onShuffle={() => {
                  setSceneState((prev) => ({
                    ...prev,
                    outfit: {
                      ...prev.outfit,
                      top: prev.outfit.top === 'tee' ? 'red-knit' : 'tee',
                    },
                  }));
                  notify('已随机微调未锁定单品');
                }}
                onSave={() => {
                  adoptMuseOutfit();
                  setScreen('today');
                }}
                onTryOn={() => openFittingRoom({ mode: 'photo' })}
                onBrowse={() => askLumi('帮我优化当前这套搭配的配色和层次')}
                onSaved={() => navigateTab('wardrobe')}
              />
            )}

            {screen === 'discover' && (
              <DiscoverHub
                feedItems={discoverFeed}
                garments={garments}
                products={products}
                provenance="demo_sample"
                savedIds={savedDiscoverIds}
                onToggleSaved={(id) => {
                  setSavedDiscoverIds((prev) =>
                    prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
                  );
                }}
                onOpenProductGain={openProductGain}
                onOpenFittingRoom={(product) => openFittingRoom({ mode: 'realtime', product })}
                onOpenSizeConsultant={(product) => openSizeConsultant(product)}
                onAskLumi={askLumi}
                onReplicateWardrobe={(item) => {
                  askLumi(
                    `帮我用现有衣橱复刻小红书《${item.inspiration?.title || '穿搭参考'}》，优先使用我已经拥有的 ${item.inspiration?.matchedOwnedCount || 2} 件相似单品。`,
                  );
                }}
              />
            )}

            {screen === 'lumi' && (
              <LumiHub
                mode="demo"
                aiEnabled={false}
                garments={garments}
                products={products}
                styleProfile={styleProfile}
                fitProfile={fitProfile}
                schedules={schedules}
                discoverFeed={discoverFeed}
                initialPrompt={lumiPrompt}
                onPromptConsumed={() => setLumiPrompt('')}
                onOpenFittingRoom={openFittingRoom}
                onOpenSizeConsultant={openSizeConsultant}
                onOpenProductGain={openProductGain}
                onAdoptOutfit={adoptMuseOutfit}
                onMemoryAction={handleMemoryAction}
                onTriggerDream={() => void handleTriggerDream()}
                onToggleSchedule={(s) => void handleToggleSchedule(s)}
                onRunScheduleNow={(s) => void handleRunScheduleNow(s)}
                onSubmitFitFeedback={(e) => void handleSubmitFitFeedback(e)}
                onNotify={notify}
              />
            )}

            {screen === 'wardrobe' && (
              <WardrobeHub
                garments={garments}
                products={products}
                diagnosis={diagnosis}
                referenceGarmentCount={fitProfile.referenceGarments.length}
                provenance="demo_sample"
                onAddSingle={() => setAddSingleOpen(true)}
                onBatchIntake={handleBatchIntake}
                onUpdateLifecycle={handleUpdateLifecycle}
                onChooseForToday={(g) => {
                  setSceneState((prev) =>
                    rememberCurrentScene({
                      ...prev,
                      outfit: { ...prev.outfit, [g.category]: g.id },
                    }),
                  );
                  setScreen('today');
                  notify(`已把「${g.name}」换入今日搭配`);
                }}
                onOpenSizeConsultant={() => openSizeConsultant()}
                onOpenProductGain={openProductGain}
                onAskLumi={askLumi}
              />
            )}

            {screen === 'profile' && (
              <ProfileHub
                stylingSlot={<PersonalStyling
                  demo profile={styleProfile} suggestion={suggestion} emptyWardrobe={!garments.length}
                  onSave={async (value) => {
                    setStyleProfile((prev) => ({
                      ...prev, revision: prev.revision + 1,
                      baseProfile: {
                        commuteStyle: prev.baseProfile.commuteStyle,
                        primaryScenes: prev.baseProfile.primaryScenes,
                        ...value,
                      },
                    }));
                    notify('已更新本次演示的穿搭偏好');
                  }}
                />}
                displayName="Vance · 私人风格档案"
                provenance="demo_sample"
                styleProfile={styleProfile}
                schedules={schedules}
                currentOutfitForShare={briefingBundle.weather.recommendedOutfit}
                garments={garments}
                garmentCount={garments.length}
                savedLookCount={savedLookCount}
                onMemoryAction={handleMemoryAction}
                onTriggerDream={() => void handleTriggerDream()}
                dreamBusy={dreamBusy}
                dreamNotice={dreamNotice}
                onSubmitQuiz={(answers) => void handleSubmitQuiz(answers)}
                onToggleMilestone={handleToggleMilestone}
                onToggleSchedule={(s) => void handleToggleSchedule(s)}
                onRunScheduleNow={(s) => void handleRunScheduleNow(s)}
                onCreateSchedule={(input) => void handleCreateSchedule(input)}
                onOpenSizeConsultant={() => openSizeConsultant()}
                onOpenFittingRoom={(product) => openFittingRoom({ mode: 'photo', product })}
                onOpenProductGain={openProductGain}
                onAskLumi={askLumi}
              />
            )}
          </div>

          <MuseTabBar current={currentTab} onNavigate={navigateTab} />

          {toast && (
            <div className="toast" role="status">
              <CheckCheck size={16} />
              <span>{toast}</span>
            </div>
          )}

          {/* Wardrobe Picker Sheet for Today */}
          <WardrobeSheet
            open={pickerOpen}
            title={pickerMode === 'single' ? `更换${slotNames[pickerSlot]}` : '从衣橱选衣'}
            onClose={() => setPickerOpen(false)}
          >
            <WardrobePicker
              outfit={sceneState.outfit}
              items={legacyItems}
              initialSlot={pickerSlot}
              mode={pickerMode}
              renderItem={(g) => <ItemImage item={g} />}
              onApply={(next) => {
                setSceneState((prev) => rememberCurrentScene({ ...prev, outfit: next }));
                setPickerOpen(false);
                notify('已更新今日搭配');
              }}
              onAdd={() => {
                setPickerOpen(false);
                setAddSingleOpen(true);
              }}
            />
          </WardrobeSheet>

          {/* Add Single Garment Sheet */}
          <WardrobeSheet
            open={addSingleOpen}
            title="录一件新衣物"
            onClose={() => setAddSingleOpen(false)}
          >
            <div style={{ display: 'grid', gap: 12, paddingBottom: 24 }}>
              <label className="m2-field">
                衣物名称
                <input
                  className="m2-input"
                  placeholder="例如：深灰羊绒开衫"
                  value={newGarmentName}
                  onChange={(e) => setNewGarmentName(e.target.value)}
                />
              </label>
              <label className="m2-field">
                分类
                <select
                  className="m2-input"
                  value={newGarmentCategory}
                  onChange={(e) => setNewGarmentCategory(e.target.value as Slot)}
                >
                  {(['coat', 'top', 'bottom', 'shoes', 'bag'] as Slot[]).map((slot) => (
                    <option key={slot} value={slot}>
                      {slotNames[slot]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="m2-field">
                颜色
                <input
                  className="m2-input"
                  value={newGarmentColor}
                  onChange={(e) => setNewGarmentColor(e.target.value)}
                />
              </label>
              <button
                type="button"
                className="m2-btn full wine"
                disabled={!newGarmentName.trim()}
                onClick={handleAddSingleGarment}
              >
                <Sparkles size={14} />
                确认加入我的衣橱
              </button>
            </div>
          </WardrobeSheet>

          {/* Global Shared Workspace 1: 3-Mode Virtual Fitting Room (Seedream / iKawn Mirror Safe Preview / Compare) */}
          <FittingRoomOverlay
            open={fittingRoom.open}
            initialMode={fittingRoom.mode}
            targetProduct={fittingRoom.product}
            targetOutfit={fittingRoom.outfit ?? closetLook('today', '今日搭配', sceneState.outfit, new Map(garments.map(g => [g.id, g])))}
            outfitChoices={[...(fittingRoom.alternatives || []), ...briefingBundle.alternatives]}
            garments={garments}
            products={products}
            virtualCart={virtualCart}
            ikawnBackendReady={false}
            seedreamBackendReady={false}
            muse2Client={muse2Client}
            onClose={() => setFittingRoom((prev) => ({ ...prev, open: false }))}
            onToggleCartCompare={(id) =>
              setVirtualCart((prev) =>
                prev.map((c) =>
                  c.id === id ? { ...c, selectedForCompare: !c.selectedForCompare } : c,
                ),
              )
            }
            onAddProductToCart={handleAddProductToCart}
            onOpenSizeConsultant={(product) => {
              setFittingRoom((prev) => ({ ...prev, open: false }));
              openSizeConsultant(product);
            }}
            onAskLumi={(prompt) => {
              setFittingRoom((prev) => ({ ...prev, open: false }));
              askLumi(prompt);
            }}
            onNotify={notify}
          />

          {/* Global Shared Workspace 2: Personal Size Consultant */}
          <SizeConsultantModal
            open={sizeModal.open}
            fitProfile={fitProfile}
            products={products}
            initialProduct={sizeModal.product}
            onClose={() => setSizeModal({ open: false })}
            onSaveBody={(m, p) => void handleSaveBody(m, p)}
            onAddReference={(ref) => void handleAddReference(ref)}
            onSubmitFitFeedback={(entry) => void handleSubmitFitFeedback(entry)}
            onOpenFittingRoom={(product) => {
              setSizeModal({ open: false });
              openFittingRoom({ mode: 'realtime', product });
            }}
          />

          {/* Global Shared Workspace 3: Product Detail & 「买它之后」 / Wardrobe Gain Evidence Drawer */}
          <ProductAfterBuyingSheet
            open={afterBuyingSheet.open}
            garments={garments}
            product={afterBuyingSheet.product}
            onClose={() => setAfterBuyingSheet({ open: false, product: null })}
            onTryOn={(product) => {
              setAfterBuyingSheet({ open: false, product: null });
              openFittingRoom({ mode: 'realtime', product });
            }}
            onCheckSize={(product) => {
              setAfterBuyingSheet({ open: false, product: null });
              openSizeConsultant(product);
            }}
            onAddToVirtualCart={handleAddProductToCart}
            onAskLumi={askLumi}
          />
        </div>
        <div className="device-caption">
          <span className="caption-dot" />
          MUSE 2.0 · PERSONAL AI STYLIST<span>STYLE. GAIN. FIT.</span>
        </div>
      </div>
    </div>
  );
}
