import { useEffect, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Clock,
  ImageOff,
  Lock,
  RefreshCw,
  Slash,
} from 'lucide-react';
import { safeCardImageUrl, sanitizePlainText } from './utils';
import './generative.css';

export type GenerativeCardStatus =
  | 'loading'
  | 'partial'
  | 'ready'
  | 'empty'
  | 'stale'
  | 'error'
  | 'cancelled'
  | 'unauthorized';

export type CardChromeProps = {
  cardType: string;
  kicker: string;
  title: string;
  subtitle?: string;
  serifTitle?: boolean;
  compact?: boolean;
  status?: GenerativeCardStatus;
  statusMessage?: string;
  badges?: ReactNode;
  headerRight?: ReactNode;
  footer?: ReactNode;
  footnote?: ReactNode;
  onRetry?: () => void;
  children?: ReactNode;
};

export function SafeCardImage({
  src,
  alt,
  className,
  fallbackLabel = '暂无图片',
  fallbackUrls,
  allowedUrls,
  onClick,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  fallbackUrls?: readonly string[];
  allowedUrls?: Iterable<string>;
  onClick?: (safeUrl: string) => void;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const primary = safeCardImageUrl(src, { allowedUrls });
  const safeSrc = primary && !failed.includes(primary) ? primary :
    fallbackUrls?.map((url) => safeCardImageUrl(url, { allowedUrls }))
      .find((url) => url && !failed.includes(url));

  useEffect(() => {
    setFailed((urls) => urls.length ? [] : urls);
  }, [primary]);

  if (!safeSrc) {
    return (
      <div className="gen-inspo-placeholder" aria-label={fallbackLabel}>
        <ImageOff size={20} strokeWidth={1.6} />
        <span>{fallbackLabel}</span>
      </div>
    );
  }

  const image = (
    <img
      src={safeSrc}
      alt={sanitizePlainText(alt, 120) || '穿搭图片'}
      className={className}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed((urls) => [...urls, safeSrc])}
    />
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={() => onClick(safeSrc)}
        aria-label={`查看大图：${sanitizePlainText(alt, 80)}`}
        style={{
          padding: 0,
          border: 0,
          background: 'transparent',
          width: '100%',
          height: '100%',
          display: 'block',
          cursor: 'zoom-in',
        }}
      >
        {image}
      </button>
    );
  }

  return image;
}

export function CardChrome({
  cardType,
  kicker,
  title,
  subtitle,
  serifTitle = false,
  compact = false,
  status = 'ready',
  statusMessage,
  badges,
  headerRight,
  footer,
  footnote,
  onRetry,
  children,
}: CardChromeProps) {
  const safeTitle = sanitizePlainText(title, 120) || 'Lumi 建议卡片';
  const safeSubtitle = subtitle ? sanitizePlainText(subtitle, 180) : '';

  return (
    <article
      className={`gen-card ${compact ? 'gen-card--compact' : ''}`}
      data-card-type={cardType}
      data-card-status={status}
      aria-label={safeTitle}
    >
      <header className="gen-card-header">
        <div style={{ minWidth: 0, flex: 1 }}>
          <span className="gen-card-kicker">
            <span className="gen-card-kicker-dot" aria-hidden="true" />
            {kicker}
          </span>
          <h3
            className={`gen-card-title ${serifTitle ? 'gen-card-title--serif' : ''}`}
          >
            {safeTitle}
          </h3>
          {safeSubtitle && <p className="gen-card-subtitle">{safeSubtitle}</p>}
          {badges && (
            <div className="gen-badge-row" style={{ marginTop: 7 }}>
              {badges}
            </div>
          )}
        </div>
        {headerRight && <div style={{ flexShrink: 0 }}>{headerRight}</div>}
      </header>

      {status === 'loading' ? (
        <div className="gen-skeleton-wrap" role="status" aria-label="正在加载卡片内容">
          <div className="gen-skeleton-line" style={{ width: '58%' }} />
          <div className="gen-skeleton-block" />
          <div className="gen-skeleton-line" style={{ width: '84%' }} />
        </div>
      ) : (
        <div className="gen-card-body">
          {status === 'stale' && (
            <div className="gen-status-banner gen-status-banner--stale" role="status">
              <Clock size={14} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                {statusMessage || '这张卡片基于较早版本的衣橱或价格快照，建议刷新核对最新状态。'}
              </span>
              {onRetry && (
                <button
                  type="button"
                  className="gen-btn gen-btn--sm"
                  style={{ marginLeft: 'auto' }}
                  onClick={onRetry}
                >
                  <RefreshCw size={11} />
                  刷新
                </button>
              )}
            </div>
          )}

          {status === 'partial' && (
            <div className="gen-status-banner gen-status-banner--partial" role="status">
              <Clock size={14} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                {statusMessage || '部分来源仍在补充中，已先展示核实完成的字段。'}
              </span>
            </div>
          )}

          {status === 'error' && (
            <div className="gen-status-banner gen-status-banner--error" role="alert">
              <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                {statusMessage || '暂时没能读取完整信息，可保留当前进度稍后重试。'}
              </span>
              {onRetry && (
                <button
                  type="button"
                  className="gen-btn gen-btn--sm"
                  style={{ marginLeft: 'auto' }}
                  onClick={onRetry}
                >
                  <RefreshCw size={11} />
                  重试
                </button>
              )}
            </div>
          )}

          {status === 'cancelled' && (
            <div className="gen-status-banner gen-status-banner--cancelled" role="status">
              <Slash size={14} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{statusMessage || '该任务已停止，以下为已保留的阶段结果。'}</span>
            </div>
          )}

          {status === 'unauthorized' && (
            <div
              className="gen-status-banner gen-status-banner--unauthorized"
              role="alert"
            >
              <Lock size={14} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                {statusMessage ||
                  '尚未开启此项授权（如个人日程或合身档案），已为你保留公开建议视图。'}
              </span>
            </div>
          )}

          {status === 'empty' ? (
            <div className="gen-editorial-note" style={{ textAlign: 'center', padding: '18px 14px' }}>
              {statusMessage || '当前条件下暂无可展示内容，可以调整筛选或预算后再试。'}
            </div>
          ) : (
            children
          )}

          {footnote && <div className="gen-meta-footnote">{footnote}</div>}
        </div>
      )}

      {footer && status !== 'loading' && (
        <footer className="gen-card-footer">{footer}</footer>
      )}
    </article>
  );
}
