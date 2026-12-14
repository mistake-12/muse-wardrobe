import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Camera,
  CheckCircle2,
  CloudSun,
  Compass,
  ExternalLink,
  House,
  Layers,
  Lock,
  Luggage,
  Mic,
  Ruler,
  Shirt,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Store,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { ArchABadgeBar } from './ArchABadgeBar.tsx';
import { ColdStartQuizView } from './ColdStartQuizView.tsx';
import { GarmentLifecycleView } from './GarmentLifecycleView.tsx';
import { InStoreVisitView } from './InStoreVisitView.tsx';
import { StyleRoomView } from './StyleRoomView.tsx';
import { TravelCapsuleView } from './TravelCapsuleView.tsx';
import {
  DISCOVER_NOTE_FIXTURES,
  INITIAL_LIFECYCLE_GARMENTS,
  LUMI_LOOK_VERSIONS,
  getUnavailableGarmentsForToday,
  getWearableGarmentsForToday,
  type DiscoverNoteFixture,
  type LifecycleGarment,
} from './phaseLogic.ts';
import {
  TAB_META,
  WORKSPACE_TABS,
  createWorkspaceStore,
  type ArchBadgeState,
  type SelectedProductRef,
  type WorkspaceModalKind,
  type WorkspaceState,
  type WorkspaceStore,
  type WorkspaceTab,
} from './workspaceStore.ts';

export type DiscoverSubView = 'feed' | 'cold_start' | 'style_room';
export type WardrobeSubView = 'lifecycle' | 'travel_capsule' | 'in_store';

export interface FiveEntryShellProps {
  /** Optional externally managed workspace store for host integration. */
  store?: WorkspaceStore;
  /** Optional initial state overrides when shell manages its own store. */
  initialState?: Partial<WorkspaceState>;
  /** Optional Architecture A environment badge metadata (secrets are always redacted). */
  archBadge?: Partial<ArchBadgeState>;
  /** Optional custom renderer for modal contents (e.g., wiring real iKawn TryOn / Fit Studio). */
  renderModalContent?: (args: {
    kind: WorkspaceModalKind;
    state: WorkspaceState;
    onSwitchModal: (kind: WorkspaceModalKind, title: string) => void;
    onClose: () => void;
  }) => ReactNode;
  /** Optional per-tab custom content slot override. */
  tabOverrides?: Partial<Record<WorkspaceTab, ReactNode>>;
}

const TAB_ICONS: Record<WorkspaceTab, typeof House> = {
  today: House,
  discover: Compass,
  lumi: Sparkles,
  wardrobe: Shirt,
  profile: UserRound,
};

const MODAL_TABS: readonly { kind: WorkspaceModalKind; label: string }[] = [
  { kind: 'tryon', label: '虚拟试衣' },
  { kind: 'size', label: '尺码与合身' },
  { kind: 'product_detail', label: '商品快照' },
  { kind: 'look_compare', label: '版本对比' },
];

export function useWorkspaceStore(store: WorkspaceStore): WorkspaceState {
  return useSyncExternalStore(
    store.subscribe,
    store.getState,
    store.getState,
  );
}

/**
 * Responsive MUSE-A 5-Entry Cross-Page Workspace Shell (01-产品.md).
 * Connects `今日` / `发现` / `Lumi` / `衣橱` / `我的` via mobile bottom-tab + desktop left rail,
 * preserves `origin`, `activeLookId`, `activeLookVersionId`, `selectedProductRef`, and `scrollAnchors`,
 * and guarantees safe modal open/switch/close restoration with zero unintended writes.
 */
export function FiveEntryShell({
  store: externalStore,
  initialState,
  archBadge,
  renderModalContent,
  tabOverrides,
}: FiveEntryShellProps) {
  const internalStoreRef = useRef<WorkspaceStore | null>(null);
  if (!externalStore && !internalStoreRef.current) {
    internalStoreRef.current = createWorkspaceStore({
      ...initialState,
      ...(archBadge ? { archBadge: { ...initialState?.archBadge, ...archBadge } as ArchBadgeState } : {}),
    });
  }
  const store = externalStore ?? internalStoreRef.current!;
  const state = useWorkspaceStore(store);

  const mainScrollRef = useRef<HTMLDivElement | null>(null);
  const [discoverSubView, setDiscoverSubView] = useState<DiscoverSubView>('feed');
  const [discoverChannel, setDiscoverChannel] = useState<
    'all' | DiscoverNoteFixture['channel']
  >('all');
  const [wardrobeSubView, setWardrobeSubView] =
    useState<WardrobeSubView>('lifecycle');
  const [manualTempBand, setManualTempBand] = useState<
    '8-14°C（实测 07:10）' | '2-7°C（手动偏冷）' | '15-20°C（手动转暖）'
  >('8-14°C（实测 07:10）');
  const [proactiveExpanded, setProactiveExpanded] = useState(false);
  const [multimodalMode, setMultimodalMode] = useState<
    'selfie' | 'screenshot' | 'product_img' | 'note_link' | 'voice'
  >('screenshot');
  const [multimodalNote, setMultimodalNote] = useState(
    '来源：小红书截图复刻 · 已手动更正约束为「锁定黑西裤、外套 ≤ ¥300」',
  );
  const [garments, setGarments] = useState<LifecycleGarment[]>(() => [
    ...INITIAL_LIFECYCLE_GARMENTS,
  ]);

  const wearableToday = useMemo(
    () => getWearableGarmentsForToday(garments),
    [garments],
  );
  const excludedToday = useMemo(
    () => getUnavailableGarmentsForToday(garments),
    [garments],
  );

  const activeVersion = useMemo(
    () =>
      LUMI_LOOK_VERSIONS.find((v) => v.versionId === state.activeLookVersionId) ??
      LUMI_LOOK_VERSIONS[0],
    [state.activeLookVersionId],
  );

  // Sync archBadge prop updates safely.
  useEffect(() => {
    if (archBadge) {
      store.updateArchBadge(archBadge);
    }
  }, [store, archBadge]);

  // Restore saved scrollTop whenever activeTab changes or modal closes.
  useEffect(() => {
    const el = mainScrollRef.current;
    if (!el || state.activeModal) return;
    const savedTop = state.scrollAnchors[state.activeTab]?.scrollTop ?? 0;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ top: savedTop, behavior: 'auto' });
    } else {
      el.scrollTop = savedTop;
    }
  }, [state.activeTab, state.activeModal, state.scrollAnchors]);

  // Close active modal cleanly on Escape with ZERO writes.
  useEffect(() => {
    if (!state.activeModal) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        store.closeModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state.activeModal, store]);

  const readCurrentScrollTop = () => mainScrollRef.current?.scrollTop ?? 0;

  const handleSelectTab = (tab: WorkspaceTab) => {
    store.selectTab(tab, {
      scrollAnchorOfLeavingTab: {
        scrollTop: readCurrentScrollTop(),
      },
    });
  };

  const handleHandoffFromDiscover = (note: DiscoverNoteFixture) => {
    const matchedVersion =
      LUMI_LOOK_VERSIONS.find((v) => v.versionId === note.suggestedLookVersionId) ??
      LUMI_LOOK_VERSIONS[1];

    store.handoffLook({
      fromTab: 'discover',
      targetTab: 'lumi',
      lookId: note.suggestedLookId,
      lookVersionId: note.suggestedLookVersionId,
      selectedProductRef: matchedVersion.productRef ?? null,
      scrollAnchor: {
        scrollTop: readCurrentScrollTop(),
        anchorId: note.id,
        section: discoverChannel,
      },
      sourceNoteId: note.id,
      sourceAuthor: note.author,
      sourceTitle: note.title,
      extractRule: note.extractRule,
      lockedGarmentIds: note.lockedGarmentIds,
      budgetYuan: note.budgetYuan,
      promptPreview: `参考 ${note.author} 的笔记，${note.extractRule}，锁定黑西裤，预算 ≤ ¥${note.budgetYuan}`,
    });
  };

  const handleOpenSharedModal = (
    kind: WorkspaceModalKind,
    title: string,
    productRef?: SelectedProductRef | null,
  ) => {
    store.setScrollAnchor(state.activeTab, {
      scrollTop: readCurrentScrollTop(),
    });
    store.openModal({
      kind,
      title,
      previewProductRef: productRef ?? state.selectedProductRef ?? activeVersion.productRef ?? null,
      previewLookVersionId: state.activeLookVersionId,
    });
  };

  const jumpToPhaseStudio = (
    targetTab: WorkspaceTab,
    sub:
      | { kind: 'discover'; view: DiscoverSubView }
      | { kind: 'wardrobe'; view: WardrobeSubView },
  ) => {
    if (sub.kind === 'discover') setDiscoverSubView(sub.view);
    if (sub.kind === 'wardrobe') setWardrobeSubView(sub.view);
    handleSelectTab(targetTab);
  };

  const filteredNotes =
    discoverChannel === 'all'
      ? DISCOVER_NOTE_FIXTURES
      : DISCOVER_NOTE_FIXTURES.filter((n) => n.channel === discoverChannel);

  const renderTodayTab = () => {
    if (tabOverrides?.today) return tabOverrides.today;
    const todayDate = new Date().toLocaleDateString('zh-CN', {
      month: 'long',
      day: 'numeric',
      weekday: 'short',
    });

    return (
      <div className="wn-page" data-tab-page="today">
        <header className="wn-page-header">
          <div>
            <span className="wn-eyebrow">TODAY · {todayDate}</span>
            <h1 className="wn-page-title">今日可穿方案</h1>
            <p className="wn-page-subtitle">
              晨间默认只从「可穿」衣橱生成，绝不把洗护中、已借出或未购候选混入今日穿搭。
            </p>
          </div>
          <div className="wn-weather-box">
            <CloudSun size={16} aria-hidden="true" />
            <div>
              <strong>{manualTempBand}</strong>
              <small>未授权日历 · 不臆测行程</small>
            </div>
          </div>
        </header>

        {/* Manual Temperature Fallback Chips */}
        <div className="wn-pill-bar" role="group" aria-label="温度口径切换">
          {(
            [
              '8-14°C（实测 07:10）',
              '2-7°C（手动偏冷）',
              '15-20°C（手动转暖）',
            ] as const
          ).map((band) => (
            <button
              key={band}
              type="button"
              className={`wn-pill-btn${manualTempBand === band ? ' is-active' : ''}`}
              aria-pressed={manualTempBand === band}
              onClick={() => setManualTempBand(band)}
            >
              {band}
            </button>
          ))}
        </div>

        {/* Today's Wearable Look Card */}
        <article className="wn-card wn-hero-look">
          <div className="wn-hero-look__top">
            <div className="wn-tag-row">
              <span className="wn-badge wn-badge--owned">零新增预算 ¥0</span>
              <span className="wn-badge wn-badge--neutral">
                可穿单品 {wearableToday.length} 件就绪
              </span>
            </div>
            <span className="wn-helper-text">
              版本：{state.activeLookVersionId ?? 'lv-01-zero-budget'}
            </span>
          </div>

          <h2>利落步行通勤组合（自有衣橱实穿）</h2>
          <p className="wn-hero-look__reason">
            选择原因：今日温差适配短夹克叠穿，保留你偏好的宽松黑西裤与软底乐福鞋，适合全天多步行通勤。
          </p>

          <ul className="wn-chip-list">
            {wearableToday.map((g) => (
              <li key={g.id} className="wn-garment-pill">
                <span className="wn-garment-pill__slot">{g.categoryLabel}</span>
                <strong>{g.name}</strong>
              </li>
            ))}
          </ul>

          {excludedToday.length > 0 && (
            <div className="wn-callout wn-callout--warn" role="status">
              <Layers size={16} aria-hidden="true" />
              <div className="wn-callout__body">
                <strong>
                  已自动避开 {excludedToday.length} 件当前不可穿单品
                </strong>
                <p>
                  {excludedToday
                    .map((g) => `${g.name}（${g.availability === 'in_laundry' ? '洗护中' : g.availability === 'lent' ? '已借出' : g.availability === 'resold' ? '已转卖' : '改衣中'}）`)
                    .join(' · ')}
                  。
                </p>
              </div>
              <button
                type="button"
                className="wn-btn wn-btn--ghost"
                onClick={() =>
                  jumpToPhaseStudio('wardrobe', {
                    kind: 'wardrobe',
                    view: 'lifecycle',
                  })
                }
              >
                管理状态
              </button>
            </div>
          )}

          <div className="wn-action-row">
            <button
              type="button"
              className="wn-btn wn-btn--primary"
              onClick={() =>
                store.commitExplicitWrite({
                  kind: 'adopt_today',
                  targetId: state.activeLookVersionId ?? 'lv-01-zero-budget',
                  summary: '显式确认采纳今日零预算可穿方案',
                })
              }
            >
              <CheckCircle2 size={15} aria-hidden="true" />
              <span>确认今日穿这套</span>
            </button>
            <button
              type="button"
              className="wn-btn wn-btn--secondary"
              onClick={() =>
                store.handoffLook({
                  fromTab: 'today',
                  targetTab: 'lumi',
                  lookId: 'look-commute-01',
                  lookVersionId: 'lv-01-zero-budget',
                  scrollAnchor: {
                    scrollTop: readCurrentScrollTop(),
                    anchorId: 'today-main-look',
                    section: 'morning-look',
                  },
                  extractRule: '黑西裤不动，仅换外套',
                  lockedGarmentIds: ['garment-black-trousers'],
                  budgetYuan: 300,
                  promptPreview: '今日方案裤子不动，看看 ¥300 内换外套的新选择',
                })
              }
            >
              <Sparkles size={15} aria-hidden="true" />
              <span>仅换一件（进 Lumi）</span>
            </button>
            <button
              type="button"
              className="wn-btn wn-btn--ghost"
              onClick={() =>
                handleOpenSharedModal('tryon', '虚拟试衣预览（安全弹层）')
              }
            >
              试衣预览
            </button>
            <button
              type="button"
              className="wn-btn wn-btn--ghost"
              onClick={() =>
                handleOpenSharedModal('size', '尺码与实测对照（安全弹层）')
              }
            >
              尺码对照
            </button>
          </div>
        </article>

        {/* Proactive Suggestions & Quick Journeys */}
        <section className="wn-card wn-subpanel">
          <div className="wn-subpanel__head">
            <div>
              <h3>主动服务与行程准备</h3>
              <p className="wn-helper-text">
                默认只读展示，任何排入日历或偏好修改均需你显式确认。
              </p>
            </div>
            <button
              type="button"
              className="wn-btn wn-btn--ghost"
              aria-expanded={proactiveExpanded}
              onClick={() => setProactiveExpanded((v) => !v)}
            >
              {proactiveExpanded ? '收起建议' : '展开主动建议'}
            </button>
          </div>

          {proactiveExpanded && (
            <div className="wn-proactive-grid">
              <div className="wn-proactive-item">
                <strong>
                  <Luggage size={14} aria-hidden="true" /> 下周 5 天出差打包草稿
                </strong>
                <p>已用 7 件自有衣物排出 5 日行程与去重清单。</p>
                <button
                  type="button"
                  className="wn-btn wn-btn--secondary"
                  onClick={() =>
                    jumpToPhaseStudio('wardrobe', {
                      kind: 'wardrobe',
                      view: 'travel_capsule',
                    })
                  }
                >
                  打开 5 日 7 件胶囊
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
              <div className="wn-proactive-item">
                <strong>
                  <Users size={14} aria-hidden="true" /> 周五画廊主题协调房
                </strong>
                <p>检测到与好友暖灰短夹克撞款提醒，待你本人确认是否采纳替换。</p>
                <button
                  type="button"
                  className="wn-btn wn-btn--secondary"
                  onClick={() =>
                    jumpToPhaseStudio('discover', {
                      kind: 'discover',
                      view: 'style_room',
                    })
                  }
                >
                  进入主题房
                  <ArrowRight size={14} aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    );
  };

  const renderDiscoverTab = () => {
    if (tabOverrides?.discover) return tabOverrides.discover;
    return (
      <div className="wn-page" data-tab-page="discover">
        <header className="wn-page-header">
          <div>
            <span className="wn-eyebrow">DISCOVER · 灵感与协同</span>
            <h1 className="wn-page-title">发现高信噪穿搭参考</h1>
            <p className="wn-page-subtitle">
              从笔记直接带「保留短外套比例」进入 Lumi，返回时仍稳稳停留在你的原阅读位置。
            </p>
          </div>
          <div className="wn-segmented" role="tablist" aria-label="发现子视图">
            <button
              type="button"
              role="tab"
              aria-selected={discoverSubView === 'feed'}
              className={discoverSubView === 'feed' ? 'is-active' : ''}
              onClick={() => setDiscoverSubView('feed')}
            >
              灵感流
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={discoverSubView === 'cold_start'}
              className={discoverSubView === 'cold_start' ? 'is-active' : ''}
              onClick={() => setDiscoverSubView('cold_start')}
            >
              冷启动测试 (A15)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={discoverSubView === 'style_room'}
              className={discoverSubView === 'style_room' ? 'is-active' : ''}
              onClick={() => setDiscoverSubView('style_room')}
            >
              主题房 (A19)
            </button>
          </div>
        </header>

        {discoverSubView === 'cold_start' && (
          <ColdStartQuizView
            onConfirmSave={({ explorationRatio }) =>
              store.commitExplicitWrite({
                kind: 'save_cold_start',
                targetId: 'cold-start-v1',
                summary: `保存 5 类冷启动信号（探索比例 ${explorationRatio}%）`,
              })
            }
          />
        )}

        {discoverSubView === 'style_room' && (
          <StyleRoomView
            onSelfConfirmAdoption={(suggestion) =>
              store.commitExplicitWrite({
                kind: 'confirm_room_adoption',
                targetId: suggestion.id,
                summary: `本人确认采纳主题房建议：${suggestion.suggestedItemName}`,
              })
            }
            onLeaveAndRevoke={(revokedGrantIds) =>
              store.commitExplicitWrite({
                kind: 'revoke_room_access',
                targetId: 'room-gallery-friday',
                summary: `离开主题房并撤销 ${revokedGrantIds.length} 项共享授权`,
              })
            }
          />
        )}

        {discoverSubView === 'feed' && (
          <>
            <div className="wn-pill-bar" role="tablist" aria-label="发现频道">
              {(
                [
                  { id: 'all', label: '全部频道' },
                  { id: 'for_you', label: '为你' },
                  { id: 'seasonal', label: '当季' },
                  { id: 'style', label: '风格' },
                ] as const
              ).map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  role="tab"
                  aria-selected={discoverChannel === ch.id}
                  className={`wn-pill-btn${discoverChannel === ch.id ? ' is-active' : ''}`}
                  onClick={() => setDiscoverChannel(ch.id)}
                >
                  {ch.label}
                </button>
              ))}
            </div>

            {state.scrollAnchors.discover.anchorId && (
              <div className="wn-anchor-chip" role="status">
                <span>
                  上次阅读锚点：<code>{state.scrollAnchors.discover.anchorId}</code>
                </span>
              </div>
            )}

            <div className="wn-discover-grid">
              {filteredNotes.map((note) => {
                const isLastAnchor =
                  state.scrollAnchors.discover.anchorId === note.id;
                return (
                  <article
                    key={note.id}
                    id={note.id}
                    className={`wn-card wn-note-card${isLastAnchor ? ' wn-note-card--anchored' : ''}`}
                  >
                    <div className="wn-note-card__top">
                      <span className="wn-badge wn-badge--neutral">
                        {note.author}
                      </span>
                      <span className="wn-helper-text wn-tabular">
                        {note.savesCount} 收藏
                      </span>
                    </div>

                    <p className="wn-note-card__range">{note.rangeLabel}</p>
                    <h3>{note.title}</h3>
                    <p className="wn-note-card__summary">{note.summary}</p>

                    {!note.imageAuthorized && (
                      <div className="wn-callout wn-callout--neutral">
                        <span>
                          图片无展示授权 · 仅基于合规文字摘要分析，保留原文链接入口。
                        </span>
                      </div>
                    )}

                    <div className="wn-tag-row">
                      <span className="wn-tag">轮廓：{note.silhouette}</span>
                      <span className="wn-tag">场合：{note.occasion}</span>
                      {note.palette.map((c) => (
                        <span key={`${note.id}-${c}`} className="wn-tag">
                          {c}
                        </span>
                      ))}
                    </div>

                    <div className="wn-note-card__actions">
                      <button
                        type="button"
                        className="wn-btn wn-btn--primary"
                        onClick={() => handleHandoffFromDiscover(note)}
                      >
                        <Sparkles size={14} aria-hidden="true" />
                        <span>{note.extractRule} · 去 Lumi</span>
                        <ArrowUpRight size={14} aria-hidden="true" />
                      </button>

                      <a
                        className="wn-btn wn-btn--ghost"
                        href={note.sourceUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <span>原文来源</span>
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>
    );
  };

  const renderLumiTab = () => {
    if (tabOverrides?.lumi) return tabOverrides.lumi;
    return (
      <div className="wn-page" data-tab-page="lumi">
        <header className="wn-page-header">
          <div>
            <span className="wn-eyebrow">LUMI · 跨入口连续搭配工作台</span>
            <h1 className="wn-page-title">锁单品 · 多版本演化 · 零压力试穿</h1>
            <p className="wn-page-subtitle">
              从发现或衣橱带入的上下文完整保留；打开试衣或尺码后再关闭，精准回到当前版本且零写入。
            </p>
          </div>
          {state.origin !== 'lumi' && (
            <button
              type="button"
              className="wn-btn wn-btn--secondary"
              onClick={() => store.returnToOrigin()}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              <span>返回原位置（{TAB_META[state.origin].label}）</span>
            </button>
          )}
        </header>

        {/* Cross-Entry Handoff Context Banner */}
        {state.handoff && (
          <div className="wn-callout wn-callout--accent" role="region" aria-label="跨页交接上下文">
            <Sparkles size={16} aria-hidden="true" />
            <div className="wn-callout__body">
              <strong>
                来自「{TAB_META[state.handoff.sourceTab].label}」
                {state.handoff.sourceAuthor ? ` · ${state.handoff.sourceAuthor}` : ''}
                {state.handoff.extractRule ? ` · ${state.handoff.extractRule}` : ''}
              </strong>
              <p>
                {state.handoff.promptPreview ?? '已带入跨页搭配上下文'}
                {typeof state.handoff.budgetYuan === 'number'
                  ? ` · 预算上限 ¥${state.handoff.budgetYuan}`
                  : ''}
              </p>
              <div className="wn-tag-row">
                <span className="wn-badge wn-badge--locked">
                  <Lock size={11} aria-hidden="true" />
                  锁定：{state.handoff.lockedGarmentIds.join('、') || '黑西裤'}
                </span>
                <span className="wn-tag">
                  origin={state.origin} · anchor=
                  {state.scrollAnchors[state.origin]?.anchorId ?? 'top'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Version Switcher (v1 ¥0 / v2 ¥289 / v3 ¥219) */}
        <section className="wn-card wn-subpanel" aria-labelledby="wn-lumi-versions-title">
          <div className="wn-subpanel__head">
            <div>
              <h2 id="wn-lumi-versions-title" className="wn-subpanel__title-lg">
                同一搭配的多版本演化（Look: {state.activeLookId ?? 'look-commute-01'}）
              </h2>
              <p className="wn-helper-text">
                「裤子不动，换便宜的」仅替换外套槽位，历史版本随时可回看对照。
              </p>
            </div>
          </div>

          <div className="wn-version-tabs" role="tablist" aria-label="搭配版本切换">
            {LUMI_LOOK_VERSIONS.map((ver) => {
              const selected = ver.versionId === activeVersion.versionId;
              return (
                <button
                  key={ver.versionId}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={`wn-version-tab${selected ? ' is-active' : ''}`}
                  onClick={() =>
                    store.setActiveLook(
                      ver.lookId,
                      ver.versionId,
                      ver.productRef ?? null,
                    )
                  }
                >
                  <strong>{ver.label}</strong>
                  <small className="wn-tabular">
                    {ver.outerwearOwned
                      ? '衣橱自有 · ¥0 新增'
                      : `待购 ¥${ver.newSpendYuan} · 预算余量 ¥${ver.budgetCapYuan - ver.newSpendYuan}`}
                  </small>
                </button>
              );
            })}
          </div>

          <div className="wn-active-version-detail">
            <div className="wn-tag-row">
              <span className="wn-badge wn-badge--locked">
                <Lock size={11} aria-hidden="true" />
                {activeVersion.lockedSlot}
              </span>
              <span
                className={`wn-badge ${
                  activeVersion.outerwearOwned
                    ? 'wn-badge--owned'
                    : 'wn-badge--candidate'
                }`}
              >
                {activeVersion.outerwearName}
              </span>
              {activeVersion.afterPurchaseCombos > 0 && (
                <span className="wn-badge wn-badge--neutral wn-tabular">
                  买它之后：解锁 {activeVersion.afterPurchaseCombos} 套有 ID 支撑组合
                </span>
              )}
            </div>

            <div className="wn-editorial-notes">
              <p>
                <strong>步行通勤理由：</strong>
                {activeVersion.walkComfortNote}
              </p>
              <p>
                <strong>一项可能不合适的取舍：</strong>
                {activeVersion.tradeoffNote}
              </p>
            </div>

            <div className="wn-action-row">
              <button
                type="button"
                className="wn-btn wn-btn--primary"
                onClick={() =>
                  handleOpenSharedModal(
                    'tryon',
                    `试衣预览 · ${activeVersion.outerwearName}`,
                    activeVersion.productRef ?? null,
                  )
                }
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>打开试衣（可切选码）</span>
              </button>
              <button
                type="button"
                className="wn-btn wn-btn--secondary"
                onClick={() =>
                  handleOpenSharedModal(
                    'size',
                    `尺码对照 · ${activeVersion.outerwearName}`,
                    activeVersion.productRef ?? null,
                  )
                }
              >
                <Ruler size={14} aria-hidden="true" />
                <span>打开选码（任意顺序）</span>
              </button>
              <button
                type="button"
                className="wn-btn wn-btn--ghost"
                onClick={() =>
                  handleOpenSharedModal('look_compare', '历史版本并排对照')
                }
              >
                版本对照
              </button>
              <button
                type="button"
                className="wn-btn wn-btn--ghost"
                onClick={() =>
                  store.commitExplicitWrite({
                    kind: 'schedule_tomorrow',
                    targetId: activeVersion.versionId,
                    summary: `仅排入明日衣历：${activeVersion.label}（不改今日与实穿记录）`,
                  })
                }
              >
                <Calendar size={14} aria-hidden="true" />
                <span>仅排明天（不改今日）</span>
              </button>
            </div>
          </div>
        </section>

        {/* S06 Multimodal Capture & Provenance Bar */}
        <section className="wn-card wn-subpanel" aria-labelledby="wn-multimodal-title">
          <div className="wn-subpanel__head">
            <div>
              <h3 id="wn-multimodal-title">
                <Camera size={15} aria-hidden="true" />
                <span>S06 多模态输入与来源更正</span>
              </h3>
              <p className="wn-helper-text">
                保留外部分享来源与手动纠错；识别候选须经你确认才入库。
              </p>
            </div>
          </div>

          <div className="wn-pill-bar">
            {(
              [
                { id: 'selfie', label: '自拍评搭' },
                { id: 'screenshot', label: '截图复刻' },
                { id: 'product_img', label: '商品图购前判断' },
                { id: 'note_link', label: '笔记/商品链接' },
                { id: 'voice', label: '语音纠错' },
              ] as const
            ).map((mode) => (
              <button
                key={mode.id}
                type="button"
                className={`wn-pill-btn${multimodalMode === mode.id ? ' is-active' : ''}`}
                aria-pressed={multimodalMode === mode.id}
                onClick={() => {
                  setMultimodalMode(mode.id);
                  setMultimodalNote(
                    mode.id === 'voice'
                      ? '语音转写：「裤子不动，换两百出头的藏蓝外套」· 支持手动改字'
                      : mode.id === 'selfie'
                        ? '自拍输入：仅用于本次评搭，不自动保存为试衣人物底图'
                        : mode.id === 'product_img'
                          ? '商品图购前判断：待购候选不入衣橱，仅对比已有黑西裤'
                          : mode.id === 'note_link'
                            ? '外部链接：保留原作者与来源 URL，缺失图片降级文字解析'
                            : '来源：小红书截图复刻 · 已手动更正约束为「锁定黑西裤、外套 ≤ ¥300」',
                  );
                }}
              >
                {mode.id === 'voice' && <Mic size={12} aria-hidden="true" />}
                <span>{mode.label}</span>
              </button>
            ))}
          </div>

          <div className="wn-multimodal-preview">
            <label className="wn-sr-only" htmlFor="wn-mm-correction">
              手动更正识别或语音内容
            </label>
            <input
              id="wn-mm-correction"
              type="text"
              className="wn-input"
              value={multimodalNote}
              onChange={(e) => setMultimodalNote(e.target.value)}
            />
          </div>
        </section>
      </div>
    );
  };

  const renderWardrobeTab = () => {
    if (tabOverrides?.wardrobe) return tabOverrides.wardrobe;
    return (
      <div className="wn-page" data-tab-page="wardrobe">
        <header className="wn-page-header">
          <div>
            <span className="wn-eyebrow">WARDROBE · 衣橱资产与流转</span>
            <h1 className="wn-page-title">可用衣橱、旅行打包与线下试穿</h1>
            <p className="wn-page-subtitle">
              严守边界：洗护/借出/转卖不入今日推荐；未购线下试穿只留候选；5 天 7 件胶囊自动去重。
            </p>
          </div>
          <div className="wn-segmented" role="tablist" aria-label="衣橱子视图">
            <button
              type="button"
              role="tab"
              aria-selected={wardrobeSubView === 'lifecycle'}
              className={wardrobeSubView === 'lifecycle' ? 'is-active' : ''}
              onClick={() => setWardrobeSubView('lifecycle')}
            >
              状态与借租改 (A20)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={wardrobeSubView === 'travel_capsule'}
              className={wardrobeSubView === 'travel_capsule' ? 'is-active' : ''}
              onClick={() => setWardrobeSubView('travel_capsule')}
            >
              5日7件打包 (A16)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={wardrobeSubView === 'in_store'}
              className={wardrobeSubView === 'in_store' ? 'is-active' : ''}
              onClick={() => setWardrobeSubView('in_store')}
            >
              线下逛店 (A17)
            </button>
          </div>
        </header>

        {wardrobeSubView === 'lifecycle' && (
          <GarmentLifecycleView
            garments={garments}
            onGarmentsChange={setGarments}
            onStatusWriteConfirm={(garment) =>
              store.commitExplicitWrite({
                kind: 'update_garment_status',
                targetId: garment.id,
                summary: `更新「${garment.name}」状态为 ${garment.availability}`,
              })
            }
          />
        )}

        {wardrobeSubView === 'travel_capsule' && (
          <TravelCapsuleView
            onHandoffUpgradeToLumi={(scenario) =>
              store.handoffLook({
                fromTab: 'wardrobe',
                targetTab: 'lumi',
                lookId: 'look-commute-01',
                lookVersionId: scenario.handoffLookVersionId,
                scrollAnchor: {
                  scrollTop: readCurrentScrollTop(),
                  anchorId: scenario.id,
                  section: 'travel_capsule',
                },
                extractRule: `旅行胶囊预算改造：${scenario.label}`,
                lockedGarmentIds: ['garment-black-trousers'],
                budgetYuan: scenario.budgetCapYuan,
                promptPreview: `基于 5 天 7 件旅行胶囊，比较 ${scenario.label}（${scenario.totalCombos} 套）`,
              })
            }
          />
        )}

        {wardrobeSubView === 'in_store' && (
          <InStoreVisitView
            onConfirmPurchased={(candidate) =>
              store.commitExplicitWrite({
                kind: 'confirm_purchase',
                targetId: candidate.id,
                summary: `显式确认已购入「${candidate.itemName}」并转入衣橱`,
              })
            }
            onCompareInLumi={(candidate) =>
              store.handoffLook({
                fromTab: 'wardrobe',
                targetTab: 'lumi',
                lookId: 'look-commute-01',
                lookVersionId: 'lv-02-oat-289',
                selectedProductRef: {
                  productId: candidate.id,
                  skuId: candidate.skuCode,
                  title: candidate.itemName,
                  brand: candidate.brand,
                  priceYuan: candidate.tagPriceYuan,
                  sourcePlatform: 'in_store',
                  ownershipStatus:
                    candidate.ownershipState === 'confirmed_purchased'
                      ? 'owned'
                      : 'candidate',
                },
                scrollAnchor: {
                  scrollTop: readCurrentScrollTop(),
                  anchorId: candidate.id,
                  section: 'in_store',
                },
                extractRule: `线下门店候选对比：${candidate.storeName}`,
                lockedGarmentIds: ['garment-black-trousers'],
                budgetYuan: 300,
                promptPreview: `把我在 ${candidate.storeName} 试穿的 ${candidate.itemName}（¥${candidate.tagPriceYuan}）和家中黑西裤组合看看`,
              })
            }
          />
        )}
      </div>
    );
  };

  const renderProfileTab = () => {
    if (tabOverrides?.profile) return tabOverrides.profile;
    return (
      <div className="wn-page" data-tab-page="profile">
        <header className="wn-page-header">
          <div>
            <span className="wn-eyebrow">PROFILE · 档案、记忆与体验中心</span>
            <h1 className="wn-page-title">我的风格档案与阶段体验入口</h1>
            <p className="wn-page-subtitle">
              透明查看偏好依据、显式确认写入记录，并直达 Phase 3–4 全部核心体验工作台。
            </p>
          </div>
        </header>

        {/* Phase 3-4 Experience Hub */}
        <section className="wn-card wn-subpanel" aria-labelledby="wn-hub-title">
          <div className="wn-subpanel__head">
            <div>
              <h2 id="wn-hub-title" className="wn-subpanel__title-lg">
                阶段三 / 四体验工作台直达
              </h2>
              <p className="wn-helper-text">
                所有模块共享同一跨页工作区状态，随时切换不丢上下文。
              </p>
            </div>
          </div>

          <div className="wn-hub-grid">
            <button
              type="button"
              className="wn-hub-tile"
              onClick={() =>
                jumpToPhaseStudio('discover', {
                  kind: 'discover',
                  view: 'cold_start',
                })
              }
            >
              <SlidersHorizontal size={18} aria-hidden="true" />
              <strong>A15 冷启动偏好测试</strong>
              <small>5 类独立信号 + 熟悉到探索滑杆</small>
            </button>

            <button
              type="button"
              className="wn-hub-tile"
              onClick={() =>
                jumpToPhaseStudio('wardrobe', {
                  kind: 'wardrobe',
                  view: 'travel_capsule',
                })
              }
            >
              <Luggage size={18} aria-hidden="true" />
              <strong>A16 五日七件旅行打包</strong>
              <small>逐日安排 + 去重清单 + ¥300 升级对照</small>
            </button>

            <button
              type="button"
              className="wn-hub-tile"
              onClick={() =>
                jumpToPhaseStudio('wardrobe', {
                  kind: 'wardrobe',
                  view: 'in_store',
                })
              }
            >
              <Store size={18} aria-hidden="true" />
              <strong>A17 线下逛店与多店对比</strong>
              <small>吊牌款号、体感笔记、未购仅留候选</small>
            </button>

            <button
              type="button"
              className="wn-hub-tile"
              onClick={() =>
                jumpToPhaseStudio('discover', {
                  kind: 'discover',
                  view: 'style_room',
                })
              }
            >
              <Users size={18} aria-hidden="true" />
              <strong>A19 主题房与好友投票</strong>
              <small>仅享获准候选、防撞款提示、离开即撤权</small>
            </button>

            <button
              type="button"
              className="wn-hub-tile"
              onClick={() =>
                jumpToPhaseStudio('wardrobe', {
                  kind: 'wardrobe',
                  view: 'lifecycle',
                })
              }
            >
              <ShoppingBag size={18} aria-hidden="true" />
              <strong>A20 买借租改与可用状态</strong>
              <small>洗护/借出/转卖自动排除今日方案</small>
            </button>
          </div>
        </section>

        {/* Explicit Write Audit Trail */}
        <section className="wn-card wn-subpanel" aria-labelledby="wn-audit-title">
          <div className="wn-subpanel__head">
            <div>
              <h3 id="wn-audit-title">显式写入审计（防静默写入校验）</h3>
              <p className="wn-helper-text">
                浏览、切页、开关试衣/选码弹层均不触发写入；只有你明确点击确认按钮才会留痕。
              </p>
            </div>
            <span className="wn-badge wn-badge--owned wn-tabular">
              累计显式写入 {state.writeCount} 次
            </span>
          </div>

          {state.committedWrites.length === 0 ? (
            <p className="wn-helper-text">
              目前为 0 次写入。你可以先在 Lumi 打开试衣/选码再关闭，观察此计数保持为 0。
            </p>
          ) : (
            <ul className="wn-audit-list">
              {state.committedWrites.map((item) => (
                <li key={item.id}>
                  <strong>{item.summary}</strong>
                  <small className="wn-tabular">
                    {item.kind} · {item.targetId}
                  </small>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    );
  };

  return (
    <div className="wn-shell" data-active-tab={state.activeTab}>
      {/* Desktop Left Editorial Rail */}
      <aside className="wn-desktop-rail" aria-label="桌面端五大入口导航">
        <div className="wn-rail-brand">
          <span className="wn-wordmark">
            MUSE<span>✦</span>
          </span>
          <small>ARCH A · 跨页工作区</small>
        </div>

        <nav className="wn-rail-nav" aria-label="主导航">
          {WORKSPACE_TABS.map((tab) => {
            const meta = TAB_META[tab];
            const Icon = TAB_ICONS[tab];
            const active = state.activeTab === tab;
            return (
              <button
                key={tab}
                type="button"
                className={`wn-rail-item${active ? ' is-active' : ''}${tab === 'lumi' ? ' wn-rail-item--lumi' : ''}`}
                aria-current={active ? 'page' : undefined}
                onClick={() => handleSelectTab(tab)}
              >
                <Icon size={18} strokeWidth={active ? 2.1 : 1.7} aria-hidden="true" />
                <div>
                  <strong>{meta.label}</strong>
                  <small>{meta.enLabel}</small>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Active Context Card in Rail */}
        <div className="wn-rail-context">
          <span className="wn-eyebrow">当前工作上下文</span>
          <dl>
            <div>
              <dt>Origin</dt>
              <dd>{TAB_META[state.origin].label}</dd>
            </div>
            <div>
              <dt>Look Ver</dt>
              <dd className="wn-tabular">{state.activeLookVersionId ?? '—'}</dd>
            </div>
            <div>
              <dt>显式写入</dt>
              <dd className="wn-tabular">{state.writeCount} 次</dd>
            </div>
          </dl>
          {state.origin !== state.activeTab && (
            <button
              type="button"
              className="wn-btn wn-btn--secondary wn-rail-return"
              onClick={() => store.returnToOrigin()}
            >
              <ArrowLeft size={13} aria-hidden="true" />
              <span>回到 {TAB_META[state.origin].label}</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Stage */}
      <div className="wn-stage">
        <ArchABadgeBar
          badge={state.archBadge}
          activeTab={state.activeTab}
          origin={state.origin}
          activeLookVersionId={state.activeLookVersionId}
          writeCount={state.writeCount}
        />

        <main
          ref={mainScrollRef}
          className="wn-main"
          onScroll={(event) => {
            const top = event.currentTarget.scrollTop;
            store.setScrollAnchor(state.activeTab, { scrollTop: top });
          }}
        >
          {state.activeTab === 'today' && renderTodayTab()}
          {state.activeTab === 'discover' && renderDiscoverTab()}
          {state.activeTab === 'lumi' && renderLumiTab()}
          {state.activeTab === 'wardrobe' && renderWardrobeTab()}
          {state.activeTab === 'profile' && renderProfileTab()}
        </main>
      </div>

      {/* Mobile Bottom 5-Entry Tab Bar */}
      <nav className="wn-mobile-tabs" aria-label="移动端主导航">
        {WORKSPACE_TABS.map((tab) => {
          const meta = TAB_META[tab];
          const Icon = TAB_ICONS[tab];
          const active = state.activeTab === tab;
          return (
            <button
              key={tab}
              type="button"
              className={`wn-mobile-tab${active ? ' is-active' : ''}${tab === 'lumi' ? ' wn-mobile-tab--lumi' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => handleSelectTab(tab)}
            >
              <Icon size={20} strokeWidth={active ? 2.1 : 1.7} aria-hidden="true" />
              <span>{meta.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Safe Cross-Entry Shared Modal / Drawer (Restores Exact Context with Zero Writes) */}
      {state.activeModal && (
        <div
          className="wn-modal-backdrop"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget) store.closeModal();
          }}
        >
          <div
            className="wn-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="wn-modal-title"
          >
            <header className="wn-modal__head">
              <div>
                <span className="wn-eyebrow">
                  共享安全弹层 · 关闭仅恢复上下文，零写入
                </span>
                <h2 id="wn-modal-title">{state.activeModal.title}</h2>
              </div>
              <button
                type="button"
                className="wn-icon-btn"
                aria-label="关闭弹层并恢复原上下文"
                onClick={() => store.closeModal()}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </header>

            {/* Arbitrary-Order Switcher between TryOn / Size / Product / Compare */}
            <div className="wn-modal__tabs" role="tablist" aria-label="共享工作台切换">
              {MODAL_TABS.map((tab) => {
                const active = state.activeModal?.kind === tab.kind;
                return (
                  <button
                    key={tab.kind}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`wn-pill-btn${active ? ' is-active' : ''}`}
                    onClick={() =>
                      store.switchModal(tab.kind, `${tab.label}（安全弹层）`)
                    }
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="wn-modal__body">
              {renderModalContent ? (
                renderModalContent({
                  kind: state.activeModal.kind,
                  state,
                  onSwitchModal: (kind, title) => store.switchModal(kind, title),
                  onClose: () => store.closeModal(),
                })
              ) : (
                <div className="wn-modal-default">
                  <div className="wn-callout wn-callout--neutral">
                    <div className="wn-callout__body">
                      <strong>
                        当前预览：
                        {state.activeModal.previewProductRef?.title ??
                          activeVersion.outerwearName}
                      </strong>
                      <p>
                        返回锚点已锁定：tab=
                        <code>{state.activeModal.returnSnapshot.activeTab}</code>{' '}
                        · origin=
                        <code>{state.activeModal.returnSnapshot.origin}</code> ·
                        lookVersion=
                        <code>
                          {state.activeModal.returnSnapshot.activeLookVersionId ??
                            '—'}
                        </code>
                      </p>
                    </div>
                  </div>

                  {/* Temporary SKU Preview Switcher inside Modal */}
                  <div className="wn-modal-sku-row">
                    <span className="wn-helper-text">
                      弹层内临时切换对比 SKU（关闭后自动还原原选款，不写入）：
                    </span>
                    <div className="wn-pill-bar">
                      {LUMI_LOOK_VERSIONS.filter((v) => v.productRef).map((v) => {
                        const isPreviewing =
                          state.activeModal?.previewProductRef?.productId ===
                          v.productRef!.productId;
                        return (
                          <button
                            key={v.versionId}
                            type="button"
                            className={`wn-pill-btn${isPreviewing ? ' is-active' : ''}`}
                            onClick={() =>
                              store.previewInModal({
                                previewProductRef: v.productRef!,
                                previewLookVersionId: v.versionId,
                              })
                            }
                          >
                            {v.productRef!.title}（¥{v.productRef!.priceYuan}）
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {state.activeModal.kind === 'tryon' && (
                    <p className="wn-helper-text">
                      试衣插槽就绪：支持接入 `LiveTryOnMirror`（iKawn Mirror 实时试衣 / 相机拒绝切换静态 Seedream 照片，默认离线安全模式）。
                    </p>
                  )}
                  {state.activeModal.kind === 'size' && (
                    <p className="wn-helper-text">
                      选码插槽就绪：支持接入 `FitComparisonTable`（参考衣实测 vs 当前 SKU 商家尺码表，切款自动失效旧码表）。
                    </p>
                  )}
                </div>
              )}
            </div>

            <footer className="wn-modal__foot">
              <button
                type="button"
                className="wn-btn wn-btn--secondary"
                onClick={() => store.closeModal()}
              >
                关闭并返回原卡（零写入）
              </button>
              <button
                type="button"
                className="wn-btn wn-btn--primary"
                onClick={() => {
                  const target =
                    state.activeModal?.previewProductRef?.productId ??
                    state.activeLookVersionId ??
                    'candidate';
                  store.commitExplicitWrite({
                    kind: 'save_wishlist',
                    targetId: target,
                    summary: `显式确认收藏候选：${state.activeModal?.previewProductRef?.title ?? activeVersion.outerwearName}`,
                  });
                }}
              >
                仅收藏此候选（显式确认）
              </button>
            </footer>
          </div>
        </div>
      )}
    </div>
  );
}
