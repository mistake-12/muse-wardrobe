import { useState } from 'react';
import { CloudRain, MapPin, Thermometer, Wind } from 'lucide-react';
import { sanitizePlainText } from '../actionRegistry.ts';
import type {
  CardActionDescriptor,
  CardDensity,
  CardLifecycleStatus,
  DispatchedCardActionEvent,
  EntrySurface,
  WeatherCardEntity,
  WorkspaceAnchorContext,
} from '../types.ts';
import { CardShell, formatTimestampLabel } from './CardShell.tsx';

const GRANULARITY_LABELS: Record<WeatherCardEntity['granularity'], string> = {
  district: '区县级预报',
  city: '城市级预报',
  manual_override: '用户手动设定温度',
};

export interface WeatherCardProps {
  cardId: string;
  rev: number;
  status: CardLifecycleStatus;
  entity: WeatherCardEntity;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  actions?: CardActionDescriptor[];
  onAction?: (event: DispatchedCardActionEvent) => void;
}

export function WeatherCard({
  cardId,
  rev,
  status,
  entity,
  surface,
  density,
  workspaceContext,
  actions,
  onAction,
}: WeatherCardProps) {
  const [cityDraft, setCityDraft] = useState(entity.regionLabel);
  const [tempMaxDraft, setTempMaxDraft] = useState(
    entity.temperatureMaxC !== null ? String(entity.temperatureMaxC) : '14',
  );

  const hasTempRange =
    typeof entity.temperatureMinC === 'number' &&
    typeof entity.temperatureMaxC === 'number';

  return (
    <CardShell
      cardId={cardId}
      cardType="WeatherCard"
      rev={rev}
      status={status}
      meta={entity}
      surface={surface}
      density={density}
      workspaceContext={workspaceContext}
      actions={actions}
      onAction={onAction}
      headerBadge={
        <span className="dc-badge dc-badge--neutral">
          <MapPin size={11} aria-hidden="true" />
          <span>
            {sanitizePlainText(entity.regionLabel, 32)} ·{' '}
            {GRANULARITY_LABELS[entity.granularity]}
          </span>
        </span>
      }
    >
      <div className="dc-editorial-notes" aria-label="对穿衣有直接影响的变化">
        <p>
          <strong>穿衣影响优先提示：</strong>
          {sanitizePlainText(entity.dressingImpact, 260)}
        </p>
      </div>

      <div className="dc-spend-strip">
        <div>
          <span className="dc-eyebrow">
            目标日期：{sanitizePlainText(entity.targetDate, 24)}
          </span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
            <Thermometer size={17} aria-hidden="true" />
            <strong className="dc-spend-amount" style={{ marginLeft: 0 }}>
              {hasTempRange
                ? `${entity.temperatureMinC}°C ~ ${entity.temperatureMaxC}°C`
                : '温度未获取（可手动设定）'}
            </strong>
          </div>
        </div>

        <div className="dc-spend-meta">
          <span>
            <CloudRain size={12} aria-hidden="true" />{' '}
            {sanitizePlainText(entity.precipitationNote, 40)}
          </span>
          <span>
            · <Wind size={12} aria-hidden="true" />{' '}
            {sanitizePlainText(entity.windNote, 40)}
          </span>
          {entity.forecastPublishedAt && (
            <span>
              · 预报发布：{formatTimestampLabel(entity.forecastPublishedAt)}
            </span>
          )}
        </div>
      </div>

      {entity.allowManualOverride && (
        <details className="dc-details-toggle">
          <summary>手动切换城市或指定穿衣温度（不触发后台定时任务）</summary>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              alignItems: 'center',
              marginTop: 10,
            }}
          >
            <label style={{ fontSize: 12 }}>
              城市：
              <input
                type="text"
                value={cityDraft}
                onChange={(e) => setCityDraft(e.target.value)}
                aria-label="手动输入城市名称"
                style={{
                  marginLeft: 6,
                  padding: '6px 8px',
                  borderRadius: 6,
                  border: '1px solid var(--dc-line-strong)',
                  width: 110,
                }}
              />
            </label>
            <button
              type="button"
              className="dc-btn"
              onClick={() =>
                onAction?.({
                  actionId: 'override_weather_city',
                  cardId,
                  cardType: 'WeatherCard',
                  targetRef: entity.entityId,
                  versionRev: rev,
                  workspaceContext,
                  payload: { city: sanitizePlainText(cityDraft, 40) },
                })
              }
            >
              <span>应用城市</span>
            </button>

            <label style={{ fontSize: 12 }}>
              体感最高温(°C)：
              <input
                type="number"
                value={tempMaxDraft}
                onChange={(e) => setTempMaxDraft(e.target.value)}
                aria-label="手动输入最高温度"
                style={{
                  marginLeft: 6,
                  padding: '6px 8px',
                  borderRadius: 6,
                  border: '1px solid var(--dc-line-strong)',
                  width: 72,
                }}
              />
            </label>
            <button
              type="button"
              className="dc-btn"
              onClick={() =>
                onAction?.({
                  actionId: 'override_weather_temp',
                  cardId,
                  cardType: 'WeatherCard',
                  targetRef: entity.entityId,
                  versionRev: rev,
                  workspaceContext,
                  payload: {
                    temperatureMaxC: Number.isFinite(Number(tempMaxDraft))
                      ? Number(tempMaxDraft)
                      : null,
                  },
                })
              }
            >
              <span>按此温度配衣</span>
            </button>
          </div>
        </details>
      )}
    </CardShell>
  );
}
