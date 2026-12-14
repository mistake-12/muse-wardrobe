import { ShieldAlert } from 'lucide-react';
import {
  buildUnknownCardFallback,
  isRegisteredCardType,
  isValidCardLifecycleStatus,
  sanitizePlainText,
} from './actionRegistry.ts';
import { CalendarCard } from './cards/CalendarCard.tsx';
import { CardShell } from './cards/CardShell.tsx';
import { ComparisonCard } from './cards/ComparisonCard.tsx';
import { InspirationCard } from './cards/InspirationCard.tsx';
import { MemoryCard } from './cards/MemoryCard.tsx';
import { OutfitCard } from './cards/OutfitCard.tsx';
import { ProductCard } from './cards/ProductCard.tsx';
import { ReportCard } from './cards/ReportCard.tsx';
import { SizeCard } from './cards/SizeCard.tsx';
import { TaskCard } from './cards/TaskCard.tsx';
import { TryOnCard } from './cards/TryOnCard.tsx';
import { WeatherCard } from './cards/WeatherCard.tsx';
import type {
  CardDensity,
  CardLifecycleStatus,
  DispatchedCardActionEvent,
  EntrySurface,
  OrderedReply,
  RegisteredCardType,
  ReplyBlock,
  ReplyEntity,
  WorkspaceAnchorContext,
} from './types.ts';

export interface ReplyBlockRendererProps {
  reply: OrderedReply;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  onAction?: (event: DispatchedCardActionEvent) => void;
}

function isMatchingReplyEntity(
  candidate: unknown,
  expectedType: RegisteredCardType,
): candidate is ReplyEntity {
  return (
    Boolean(candidate) &&
    typeof candidate === 'object' &&
    (candidate as { kind?: unknown }).kind === expectedType
  );
}

/**
 * Ordered `Reply` Renderer (`07-动态组件.md`).
 *
 * - Preserves exact block sequence (`text` + `card`) by stable IDs.
 * - Never injects raw HTML or inline scripts into DOM nodes.
 * - Safely degrades unrecognized card types to a readable text summary (`M36`) with 0 actions.
 * - Gracefully renders loading/missing entity snapshots without throwing.
 */
export function ReplyBlockRenderer({
  reply,
  surface = 'lumi',
  density = 'expanded',
  workspaceContext,
  onAction,
}: ReplyBlockRendererProps) {
  if (!reply || reply.schemaVersion !== 1 || !Array.isArray(reply.blocks)) {
    return (
      <div
        className="dc-reply-stream"
        role="alert"
        data-reply-error="unsupported_schema"
      >
        <div className="dc-banner dc-banner--warn">
          <ShieldAlert size={15} aria-hidden="true" />
          <span>回复协议版本不兼容，已安全降级为只读保护态。</span>
        </div>
      </div>
    );
  }

  return (
    <div
      className="dc-reply-stream"
      data-reply-id={reply.replyId}
      data-turn-id={reply.turnId}
      data-reply-state={reply.state}
      data-surface={surface}
    >
      {reply.blocks.map((block: ReplyBlock, index: number) => {
        if (!block || typeof block !== 'object') return null;

        if (block.kind === 'text') {
          const textKey = block.id || `${reply.replyId}-txt-${index}`;
          return (
            <p key={textKey} className="dc-text-block" data-block-kind="text">
              {sanitizePlainText(block.text, 2400)}
            </p>
          );
        }

        if (block.kind !== 'card') {
          return (
            <div
              key={`${reply.replyId}-unknown-kind-${index}`}
              className="dc-banner dc-banner--warn"
              data-unknown-block-fallback="true"
            >
              <span>未识别的回复块类型已降级为安全摘要。</span>
            </div>
          );
        }

        const rawEntity =
          typeof block.entityRef === 'string'
            ? (reply.entities?.[block.entityRef] as
                | Record<string, unknown>
                | undefined)
            : undefined;

        // M36: Unknown / future card type degrades safely to plain text summary with zero actions.
        if (!isRegisteredCardType(block.type)) {
          const fallback = buildUnknownCardFallback(block, rawEntity);
          return (
            <section
              key={fallback.cardId || `${reply.replyId}-m36-${index}`}
              className="dc-card dc-card--stale"
              aria-label={`兼容降级摘要：${fallback.safeTitle}`}
              data-unknown-card-fallback="true"
              data-unrecognized-type={fallback.unrecognizedType}
            >
              <div className="dc-card-ledger">
                <div className="dc-card-ledger-left">
                  <span className="dc-eyebrow">
                    兼容文本摘要 · 未注册组件 ({fallback.unrecognizedType})
                  </span>
                </div>
                <div className="dc-card-ledger-right">
                  <span className="dc-status-pill dc-status-pill--stale">
                    <span>安全降级 (M36)</span>
                  </span>
                </div>
              </div>

              <div className="dc-card-heading">
                <h3>{fallback.safeTitle}</h3>
                <p className="dc-card-conclusion">{fallback.safeSummary}</p>
              </div>

              {fallback.suppressedActionCount > 0 && (
                <div className="dc-banner dc-banner--warn">
                  <ShieldAlert size={14} aria-hidden="true" />
                  <span>
                    已拦截 {fallback.suppressedActionCount}{' '}
                    个未知卡片动作，防止未注册指令在旧客户端执行。
                  </span>
                </div>
              )}
            </section>
          );
        }

        const cardType: RegisteredCardType = block.type;
        const status: CardLifecycleStatus = isValidCardLifecycleStatus(
          block.status,
        )
          ? block.status
          : 'error';
        const rev =
          typeof block.rev === 'number' && Number.isFinite(block.rev)
            ? block.rev
            : 1;
        const cardId = sanitizePlainText(block.id, 64) || `card-${index}`;

        if (!isMatchingReplyEntity(rawEntity, cardType)) {
          const placeholderStatus: CardLifecycleStatus =
            status === 'loading' || status === 'cancelled' || status === 'denied'
              ? status
              : 'empty';
          return (
            <CardShell
              key={cardId}
              cardId={cardId}
              cardType={cardType}
              rev={rev}
              status={placeholderStatus}
              surface={surface}
              density={density}
              workspaceContext={workspaceContext}
              meta={{
                title:
                  placeholderStatus === 'loading'
                    ? '正在装载结构化卡片快照…'
                    : '卡片实体快照暂不可用',
                degradedReason:
                  placeholderStatus === 'loading'
                    ? '正在等待服务端已授权快照返回，到达后将按稳定 block ID 原位更新。'
                    : `未找到与引用 "${sanitizePlainText(block.entityRef, 48)}" 匹配的 ${cardType} 快照，已保留当前会话位置。`,
              }}
              actions={block.actions}
              onAction={onAction}
            />
          );
        }

        const commonProps = {
          cardId,
          rev,
          status,
          surface,
          density,
          workspaceContext,
          actions: block.actions,
          onAction,
        };

        switch (rawEntity.kind) {
          case 'OutfitCard':
            return <OutfitCard key={cardId} {...commonProps} entity={rawEntity} />;
          case 'ProductCard':
            return <ProductCard key={cardId} {...commonProps} entity={rawEntity} />;
          case 'InspirationCard':
            return (
              <InspirationCard key={cardId} {...commonProps} entity={rawEntity} />
            );
          case 'ComparisonCard':
            return (
              <ComparisonCard key={cardId} {...commonProps} entity={rawEntity} />
            );
          case 'TryOnCard':
            return <TryOnCard key={cardId} {...commonProps} entity={rawEntity} />;
          case 'SizeCard':
            return <SizeCard key={cardId} {...commonProps} entity={rawEntity} />;
          case 'WeatherCard':
            return <WeatherCard key={cardId} {...commonProps} entity={rawEntity} />;
          case 'CalendarCard':
            return (
              <CalendarCard key={cardId} {...commonProps} entity={rawEntity} />
            );
          case 'ReportCard':
            return <ReportCard key={cardId} {...commonProps} entity={rawEntity} />;
          case 'MemoryCard':
            return <MemoryCard key={cardId} {...commonProps} entity={rawEntity} />;
          case 'TaskCard':
            return <TaskCard key={cardId} {...commonProps} entity={rawEntity} />;
        }
      })}
    </div>
  );
}
