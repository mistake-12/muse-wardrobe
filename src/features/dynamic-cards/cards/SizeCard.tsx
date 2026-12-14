import { AlertCircle, Ruler } from 'lucide-react';
import { sanitizePlainText } from '../actionRegistry.ts';
import type {
  CardActionDescriptor,
  CardDensity,
  CardLifecycleStatus,
  DispatchedCardActionEvent,
  EntrySurface,
  SizeCardEntity,
  WorkspaceAnchorContext,
} from '../types.ts';
import { CardShell } from './CardShell.tsx';

export interface SizeCardProps {
  cardId: string;
  rev: number;
  status: CardLifecycleStatus;
  entity: SizeCardEntity;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  actions?: CardActionDescriptor[];
  onAction?: (event: DispatchedCardActionEvent) => void;
}

export function SizeCard({
  cardId,
  rev,
  status,
  entity,
  surface,
  density,
  workspaceContext,
  actions,
  onAction,
}: SizeCardProps) {
  const isChartStaleForSku = !entity.chartMeta.matchesCurrentSku;
  const effectiveRecommendation = isChartStaleForSku
    ? null
    : entity.recommendedSize;

  return (
    <CardShell
      cardId={cardId}
      cardType="SizeCard"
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
          <Ruler size={11} aria-hidden="true" />
          <span>
            {effectiveRecommendation
              ? `建议尺码：${effectiveRecommendation}`
              : '暂不出具确定尺码'}
          </span>
        </span>
      }
    >
      {isChartStaleForSku && (
        <div
          className="dc-banner dc-banner--danger"
          role="alert"
          data-stale-chart-guard="true"
        >
          <AlertCircle size={15} aria-hidden="true" />
          <span>
            <strong>旧款尺码表已失效（M22）：</strong>
            当前已切换商品或款式（ID: {entity.skuRef.itemId}），不可沿用上一件的尺码表与合身结论，请重新核对新表。
          </span>
        </div>
      )}

      <div className="dc-spend-strip" aria-label="尺码建议与可信依据">
        <div>
          <span className="dc-eyebrow">
            对象：{sanitizePlainText(entity.skuRef.productTitle, 64)}
          </span>
          <div style={{ marginTop: 3 }}>
            {effectiveRecommendation ? (
              <>
                <span style={{ fontSize: 12, color: 'var(--dc-muted)' }}>
                  综合对比建议
                </span>
                <strong className="dc-spend-amount">
                  {sanitizePlainText(effectiveRecommendation, 16)} 码
                </strong>
              </>
            ) : (
              <strong style={{ fontSize: 14, color: 'var(--dc-warn-ink)' }}>
                缺少同测法证据或有效尺码表，不报猜测尺码
              </strong>
            )}
          </div>
        </div>
        <div className="dc-spend-meta">
          <span>表出处：{sanitizePlainText(entity.chartMeta.sourceLabel, 48)}</span>
          {typeof entity.chartMeta.chartRevision === 'number' && (
            <span>· 表版本 r{entity.chartMeta.chartRevision}</span>
          )}
        </div>
      </div>

      {entity.missingRequirements.length > 0 && (
        <div className="dc-banner dc-banner--warn">
          <span>
            <strong>待补充信息：</strong>
            {entity.missingRequirements
              .map((req) => sanitizePlainText(req, 64))
              .join('；')}
          </span>
        </div>
      )}

      {entity.referenceGarment && (
        <div style={{ fontSize: 12, color: 'var(--dc-muted)' }}>
          参考自有成衣：
          <strong>{sanitizePlainText(entity.referenceGarment.name, 48)}</strong>（ID:{' '}
          {entity.referenceGarment.garmentId} · 测法：
          {sanitizePlainText(entity.referenceGarment.methodLabel, 36)} · 单位：
          {entity.referenceGarment.unit ?? '未标明'}）
        </div>
      )}

      {entity.measurements.length > 0 && (
        <div className="dc-table-wrap">
          <table className="dc-table" aria-label="关键部位尺寸对照表">
            <thead>
              <tr>
                <th scope="col">关键部位</th>
                <th scope="col">我的参考衣</th>
                <th scope="col">
                  商家表 ({effectiveRecommendation ?? '目标码'})
                </th>
                <th scope="col">相邻码参考</th>
                <th scope="col">测法与差值</th>
              </tr>
            </thead>
            <tbody>
              {entity.measurements.map((row) => {
                const unitSuffix = row.unit ? ` ${row.unit}` : ' (缺单位)';
                const formattedDelta =
                  typeof row.deltaCm === 'number' && Number.isFinite(row.deltaCm)
                    ? row.deltaCm > 0
                      ? `+${row.deltaCm} cm`
                      : `${row.deltaCm} cm`
                    : '未知 / 不自动换算';

                return (
                  <tr key={row.partKey}>
                    <td>
                      <strong>{sanitizePlainText(row.partLabel, 24)}</strong>
                    </td>
                    <td>
                      {row.referenceValue !== null
                        ? `${row.referenceValue}${unitSuffix}`
                        : '未知'}
                    </td>
                    <td>
                      {row.chartValue !== null
                        ? `${row.chartValue}${unitSuffix}`
                        : '未知'}
                    </td>
                    <td>
                      {row.adjacentValue !== null &&
                      row.adjacentValue !== undefined
                        ? `${row.adjacentValue}${unitSuffix}`
                        : '—'}
                    </td>
                    <td>
                      <div>{ formattedDelta }</div>
                      <small style={{ color: 'var(--dc-muted)' }}>
                        {sanitizePlainText(row.methodLabel, 36)}
                        {row.note ? ` · ${sanitizePlainText(row.note, 56)}` : ''}
                      </small>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="dc-editorial-notes">
        <p>
          <strong>可信依据与局限：</strong>
          {sanitizePlainText(entity.confidenceBasis, 260)}
        </p>
        {entity.adjacentSizeNote && (
          <p>
            <strong>相邻码差异：</strong>
            {sanitizePlainText(entity.adjacentSizeNote, 220)}
          </p>
        )}
      </div>
    </CardShell>
  );
}
