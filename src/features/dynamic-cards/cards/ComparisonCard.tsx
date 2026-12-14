import { ArrowLeftRight, Lock } from 'lucide-react';
import {
  computeSafePriceDelta,
  formatMinorPrice,
  sanitizePlainText,
} from '../actionRegistry.ts';
import type {
  CardActionDescriptor,
  CardDensity,
  CardLifecycleStatus,
  ComparisonCardEntity,
  DispatchedCardActionEvent,
  EntrySurface,
  WorkspaceAnchorContext,
} from '../types.ts';
import { CardShell } from './CardShell.tsx';

export interface ComparisonCardProps {
  cardId: string;
  rev: number;
  status: CardLifecycleStatus;
  entity: ComparisonCardEntity;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  actions?: CardActionDescriptor[];
  onAction?: (event: DispatchedCardActionEvent) => void;
}

export function ComparisonCard({
  cardId,
  rev,
  status,
  entity,
  surface,
  density,
  workspaceContext,
  actions,
  onAction,
}: ComparisonCardProps) {
  const hasPriceInputs =
    entity.leftSubject.priceMinor !== undefined ||
    entity.rightSubject.priceMinor !== undefined ||
    entity.leftSubject.priceBasis !== undefined ||
    entity.rightSubject.priceBasis !== undefined;

  const priceDelta = hasPriceInputs
    ? computeSafePriceDelta(entity.leftSubject, entity.rightSubject)
    : null;

  return (
    <CardShell
      cardId={cardId}
      cardType="ComparisonCard"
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
          <ArrowLeftRight size={11} aria-hidden="true" />
          <span>
            {entity.leftSubject.revisionLabel} vs{' '}
            {entity.rightSubject.revisionLabel}
          </span>
        </span>
      }
    >
      {priceDelta && (
        <div
          className={`dc-banner ${
            priceDelta.comparable ? 'dc-banner--owned' : 'dc-banner--warn'
          }`}
          data-price-comparable={String(priceDelta.comparable)}
        >
          <span>
            <strong>补购金额对照：</strong>
            {formatMinorPrice(
              entity.leftSubject.priceMinor,
              entity.leftSubject.currency,
            )}{' '}
            →{' '}
            {formatMinorPrice(
              entity.rightSubject.priceMinor,
              entity.rightSubject.currency,
            )}
            {' · '}
            <strong>{priceDelta.displayText}</strong>
          </span>
        </div>
      )}

      {entity.sharedItems.length > 0 && (
        <div
          style={{
            padding: '9px 11px',
            borderRadius: 9,
            background: 'var(--dc-mat)',
            border: '1px solid var(--dc-line)',
            fontSize: 12,
          }}
        >
          <strong>保持不变的相同项：</strong>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 6,
              marginTop: 6,
            }}
          >
            {entity.sharedItems.map((item) => (
              <span
                key={`${item.slotLabel}-${item.itemId}`}
                className={`dc-badge ${
                  item.locked ? 'dc-badge--locked' : 'dc-badge--owned'
                }`}
              >
                {item.locked && <Lock size={10} aria-hidden="true" />}
                <span>
                  {sanitizePlainText(item.slotLabel, 16)}：
                  {sanitizePlainText(item.name, 36)} ({item.itemId})
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {entity.dimensions.length > 0 && (
        <div className="dc-table-wrap">
          <table className="dc-table" aria-label="方案维度并排比较表">
            <thead>
              <tr>
                <th scope="col">对比维度</th>
                <th scope="col">
                  {sanitizePlainText(entity.leftSubject.label, 40)} (
                  {entity.leftSubject.revisionLabel})
                </th>
                <th scope="col">
                  {sanitizePlainText(entity.rightSubject.label, 40)} (
                  {entity.rightSubject.revisionLabel})
                </th>
                <th scope="col">状态</th>
              </tr>
            </thead>
            <tbody>
              {entity.dimensions.map((row) => (
                <tr
                  key={row.key}
                  className={row.changed ? 'dc-row-changed' : undefined}
                >
                  <td>
                    <strong>{sanitizePlainText(row.label, 36)}</strong>
                    {row.unit ? ` (${sanitizePlainText(row.unit, 12)})` : ''}
                  </td>
                  <td>{sanitizePlainText(row.leftValue, 90)}</td>
                  <td>{sanitizePlainText(row.rightValue, 90)}</td>
                  <td>
                    {!row.comparable ? (
                      <span className="dc-badge dc-badge--sponsored">
                        不可直接比较
                        {row.incomparabilityReason
                          ? `：${sanitizePlainText(row.incomparabilityReason, 36)}`
                          : ''}
                      </span>
                    ) : row.changed ? (
                      <span className="dc-badge dc-badge--candidate">变化项</span>
                    ) : (
                      <span className="dc-badge dc-badge--neutral">相同</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {entity.missingFields.length > 0 && (
        <div className="dc-banner dc-banner--warn">
          <span>
            <strong>尚缺证据字段：</strong>
            {entity.missingFields
              .map((item) => sanitizePlainText(item, 48))
              .join('、')}
          </span>
        </div>
      )}

      <div className="dc-editorial-notes">
        <p>
          <strong>推荐取舍：</strong>
          {sanitizePlainText(entity.recommendationReason, 280)}
        </p>
      </div>
    </CardShell>
  );
}
