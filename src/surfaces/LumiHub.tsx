import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import ShoppingReply from '../components/ShoppingReply';
import { shoppingIds } from '../product-links';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Loader2,
  Menu,
  MessageSquare,
  Ruler,
  Sparkles,
  SquarePen,
  Video,
  X,
} from 'lucide-react';
import { MuseSheet } from './MuseSheet.tsx';
import { canonicalSizeProductId, findSizeProduct, sizeActionOptions, sameSizeProduct, type SizeConsultantOpenOptions } from './size-entry.ts';
import { adaptBackendProduct, normalizeSnakeToCamel } from '../api/muse2Client.ts';
import {
  DEFAULT_DEEP_RESEARCH_STAGES,
  DEFAULT_SCENARIO_CHIPS,
  DEFAULT_STYLIST_9_STAGES,
  DeepResearchBanner,
  MultimodalComposer,
  NORMAL_CARD_FIXTURES,
  ReplyEnvelopeView,
  createDemoLumiReplyEnvelope,
  formatActionFollowUp,
  safeExternalUrl,
  type MultimodalSubmission,
} from '../generative/index.ts';
import {
  displayAgentText,
  extractTaskReplyEnvelopes,
  deriveReasoningStages,
  projectConversation,
  taskIsWorking,
} from '../conversation.ts';
import { errorMessage, type Api, type Draft, type Task } from '../api/client.ts';
import { useConversation } from '../hooks/useConversation.ts';
import type {
  DiscoverFeedItem,
  FitProfile,
  GenerativeCard,
  GenerativeCardAction,
  LumiReplyEnvelope,
  MuseGarment,
  MuseOutfit,
  MuseProduct,
  ProactiveSchedule,
  ReasoningStage,
  StyleProfile,
} from '../types/muse2.ts';
import {
  buildDemoLumiReply,
  type DataProvenance,
} from './muse2Fixtures.ts';
import {
  extractCorrectedMemoryStatement,
  resolveOutfitFromAction,
} from './lumiActions.ts';

interface LocalTurn {
  id: string;
  userText: string;
  attachmentLabels?: string[];
  envelope: LumiReplyEnvelope;
  isDeepResearch: boolean;
  stages: ReasoningStage[];
  provenance: DataProvenance;
}

export interface LumiHubProps {
  mode: 'demo' | 'live';
  api?: Api | null;
  owner?: string;
  draft?: Draft | null;
  aiEnabled: boolean;
  navCollapsed?: boolean;
  onToggleNav?: () => void;
  onCollapseNav?: () => void;
  flushDraft?: () => Promise<Draft>;
  onTaskChange?: (task: Task | null) => void;
  garments: MuseGarment[];
  products: MuseProduct[];
  styleProfile: StyleProfile;
  fitProfile: FitProfile;
  schedules: ProactiveSchedule[];
  discoverFeed: DiscoverFeedItem[];
  initialPrompt?: string;
  onPromptConsumed?: () => void;
  onOpenFittingRoom: (opts?: { mode?: 'photo' | 'realtime' | 'compare'; product?: MuseProduct; outfit?: MuseOutfit }) => void;
  onOpenSizeConsultant: (product?: MuseProduct, options?: SizeConsultantOpenOptions) => void;
  onOpenProductGain: (product: MuseProduct) => void;
  onAdoptOutfit: (outfit?: MuseOutfit) => void;
  onMemoryAction: (memoryId: string, action: 'confirm' | 'dismiss' | 'correct', statement?: string) => void;
  onTriggerDream: () => void;
  onToggleSchedule: (schedule: ProactiveSchedule) => void;
  onRunScheduleNow: (schedule: ProactiveSchedule) => void;
  onNotify: (msg: string) => void;
}

function buildAllElevenCardsEnvelope(): LumiReplyEnvelope {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    replyId: `reply-showcase-${Date.now()}`,
    turnId: `turn-showcase-${Date.now()}`,
    state: 'complete',
    blocks: [
      {
        kind: 'text',
        id: 'showcase-intro',
        text: '以下为 MUSE 2.0 全部 11 种 Generative UI 动态交互卡片完整体验（示例数据，零云端计费）。每张卡片上的按钮都可直接驱动试衣间、尺码顾问、记忆管理或下一轮 Lumi 对话。',
      },
      NORMAL_CARD_FIXTURES.OutfitCard,
      NORMAL_CARD_FIXTURES.ProductCard,
      NORMAL_CARD_FIXTURES.InspirationCard,
      NORMAL_CARD_FIXTURES.ComparisonCard,
      NORMAL_CARD_FIXTURES.TryOnCard,
      NORMAL_CARD_FIXTURES.SizeCard,
      NORMAL_CARD_FIXTURES.WeatherCard,
      NORMAL_CARD_FIXTURES.CalendarCard,
      NORMAL_CARD_FIXTURES.ReportCard,
      NORMAL_CARD_FIXTURES.MemoryCard,
      { ...NORMAL_CARD_FIXTURES.TaskCard, updatedAt: now },
    ],
  };
}

function completedStages(base: ReasoningStage[]): ReasoningStage[] {
  return base.map((s) => ({ ...s, status: 'done' as const }));
}

function ToolStepsAccordion({
  stages,
  working,
  onCancel,
}: {
  stages: ReasoningStage[];
  working: boolean;
  onCancel?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  // Deduplicate repeated tool labels cleanly (like Gemini / Ant Design X ThoughtChain)
  const grouped: Array<{ id: string; label: string; count: number; status: ReasoningStage['status'] }> = [];
  for (const st of stages) {
    const cleanLabel = st.label.trim();
    const prev = grouped.at(-1);
    if (prev && prev.label === cleanLabel) {
      prev.count += 1;
      if (st.status === 'running') prev.status = 'running';
      else if (st.status === 'failed' && prev.status !== 'running') prev.status = 'failed';
    } else {
      grouped.push({ id: st.id, label: cleanLabel, count: 1, status: st.status });
    }
  }

  const currentStep = grouped.find((s) => s.status === 'running') ?? grouped.at(-1);
  const summaryText = working
    ? `${currentStep?.label || '正在思考'}…`
    : grouped.length > 0
      ? `已${grouped.at(-1)!.label}（共 ${grouped.length} 步）`
      : '已完成穿搭整理';

  return (
    <div className="m2-thought-chain">
      <div className="m2-thought-header">
        <button
          type="button"
          className="m2-thought-trigger"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          {working && (
            <Loader2 size={14} className="live-spinner" style={{ color: 'var(--m2-wine)', flexShrink: 0 }} />
          )}
          <span className="m2-thought-summary">{summaryText}</span>
          {expanded ? (
            <ChevronUp size={15} style={{ flexShrink: 0, color: 'var(--m2-muted)' }} />
          ) : (
            <ChevronDown size={15} style={{ flexShrink: 0, color: 'var(--m2-muted)' }} />
          )}
        </button>
        {working && onCancel && (
          <button
            type="button"
            className="m2-btn sm ghost"
            style={{ padding: '2px 8px', fontSize: 11 }}
            onClick={onCancel}
          >
            停止
          </button>
        )}
      </div>

      {expanded && grouped.length > 0 && (
        <div className="m2-thought-timeline">
          {grouped.map((st, idx) => (
            <div
              key={st.id || idx}
              className={`m2-thought-step${st.status === 'failed' ? ' is-failed' : ''}`}
            >
              <span>
                {st.label}
                {st.count > 1 ? ` ×${st.count}` : ''}
              </span>
            </div>
          ))}
          {!working && (
            <div className="m2-thought-done">
              <CheckCircle2 size={14} />
              <span>完成</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function hydrateEnvelopeMedia<T extends LumiReplyEnvelope | { blocks: unknown[] }>(
  envelope: T,
  garments: MuseGarment[],
  products: MuseProduct[],
): T {
  const garmentById = new Map<string, string>();
  const garmentByName = new Map<string, string>();
  for (const g of garments) {
    if (g.imageUrl) {
      garmentById.set(g.id, g.imageUrl);
      garmentByName.set(g.name, g.imageUrl);
      garmentByName.set(g.name.replace(/^体验\s*·\s*/, ''), g.imageUrl);
    }
  }
  const productById = new Map<string, string>();
  for (const p of products) {
    if (p.imageUrls[0]) {
      productById.set(p.id, p.imageUrls[0]);
      if (p.externalId) productById.set(p.externalId, p.imageUrls[0]);
    }
  }

  const hydrateOutfit = (o: MuseOutfit): MuseOutfit => ({
    ...o,
    items: (o.items || []).map((item) => {
      const cleanName = (item.name || '').replace(/^体验\s*·\s*/, '');
      if (item.imageUrl) return { ...item, name: cleanName };
      const resolved =
        garmentById.get(item.refId) ||
        garmentByName.get(item.name) ||
        garmentByName.get(cleanName) ||
        productById.get(item.refId);
      return resolved ? { ...item, name: cleanName, imageUrl: resolved } : { ...item, name: cleanName };
    }),
  });

  // Coalesce multiple OutfitCard blocks in a single reply into ONE switchable OutfitCard
  const mergedBlocks: unknown[] = [];
  let firstOutfitIdx = -1;
  const seenOutfitKeys = new Set<string>();
  const collectedOutfits: MuseOutfit[] = [];

  for (const rawBlock of envelope.blocks) {
    const block = rawBlock as Record<string, unknown>;
    if (block.kind === 'card' && block.type === 'OutfitCard') {
      const data = block.data as { outfits?: MuseOutfit[] } | undefined;
      const list = Array.isArray(data?.outfits) ? data!.outfits : [];
      for (const o of list) {
        const key = o.id || `${o.tier}:${o.title}`;
        if (!seenOutfitKeys.has(key)) {
          seenOutfitKeys.add(key);
          collectedOutfits.push(hydrateOutfit(o));
        }
      }
      if (firstOutfitIdx === -1) {
        firstOutfitIdx = mergedBlocks.length;
        mergedBlocks.push(block);
      }
      continue;
    }
    mergedBlocks.push(rawBlock);
  }

  if (firstOutfitIdx !== -1 && collectedOutfits.length > 0) {
    const firstBlock = mergedBlocks[firstOutfitIdx] as Record<string, unknown>;
    const firstData = (firstBlock.data as Record<string, unknown>) || {};
    mergedBlocks[firstOutfitIdx] = {
      ...firstBlock,
      data: {
        ...firstData,
        outfits: collectedOutfits,
      },
    };
  }

  return {
    ...envelope,
    blocks: mergedBlocks,
  } as T;
}

type LiveConversationController = ReturnType<typeof useConversation>;

function LiveLumiBridge(props: LumiHubProps & { api: Api; owner: string }) {
  const conv = useConversation(props.api, props.owner);
  useEffect(() => {
    for (const task of conv.allTasks) {
      props.onTaskChange?.(task);
    }
  }, [conv.allTasks, props.onTaskChange]);

  return <LumiHubView {...props} liveConv={conv} />;
}

export function LumiHub(props: LumiHubProps) {
  if (props.mode === 'live' && props.api && props.owner) {
    return <LiveLumiBridge {...props} api={props.api} owner={props.owner} />;
  }
  return <LumiHubView {...props} liveConv={null} />;
}

function LumiHubView({
  mode,
  api,
  draft,
  aiEnabled,
  navCollapsed = false,
  onToggleNav,
  onCollapseNav,
  flushDraft,
  garments,
  products,
  styleProfile,
  fitProfile,
  schedules,
  discoverFeed,
  initialPrompt,
  onPromptConsumed,
  onOpenFittingRoom,
  onOpenSizeConsultant,
  onOpenProductGain,
  onAdoptOutfit,
  onMemoryAction,
  onTriggerDream,
  onToggleSchedule,
  onRunScheduleNow,
  onNotify,
  liveConv,
}: LumiHubProps & { liveConv: LiveConversationController | null }) {
  const [composerValue, setComposerValue] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [liveSubmitBusy, setLiveSubmitBusy] = useState(false);
  const [liveSubmitError, setLiveSubmitError] = useState('');
  const [turns, setTurns] = useState<LocalTurn[]>(() => {
    if (mode === 'live' && aiEnabled) return [];
    const initial = buildDemoLumiReply('明天见客户三套方案', {
      garments,
      products,
      styleProfile,
      fitProfile,
      schedules,
      discoverFeed,
    });
    return [
      {
        id: 'turn-welcome-default',
        userText: '明天见客户三套方案',
        envelope: initial.envelope,
        isDeepResearch: false,
        stages: completedStages(DEFAULT_STYLIST_9_STAGES),
        provenance: 'demo_sample',
      },
    ];
  });
  const [activeResearchBanner, setActiveResearchBanner] = useState<{
    mode: 'deep_research' | 'stylist_trace';
    title: string;
    status: 'running' | 'completed';
    stages: ReasoningStage[];
  } | null>(null);
  const [lightbox, setLightbox] = useState<{ url: string; alt: string } | null>(null);
  const streamEndRef = useRef<HTMLDivElement | null>(null);

  const canSendLive = Boolean(mode === 'live' && liveConv && aiEnabled && draft);
  const liveActiveTask = liveConv?.tasks.find(taskIsWorking);
  const liveWaitingTask = liveConv?.tasks.find((t) => t.status === 'needs_input');

  const runDemoTurn = (
    clean: string,
    opts?: { attachmentLabels?: string[]; deepResearch?: boolean },
  ) => {
    const isDeep =
      Boolean(opts?.deepResearch) || /深度研究|山系|趋势|deep research/i.test(clean);
    const runningBase = isDeep ? DEFAULT_DEEP_RESEARCH_STAGES : DEFAULT_STYLIST_9_STAGES;
    setActiveResearchBanner({
      mode: isDeep ? 'deep_research' : 'stylist_trace',
      title: isDeep ? 'Fashion Deep Research · 正在采样与匹配衣橱' : 'Lumi 9 步造型推理',
      status: 'running',
      stages: runningBase,
    });

    const shouldUseGenerativeRouter =
      /小红书|淘宝|自拍|截图|诊断|300|尺码|试穿|天气|早安|记忆|偏好/.test(clean) &&
      !/西裤.*买它之后/.test(clean);

    const replyEnvelope = shouldUseGenerativeRouter
      ? createDemoLumiReplyEnvelope(clean)
      : buildDemoLumiReply(clean, {
          garments,
          products,
          styleProfile,
          fitProfile,
          schedules,
          discoverFeed,
        }).envelope;

    setTimeout(() => {
      setActiveResearchBanner({
        mode: isDeep ? 'deep_research' : 'stylist_trace',
        title: isDeep ? 'Fashion Deep Research · 研究已完成' : 'Lumi 9 步造型推理 · 已完成',
        status: 'completed',
        stages: completedStages(runningBase),
      });
      setTurns((prev) => [
        ...prev,
        {
          id: `turn-${Date.now()}`,
          userText: clean,
          attachmentLabels: opts?.attachmentLabels,
          envelope: replyEnvelope,
          isDeepResearch: isDeep,
          stages: completedStages(runningBase),
          provenance: 'demo_sample',
        },
      ]);
      streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 180);
  };

  const runTurn = async (
    text: string,
    opts?: { attachmentLabels?: string[]; deepResearch?: boolean },
  ) => {
    const clean = text.trim();
    if (!clean) return;

    if (canSendLive && liveConv && draft) {
      if (liveSubmitBusy || liveActiveTask || liveConv.pending) return;
      setLiveSubmitBusy(true);
      setLiveSubmitError('');
      try {
        const snapshot = liveWaitingTask || !flushDraft ? draft : await flushDraft();
        await liveConv.send(clean, snapshot, liveConv.activeId);
        streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      } catch (err) {
        setLiveSubmitError(errorMessage(err));
      } finally {
        setLiveSubmitBusy(false);
      }
      return;
    }

    runDemoTurn(clean, opts);
  };

  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      const prompt = initialPrompt.trim();
      onPromptConsumed?.();
      void runTurn(prompt);
    }
  }, [initialPrompt]);

  const handleSubmit = (submission: MultimodalSubmission) => {
    const labels = submission.attachments.map((a) => a.label);
    const combinedText =
      submission.text.trim() ||
      submission.voiceTranscript?.trim() ||
      (submission.sharedLink ? `分析我分享的链接：${submission.sharedLink.url}` : '') ||
      (labels.length ? `处理多模态附件：${labels.join('、')}` : '');

    if (!combinedText) return;
    setComposerValue('');
    void runTurn(combinedText, {
      attachmentLabels: labels,
      deepResearch: submission.deepResearch,
    });
  };

  const resolveProduct = (refId?: string): MuseProduct => {
    if (refId) {
      const exact = products.find((p) => p.id === refId);
      if (exact) return exact;
    }
    return products[0];
  };

  const openCardSize = async (action: GenerativeCardAction, card?: GenerativeCard) => {
    const options = sizeActionOptions(action, card);
    if (options?.feedback) { onNotify("请在我的衣橱中打开已购单品记录实穿反馈"); return; }
    const target = (typeof action.payload?.productId === 'string' && action.payload.productId) ||
      (card?.type === 'SizeCard' ? card.data.recommendation?.productId : undefined) || action.targetRef;
    const cardProduct = card?.type === 'ProductCard' ? card.data.product : undefined;
    let product = cardProduct && (!target || sameSizeProduct(cardProduct.id, target) || sameSizeProduct(cardProduct.externalId, target))
      ? cardProduct : findSizeProduct(products, target);
    if (!product && target && api) {
      try {
        const raw = await api.get<unknown>('/products/' + encodeURIComponent(canonicalSizeProductId(target)));
        const loaded = adaptBackendProduct(normalizeSnakeToCamel<Record<string, unknown>>(raw));
        if (sameSizeProduct(loaded.id, target) || sameSizeProduct(loaded.externalId, target)) product = loaded;
      } catch { /* Keep the targeted action bound to its original product. */ }
    }
    if (!product) {
      onNotify('暂时找不到该商品，请从商品页面重新打开尺码顾问');
      return;
    }
    onOpenSizeConsultant(product, options);
  };

  const handleCardAction = (action: GenerativeCardAction, card?: GenerativeCard) => {
    const productFromCard =
      card?.type === 'ProductCard'
        ? card.data.product
        : resolveProduct(
            (typeof action.payload?.productId === 'string' && action.payload.productId) ||
              action.targetRef,
          );

    switch (action.id) {
      case 'try_on':
      case 'add_to_fitting_room': {
        const targetOutfit = resolveOutfitFromAction(card, action);
        const isProductTarget =
          card?.type === 'ProductCard' ||
          Boolean(action.payload?.productId) ||
          (action.targetRef ? products.some((p) => p.id === action.targetRef) : false);
        onOpenFittingRoom({
          mode: action.id === 'add_to_fitting_room' ? 'realtime' : 'photo',
          product: isProductTarget ? productFromCard : undefined,
          outfit: targetOutfit,
        });
        return;
      }
      case 'after_buying':
      case 'open_product':
        onOpenProductGain(productFromCard);
        return;
      case 'check_size':
        void openCardSize(action, card);
        return;
      case 'wear_outfit':
      case 'adopt_draft': {
        const targetOutfit = resolveOutfitFromAction(card, action);
        onAdoptOutfit(targetOutfit);
        return;
      }
      case 'confirm_memory':
        if (action.targetRef) onMemoryAction(action.targetRef, 'confirm');
        else onNotify('已确认记住该偏好');
        return;
      case 'dismiss_memory':
        if (action.targetRef) onMemoryAction(action.targetRef, 'dismiss');
        else onNotify('已忽略该观察推测');
        return;
      case 'correct_memory':
        if (action.targetRef) {
          onMemoryAction(
            action.targetRef,
            'correct',
            extractCorrectedMemoryStatement(action),
          );
        }
        return;
      case 'start_dream':
        onTriggerDream();
        return;
      case 'toggle_schedule': {
        const sched =
          schedules.find((s) => s.id === action.targetRef) || schedules[1] || schedules[0];
        if (sched) onToggleSchedule(sched);
        return;
      }
      case 'run_schedule_now': {
        const sched =
          schedules.find((s) => s.id === action.targetRef) || schedules[1] || schedules[0];
        if (sched) onRunScheduleNow(sched);
        return;
      }
      case 'submit_fit_feedback': {
        void openCardSize(action, card);
        return;
      }
      case 'save_look':
        onNotify('已保存到你的搭配收藏');
        return;
      case 'open_source': {
        const url = safeExternalUrl(
          String(
            action.payload?.url ||
              (card?.type === 'InspirationCard' ? card.data.noteUrl : productFromCard.url),
          ),
        );
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
        else onNotify('当前来源链接暂不可直接跳转');
        return;
      }
      default: {
        const followUp =
          (typeof action.payload?.prompt === 'string' && action.payload.prompt) ||
          formatActionFollowUp(action);
        void runTurn(followUp, { deepResearch: action.id === 'start_deep_research' });
      }
    }
  };

  const openAllElevenShowcase = () => {
    setTurns((prev) => [
      ...prev,
      {
        id: `turn-11cards-${Date.now()}`,
        userText: '展示全部 11 种 Generative UI 动态卡片',
        envelope: buildAllElevenCardsEnvelope(),
        isDeepResearch: false,
        stages: completedStages(DEFAULT_STYLIST_9_STAGES),
        provenance: 'demo_sample',
      },
    ]);
    setTimeout(() => {
      streamEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }, 60);
  };

  const hasLiveTasks = Boolean(liveConv && liveConv.tasks.length > 0);

  return (
    <section
      className={`m2-lumi-shell${navCollapsed ? ' is-nav-collapsed' : ''}`}
      aria-label="Lumi 私人 AI 造型师对话"
    >
      <header className="m2-lumi-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          {onToggleNav && (
            <button
              type="button"
              className="m2-icon-btn"
              style={{
                width: 34,
                height: 34,
                minWidth: 34,
                background: navCollapsed ? 'var(--m2-paper)' : 'var(--m2-wine-soft)',
                color: navCollapsed ? 'var(--m2-ink)' : 'var(--m2-wine)',
                borderColor: navCollapsed ? 'var(--m2-line)' : '#cfe0ff',
              }}
              aria-label={navCollapsed ? '展开底部导航栏' : '收起底部导航栏'}
              title={navCollapsed ? '展开底部导航栏' : '收起底部导航栏'}
              onClick={onToggleNav}
            >
              <Menu size={16} />
            </button>
          )}
          <div>
            <strong style={{ fontSize: 16.5, fontWeight: 600, display: 'block', lineHeight: 1.15, letterSpacing: '-0.02em' }}>
              Lumi
            </strong>
            <small style={{ fontSize: 11, color: 'var(--m2-muted)' }}>
              私人造型师
            </small>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="m2-icon-btn"
            style={{ width: 34, height: 34, minWidth: 34 }}
            aria-label="历史对话"
            title="历史对话"
            onClick={() => setHistoryOpen(true)}
          >
            <History size={15} />
          </button>
          <button
            type="button"
            className="m2-icon-btn"
            style={{ width: 34, height: 34, minWidth: 34 }}
            aria-label="打开虚拟试衣间"
            title="试衣间"
            onClick={() => onOpenFittingRoom({ mode: 'realtime' })}
          >
            <Video size={15} />
          </button>
          <button
            type="button"
            className="m2-icon-btn"
            style={{ width: 34, height: 34, minWidth: 34 }}
            aria-label="打开尺码顾问"
            title="尺码顾问"
            onClick={() => onOpenSizeConsultant()}
          >
            <Ruler size={15} />
          </button>
          <button
            type="button"
            className="m2-icon-btn"
            style={{ width: 34, height: 34, minWidth: 34 }}
            aria-label="开启新对话"
            title="开启新对话"
            onClick={() => {
              if (liveConv) liveConv.newConversation();
              setTurns([]);
              setActiveResearchBanner(null);
              setLiveSubmitError('');
            }}
          >
            <SquarePen size={15} />
          </button>
        </div>
      </header>

      <div
        className="m2-lumi-stream"
        onClick={() => {
          if (!navCollapsed && onCollapseNav) onCollapseNav();
        }}
      >

        {(liveSubmitError || liveConv?.error) && (
          <div className="m2-alert-bar" role="alert">
            <span>{liveSubmitError || liveConv?.error}</span>
            {liveConv && (
              <button
                type="button"
                className="m2-btn sm secondary"
                onClick={() => void liveConv.recover()}
              >
                恢复查询
              </button>
            )}
          </div>
        )}

        {/* Live Cloud Qoder Conversation Stream */}
        {liveConv && hasLiveTasks && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {liveConv.tasks.map((task) => {
              const events = liveConv.events[task.id] || [];
              const envelopes = extractTaskReplyEnvelopes(task, events);
              const working = taskIsWorking(task);
              const parts = projectConversation(events, liveConv.messages[task.id]);
              const stages = deriveReasoningStages(parts, !working);
              const productResults = parts.filter(
                (p): p is Extract<(typeof parts)[number], { type: 'tool' }> =>
                  p.type === 'tool' && p.name === 'search_products' && p.status === 'succeeded' && p.output != null,
              );
              const textParts = parts.filter(
                (p): p is Extract<(typeof parts)[number], { type: 'text' }> =>
                  p.type === 'text',
              );

              return (
                <div key={task.id} className="m2-lumi-assistant-block">
                  {liveConv.messages[task.id] && (
                    <div className="m2-lumi-user-bubble">{liveConv.messages[task.id]}</div>
                  )}
                  {(working || stages.length > 0) && (
                    <ToolStepsAccordion
                      stages={stages.length ? stages : [{ id: 'init', label: '正在查看衣橱与风格偏好', status: 'running' }]}
                      working={working}
                      onCancel={working ? () => void liveConv.cancel(task.id) : undefined}
                    />
                  )}
                  {envelopes.map((env) => (
                    <ReplyEnvelopeView
                      key={env.replyId}
                      envelope={hydrateEnvelopeMedia(env, garments, products)}
                      onAction={handleCardAction}
                      onPreviewImage={(url, alt) => setLightbox({ url, alt })}
                    />
                  ))}
                  {!envelopes.length && (productResults.length > 0 || shoppingIds(textParts.map((p) => p.text).join(' ')))
                    ? <ShoppingReply text={textParts.map((p) => displayAgentText(p.text)).join('\n\n')}
                        outputs={productResults.map((p) => p.output)} onUse={(text) => void runTurn(text)} />
                    : !envelopes.length && textParts.map((tp) => (
                      <div key={tp.id} className="m2-lumi-assistant-text">
                        <ReactMarkdown>{displayAgentText(tp.text)}</ReactMarkdown>
                      </div>
                    ))}
                  {task.status === 'failed' && task.error?.message && (
                    <div className="m2-alert-bar" role="alert">
                      <span>{task.error.message}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Active 9-Stage Reasoning / Deep Research Progress Banner */}
        {activeResearchBanner && (
          <DeepResearchBanner
            mode={activeResearchBanner.mode}
            title={activeResearchBanner.title}
            status={activeResearchBanner.status}
            stages={activeResearchBanner.stages}
            sourcesLabel="衣橱单品 · 社区与淘宝参考 · Style DNA"
            costEstimateLabel={canSendLive ? '按任务账本记录' : '离线示例 · ¥0'}
            defaultExpanded={activeResearchBanner.status === 'running'}
          />
        )}

        {turns.length === 0 && !hasLiveTasks && (
          <div className="m2-card featured" style={{ textAlign: 'center', padding: 20 }}>
            <Sparkles size={24} style={{ color: 'var(--m2-wine)', margin: '0 auto 8px' }} />
            <h2 style={{ fontFamily: 'var(--m2-serif)', fontSize: 20, margin: '0 0 6px' }}>
              今天想怎么穿？
            </h2>
            <p className="m2-subtitle" style={{ marginTop: 0 }}>
              告诉我今天的场合、天气或想搭的衣服，我结合你的衣橱为你推荐。
            </p>
            <div className="m2-btn-row" style={{ justifyContent: 'center', marginTop: 12 }}>
              <button
                type="button"
                className="m2-btn sm soft"
                onClick={() => void runTurn('结合我的衣橱，帮我搭一套今天通勤穿的造型')}
              >
                帮我搭今日通勤
              </button>
              <button
                type="button"
                className="m2-btn sm secondary"
                onClick={() => void runTurn('帮我挑一件能和我衣橱百搭的针织外套')}
              >
                找一件百搭单品
              </button>
            </div>
          </div>
        )}

        {turns.map((turn) => (
          <div key={turn.id} className="m2-lumi-assistant-block">
            <div className="m2-lumi-user-bubble">
              {turn.userText}
              {!!turn.attachmentLabels?.length && (
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 6 }}>
                  {turn.attachmentLabels.map((lbl) => (
                    <span
                      key={lbl}
                      style={{
                        fontSize: 10,
                        padding: '2px 7px',
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.16)',
                      }}
                    >
                      {lbl}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <ReplyEnvelopeView
              envelope={hydrateEnvelopeMedia(turn.envelope, garments, products)}
              onAction={handleCardAction}
              onPreviewImage={(url, alt) => setLightbox({ url, alt })}
            />
          </div>
        ))}
        <div ref={streamEndRef} />
      </div>

      <div className="m2-lumi-composer-wrap">
        <MultimodalComposer
          value={composerValue}
          onChange={setComposerValue}
          onSubmit={handleSubmit}
          busy={liveSubmitBusy || Boolean(liveActiveTask) || Boolean(liveConv?.submitting)}
          scenarioChips={hasLiveTasks || turns.length > 0 ? [] : DEFAULT_SCENARIO_CHIPS.slice(0, 3)}
          placeholder={
            liveWaitingTask
              ? '补充一点你的想法继续…'
              : '问 Lumi 今天穿什么…'
          }
        />
        {navCollapsed && onToggleNav && (
          <button
            type="button"
            className="m2-nav-expand-handle"
            aria-label="展开底部导航栏"
            title="点击展开导航栏"
            onClick={onToggleNav}
          >
            <ChevronUp size={15} strokeWidth={2.2} />
          </button>
        )}
      </div>

      {/* Conversation History Drawer */}
      <MuseSheet
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        title="历史对话"
        subtitle={
          liveConv
            ? `共 ${liveConv.conversations.length} 段造型对话`
            : `共 ${turns.length > 0 ? 1 : 0} 段对话`
        }
      >
        <div style={{ display: 'grid', gap: 12 }}>
          <button
            type="button"
            className="m2-btn primary full"
            onClick={() => {
              if (liveConv) liveConv.newConversation();
              setTurns([]);
              setActiveResearchBanner(null);
              setLiveSubmitError('');
              setHistoryOpen(false);
            }}
          >
            <SquarePen size={14} />
            开启新对话
          </button>
        {liveConv && liveConv.conversations.length > 0 ? (
          <div style={{ display: 'grid', gap: 8 }}>
            {liveConv.conversations.map((thread) => {
              const isCurrent = thread.id === liveConv.activeId;
              const timeStr = thread.updatedAt
                ? new Date(thread.updatedAt).toLocaleString('zh-CN', {
                    month: 'numeric',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '';
              return (
                <button
                  key={thread.id}
                  type="button"
                  onClick={() => {
                    liveConv.selectConversation(thread.id);
                    setHistoryOpen(false);
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '11px 12px',
                    borderRadius: 13,
                    border: isCurrent ? '1.5px solid var(--m2-wine)' : '1px solid var(--m2-line)',
                    background: isCurrent ? 'var(--m2-wine-soft)' : 'var(--m2-paper)',
                    textAlign: 'left',
                    width: '100%',
                  }}
                >
                  <MessageSquare
                    size={16}
                    style={{ color: isCurrent ? 'var(--m2-wine)' : 'var(--m2-muted)', flexShrink: 0 }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong
                      style={{
                        display: 'block',
                        fontSize: 13,
                        color: 'var(--m2-ink)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {thread.title || '新对话'}
                    </strong>
                    <small style={{ fontSize: 11, color: 'var(--m2-muted)' }}>
                      {thread.ids.length} 轮对话{timeStr ? ` · ${timeStr}` : ''}
                    </small>
                  </div>
                  {isCurrent && <span className="m2-badge wine">当前</span>}
                </button>
              );
            })}
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '24px 12px', color: 'var(--m2-muted)', fontSize: 13 }}>
            还没有历史对话记录，发一句穿搭想法开始聊聊吧。
          </div>
        )}
        </div>
      </MuseSheet>

      {lightbox && (
        <div
          className="m2-overlay-layer"
          role="dialog"
          aria-modal="true"
          aria-label="放大查看图片"
          style={{ justifyContent: 'center', alignItems: 'center', padding: 18 }}
          onClick={() => setLightbox(null)}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 20,
              padding: 12,
              maxWidth: '94%',
              maxHeight: '85%',
              position: 'relative',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="m2-icon-btn"
              aria-label="关闭大图"
              style={{ position: 'absolute', right: 10, top: 10 }}
              onClick={() => setLightbox(null)}
            >
              <X size={16} />
            </button>
            <img
              src={lightbox.url}
              alt={lightbox.alt}
              referrerPolicy="no-referrer"
              style={{ maxHeight: '72vh', borderRadius: 12, objectFit: 'contain' }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
