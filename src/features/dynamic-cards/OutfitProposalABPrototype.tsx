import { useState } from 'react';
import {
  ArrowLeftRight,
  Columns2,
  Layers,
  Pin,
  Ruler,
  Shirt,
  ShoppingBag,
  Shuffle,
} from 'lucide-react';
import {
  formatMinorPrice,
  resolveCandidateByVisualOrder,
} from './actionRegistry.ts';
export { resolveCandidateByVisualOrder };
import { ComparisonCard } from './cards/ComparisonCard.tsx';
import { OutfitCard } from './cards/OutfitCard.tsx';
import { ProductCard } from './cards/ProductCard.tsx';
import { SizeCard } from './cards/SizeCard.tsx';
import {
  COMPARISON_NORMAL_LV1_VS_LV2,
  OUTFIT_LV0_ZERO_SPEND,
  OUTFIT_LV1_OAT_289,
  OUTFIT_LV2_NAVY_219,
  PHASE1_SEVEN_TURN_DEMO,
  PRODUCT_NAVY_219_SPONSORED,
  PRODUCT_OAT_289,
  SIZE_NORMAL_NAVY_S08,
} from './fixtures.ts';
import { ReplyBlockRenderer } from './ReplyBlockRenderer.tsx';
import type {
  DispatchedCardActionEvent,
  EntrySurface,
  WorkspaceAnchorContext,
} from './types.ts';

export type ProposalLayoutVariant = 'variant_a_dual' | 'variant_b_slot_diff';

export interface OutfitProposalABPrototypeProps {
  initialVariant?: ProposalLayoutVariant;
  initialLookVersion?: 'lv-1' | 'lv-2';
  initialSurface?: EntrySurface;
  onAction?: (event: DispatchedCardActionEvent) => void;
}

const FROZEN_VISUAL_CANDIDATES = ['p-oat-289', 'p-navy-219'] as const;

export function OutfitProposalABPrototype({
  initialVariant = 'variant_a_dual',
  initialLookVersion = 'lv-2',
  initialSurface = 'lumi',
  onAction,
}: OutfitProposalABPrototypeProps) {
  const [variant, setVariant] = useState<ProposalLayoutVariant>(initialVariant);
  const [activeCandidateVersion, setActiveCandidateVersion] = useState<
    'lv-1' | 'lv-2'
  >(initialLookVersion);
  const [variantBSelectedCoat, setVariantBSelectedCoat] = useState<
    'lv-0' | 'lv-1' | 'lv-2'
  >(initialLookVersion);
  const [surface, setSurface] = useState<EntrySurface>(initialSurface);
  const [backendReordered, setBackendReordered] = useState(false);
  const [showSecondItemSize, setShowSecondItemSize] = useState(false);
  const [activeTurnIdx, setActiveTurnIdx] = useState<number | null>(null);
  const [lastAuditNote, setLastAuditNote] = useState(
    '就绪：黑宽腿西裤 (g-black r3) 已锁定，可切换 Variant A / Variant B 对比“已有 vs 待购”辨识效率。',
  );

  const backendOrder = backendReordered
    ? (['p-navy-219', 'p-oat-289'] as const)
    : FROZEN_VISUAL_CANDIDATES;

  const s05Resolution = resolveCandidateByVisualOrder(
    FROZEN_VISUAL_CANDIDATES,
    backendOrder,
    2,
  );

  const activeCandidateLook =
    activeCandidateVersion === 'lv-2' ? OUTFIT_LV2_NAVY_219 : OUTFIT_LV1_OAT_289;

  const workspaceContext: WorkspaceAnchorContext = {
    origin: surface,
    lookVersionId:
      variant === 'variant_b_slot_diff'
        ? variantBSelectedCoat
        : activeCandidateVersion,
    selectedProductId:
      activeCandidateVersion === 'lv-2' ? 'p-navy-219' : 'p-oat-289',
    scrollAnchor: `ab-${variant}`,
  };

  const handleInternalAction = (event: DispatchedCardActionEvent) => {
    if (event.actionId === 'revise_cheaper') {
      setActiveCandidateVersion('lv-2');
      setVariantBSelectedCoat('lv-2');
      setLastAuditNote(
        'S02b 执行：仅替换外套至 #2 藏蓝短夹克 (¥219，省 ¥70)；g-black / g-knit-cream / g-black-loafer ID 不变。',
      );
    } else if (event.actionId === 'revert_version') {
      setActiveCandidateVersion('lv-1');
      setVariantBSelectedCoat('lv-1');
      setLastAuditNote(
        'S03 / M06a 执行：切回历史版本 lv-1 (¥289 燕麦短外套)，零覆盖今日草稿，lv-1 与 lv-2 均保留可查。',
      );
    } else if (event.actionId === 'recommend_size') {
      setShowSecondItemSize(true);
      setLastAuditNote(
        `S05 执行：按初始展示序号 #${event.visualOrderIndex ?? 2} 解析目标商品 ${event.targetRef} 尺码表。`,
      );
    }
    onAction?.(event);
  };

  const sharedOwnedFoundation = OUTFIT_LV0_ZERO_SPEND.slots.filter(
    (s) => s.slot !== 'coat',
  );

  const variantBCoatLook =
    variantBSelectedCoat === 'lv-0'
      ? OUTFIT_LV0_ZERO_SPEND
      : variantBSelectedCoat === 'lv-1'
        ? OUTFIT_LV1_OAT_289
        : OUTFIT_LV2_NAVY_219;

  const variantBCoatSlot = variantBCoatLook.slots[0];

  return (
    <section
      className="dc-reply-stream dc-ab-shell"
      aria-label="MUSE-A 混搭提案 A/B 交互实验原型"
      data-ab-variant={variant}
      data-active-look-version={workspaceContext.lookVersionId}
    >
      <div className="dc-ab-toolbar">
        <div>
          <span className="dc-eyebrow">
            05-验证 · I 动态界面 A/B 实验原型（S01–S05 同样本对照）
          </span>
          <h2 style={{ margin: '4px 0 0', fontSize: 18 }}>
            锁定黑宽裤 · ¥0 自有方案 vs ¥300 内补购外套交互对比
          </h2>
        </div>

        <div
          className="dc-ab-segmented"
          role="group"
          aria-label="切换 A/B 视觉交互方案"
        >
          <button
            type="button"
            aria-pressed={variant === 'variant_a_dual'}
            onClick={() => setVariant('variant_a_dual')}
          >
            <Columns2
              size={13}
              aria-hidden="true"
              style={{ verticalAlign: 'middle', marginRight: 5 }}
            />
            Variant A · 双卡同屏并列
          </button>
          <button
            type="button"
            aria-pressed={variant === 'variant_b_slot_diff'}
            onClick={() => setVariant('variant_b_slot_diff')}
          >
            <Layers
              size={13}
              aria-hidden="true"
              style={{ verticalAlign: 'middle', marginRight: 5 }}
            />
            Variant B · 锚定底盘+槽位抽屉
          </button>
        </div>
      </div>

      {/* Interactive Scenario Controls (S01-S05 + Cross-Entry Surface Preservation) */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '10px 12px',
          borderRadius: 10,
          background: '#ffffff',
          border: '1px solid var(--dc-line)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button
            type="button"
            className={`dc-btn ${
              activeCandidateVersion === 'lv-1' ? 'dc-btn--primary' : ''
            }`}
            onClick={() => {
              setActiveCandidateVersion('lv-1');
              setVariantBSelectedCoat('lv-1');
              setLastAuditNote('S03：零写入回看 v1 燕麦短外套（¥289，余量 ¥11）。');
            }}
          >
            <span>查看 v1 · #1 燕麦短外套 (¥289)</span>
          </button>

          <button
            type="button"
            className={`dc-btn ${
              activeCandidateVersion === 'lv-2' ? 'dc-btn--primary' : ''
            }`}
            onClick={() => {
              setActiveCandidateVersion('lv-2');
              setVariantBSelectedCoat('lv-2');
              setLastAuditNote(
                'S02：“裤子不动，换便宜的” → v2 藏蓝短夹克（¥219，较 v1 省 ¥70）。',
              );
            }}
          >
            <ArrowLeftRight size={13} aria-hidden="true" />
            <span>换便宜款 → v2 · #2 藏蓝夹克 (¥219 · -¥70)</span>
          </button>

          <button
            type="button"
            className="dc-btn"
            onClick={() => {
              const nextReordered = !backendReordered;
              setBackendReordered(nextReordered);
              setShowSecondItemSize(true);
              setLastAuditNote(
                `S05 验证：后台当前流顺序为 [${(nextReordered
                  ? ['p-navy-219', 'p-oat-289']
                  : ['p-oat-289', 'p-navy-219']
                ).join(', ')}]，但“看第二件的尺码”仍严格命中初始展示 #2 (${s05Resolution.resolvedItemId})！`,
              );
            }}
          >
            <Shuffle size={13} aria-hidden="true" />
            <Ruler size={13} aria-hidden="true" />
            <span>
              模拟后台重排并执行“看第二件 (#2) 的尺码”
            </span>
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
          <span style={{ color: 'var(--dc-muted)' }}>跨入口上下文：</span>
          {(['today', 'discover', 'lumi', 'closet', 'mine'] as const).map(
            (entry) => (
              <button
                key={entry}
                type="button"
                onClick={() => setSurface(entry)}
                style={{
                  padding: '4px 8px',
                  borderRadius: 6,
                  border: '1px solid var(--dc-line-strong)',
                  background: surface === entry ? 'var(--dc-ink)' : '#fff',
                  color: surface === entry ? '#fff' : 'var(--dc-ink)',
                  fontSize: 11,
                  cursor: 'pointer',
                }}
              >
                {entry}
              </button>
            ),
          )}
        </div>
      </div>

      <div className="dc-banner dc-banner--owned" role="status">
        <span>
          <strong>实验状态追踪：</strong>
          {lastAuditNote}（跨页锚点：<code>origin={workspaceContext.origin}</code>,{' '}
          <code>lookVersion={workspaceContext.lookVersionId}</code>, 已排除超预算候选：
          <code>p-long-359 ¥359 &gt; ¥300</code>）
        </span>
      </div>

      {/* VARIANT A: Side-by-Side Dual Proposal */}
      {variant === 'variant_a_dual' && (
        <div className="dc-ab-dual-grid" data-testid="variant-a-dual-grid">
          <OutfitCard
            cardId="ab-a-lv0"
            rev={1}
            status="ready"
            surface={surface}
            workspaceContext={workspaceContext}
            entity={OUTFIT_LV0_ZERO_SPEND}
            actions={[
              { id: 'adopt_outfit', targetRef: 'lv-0', primary: true },
              { id: 'schedule_tomorrow_owned', targetRef: 'lv-0' },
            ]}
            onAction={handleInternalAction}
          />

          <OutfitCard
            cardId={`ab-a-${activeCandidateLook.lookVersionId}`}
            rev={activeCandidateLook.revision}
            status="ready"
            surface={surface}
            workspaceContext={workspaceContext}
            entity={activeCandidateLook}
            actions={
              activeCandidateVersion === 'lv-1'
                ? [
                    { id: 'revise_cheaper', targetRef: 'lv-1', primary: true },
                    {
                      id: 'recommend_size',
                      targetRef: 'p-oat-289',
                      visualOrderIndex: 1,
                    },
                    { id: 'request_tryon', targetRef: 'lv-1' },
                  ]
                : [
                    {
                      id: 'recommend_size',
                      targetRef: 'p-navy-219',
                      visualOrderIndex: 2,
                      primary: true,
                      label: '看第 #2 件的尺码',
                    },
                    { id: 'revert_version', targetRef: 'lv-1' },
                    { id: 'request_tryon', targetRef: 'lv-2' },
                  ]
            }
            onAction={handleInternalAction}
          />
        </div>
      )}

      {/* VARIANT B: Anchored Owned Chassis + Coat Slot Diff Tabbed Stack */}
      {variant === 'variant_b_slot_diff' && (
        <div
          className="dc-card"
          data-testid="variant-b-slot-diff"
          style={{ gap: 14 }}
        >
          <div className="dc-card-ledger">
            <div className="dc-card-ledger-left">
              <span className="dc-eyebrow">
                Variant B · 不变自有底盘 + 单一变量槽位切换
              </span>
              <span className="dc-version-pill">
                当前激活：{variantBCoatLook.lookVersionId} (v
                {variantBCoatLook.revision})
              </span>
            </div>
            <div className="dc-card-ledger-right">
              <span className="dc-badge dc-badge--locked">
                <Pin size={10} aria-hidden="true" />
                <span>黑宽裤 g-black (r3) 全程锁定</span>
              </span>
            </div>
          </div>

          <div
            style={{
              padding: '11px 12px',
              borderRadius: 10,
              background: 'var(--dc-owned-bg)',
              border: '1px solid var(--dc-owned-border)',
              display: 'grid',
              gap: 8,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--dc-owned-ink)' }}>
              1. 固定不变的自有衣橱底盘（3 件已有 · 新增支出 ¥0 · 换款时 ID 零变动）
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {sharedOwnedFoundation.map((item) => (
                <span
                  key={item.itemId}
                  className={`dc-badge ${
                    item.locked ? 'dc-badge--locked' : 'dc-badge--owned'
                  }`}
                >
                  {item.locked ? (
                    <Pin size={10} aria-hidden="true" />
                  ) : (
                    <Shirt size={10} aria-hidden="true" />
                  )}
                  <span>
                    {item.slotLabel}：{item.name} ({item.itemId}
                    {item.locked ? ' · 已锁' : ' · 已有 ¥0'})
                  </span>
                </span>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gap: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700 }}>
              2. 唯一变化槽位：外套槽（点击比较 3 种预算决策，含固定展示序号 #1 / #2）
            </div>

            <div
              role="tablist"
              aria-label="外套槽位候选切换"
              style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={variantBSelectedCoat === 'lv-0'}
                className={`dc-btn ${
                  variantBSelectedCoat === 'lv-0' ? 'dc-btn--primary' : ''
                }`}
                onClick={() => setVariantBSelectedCoat('lv-0')}
              >
                <Shirt size={13} aria-hidden="true" />
                <span>已有衣橱 · 深灰短夹克 · ¥0 (lv-0)</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={variantBSelectedCoat === 'lv-1'}
                className={`dc-btn ${
                  variantBSelectedCoat === 'lv-1' ? 'dc-btn--accent' : ''
                }`}
                onClick={() => {
                  setVariantBSelectedCoat('lv-1');
                  setActiveCandidateVersion('lv-1');
                }}
              >
                <span className="dc-visual-index">#1</span>
                <ShoppingBag size={13} aria-hidden="true" />
                <span>待购候选 · 燕麦短外套 · ¥289 (lv-1 v1)</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={variantBSelectedCoat === 'lv-2'}
                className={`dc-btn ${
                  variantBSelectedCoat === 'lv-2' ? 'dc-btn--accent' : ''
                }`}
                onClick={() => {
                  setVariantBSelectedCoat('lv-2');
                  setActiveCandidateVersion('lv-2');
                }}
              >
                <span className="dc-visual-index">#2</span>
                <ShoppingBag size={13} aria-hidden="true" />
                <span>待购候选 · 藏蓝短夹克 · ¥219 (lv-2 v2 · -¥70)</span>
              </button>

              <span
                className="dc-badge dc-badge--neutral"
                style={{ opacity: 0.75 }}
                title="超出 ¥300 预算上限，已在硬过滤阶段剔除（S01）"
              >
                已排除：加长呢大衣 ¥359（超预算 ¥59）
              </span>
            </div>

            {variantBCoatSlot && (
              <div
                className={`dc-slot-tile ${
                  variantBCoatSlot.sourceKind === 'candidate'
                    ? 'dc-slot-tile--candidate'
                    : ''
                }`}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'space-between',
                    gap: 8,
                    alignItems: 'center',
                  }}
                >
                  <div>
                    <span
                      className={`dc-badge ${
                        variantBCoatSlot.sourceKind === 'candidate'
                          ? 'dc-badge--candidate'
                          : 'dc-badge--owned'
                      }`}
                    >
                      {variantBCoatSlot.sourceKind === 'candidate'
                        ? `待购候选 · 未入库 · ${formatMinorPrice(variantBCoatSlot.priceMinor)}`
                        : '已有衣橱 · 今日可直接采纳 · ¥0'}
                    </span>
                    <h4 style={{ margin: '6px 0 2px', fontSize: 15 }}>
                      {typeof variantBCoatSlot.visualOrderIndex === 'number'
                        ? `#${variantBCoatSlot.visualOrderIndex} `
                        : ''}
                      {variantBCoatSlot.name}（ID: {variantBCoatSlot.itemId}）
                    </h4>
                  </div>

                  {variantBCoatLook.deltaFromParentMinor === -7000 && (
                    <span className="dc-badge dc-badge--delta-save">
                      较 v1 燕麦款省 ¥70 (-¥70)
                    </span>
                  )}
                </div>

                <div className="dc-editorial-notes">
                  <p>
                    <strong>比例与步行理由：</strong>
                    {variantBCoatLook.stylingTip}
                  </p>
                  <p>
                    <strong>明确取舍：</strong>
                    {variantBCoatLook.tradeoff}
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Candidate #1 and #2 Reference Strip + Comparison + S05 Size Resolution */}
      <div className="dc-ab-dual-grid">
        <ProductCard
          cardId="ab-prod-1"
          rev={1}
          status="ready"
          surface={surface}
          density="compact"
          workspaceContext={workspaceContext}
          entity={PRODUCT_OAT_289}
          actions={[
            {
              id: 'recommend_size',
              targetRef: 'p-oat-289',
              visualOrderIndex: 1,
              label: '看 #1 燕麦款尺码',
            },
            {
              id: 'open_source',
              targetRef: 'p-oat-289',
              externalUrl: PRODUCT_OAT_289.sourceRef ?? undefined,
            },
          ]}
          onAction={handleInternalAction}
        />

        <ProductCard
          cardId="ab-prod-2"
          rev={1}
          status="ready"
          surface={surface}
          density="compact"
          workspaceContext={workspaceContext}
          entity={PRODUCT_NAVY_219_SPONSORED}
          actions={[
            {
              id: 'recommend_size',
              targetRef: 'p-navy-219',
              visualOrderIndex: 2,
              primary: true,
              label: '看 #2 藏蓝款尺码 (S05)',
            },
            {
              id: 'open_source',
              targetRef: 'p-navy-219',
              externalUrl: PRODUCT_NAVY_219_SPONSORED.sourceRef ?? undefined,
            },
          ]}
          onAction={handleInternalAction}
        />
      </div>

      {activeCandidateVersion === 'lv-2' && (
        <ComparisonCard
          cardId="ab-cmp-lv1-lv2"
          rev={1}
          status="ready"
          surface={surface}
          density="compact"
          workspaceContext={workspaceContext}
          entity={COMPARISON_NORMAL_LV1_VS_LV2}
          actions={[
            { id: 'revert_version', targetRef: 'lv-1', label: '切回 v1 燕麦款' },
          ]}
          onAction={handleInternalAction}
        />
      )}

      {showSecondItemSize && (
        <SizeCard
          cardId="ab-s05-size"
          rev={1}
          status="ready"
          surface={surface}
          workspaceContext={workspaceContext}
          entity={SIZE_NORMAL_NAVY_S08}
          actions={[
            { id: 'view_size_chart', targetRef: 'chart-navy-219-v1', primary: true },
          ]}
          onAction={handleInternalAction}
        />
      )}

      {/* Optional 7-Turn Continuous Walkthrough Inspector */}
      <details className="dc-details-toggle">
        <summary>
          回放第一阶段完整 7 轮连续验收对话（S01–S05 / M03–M06 / M35）
        </summary>
        <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {PHASE1_SEVEN_TURN_DEMO.map((turn, idx) => (
              <button
                key={turn.turnNumber}
                type="button"
                className={`dc-btn ${activeTurnIdx === idx ? 'dc-btn--primary' : ''}`}
                onClick={() => setActiveTurnIdx(idx)}
              >
                <span>
                  Turn {turn.turnNumber} · {turn.caseTag}
                </span>
              </button>
            ))}
          </div>

          {activeTurnIdx !== null && PHASE1_SEVEN_TURN_DEMO[activeTurnIdx] && (
            <div
              style={{
                padding: 12,
                borderRadius: 10,
                background: '#ffffff',
                border: '1px solid var(--dc-line)',
                display: 'grid',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 13 }}>
                <strong>用户原话：</strong>「
                {PHASE1_SEVEN_TURN_DEMO[activeTurnIdx].userUtterance}」
              </div>
              <div style={{ fontSize: 11, color: 'var(--dc-muted)' }}>
                外部供应商调用次数：
                <strong>
                  {PHASE1_SEVEN_TURN_DEMO[activeTurnIdx].externalQueriesCount}
                </strong>{' '}
                · 验收断言：
                {PHASE1_SEVEN_TURN_DEMO[activeTurnIdx].stateAssertionNote}
              </div>
              <ReplyBlockRenderer
                reply={PHASE1_SEVEN_TURN_DEMO[activeTurnIdx].reply}
                surface={surface}
                density="compact"
                workspaceContext={workspaceContext}
                onAction={handleInternalAction}
              />
            </div>
          )}
        </div>
      </details>
    </section>
  );
}
