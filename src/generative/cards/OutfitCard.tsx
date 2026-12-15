import { useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Lock,
  RefreshCw,
  Shirt,
  Sparkles,
  Unlock,
  Wand2,
} from 'lucide-react';
import {
  OUTFIT_TIER_LABELS,
  formatFenYuan,
  type GenerativeCardAction,
  type MuseOutfit,
  type OutfitCard as OutfitCardType,
  type OutfitTier,
} from '../../types/muse2';
import { CardChrome, SafeCardImage } from '../CardChrome';
import {
  SLOT_LABELS,
  formatBudgetSummary,
  sanitizePlainText,
} from '../utils';

export type OutfitCardProps = {
  card: OutfitCardType;
  onAction?: (action: GenerativeCardAction, card: OutfitCardType) => void;
  onPreviewImage?: (url: string, alt: string) => void;
  onRetry?: () => void;
  compact?: boolean;
};

const TIER_ORDER: OutfitTier[] = ['safe', 'breakthrough', 'advanced'];

export function OutfitCard({
  card,
  onAction,
  onPreviewImage,
  onRetry,
  compact = false,
}: OutfitCardProps) {
  const outfits = Array.isArray(card.data?.outfits) ? card.data.outfits : [];
  const initialTier: OutfitTier =
    card.data?.activeTier &&
    outfits.some((o) => o.tier === card.data.activeTier)
      ? card.data.activeTier
      : outfits[0]?.tier || 'safe';

  const [selectedTier, setSelectedTier] = useState<OutfitTier>(initialTier);
  const [afterBuyOpen, setAfterBuyOpen] = useState(
    Boolean(card.data?.showAfterBuyingExpanded),
  );
  const [localLocks, setLocalLocks] = useState<Record<string, boolean>>({});

  const activeOutfit: MuseOutfit | undefined =
    outfits.find((o) => o.tier === selectedTier) || outfits[0];

  const isMultiTier = outfits.length > 1;
  const sortedOutfits = [...outfits].sort(
    (a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier),
  );

  const emit = (action: GenerativeCardAction) => onAction?.(action, card);

  const candidateItem = activeOutfit?.items.find(
    (item) => item.source === 'candidate_product',
  );
  const afterBuying = activeOutfit?.afterBuying || null;
  const unlockedCombos =
    afterBuying?.combinations?.length
      ? afterBuying.combinations
      : activeOutfit?.unlockedEvidence || [];
  const unlockedCount =
    afterBuying?.unlockedCount ?? activeOutfit?.unlockedCombinationsCount ?? 0;
  const canAdoptDraft =
    Boolean(activeOutfit) && (activeOutfit?.candidateCount ?? 0) === 0;

  return (
    <CardChrome
      cardType="OutfitCard"
      kicker={
        activeOutfit
          ? `LUMI LOOK · REV ${activeOutfit.revision} · ${OUTFIT_TIER_LABELS[activeOutfit.tier]?.title || '搭配方案'}`
          : 'LUMI LOOK'
      }
      title={activeOutfit?.title || card.title}
      subtitle={card.subtitle}
      serifTitle
      compact={compact}
      status={
        card.status === 'ready' && !activeOutfit
          ? 'empty'
          : card.stale
            ? 'stale'
            : card.status
      }
      statusMessage={card.riskNotice || undefined}
      onRetry={onRetry}
      badges={
        activeOutfit ? (
          <>
            <span className="gen-pill gen-pill--owned">
              {activeOutfit.ownedCount} 件已有
            </span>
            {activeOutfit.candidateCount > 0 && (
              <span className="gen-pill gen-pill--candidate gen-tabular">
                {activeOutfit.candidateCount} 件候选
              </span>
            )}
            <span className="gen-pill gen-pill--neutral gen-tabular">
              {formatBudgetSummary(
                activeOutfit.addedBudgetFen,
                card.data?.budgetCapFen,
                activeOutfit.costComplete,
                activeOutfit.knownSubtotalFen,
              )}
            </span>
            {unlockedCount > 0 && (
              <span className="gen-pill gen-pill--wine gen-pill--candidate gen-tabular">
                可与衣橱解锁 +{unlockedCount} 套新搭配
              </span>
            )}
          </>
        ) : undefined
      }
      footer={
        activeOutfit ? (
          <>
            <button
              type="button"
              className="gen-btn gen-btn--primary"
              onClick={() =>
                emit({
                  id: 'try_on',
                  label: '试穿这套',
                  variant: 'primary',
                  targetRef: activeOutfit.id,
                  payload: {
                    outfitId: activeOutfit.id,
                    outfitTitle: activeOutfit.title,
                    revision: activeOutfit.revision,
                    tier: activeOutfit.tier,
                  },
                })
              }
            >
              <Sparkles size={13} />
              试穿
            </button>

            {(afterBuying || unlockedCombos.length > 0) && (
              <button
                type="button"
                className={`gen-btn ${afterBuyOpen ? 'gen-btn--active' : 'gen-btn--soft'}`}
                aria-expanded={afterBuyOpen}
                onClick={() => {
                  const next = !afterBuyOpen;
                  setAfterBuyOpen(next);
                  emit({
                    id: 'after_buying',
                    label: '买它之后',
                    variant: 'secondary',
                    targetRef: afterBuying?.candidateProductId || candidateItem?.refId,
                    payload: {
                      outfitId: activeOutfit.id,
                      itemName: afterBuying?.candidateName || candidateItem?.name,
                      expanded: next,
                      unlockedCount,
                    },
                  });
                }}
              >
                <Wand2 size={13} />
                买它之后
              </button>
            )}

            <button
              type="button"
              className="gen-btn"
              onClick={() =>
                emit({
                  id: 'swap_item',
                  label: '换一件',
                  variant: 'secondary',
                  targetRef: activeOutfit.id,
                  payload: {
                    outfitId: activeOutfit.id,
                    outfitTitle: activeOutfit.title,
                    lockedSlots: activeOutfit.lockedSlots,
                  },
                })
              }
            >
              <RefreshCw size={13} />
              换一件
            </button>

            {candidateItem && (
              <button
                type="button"
                className="gen-btn"
                onClick={() =>
                  emit({
                    id: 'open_product',
                    label: '查看商品',
                    variant: 'secondary',
                    targetRef: candidateItem.refId,
                    payload: {
                      productId: candidateItem.refId,
                      itemName: candidateItem.name,
                      productUrl: candidateItem.productUrl,
                    },
                  })
                }
              >
                <ExternalLink size={13} />
                查看商品
              </button>
            )}

            <button
              type="button"
              className="gen-btn gen-btn--soft"
              disabled={!canAdoptDraft}
              title={
                canAdoptDraft
                  ? '将这套纯衣橱搭配写入今日草稿'
                  : '包含尚未拥有的候补商品，确认拥有后可采纳到今日草稿'
              }
              onClick={() =>
                emit({
                  id: 'adopt_draft',
                  label: '采纳草稿',
                  variant: 'secondary',
                  targetRef: activeOutfit.id,
                  payload: {
                    outfitId: activeOutfit.id,
                    outfitTitle: activeOutfit.title,
                    revision: activeOutfit.revision,
                  },
                })
              }
            >
              <Check size={13} />
              {canAdoptDraft ? '采纳草稿' : '待购暂不可采纳'}
            </button>

            <button
              type="button"
              className="gen-btn gen-btn--ghost gen-btn--sm"
              aria-label="收藏这套搭配"
              onClick={() =>
                emit({
                  id: 'save_look',
                  label: '收藏',
                  variant: 'ghost',
                  targetRef: activeOutfit.id,
                  payload: {
                    outfitId: activeOutfit.id,
                    outfitTitle: activeOutfit.title,
                  },
                })
              }
            >
              <Bookmark size={13} />
              收藏
            </button>
          </>
        ) : undefined
      }
      footnote={
        activeOutfit && (
          <>
            <span>
              {activeOutfit.candidateCount > 0
                ? '候补商品尚未加入衣橱，试穿与预览不改变今日实穿记录。'
                : '全部单品来自你的可穿衣橱，可直接采纳到今日搭配。'}
            </span>
            {card.sourceLabel && <span>{card.sourceLabel}</span>}
          </>
        )
      }
    >
      {isMultiTier && (
        <div
          className="gen-tier-tabs"
          role="tablist"
          aria-label="三套差异化穿搭方案"
          style={{ margin: '-14px -16px 2px', borderBottom: '1px solid var(--gen-line)' }}
        >
          {sortedOutfits.map((outfit) => {
            const meta = OUTFIT_TIER_LABELS[outfit.tier];
            const active = outfit.tier === activeOutfit?.tier;
            return (
              <button
                key={outfit.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`gen-tier-tab ${active ? 'is-active' : ''}`}
                onClick={() => setSelectedTier(outfit.tier)}
              >
                <strong>{meta?.title || outfit.tier}</strong>
                <small className="gen-tabular">
                  {outfit.candidateCount === 0
                    ? '纯衣橱 · ¥0'
                    : outfit.addedBudgetFen !== null
                      ? `混搭 · ${formatFenYuan(outfit.addedBudgetFen)}`
                      : '混搭 · 价格待确认'}
                </small>
              </button>
            );
          })}
        </div>
      )}

      {activeOutfit && (
        <>
          <div className="gen-outfit-slots" aria-label="搭配单品列表">
            {activeOutfit.items.map((item) => {
              const lockKey = `${activeOutfit.id}:${item.slot}`;
              const locked =
                lockKey in localLocks ? localLocks[lockKey] : item.locked;
              const isCandidate = item.source === 'candidate_product';
              const isWishlist = item.source === 'wishlist';
              return (
                <div
                  key={`${item.slot}-${item.refId}`}
                  className={`gen-slot-tile ${isCandidate ? 'gen-slot-tile--candidate' : ''}`}
                >
                  <div className="gen-slot-thumb">
                    {item.imageUrl ? (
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
                    ) : (
                      <Shirt size={24} strokeWidth={1.5} />
                    )}
                    <button
                      type="button"
                      className={`gen-slot-lock ${locked ? 'is-locked' : ''}`}
                      aria-label={
                        locked
                          ? `取消锁定${SLOT_LABELS[item.slot]}`
                          : `锁定${SLOT_LABELS[item.slot]}`
                      }
                      aria-pressed={locked}
                      onClick={() => {
                        const nextLocked = !locked;
                        setLocalLocks((prev) => ({
                          ...prev,
                          [lockKey]: nextLocked,
                        }));
                        emit({
                          id: 'toggle_lock_slot',
                          label: nextLocked ? '锁定单品' : '解锁单品',
                          targetRef: item.refId,
                          payload: {
                            outfitId: activeOutfit.id,
                            slot: item.slot,
                            refId: item.refId,
                            itemName: item.name,
                            locked: nextLocked,
                          },
                        });
                      }}
                    >
                      {locked ? <Lock size={11} /> : <Unlock size={11} />}
                    </button>
                  </div>

                  <div className="gen-slot-meta">
                    <span className="gen-slot-label">
                      {SLOT_LABELS[item.slot]}
                      {item.color ? ` · ${sanitizePlainText(item.color, 12)}` : ''}
                    </span>
                    <span className="gen-slot-name" title={item.name}>
                      {sanitizePlainText(item.name, 40)}
                    </span>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 4,
                        marginTop: 2,
                      }}
                    >
                      <span
                        className={`gen-pill gen-tabular ${
                          isCandidate
                            ? 'gen-pill--candidate'
                            : isWishlist
                              ? 'gen-pill--wishlist'
                              : 'gen-pill--owned'
                        }`}
                        style={{ padding: '2px 6px', fontSize: 10 }}
                      >
                        {isCandidate
                          ? `${formatFenYuan(item.priceFen)} 候选`
                          : isWishlist
                            ? '心愿单'
                            : '已拥有'}
                      </span>
                      <button
                        type="button"
                        className="gen-btn gen-btn--ghost"
                        style={{
                          minHeight: 22,
                          padding: '0 4px',
                          fontSize: 10,
                        }}
                        aria-label={`更换${SLOT_LABELS[item.slot]}`}
                        onClick={() =>
                          emit({
                            id: 'swap_item',
                            label: `换${SLOT_LABELS[item.slot]}`,
                            targetRef: item.refId,
                            payload: {
                              outfitId: activeOutfit.id,
                              slot: item.slot,
                              refId: item.refId,
                              itemName: item.name,
                            },
                          })
                        }
                      >
                        换
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="gen-editorial-note">
            <div>
              <strong>搭配理由：</strong>
              {sanitizePlainText(activeOutfit.rationale, 320)}
            </div>
            {activeOutfit.stylingTip && (
              <div style={{ marginTop: 5 }}>
                <strong>穿法技巧：</strong>
                {sanitizePlainText(activeOutfit.stylingTip, 200)}
              </div>
            )}
            {activeOutfit.tradeoff && (
              <div style={{ marginTop: 5, color: 'var(--gen-amber)' }}>
                <strong>取舍提醒：</strong>
                {sanitizePlainText(activeOutfit.tradeoff, 200)}
              </div>
            )}
          </div>

          {(afterBuying || unlockedCombos.length > 0) && (
            <section className="gen-afterbuy" aria-label="买它之后衣橱解锁组合">
              <button
                type="button"
                className="gen-afterbuy-trigger"
                aria-expanded={afterBuyOpen}
                onClick={() => setAfterBuyOpen((prev) => !prev)}
              >
                <div>
                  <span className="gen-afterbuy-trigger-title">
                    <Sparkles size={13} />
                    买它之后 · 解锁 {unlockedCount || unlockedCombos.length} 套新搭配
                  </span>
                  <span className="gen-afterbuy-trigger-sub">
                    {afterBuying
                      ? `「${sanitizePlainText(afterBuying.candidateName, 26)}」可与你衣橱另外 ${afterBuying.matchedOwnedCount} 件单品搭配`
                      : `可与你衣橱另外 ${activeOutfit.ownedCount} 件单品延展搭配`}
                  </span>
                </div>
                {afterBuyOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              </button>

              {afterBuyOpen && (
                <div className="gen-afterbuy-list">
                  {afterBuying?.duplicateWarning && (
                    <div className="gen-status-banner gen-status-banner--warning">
                      <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                      <span>{sanitizePlainText(afterBuying.duplicateWarning, 180)}</span>
                    </div>
                  )}

                  {unlockedCombos.map((combo) => (
                    <div key={combo.combinationId} className="gen-afterbuy-combo">
                      <div className="gen-afterbuy-combo-head">
                        <strong>{sanitizePlainText(combo.title, 60)}</strong>
                        <span className="gen-pill gen-pill--neutral">
                          {combo.scene}
                        </span>
                      </div>
                      <div className="gen-afterbuy-pieces">
                        {(combo.garmentNames?.length
                          ? combo.garmentNames
                          : combo.garmentIds
                        ).map((piece, idx) => (
                          <span
                            key={`${combo.combinationId}-${idx}`}
                            className="gen-pill gen-pill--owned"
                          >
                            {sanitizePlainText(piece, 30)}
                          </span>
                        ))}
                      </div>
                      <p
                        className="gen-card-subtitle"
                        style={{ margin: 0, color: 'var(--gen-ink-soft)' }}
                      >
                        {sanitizePlainText(combo.rationale, 180)}
                      </p>
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="gen-btn gen-btn--sm gen-btn--soft"
                          onClick={() =>
                            emit({
                              id: 'try_on',
                              label: `试穿「${combo.title}」`,
                              targetRef: combo.combinationId,
                              payload: {
                                combinationId: combo.combinationId,
                                outfitTitle: combo.title,
                                garmentIds: combo.garmentIds,
                                candidateProductId: afterBuying?.candidateProductId,
                              },
                            })
                          }
                        >
                          <Sparkles size={11} />
                          试穿这组
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </CardChrome>
  );
}

export default OutfitCard;
