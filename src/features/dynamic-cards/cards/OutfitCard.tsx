import { Pin, Shirt, ShoppingBag } from 'lucide-react';
import { formatMinorPrice, sanitizePlainText } from '../actionRegistry.ts';
import type {
  CardActionDescriptor,
  CardDensity,
  CardLifecycleStatus,
  DispatchedCardActionEvent,
  EntrySurface,
  OutfitCardEntity,
  WorkspaceAnchorContext,
} from '../types.ts';
import { CardShell, SafeGarmentMedia } from './CardShell.tsx';

const TIER_LABELS: Record<OutfitCardEntity['proposalTier'], string> = {
  zero_spend: '零新增预算 · 全自有直穿',
  proportion_explore: '比例探索 · 自有重塑',
  candidate_add: '补购一件 · 混搭升级',
};

const AVAILABILITY_NOTICES: Record<
  OutfitCardEntity['slots'][number]['availability'],
  string | null
> = {
  available: null,
  laundry: '洗护中 · 今日不可直穿',
  loaned: '借出中 · 暂不可用',
  unconfirmed: '未确认入库候选 · 不算已拥有',
};

export interface OutfitCardProps {
  cardId: string;
  rev: number;
  status: CardLifecycleStatus;
  entity: OutfitCardEntity;
  surface?: EntrySurface;
  density?: CardDensity;
  workspaceContext?: WorkspaceAnchorContext;
  actions?: CardActionDescriptor[];
  onAction?: (event: DispatchedCardActionEvent) => void;
}

export function OutfitCard({
  cardId,
  rev,
  status,
  entity,
  surface,
  density,
  workspaceContext,
  actions,
  onAction,
}: OutfitCardProps) {
  const newSpendText = formatMinorPrice(
    entity.newSpendMinor,
    entity.currency,
    '待购价未知（不计为 ¥0）',
  );

  const deltaMinor = entity.deltaFromParentMinor;
  const hasSavingsDelta =
    typeof deltaMinor === 'number' && Number.isInteger(deltaMinor) && deltaMinor !== 0;

  return (
    <CardShell
      cardId={cardId}
      cardType="OutfitCard"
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
          {sanitizePlainText(entity.scene, 40)} · {entity.lookVersionId}
        </span>
      }
    >
      <div className="dc-spend-strip" aria-label="方案预算与版本概览">
        <div>
          <span className="dc-eyebrow">{TIER_LABELS[entity.proposalTier]}</span>
          <div>
            <span style={{ fontSize: 12, color: 'var(--dc-muted)' }}>
              需新增支出
            </span>
            <strong className="dc-spend-amount">{newSpendText}</strong>
          </div>
        </div>

        <div className="dc-spend-meta">
          {hasSavingsDelta && (
            <span className="dc-badge dc-badge--delta-save">
              {deltaMinor! < 0
                ? `较 ${entity.parentVersionId ?? '上一版'} 省 ${formatMinorPrice(Math.abs(deltaMinor!), entity.currency)} (-${formatMinorPrice(Math.abs(deltaMinor!), entity.currency)})`
                : `较 ${entity.parentVersionId ?? '上一版'} +${formatMinorPrice(deltaMinor!, entity.currency)}`}
            </span>
          )}
          {typeof entity.budgetLimitMinor === 'number' && (
            <span>
              预算上限 {formatMinorPrice(entity.budgetLimitMinor, entity.currency)}
            </span>
          )}
          {typeof entity.budgetRemainingMinor === 'number' && (
            <span>
              · 余量 {formatMinorPrice(entity.budgetRemainingMinor, entity.currency)}
            </span>
          )}
        </div>
      </div>

      {entity.slots.length > 0 && (
        <div className="dc-slot-grid" role="list" aria-label="整套槽位单品清单">
          {entity.slots.map((slot) => {
            const isLocked =
              slot.locked || entity.lockedSlots.includes(slot.slot);
            const isCandidate = slot.sourceKind === 'candidate';
            const availabilityNotice = AVAILABILITY_NOTICES[slot.availability];
            const slotPriceLabel =
              slot.sourceKind === 'owned'
                ? '¥0'
                : formatMinorPrice(slot.priceMinor, slot.currency, '价格未知');

            return (
              <div
                key={`${slot.slot}-${slot.itemId}`}
                role="listitem"
                className={[
                  'dc-slot-tile',
                  isCandidate ? 'dc-slot-tile--candidate' : '',
                  isLocked ? 'dc-slot-tile--locked' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                data-slot={slot.slot}
                data-source-kind={slot.sourceKind}
                data-item-id={slot.itemId}
                data-visual-order={slot.visualOrderIndex ?? undefined}
              >
                <div className="dc-slot-top">
                  <span>
                    {typeof slot.visualOrderIndex === 'number'
                      ? `#${slot.visualOrderIndex} · `
                      : ''}
                    {sanitizePlainText(slot.slotLabel, 24)}
                  </span>
                  {isLocked && (
                    <span className="dc-badge dc-badge--locked">
                      <Pin size={10} aria-hidden="true" />
                      <span>已锁定</span>
                    </span>
                  )}
                </div>

                <SafeGarmentMedia
                  src={slot.imageUrl}
                  alt={`${slot.slotLabel}：${slot.name}`}
                  fallbackText={`${slot.categoryLabel} · 无图保留文字`}
                />

                <div>
                  <span
                    className={`dc-badge ${
                      isCandidate ? 'dc-badge--candidate' : 'dc-badge--owned'
                    }`}
                  >
                    {isCandidate ? (
                      <ShoppingBag size={11} aria-hidden="true" />
                    ) : (
                      <Shirt size={11} aria-hidden="true" />
                    )}
                    <span>
                      {isCandidate
                        ? `待购候选 · ${slotPriceLabel}`
                        : `已有衣橱 · ${slotPriceLabel}`}
                    </span>
                  </span>
                </div>

                <div className="dc-slot-name">
                  {sanitizePlainText(slot.name, 64)}
                </div>
                <div className="dc-slot-sub">
                  {sanitizePlainText(slot.color, 24)} · ID: {slot.itemId}
                  {typeof slot.itemRevision === 'number'
                    ? ` (r${slot.itemRevision})`
                    : ''}
                </div>

                {availabilityNotice && (
                  <div className="dc-slot-sub" style={{ color: 'var(--dc-warn-ink)' }}>
                    {availabilityNotice}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="dc-editorial-notes">
        <p>
          <strong>搭配理由与技巧：</strong>
          {sanitizePlainText(entity.stylingTip, 280)}
        </p>
        <p>
          <strong>取舍与注意：</strong>
          {sanitizePlainText(entity.tradeoff, 260)}
        </p>
      </div>

      {!entity.adoptable && (
        <div className="dc-banner dc-banner--neutral">
          <span>
            {sanitizePlainText(
              entity.adoptBlockedReason ||
                '包含未购买候选或不可用衣物：预览、试穿或去平台查看不会自动入库或改动今日穿搭，确认拥有后才可采纳。',
              240,
            )}
          </span>
        </div>
      )}

      {entity.excludedCandidatesNote && (
        <div className="dc-banner dc-banner--warn">
          <span>
            <strong>预算与候选过滤说明：</strong>
            {sanitizePlainText(entity.excludedCandidatesNote, 240)}
          </span>
        </div>
      )}

      {entity.afterPurchaseCombos && entity.afterPurchaseCombos.length > 0 && (
        <details className="dc-details-toggle">
          <summary>
            买它之后还能怎么穿（{entity.afterPurchaseCombos.length} 套真实衣橱验证组合）
          </summary>
          <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
            {entity.afterPurchaseCombos.map((combo) => (
              <div
                key={combo.comboId}
                style={{
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--dc-mat)',
                  border: '1px solid var(--dc-line)',
                }}
              >
                <div style={{ fontWeight: 600 }}>
                  {sanitizePlainText(combo.title, 80)}
                </div>
                <div style={{ fontSize: 11, color: 'var(--dc-muted)', marginTop: 3 }}>
                  单品：{combo.itemNames.join(' + ')}（ID: {combo.itemIds.join(', ')}）
                </div>
                {combo.missingSlotNotice && (
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--dc-warn-ink)',
                      marginTop: 4,
                    }}
                  >
                    缺项说明：{sanitizePlainText(combo.missingSlotNotice, 140)}
                  </div>
                )}
                {combo.overlapWarning && (
                  <div
                    style={{
                      fontSize: 11,
                      color: 'var(--dc-accent)',
                      marginTop: 4,
                    }}
                  >
                    衣橱重叠提示：{sanitizePlainText(combo.overlapWarning, 140)}
                  </div>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
    </CardShell>
  );
}
