import { useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Ban,
  CheckCircle2,
  Clock,
  ImageOff,
  LoaderCircle,
  Lock,
  Sparkles,
} from 'lucide-react';
import {
  sanitizePlainText,
  validateCardAction,
  validateSafeMediaUrl,
} from '../actionRegistry.ts';
import type {
  CardActionDescriptor,
  CardCommonMeta,
  CardDensity,
  CardLifecycleStatus,
  DispatchedCardActionEvent,
  EntrySurface,
  RegisteredCardType,
  WorkspaceAnchorContext,
} from '../types.ts';

const SURFACE_LABELS: Record<EntrySurface, string> = {
  today: '今日工作区',
  discover: '发现流',
  lumi: 'Lumi 对话',
  closet: '私人衣橱',
  mine: '我的档案',
};

const CARD_TYPE_LABELS: Record<RegisteredCardType, string> = {
  OutfitCard: '整套搭配提案',
  ProductCard: '淘宝商品快照',
  InspirationCard: '小红书穿搭灵感',
  ComparisonCard: '方案并排对照',
  TryOnCard: '虚拟试衣预览',
  SizeCard: '尺码与测量对照',
  WeatherCard: '出行天气参考',
  CalendarCard: '日程衣历规划',
  ReportCard: '风格与趋势报告',
  MemoryCard: '偏好与记忆确认',
  TaskCard: '主动委托与批任务',
};

const STATUS_META: Record<
  CardLifecycleStatus,
  { label: string; icon: ReactNode }
> = {
  loading: {
    label: '加载中',
    icon: <LoaderCircle size={12} className="dc-spin" aria-hidden="true" />,
  },
  partial: {
    label: '部分就绪',
    icon: <Sparkles size={12} aria-hidden="true" />,
  },
  ready: {
    label: '已核验',
    icon: <CheckCircle2 size={12} aria-hidden="true" />,
  },
  empty: {
    label: '暂无匹配',
    icon: <AlertTriangle size={12} aria-hidden="true" />,
  },
  stale: {
    label: '快照已过期',
    icon: <Clock size={12} aria-hidden="true" />,
  },
  error: {
    label: '服务异常',
    icon: <AlertTriangle size={12} aria-hidden="true" />,
  },
  cancelled: {
    label: '已取消',
    icon: <Ban size={12} aria-hidden="true" />,
  },
  denied: {
    label: '权限受限',
    icon: <Lock size={12} aria-hidden="true" />,
  },
};

export function formatTimestampLabel(iso?: string | null): string {
  if (!iso || typeof iso !== 'string') return '';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return sanitizePlainText(iso, 32);
  return `${parsed.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

export interface SafeGarmentMediaProps {
  src?: string | null;
  alt: string;
  fallbackText?: string;
  aspectRatio?: string;
}

/**
 * Renders validated image media without ever fabricating fake covers (`07-动态组件.md`).
 */
export function SafeGarmentMedia({
  src,
  alt,
  fallbackText = '无授权图 · 仅保留文字事实',
  aspectRatio,
}: SafeGarmentMediaProps) {
  const [loadFailed, setLoadFailed] = useState(false);
  const safeSrc = validateSafeMediaUrl(src);

  return (
    <div
      className="dc-media-frame"
      style={aspectRatio ? { aspectRatio } : undefined}
    >
      {safeSrc && !loadFailed ? (
        <img
          src={safeSrc}
          alt={sanitizePlainText(alt, 140)}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setLoadFailed(true)}
        />
      ) : (
        <div className="dc-media-fallback" role="img" aria-label={alt}>
          <ImageOff size={17} aria-hidden="true" />
          <span>{fallbackText}</span>
        </div>
      )}
    </div>
  );
}

export interface CardShellProps {
  cardId: string;
  cardType: RegisteredCardType;
  rev: number;
  status: CardLifecycleStatus;
  meta: CardCommonMeta;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  actions?: CardActionDescriptor[];
  onAction?: (event: DispatchedCardActionEvent) => void;
  headerBadge?: ReactNode;
  children?: ReactNode;
}

export function CardShell({
  cardId,
  cardType,
  rev,
  status,
  meta,
  surface = 'lumi',
  density = 'expanded',
  workspaceContext,
  actions = [],
  onAction,
  headerBadge,
  children,
}: CardShellProps) {
  const headingId = `dc-title-${cardId}`;
  const statusInfo = STATUS_META[status] ?? STATUS_META.error;
  const visualIndex = meta.visualOrderIndex;
  const isStaleOrExpired = status === 'stale' || Boolean(meta.isExpired);

  const validatedActions = actions
    .map((action) =>
      validateCardAction(cardType, action, meta.sourceRef ?? undefined),
    )
    .filter((entry) => entry.allowed);

  return (
    <article
      className={[
        'dc-card',
        density === 'compact' ? 'dc-card--compact' : '',
        isStaleOrExpired ? 'dc-card--stale' : '',
        status === 'error' || status === 'denied' ? 'dc-card--error' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-labelledby={headingId}
      data-card-id={cardId}
      data-card-type={cardType}
      data-card-status={status}
      data-card-rev={rev}
      data-visual-order={visualIndex ?? undefined}
    >
      <header className="dc-card-ledger">
        <div className="dc-card-ledger-left">
          {typeof visualIndex === 'number' && visualIndex > 0 && (
            <span
              className="dc-visual-index"
              aria-label={`当前展示顺序第 ${visualIndex} 项`}
              title="口头指代（如“看第二件”）严格绑定此初始展示序号"
            >
              #{visualIndex}
            </span>
          )}
          <span className="dc-eyebrow">{CARD_TYPE_LABELS[cardType]}</span>
          <span className="dc-version-pill" aria-label={`卡片修订版本 v${rev}`}>
            v{rev}
          </span>
          <span className="dc-surface-pill">{SURFACE_LABELS[surface]}</span>
        </div>

        <div className="dc-card-ledger-right">
          {headerBadge}
          <span className={`dc-status-pill dc-status-pill--${status}`}>
            {statusInfo.icon}
            <span>{statusInfo.label}</span>
          </span>
        </div>
      </header>

      <div className="dc-card-heading">
        <h3 id={headingId}>{sanitizePlainText(meta.title, 160)}</h3>
        {meta.conclusion && (
          <p className="dc-card-conclusion">
            {sanitizePlainText(meta.conclusion, 260)}
          </p>
        )}
      </div>

      {meta.taskProgress && (
        <div className="dc-progress-box" role="status" aria-live="polite">
          <div className="dc-progress-meta">
            <span>{sanitizePlainText(meta.taskProgress.stage, 120)}</span>
            <span>
              {typeof meta.taskProgress.current === 'number' &&
              typeof meta.taskProgress.total === 'number'
                ? `${meta.taskProgress.current} / ${meta.taskProgress.total}`
                : typeof meta.taskProgress.percent === 'number'
                  ? `${meta.taskProgress.percent}%`
                  : meta.taskProgress.resumable
                    ? '支持离开后断点恢复'
                    : ''}
            </span>
          </div>
          {typeof meta.taskProgress.percent === 'number' && (
            <div className="dc-progress-track" aria-hidden="true">
              <div
                className="dc-progress-fill"
                style={{
                  width: `${Math.max(0, Math.min(100, meta.taskProgress.percent))}%`,
                }}
              />
            </div>
          )}
        </div>
      )}

      {status !== 'ready' && meta.degradedReason && (
        <div
          className={`dc-banner ${
            status === 'error' || status === 'denied'
              ? 'dc-banner--danger'
              : status === 'loading' || status === 'partial'
                ? 'dc-banner--accent'
                : 'dc-banner--warn'
          }`}
          role={status === 'error' || status === 'denied' ? 'alert' : 'status'}
        >
          <AlertTriangle size={15} aria-hidden="true" />
          <span>{sanitizePlainText(meta.degradedReason, 320)}</span>
        </div>
      )}

      {children}

      {meta.riskNotice && (
        <div className="dc-banner dc-banner--warn">
          <AlertTriangle size={14} aria-hidden="true" />
          <span>{sanitizePlainText(meta.riskNotice, 260)}</span>
        </div>
      )}

      {(meta.sourceLabel || meta.updatedAt || meta.expiresAt) && (
        <footer className="dc-meta-footer">
          {meta.sourceLabel && (
            <span>来源：{sanitizePlainText(meta.sourceLabel, 80)}</span>
          )}
          {meta.updatedAt && (
            <span>更新：{formatTimestampLabel(meta.updatedAt)}</span>
          )}
          {meta.expiresAt && (
            <span>
              {meta.isExpired ? '已过期：' : '有效期至：'}
              {formatTimestampLabel(meta.expiresAt)}
            </span>
          )}
        </footer>
      )}

      {validatedActions.length > 0 && (
        <div className="dc-actions-bar" role="group" aria-label="可执行操作">
          {validatedActions.map((item, idx) => {
            const raw = actions[idx];
            const isPrimary =
              Boolean(raw?.primary) || (idx === 0 && !item.disabled);
            const btnClass = [
              'dc-btn',
              isPrimary ? 'dc-btn--primary' : '',
            ]
              .filter(Boolean)
              .join(' ');

            if (
              item.meta?.kind === 'external_link' &&
              item.safeExternalUrl &&
              !item.disabled
            ) {
              return (
                <a
                  key={`${item.actionId}-${item.targetRef}-${idx}`}
                  href={item.safeExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  referrerPolicy="no-referrer"
                  className={btnClass}
                  onClick={() => {
                    if (onAction && item.actionId) {
                      onAction({
                        actionId: item.actionId,
                        cardId,
                        cardType,
                        targetRef: item.targetRef,
                        versionRev: raw?.versionRev ?? rev,
                        visualOrderIndex:
                          raw?.visualOrderIndex ?? visualIndex,
                        externalUrl: item.safeExternalUrl,
                        workspaceContext,
                        payload: raw?.payload,
                      });
                    }
                  }}
                >
                  <span>{item.label}</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </a>
              );
            }

            return (
              <button
                key={`${item.actionId}-${item.targetRef}-${idx}`}
                type="button"
                className={btnClass}
                disabled={item.disabled}
                title={item.disabledReason}
                onClick={() => {
                  if (!item.disabled && onAction && item.actionId) {
                    onAction({
                      actionId: item.actionId,
                      cardId,
                      cardType,
                      targetRef: item.targetRef,
                      versionRev: raw?.versionRev ?? rev,
                      visualOrderIndex: raw?.visualOrderIndex ?? visualIndex,
                      workspaceContext,
                      payload: raw?.payload,
                    });
                  }
                }}
              >
                <span>
                  {item.label}
                  {item.disabled && item.disabledReason
                    ? `（${item.disabledReason}）`
                    : ''}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </article>
  );
}
