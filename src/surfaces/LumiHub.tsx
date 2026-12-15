import { useEffect, useRef, useState } from 'react';
import {
  LayoutGrid,
  RefreshCw,
  Ruler,
  Sparkles,
  SquarePen,
  Video,
  X,
} from 'lucide-react';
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
  FitFeedbackTag,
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
  extractFitFeedbackTags,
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
  onOpenSizeConsultant: (product?: MuseProduct) => void;
  onOpenProductGain: (product: MuseProduct) => void;
  onAdoptOutfit: (outfit?: MuseOutfit) => void;
  onMemoryAction: (memoryId: string, action: 'confirm' | 'dismiss' | 'correct', statement?: string) => void;
  onTriggerDream: () => void;
  onToggleSchedule: (schedule: ProactiveSchedule) => void;
  onRunScheduleNow: (schedule: ProactiveSchedule) => void;
  onSubmitFitFeedback: (entry: {
    garmentOrProductId: string;
    itemName: string;
    sizeLabel: string | null;
    tags: FitFeedbackTag[];
  }) => void;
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
  draft,
  aiEnabled,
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
  onSubmitFitFeedback,
  onNotify,
  liveConv,
}: LumiHubProps & { liveConv: LiveConversationController | null }) {
  const [composerValue, setComposerValue] = useState('');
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
        onOpenSizeConsultant(productFromCard);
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
        const tags = extractFitFeedbackTags(action);
        onSubmitFitFeedback({
          garmentOrProductId: productFromCard.id,
          itemName:
            (typeof action.payload?.itemName === 'string' && action.payload.itemName) ||
            productFromCard.title,
          sizeLabel:
            (typeof action.payload?.sizeLabel === 'string' && action.payload.sizeLabel) ||
            'L',
          tags,
        });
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
    <section className="m2-lumi-shell" aria-label="Lumi 私人 AI 造型师对话">
      <header className="m2-lumi-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <span
            style={{
              width: 34,
              height: 34,
              borderRadius: '50%',
              background: 'var(--m2-wine-soft)',
              color: 'var(--m2-wine)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid #ead4da',
            }}
          >
            <Sparkles size={17} />
          </span>
          <div>
            <strong style={{ fontSize: 16, fontFamily: 'var(--m2-serif)', display: 'block', lineHeight: 1.1 }}>
              Lumi
            </strong>
            <small style={{ fontSize: 10, color: 'var(--m2-muted)' }}>
              {canSendLive
                ? 'Qoder 云端造型师 · 9 Skills'
                : '交互演示模式 · 11 种动态卡片'}
            </small>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="m2-btn sm soft"
            onClick={openAllElevenShowcase}
            title="一次预览全部 11 种 Generative UI 卡片"
          >
            <LayoutGrid size={12} />
            11卡片
          </button>
          <button
            type="button"
            className="m2-icon-btn"
            style={{ width: 32, height: 32, minWidth: 32 }}
            aria-label="打开虚拟试衣间"
            onClick={() => onOpenFittingRoom({ mode: 'realtime' })}
          >
            <Video size={14} />
          </button>
          <button
            type="button"
            className="m2-icon-btn"
            style={{ width: 32, height: 32, minWidth: 32 }}
            aria-label="打开尺码顾问"
            onClick={() => onOpenSizeConsultant()}
          >
            <Ruler size={14} />
          </button>
          <button
            type="button"
            className="m2-icon-btn"
            style={{ width: 32, height: 32, minWidth: 32 }}
            aria-label="重置新对话"
            onClick={() => {
              if (liveConv) liveConv.newConversation();
              setTurns([]);
              setActiveResearchBanner(null);
              setLiveSubmitError('');
            }}
          >
            <SquarePen size={14} />
          </button>
        </div>
      </header>

      <div className="m2-lumi-stream">
        <div className="m2-provenance-strip" style={{ marginBottom: 0 }}>
          <span>
            {canSendLive
              ? '已连接云端 Lumi 造型 Agent（提交将创建实时任务）'
              : '离线演示卡片流（未消耗付费云端推理，所有交互真实可点）'}
          </span>
          <button
            type="button"
            className="m2-link-btn"
            style={{ fontSize: 11 }}
            onClick={() => void runTurn('山系穿搭深度研究', { deepResearch: true })}
          >
            <RefreshCw size={11} />
            深度研究
          </button>
        </div>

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
                    <DeepResearchBanner
                      mode={task.type === 'deep_research' ? 'deep_research' : 'stylist_trace'}
                      status={
                        working
                          ? 'running'
                          : task.status === 'failed'
                            ? 'failed'
                            : task.status === 'cancelled'
                              ? 'cancelled'
                              : 'completed'
                      }
                      stages={stages.length ? stages : DEFAULT_STYLIST_9_STAGES}
                      defaultExpanded={working}
                      onCancel={working ? () => void liveConv.cancel(task.id) : undefined}
                    />
                  )}
                  {envelopes.map((env) => (
                    <ReplyEnvelopeView
                      key={env.replyId}
                      envelope={env}
                      onAction={handleCardAction}
                      onPreviewImage={(url, alt) => setLightbox({ url, alt })}
                    />
                  ))}
                  {!envelopes.length &&
                    textParts.map((tp) => (
                      <div key={tp.id} className="m2-lumi-assistant-text">
                        {displayAgentText(tp.text)}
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
              支持自拍评搭、小红书/淘宝分享链接、衣柜批量录入、时尚深度研究、尺码比对与长期委托。
            </p>
            <div className="m2-btn-row" style={{ justifyContent: 'center', marginTop: 12 }}>
              <button
                type="button"
                className="m2-btn sm wine"
                onClick={openAllElevenShowcase}
              >
                一键体验全部 11 种动态卡片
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
              envelope={turn.envelope}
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
          scenarioChips={DEFAULT_SCENARIO_CHIPS}
          placeholder={
            liveWaitingTask
              ? '补充一点你的想法继续这轮对话…'
              : '问 Lumi 穿搭、贴小红书/淘宝链接，或点「+」多模态输入…'
          }
        />
      </div>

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
              style={{ maxHeight: '72vh', borderRadius: 12, objectFit: 'contain' }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
