/**
 * MUSE-A Cross-Page Shared Workspace Store (01-产品.md / A00 / S14)
 *
 * Pure, framework-agnostic store managing:
 * - Five primary entries: `today` (今日) | `discover` (发现) | `lumi` (Lumi) | `wardrobe` (衣橱) | `profile` (我的)
 * - Cross-entry Look handoff preserving `origin`, `activeLookId`, `activeLookVersionId`,
 *   `selectedProductRef`, and per-tab `scrollAnchors`
 * - Safe shared modal/drawer stack (`tryon`, `size`, `product_detail`, `look_compare`, `source_viewer`, `task_drawer`)
 *   whose close ALWAYS restores the exact pre-modal context with ZERO unintended writes
 * - Sanitized Architecture A environment badge (`arch-a` + buildId + API endpoint, zero secret leakage)
 */

export const WORKSPACE_TABS = [
  'today',
  'discover',
  'lumi',
  'wardrobe',
  'profile',
] as const;

export type WorkspaceTab = (typeof WORKSPACE_TABS)[number];

/** Compatibility mapping for dynamic-cards EntrySurface (`closet` / `mine`). */
export type LegacyEntrySurface = 'today' | 'discover' | 'lumi' | 'closet' | 'mine';

export const TAB_META: Record<
  WorkspaceTab,
  {
    label: string;
    enLabel: string;
    shortDesc: string;
    entrySurface: LegacyEntrySurface;
  }
> = {
  today: {
    label: '今日',
    enLabel: 'Today',
    shortDesc: '天气、可穿方案与日程确认',
    entrySurface: 'today',
  },
  discover: {
    label: '发现',
    enLabel: 'Discover',
    shortDesc: '小红书灵感、当季风格与同款复刻',
    entrySurface: 'discover',
  },
  lumi: {
    label: 'Lumi',
    enLabel: 'Lumi',
    shortDesc: '私人造型师对话、锁单品与多版本对比',
    entrySurface: 'lumi',
  },
  wardrobe: {
    label: '衣橱',
    enLabel: 'Wardrobe',
    shortDesc: '可用状态、参考衣、生命周期与胶囊清单',
    entrySurface: 'closet',
  },
  profile: {
    label: '我的',
    enLabel: 'Profile',
    shortDesc: '风格与合身档案、记忆纠错与阶段体验',
    entrySurface: 'mine',
  },
};

export function toLegacyEntrySurface(tab: WorkspaceTab): LegacyEntrySurface {
  return TAB_META[tab].entrySurface;
}

export function fromLegacyEntrySurface(surface: LegacyEntrySurface): WorkspaceTab {
  if (surface === 'closet') return 'wardrobe';
  if (surface === 'mine') return 'profile';
  return surface;
}

export interface SelectedProductRef {
  productId: string;
  skuId?: string;
  title: string;
  brand?: string;
  priceYuan?: number;
  sourcePlatform?: 'taobao' | 'xiaohongshu' | 'in_store' | 'wardrobe';
  ownershipStatus: 'owned' | 'candidate' | 'wishlist';
  sourceUrl?: string;
}

export interface ScrollAnchor {
  scrollTop: number;
  anchorId?: string;
  section?: string;
  updatedAt: string;
}

export interface LookHandoffContext {
  id: string;
  sourceTab: WorkspaceTab;
  sourceNoteId?: string;
  sourceAuthor?: string;
  sourceTitle?: string;
  extractRule?: string;
  lockedGarmentIds: string[];
  budgetYuan?: number;
  promptPreview?: string;
  createdAt: string;
}

export type WorkspaceModalKind =
  | 'tryon'
  | 'size'
  | 'product_detail'
  | 'look_compare'
  | 'source_viewer'
  | 'task_drawer';

export interface WorkspaceContextSnapshot {
  activeTab: WorkspaceTab;
  origin: WorkspaceTab;
  activeLookId: string | null;
  activeLookVersionId: string | null;
  selectedProductRef: SelectedProductRef | null;
  scrollAnchors: Record<WorkspaceTab, ScrollAnchor>;
  handoff: LookHandoffContext | null;
}

export interface WorkspaceModalState {
  kind: WorkspaceModalKind;
  title: string;
  /** Preview SKU/look inside drawer; discarded on close without writing. */
  previewProductRef: SelectedProductRef | null;
  previewLookVersionId: string | null;
  visitedKinds: WorkspaceModalKind[];
  openedAt: string;
  returnSnapshot: WorkspaceContextSnapshot;
}

export interface ArchBadgeState {
  arch: 'arch-a';
  archLabel: string;
  buildId: string;
  apiEndpoint: string;
  appOrigin: string;
  dbTarget: string;
  verified: boolean;
  warning?: string;
}

export interface CommittedWriteRecord {
  id: string;
  kind:
    | 'adopt_today'
    | 'schedule_tomorrow'
    | 'save_wishlist'
    | 'confirm_purchase'
    | 'save_cold_start'
    | 'update_garment_status'
    | 'confirm_room_adoption'
    | 'revoke_room_access'
    | 'log_wear_feedback';
  targetId: string;
  summary: string;
  confirmedAt: string;
}

export interface WorkspaceState {
  activeTab: WorkspaceTab;
  origin: WorkspaceTab;
  activeLookId: string | null;
  activeLookVersionId: string | null;
  selectedProductRef: SelectedProductRef | null;
  scrollAnchors: Record<WorkspaceTab, ScrollAnchor>;
  archBadge: ArchBadgeState;
  handoff: LookHandoffContext | null;
  activeModal: WorkspaceModalState | null;
  /** Strict audit trail: only incremented by explicit user-confirmed write operations. */
  writeCount: number;
  committedWrites: CommittedWriteRecord[];
}

const SECRET_KEY_PATTERN =
  /(secret|token|key|password|passwd|auth|cookie|credential|private|bearer|apikey|ikawn|justone)/i;

const SECRET_QUERY_PARAM_PATTERN =
  /(token|key|secret|auth|sig|signature|password|session|cookie|bearer|code)/i;

/**
 * Scrubs any credentials, userinfo, or secret-looking query params from a URL or path
 * before displaying it in `ArchABadgeBar` (A00 / S14 security invariant).
 */
export function sanitizeApiEndpoint(rawEndpoint: string): string {
  const trimmed = rawEndpoint.trim();
  if (!trimmed) return '/api/v1';

  // Relative paths: drop query string & fragment to prevent leaking tokens in query params.
  if (trimmed.startsWith('/')) {
    const cleanPath = trimmed.split(/[?#]/)[0] || '/api/v1';
    return cleanPath;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '/api/v1';
    }
    // Strip username/password credentials completely.
    parsed.username = '';
    parsed.password = '';
    parsed.hash = '';

    // Remove any sensitive query parameters; preserve benign diagnostics only if safe.
    const safeParams = new URLSearchParams();
    parsed.searchParams.forEach((value, key) => {
      if (!SECRET_QUERY_PARAM_PATTERN.test(key) && value.length <= 32) {
        safeParams.set(key, value);
      }
    });
    const queryStr = safeParams.toString();
    return `${parsed.origin}${parsed.pathname}${queryStr ? `?${queryStr}` : ''}`;
  } catch {
    return '/api/v1';
  }
}

/**
 * Redacts any sensitive key-value pairs from diagnostic metadata passed into the arch badge.
 */
export function redactDiagnosticBag(
  input: Record<string, unknown>,
): Record<string, string> {
  const safe: Record<string, string> = {};
  for (const [key, val] of Object.entries(input)) {
    if (SECRET_KEY_PATTERN.test(key)) continue;
    if (typeof val === 'string') {
      if (/^(sk-|ghp_|eyJ|Bearer\s)/i.test(val.trim())) continue;
      safe[key] = val.slice(0, 80);
    } else if (typeof val === 'number' || typeof val === 'boolean') {
      safe[key] = String(val);
    }
  }
  return safe;
}

export function sanitizeArchBadge(
  input?: Partial<ArchBadgeState>,
): ArchBadgeState {
  const apiEndpoint = sanitizeApiEndpoint(
    input?.apiEndpoint ?? 'http://127.0.0.1:8887/api/v1',
  );
  const appOrigin = sanitizeApiEndpoint(
    input?.appOrigin ?? 'http://127.0.0.1:5279',
  );
  const buildIdRaw = (input?.buildId ?? 'arch-a-20261215.1').trim();
  const safeBuildId = SECRET_KEY_PATTERN.test(buildIdRaw)
    ? 'arch-a-local'
    : buildIdRaw.slice(0, 48);

  const dbTargetRaw = (input?.dbTarget ?? 'muse_a @ 127.0.0.1:56432').trim();
  const safeDbTarget = dbTargetRaw
    .replace(/postgres(?:ql)?:\/\/[^@]+@/gi, '')
    .slice(0, 48);

  const isIsolatedPort =
    apiEndpoint.includes(':8887') ||
    apiEndpoint.startsWith('/api') ||
    input?.verified === true;

  const warning =
    input?.warning ??
    (apiEndpoint.includes(':8787')
      ? '警告：检测到疑似旧架构端口 8787，请确认代理已指向 A 架构 8887。'
      : undefined);

  return {
    arch: 'arch-a',
    archLabel: input?.archLabel ?? '架构 A · 独立工作区',
    buildId: safeBuildId,
    apiEndpoint,
    appOrigin,
    dbTarget: safeDbTarget,
    verified: Boolean(isIsolatedPort && !warning),
    ...(warning ? { warning } : {}),
  };
}

export function createDefaultScrollAnchors(
  now = '2026-12-15T09:00:00Z',
): Record<WorkspaceTab, ScrollAnchor> {
  return {
    today: { scrollTop: 0, section: 'morning-look', updatedAt: now },
    discover: { scrollTop: 0, section: 'for-you', updatedAt: now },
    lumi: { scrollTop: 0, section: 'active-thread', updatedAt: now },
    wardrobe: { scrollTop: 0, section: 'available', updatedAt: now },
    profile: { scrollTop: 0, section: 'overview', updatedAt: now },
  };
}

function cloneScrollAnchors(
  anchors: Record<WorkspaceTab, ScrollAnchor>,
): Record<WorkspaceTab, ScrollAnchor> {
  return {
    today: { ...anchors.today },
    discover: { ...anchors.discover },
    lumi: { ...anchors.lumi },
    wardrobe: { ...anchors.wardrobe },
    profile: { ...anchors.profile },
  };
}

function cloneProductRef(
  ref: SelectedProductRef | null,
): SelectedProductRef | null {
  return ref ? { ...ref } : null;
}

function cloneHandoff(
  handoff: LookHandoffContext | null,
): LookHandoffContext | null {
  return handoff
    ? {
        ...handoff,
        lockedGarmentIds: [...handoff.lockedGarmentIds],
      }
    : null;
}

export function createInitialWorkspaceState(
  overrides?: Partial<WorkspaceState>,
): WorkspaceState {
  const defaultAnchors = createDefaultScrollAnchors();
  return {
    activeTab: overrides?.activeTab ?? 'today',
    origin: overrides?.origin ?? overrides?.activeTab ?? 'today',
    activeLookId: overrides?.activeLookId ?? 'look-commute-01',
    activeLookVersionId: overrides?.activeLookVersionId ?? 'lv-01-zero-budget',
    selectedProductRef: overrides?.selectedProductRef
      ? cloneProductRef(overrides.selectedProductRef)
      : null,
    scrollAnchors: overrides?.scrollAnchors
      ? cloneScrollAnchors(overrides.scrollAnchors)
      : defaultAnchors,
    archBadge: sanitizeArchBadge(overrides?.archBadge),
    handoff: overrides?.handoff ? cloneHandoff(overrides.handoff) : null,
    activeModal: overrides?.activeModal ?? null,
    writeCount: overrides?.writeCount ?? 0,
    committedWrites: overrides?.committedWrites
      ? overrides.committedWrites.map((item) => ({ ...item }))
      : [],
  };
}

export interface HandoffLookInput {
  fromTab: WorkspaceTab;
  targetTab?: WorkspaceTab;
  lookId: string;
  lookVersionId: string;
  selectedProductRef?: SelectedProductRef | null;
  scrollAnchor?: Partial<ScrollAnchor>;
  sourceNoteId?: string;
  sourceAuthor?: string;
  sourceTitle?: string;
  extractRule?: string;
  lockedGarmentIds?: string[];
  budgetYuan?: number;
  promptPreview?: string;
  timestamp?: string;
}

export interface OpenModalInput {
  kind: WorkspaceModalKind;
  title: string;
  previewProductRef?: SelectedProductRef | null;
  previewLookVersionId?: string | null;
  timestamp?: string;
}

export interface ExplicitWriteInput {
  kind: CommittedWriteRecord['kind'];
  targetId: string;
  summary: string;
  timestamp?: string;
}

export type WorkspaceAction =
  | {
      type: 'SELECT_TAB';
      tab: WorkspaceTab;
      preserveOrigin?: boolean;
      scrollAnchorOfLeavingTab?: Partial<ScrollAnchor>;
      timestamp?: string;
    }
  | {
      type: 'SET_SCROLL_ANCHOR';
      tab: WorkspaceTab;
      anchor: Partial<ScrollAnchor>;
      timestamp?: string;
    }
  | {
      type: 'SET_ACTIVE_LOOK';
      lookId: string | null;
      lookVersionId: string | null;
      selectedProductRef?: SelectedProductRef | null;
    }
  | {
      type: 'SELECT_PRODUCT';
      productRef: SelectedProductRef | null;
    }
  | {
      type: 'HANDOFF_LOOK';
      payload: HandoffLookInput;
    }
  | {
      type: 'RETURN_TO_ORIGIN';
    }
  | {
      type: 'OPEN_MODAL';
      payload: OpenModalInput;
    }
  | {
      type: 'SWITCH_MODAL';
      kind: WorkspaceModalKind;
      title: string;
      previewProductRef?: SelectedProductRef | null;
      previewLookVersionId?: string | null;
    }
  | {
      type: 'PREVIEW_IN_MODAL';
      previewProductRef?: SelectedProductRef | null;
      previewLookVersionId?: string | null;
    }
  | {
      type: 'CLOSE_MODAL';
    }
  | {
      type: 'COMMIT_EXPLICIT_WRITE';
      payload: ExplicitWriteInput;
    }
  | {
      type: 'UPDATE_ARCH_BADGE';
      patch: Partial<ArchBadgeState>;
    };

function captureSnapshot(state: WorkspaceState): WorkspaceContextSnapshot {
  return {
    activeTab: state.activeTab,
    origin: state.origin,
    activeLookId: state.activeLookId,
    activeLookVersionId: state.activeLookVersionId,
    selectedProductRef: cloneProductRef(state.selectedProductRef),
    scrollAnchors: cloneScrollAnchors(state.scrollAnchors),
    handoff: cloneHandoff(state.handoff),
  };
}

export function workspaceReducer(
  state: WorkspaceState,
  action: WorkspaceAction,
): WorkspaceState {
  switch (action.type) {
    case 'SELECT_TAB': {
      const now = action.timestamp ?? new Date().toISOString();
      const nextAnchors = cloneScrollAnchors(state.scrollAnchors);
      if (action.scrollAnchorOfLeavingTab) {
        nextAnchors[state.activeTab] = {
          ...nextAnchors[state.activeTab],
          ...action.scrollAnchorOfLeavingTab,
          updatedAt: now,
        };
      }
      return {
        ...state,
        activeTab: action.tab,
        origin: action.preserveOrigin ? state.origin : state.activeTab,
        scrollAnchors: nextAnchors,
      };
    }

    case 'SET_SCROLL_ANCHOR': {
      const now = action.timestamp ?? new Date().toISOString();
      const nextAnchors = cloneScrollAnchors(state.scrollAnchors);
      nextAnchors[action.tab] = {
        ...nextAnchors[action.tab],
        ...action.anchor,
        updatedAt: now,
      };
      return {
        ...state,
        scrollAnchors: nextAnchors,
      };
    }

    case 'SET_ACTIVE_LOOK': {
      return {
        ...state,
        activeLookId: action.lookId,
        activeLookVersionId: action.lookVersionId,
        selectedProductRef:
          action.selectedProductRef !== undefined
            ? cloneProductRef(action.selectedProductRef)
            : state.selectedProductRef,
      };
    }

    case 'SELECT_PRODUCT': {
      return {
        ...state,
        selectedProductRef: cloneProductRef(action.productRef),
      };
    }

    case 'HANDOFF_LOOK': {
      const p = action.payload;
      const now = p.timestamp ?? new Date().toISOString();
      const nextAnchors = cloneScrollAnchors(state.scrollAnchors);
      if (p.scrollAnchor) {
        nextAnchors[p.fromTab] = {
          ...nextAnchors[p.fromTab],
          ...p.scrollAnchor,
          updatedAt: now,
        };
      }
      const nextHandoff: LookHandoffContext = {
        id: `handoff-${p.fromTab}-${p.lookVersionId}`,
        sourceTab: p.fromTab,
        sourceNoteId: p.sourceNoteId,
        sourceAuthor: p.sourceAuthor,
        sourceTitle: p.sourceTitle,
        extractRule: p.extractRule,
        lockedGarmentIds: [...(p.lockedGarmentIds ?? [])],
        budgetYuan: p.budgetYuan,
        promptPreview: p.promptPreview,
        createdAt: now,
      };
      return {
        ...state,
        origin: p.fromTab,
        activeTab: p.targetTab ?? 'lumi',
        activeLookId: p.lookId,
        activeLookVersionId: p.lookVersionId,
        selectedProductRef:
          p.selectedProductRef !== undefined
            ? cloneProductRef(p.selectedProductRef)
            : state.selectedProductRef,
        scrollAnchors: nextAnchors,
        handoff: nextHandoff,
        activeModal: null,
      };
    }

    case 'RETURN_TO_ORIGIN': {
      // Restores user to their saved origin tab while keeping active look & scroll anchor intact.
      return {
        ...state,
        activeTab: state.origin,
        activeModal: null,
      };
    }

    case 'OPEN_MODAL': {
      const p = action.payload;
      const now = p.timestamp ?? new Date().toISOString();
      // If a modal is already open, keep the ORIGINAL pre-modal returnSnapshot so
      // TryOn <-> Size switching always returns to the exact underlying page anchor!
      const returnSnapshot = state.activeModal
        ? state.activeModal.returnSnapshot
        : captureSnapshot(state);
      const visitedKinds = state.activeModal
        ? state.activeModal.visitedKinds.includes(p.kind)
          ? [...state.activeModal.visitedKinds]
          : [...state.activeModal.visitedKinds, p.kind]
        : [p.kind];

      return {
        ...state,
        activeModal: {
          kind: p.kind,
          title: p.title,
          previewProductRef:
            p.previewProductRef !== undefined
              ? cloneProductRef(p.previewProductRef)
              : cloneProductRef(state.selectedProductRef),
          previewLookVersionId:
            p.previewLookVersionId !== undefined
              ? p.previewLookVersionId
              : state.activeLookVersionId,
          visitedKinds,
          openedAt: state.activeModal?.openedAt ?? now,
          returnSnapshot,
        },
      };
    }

    case 'SWITCH_MODAL': {
      if (!state.activeModal) {
        return workspaceReducer(state, {
          type: 'OPEN_MODAL',
          payload: {
            kind: action.kind,
            title: action.title,
            previewProductRef: action.previewProductRef,
            previewLookVersionId: action.previewLookVersionId,
          },
        });
      }
      const visitedKinds = state.activeModal.visitedKinds.includes(action.kind)
        ? [...state.activeModal.visitedKinds]
        : [...state.activeModal.visitedKinds, action.kind];
      return {
        ...state,
        activeModal: {
          ...state.activeModal,
          kind: action.kind,
          title: action.title,
          previewProductRef:
            action.previewProductRef !== undefined
              ? cloneProductRef(action.previewProductRef)
              : state.activeModal.previewProductRef,
          previewLookVersionId:
            action.previewLookVersionId !== undefined
              ? action.previewLookVersionId
              : state.activeModal.previewLookVersionId,
          visitedKinds,
        },
      };
    }

    case 'PREVIEW_IN_MODAL': {
      if (!state.activeModal) return state;
      return {
        ...state,
        activeModal: {
          ...state.activeModal,
          previewProductRef:
            action.previewProductRef !== undefined
              ? cloneProductRef(action.previewProductRef)
              : state.activeModal.previewProductRef,
          previewLookVersionId:
            action.previewLookVersionId !== undefined
              ? action.previewLookVersionId
              : state.activeModal.previewLookVersionId,
        },
      };
    }

    case 'CLOSE_MODAL': {
      // CRITICAL INVARIANT (01-产品.md):
      // Closing a modal/drawer ONLY restores the exact pre-modal context snapshot,
      // discarding ephemeral preview selections and NEVER mutating writeCount or committedWrites.
      if (!state.activeModal) return state;
      const snap = state.activeModal.returnSnapshot;
      return {
        ...state,
        activeTab: snap.activeTab,
        origin: snap.origin,
        activeLookId: snap.activeLookId,
        activeLookVersionId: snap.activeLookVersionId,
        selectedProductRef: cloneProductRef(snap.selectedProductRef),
        scrollAnchors: cloneScrollAnchors(snap.scrollAnchors),
        handoff: cloneHandoff(snap.handoff),
        activeModal: null,
      };
    }

    case 'COMMIT_EXPLICIT_WRITE': {
      const p = action.payload;
      const record: CommittedWriteRecord = {
        id: `write-${state.writeCount + 1}-${p.targetId}`,
        kind: p.kind,
        targetId: p.targetId,
        summary: p.summary,
        confirmedAt: p.timestamp ?? new Date().toISOString(),
      };
      return {
        ...state,
        writeCount: state.writeCount + 1,
        committedWrites: [record, ...state.committedWrites].slice(0, 50),
      };
    }

    case 'UPDATE_ARCH_BADGE': {
      return {
        ...state,
        archBadge: sanitizeArchBadge({
          ...state.archBadge,
          ...action.patch,
        }),
      };
    }

    default:
      return state;
  }
}

export interface WorkspaceStore {
  getState: () => WorkspaceState;
  dispatch: (action: WorkspaceAction) => WorkspaceState;
  subscribe: (listener: () => void) => () => void;
  selectTab: (
    tab: WorkspaceTab,
    options?: {
      preserveOrigin?: boolean;
      scrollAnchorOfLeavingTab?: Partial<ScrollAnchor>;
    },
  ) => WorkspaceState;
  setScrollAnchor: (
    tab: WorkspaceTab,
    anchor: Partial<ScrollAnchor>,
  ) => WorkspaceState;
  setActiveLook: (
    lookId: string | null,
    lookVersionId: string | null,
    selectedProductRef?: SelectedProductRef | null,
  ) => WorkspaceState;
  selectProduct: (productRef: SelectedProductRef | null) => WorkspaceState;
  handoffLook: (payload: HandoffLookInput) => WorkspaceState;
  returnToOrigin: () => WorkspaceState;
  openModal: (payload: OpenModalInput) => WorkspaceState;
  switchModal: (
    kind: WorkspaceModalKind,
    title: string,
    options?: {
      previewProductRef?: SelectedProductRef | null;
      previewLookVersionId?: string | null;
    },
  ) => WorkspaceState;
  previewInModal: (options: {
    previewProductRef?: SelectedProductRef | null;
    previewLookVersionId?: string | null;
  }) => WorkspaceState;
  closeModal: () => WorkspaceState;
  commitExplicitWrite: (payload: ExplicitWriteInput) => WorkspaceState;
  updateArchBadge: (patch: Partial<ArchBadgeState>) => WorkspaceState;
}

export function createWorkspaceStore(
  initialOverrides?: Partial<WorkspaceState>,
): WorkspaceStore {
  let currentState = createInitialWorkspaceState(initialOverrides);
  const listeners = new Set<() => void>();

  const dispatch = (action: WorkspaceAction): WorkspaceState => {
    const nextState = workspaceReducer(currentState, action);
    if (nextState !== currentState) {
      currentState = nextState;
      for (const listener of listeners) {
        listener();
      }
    }
    return currentState;
  };

  return {
    getState: () => currentState,
    dispatch,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    selectTab: (tab, options) =>
      dispatch({
        type: 'SELECT_TAB',
        tab,
        preserveOrigin: options?.preserveOrigin,
        scrollAnchorOfLeavingTab: options?.scrollAnchorOfLeavingTab,
      }),
    setScrollAnchor: (tab, anchor) =>
      dispatch({ type: 'SET_SCROLL_ANCHOR', tab, anchor }),
    setActiveLook: (lookId, lookVersionId, selectedProductRef) =>
      dispatch({
        type: 'SET_ACTIVE_LOOK',
        lookId,
        lookVersionId,
        selectedProductRef,
      }),
    selectProduct: (productRef) =>
      dispatch({ type: 'SELECT_PRODUCT', productRef }),
    handoffLook: (payload) => dispatch({ type: 'HANDOFF_LOOK', payload }),
    returnToOrigin: () => dispatch({ type: 'RETURN_TO_ORIGIN' }),
    openModal: (payload) => dispatch({ type: 'OPEN_MODAL', payload }),
    switchModal: (kind, title, options) =>
      dispatch({
        type: 'SWITCH_MODAL',
        kind,
        title,
        previewProductRef: options?.previewProductRef,
        previewLookVersionId: options?.previewLookVersionId,
      }),
    previewInModal: (options) =>
      dispatch({
        type: 'PREVIEW_IN_MODAL',
        previewProductRef: options.previewProductRef,
        previewLookVersionId: options.previewLookVersionId,
      }),
    closeModal: () => dispatch({ type: 'CLOSE_MODAL' }),
    commitExplicitWrite: (payload) =>
      dispatch({ type: 'COMMIT_EXPLICIT_WRITE', payload }),
    updateArchBadge: (patch) => dispatch({ type: 'UPDATE_ARCH_BADGE', patch }),
  };
}
