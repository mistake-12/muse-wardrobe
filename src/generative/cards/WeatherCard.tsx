import {
  AlertTriangle,
  CalendarClock,
  Check,
  CloudRain,
  MapPin,
  RefreshCw,
  Sparkles,
  Sun,
  Wind,
} from 'lucide-react';
import type {
  GenerativeCardAction,
  WeatherCard as WeatherCardType,
} from '../../types/muse2';
import { CardChrome, SafeCardImage } from '../CardChrome';
import { SLOT_LABELS, formatShortTimestamp, sanitizePlainText } from '../utils';

export type WeatherCardProps = {
  card: WeatherCardType;
  onAction?: (action: GenerativeCardAction, card: WeatherCardType) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

export function WeatherCard({
  card,
  onAction,
  onPreviewImage,
  onRetry,
  compact = false,
}: WeatherCardProps) {
  const data = card.data;
  const outfit = data?.recommendedOutfit;
  const emit = (action: GenerativeCardAction) => onAction?.(action, card);
  const rainy =
    (typeof data?.rainProbability === 'number' && data.rainProbability >= 35) ||
    /雨|雪/.test(data?.condition || '');

  return (
    <CardChrome
      cardType="WeatherCard"
      kicker={
        data
          ? `PROACTIVE BRIEFING · ${sanitizePlainText(data.timeLabel, 12)} 每日穿搭助理`
          : 'DAILY WEATHER BRIEFING'
      }
      title={card.title || (data ? `${data.dateLabel} · 今日穿衣简报` : '天气穿搭简报')}
      subtitle={card.subtitle}
      serifTitle
      compact={compact}
      status={
        card.status === 'ready' && !data
          ? 'empty'
          : card.stale
            ? 'stale'
            : card.status
      }
      statusMessage={card.riskNotice || undefined}
      onRetry={onRetry}
      badges={
        data ? (
          <>
            <span className="gen-pill gen-pill--neutral">
              <MapPin size={10} />
              {sanitizePlainText(data.city, 20)}
            </span>
            {data.isManualOverride && (
              <span className="gen-pill gen-pill--wishlist">手动校准温度</span>
            )}
          </>
        ) : undefined
      }
      footer={
        data && outfit ? (
          <>
            <button
              type="button"
              className="gen-btn gen-btn--primary"
              onClick={() =>
                emit({
                  id: 'wear_outfit',
                  label: '就穿这套',
                  variant: 'primary',
                  targetRef: outfit.id,
                  payload: {
                    outfitId: outfit.id,
                    outfitTitle: outfit.title,
                    dateLabel: data.dateLabel,
                  },
                })
              }
            >
              <Check size={13} />
              就穿这套
            </button>

            <button
              type="button"
              className="gen-btn"
              onClick={() =>
                emit({
                  id: 'swap_item',
                  label: '换一套',
                  variant: 'secondary',
                  targetRef: outfit.id,
                  payload: {
                    outfitId: outfit.id,
                    outfitTitle: outfit.title,
                    weather: `${data.tempMinC}-${data.tempMaxC}°C ${data.condition}`,
                  },
                })
              }
            >
              <RefreshCw size={13} />
              换一套
            </button>

            <button
              type="button"
              className="gen-btn gen-btn--soft"
              onClick={() =>
                emit({
                  id: 'try_on',
                  label: '查看上身效果',
                  variant: 'secondary',
                  targetRef: outfit.id,
                  payload: {
                    outfitId: outfit.id,
                    outfitTitle: outfit.title,
                  },
                })
              }
            >
              <Sparkles size={13} />
              查看上身效果
            </button>

            <button
              type="button"
              className="gen-btn gen-btn--ghost gen-btn--sm"
              onClick={() =>
                emit({
                  id: 'ask_lumi',
                  label: '改城市/温度',
                  variant: 'ghost',
                  payload: {
                    prompt: `帮我按新的温度或城市重新推荐今天的穿搭。`,
                  },
                })
              }
            >
              改城市/温度
            </button>
          </>
        ) : undefined
      }
      footnote={
        data && (
          <>
            <span>预报更新：{formatShortTimestamp(data.forecastUpdatedAt)}</span>
            <span>仅使用衣橱当前可穿单品</span>
          </>
        )
      }
    >
      {data && (
        <>
          <div className="gen-weather-strip">
            <div>
              <div className="gen-weather-temp">
                {data.tempMinC}–{data.tempMaxC}°C
              </div>
              <div style={{ fontSize: 12.5, marginTop: 4, color: 'var(--gen-ink-soft)' }}>
                {sanitizePlainText(data.condition, 40)}
                {typeof data.rainProbability === 'number'
                  ? ` · 降水概率 ${data.rainProbability}%`
                  : ''}
              </div>
              {data.windSummary && (
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11,
                    color: 'var(--gen-muted)',
                    marginTop: 3,
                  }}
                >
                  <Wind size={11} />
                  {sanitizePlainText(data.windSummary, 30)}
                </div>
              )}
            </div>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: '50%',
                background: '#ffffff',
                border: '1px solid var(--gen-line)',
                display: 'grid',
                placeItems: 'center',
                color: rainy ? 'var(--gen-wine)' : 'var(--gen-amber)',
                flexShrink: 0,
              }}
            >
              {rainy ? <CloudRain size={21} /> : <Sun size={21} />}
            </div>
          </div>

          {data.agendaSummary && (
            <div className="gen-weather-agenda">
              <CalendarClock
                size={15}
                style={{ color: 'var(--gen-wine)', flexShrink: 0 }}
              />
              <span>
                <strong>今日日程：</strong>
                {sanitizePlainText(data.agendaSummary, 100)}
              </span>
            </div>
          )}

          {Array.isArray(data.materialWarnings) &&
            data.materialWarnings.length > 0 && (
              <div className="gen-status-banner gen-status-banner--warning">
                <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  <strong>材质护养提醒：</strong>
                  {data.materialWarnings
                    .map((w) => sanitizePlainText(w, 80))
                    .join('；')}
                </span>
              </div>
            )}

          {outfit && (
            <div className="gen-editorial-note">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <strong>推荐今日方案 · {sanitizePlainText(outfit.title, 40)}</strong>
                <span className="gen-pill gen-pill--owned">纯衣橱可穿</span>
              </div>

              <div className="gen-outfit-slots">
                {outfit.items.slice(0, 4).map((item) => (
                  <div key={`${item.slot}-${item.refId}`} className="gen-slot-tile">
                    {item.imageUrl && (
                      <div className="gen-slot-thumb">
                        <SafeCardImage
                          src={item.imageUrl}
                          alt={item.name}
                          fallbackLabel={SLOT_LABELS[item.slot]}
                          onClick={
                            onPreviewImage
                              ? (url) => onPreviewImage(url, item.name)
                              : undefined
                          }
                        />
                      </div>
                    )}
                    <span className="gen-slot-label">{SLOT_LABELS[item.slot]}</span>
                    <span className="gen-slot-name">
                      {sanitizePlainText(item.name, 26)}
                    </span>
                  </div>
                ))}
              </div>

              <p
                className="gen-card-subtitle"
                style={{ margin: '8px 0 0', color: 'var(--gen-ink-soft)' }}
              >
                {sanitizePlainText(outfit.rationale, 200)}
              </p>
            </div>
          )}
        </>
      )}
    </CardChrome>
  );
}

export default WeatherCard;
