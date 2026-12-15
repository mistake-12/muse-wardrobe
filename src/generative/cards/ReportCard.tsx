import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Compass,
  Layers,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import {
  formatFenYuan,
  type GenerativeCardAction,
  type ReportCard as ReportCardType,
} from '../../types/muse2';
import { CardChrome } from '../CardChrome';
import { safeExternalUrl, sanitizePlainText } from '../utils';

export type ReportCardProps = {
  card: ReportCardType;
  onAction?: (action: GenerativeCardAction, card: ReportCardType) => void;
  onRetry?: () => void;
  compact?: boolean;
};

const REPORT_KIND_META: Record<
  ReportCardType['data']['reportKind'],
  { kicker: string }
> = {
  deep_research: { kicker: 'FASHION DEEP RESEARCH · 时尚深度研究' },
  wardrobe_diagnosis: { kicker: 'AI WARDROBE DIAGNOSIS · 衣橱诊断体检' },
  seasonal_report: { kicker: 'SEASONAL STYLE REPORT · 季节穿搭报告' },
  trend_brief: { kicker: 'SEASONAL TREND BRIEF · 当季趋势简报' },
};

export function ReportCard({
  card,
  onAction,
  onRetry,
  compact = false,
}: ReportCardProps) {
  const data = card.data;
  const emit = (action: GenerativeCardAction) => onAction?.(action, card);
  const diagnosis = data?.diagnosis || null;
  const seasonal = data?.seasonal || null;

  return (
    <CardChrome
      cardType="ReportCard"
      kicker={
        data
          ? REPORT_KIND_META[data.reportKind]?.kicker || 'STYLE REPORT'
          : 'STYLE REPORT'
      }
      title={card.title}
      subtitle={data?.timeframeLabel || card.subtitle}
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
            <span className="gen-pill gen-pill--neutral gen-tabular">
              样本量：{data.sampleCount}
            </span>
            {data.priceBandFen && (
              <span className="gen-pill gen-pill--candidate gen-tabular">
                主流价格带：{formatFenYuan(data.priceBandFen.minFen)} –{' '}
                {formatFenYuan(data.priceBandFen.maxFen)}
              </span>
            )}
          </>
        ) : undefined
      }
      footer={
        data ? (
          <>
            {diagnosis ? (
              <button
                type="button"
                className="gen-btn gen-btn--primary"
                onClick={() =>
                  emit({
                    id: 'open_diagnosis_plan',
                    label: `查看 ${formatFenYuan(diagnosis.budgetUpgradePlan.budgetCapFen)} 改造方案`,
                    variant: 'primary',
                    targetRef: card.entityRef || card.id,
                    payload: {
                      budgetCapFen: diagnosis.budgetUpgradePlan.budgetCapFen,
                    },
                  })
                }
              >
                <TrendingUp size={13} />
                展开预算改造方案
              </button>
            ) : (
              <button
                type="button"
                className="gen-btn gen-btn--primary"
                onClick={() =>
                  emit({
                    id: 'start_deep_research',
                    label: '深入研究细项',
                    variant: 'primary',
                    targetRef: card.entityRef || card.id,
                    payload: {
                      title: card.title,
                      reportKind: data.reportKind,
                    },
                  })
                }
              >
                <Compass size={13} />
                继续深度研究
              </button>
            )}

            {data.personalizedLooks && data.personalizedLooks.length > 0 && (
              <button
                type="button"
                className="gen-btn gen-btn--soft"
                onClick={() =>
                  emit({
                    id: 'try_on',
                    label: '试穿推荐搭配',
                    variant: 'secondary',
                    targetRef: data.personalizedLooks![0].id,
                    payload: {
                      outfitId: data.personalizedLooks![0].id,
                      outfitTitle: data.personalizedLooks![0].title,
                    },
                  })
                }
              >
                <Sparkles size={13} />
                试穿定制搭配
              </button>
            )}

            <button
              type="button"
              className="gen-btn"
              onClick={() =>
                emit({
                  id: 'ask_lumi',
                  label: '按报告生成方案',
                  variant: 'secondary',
                  payload: {
                    prompt: `根据这份「${card.title}」，结合我的衣橱给我生成可执行穿搭方案。`,
                  },
                })
              }
            >
              交给 Lumi
            </button>
          </>
        ) : undefined
      }
      footnote={
        data?.limitations?.length ? (
          <span>
            局限说明：
            {data.limitations
              .slice(0, 2)
              .map((l) => sanitizePlainText(l, 90))
              .join('；')}
          </span>
        ) : undefined
      }
    >
      {data && (
        <>
          <div className="gen-editorial-note">
            <strong>核心结论：</strong>
            {sanitizePlainText(data.summary, 320)}
            {data.styleDefinition && (
              <div style={{ marginTop: 6 }}>
                <strong>风格定义：</strong>
                {sanitizePlainText(data.styleDefinition, 240)}
              </div>
            )}
          </div>

          {/* Deep Research: Core Items + Community Samples + Wardrobe Match + Buys */}
          {data.coreItems && data.coreItems.length > 0 && (
            <div className="gen-report-section">
              <h4>
                <Layers size={13} /> 核心代表单品
              </h4>
              <div className="gen-badge-row">
                {data.coreItems.map((item) => (
                  <span key={item} className="gen-pill gen-pill--neutral">
                    {sanitizePlainText(item, 32)}
                  </span>
                ))}
              </div>
            </div>
          )}

          {data.wardrobeMatchSummary && (
            <div className="gen-gain-strip">
              <span>
                <strong>你的衣橱匹配：</strong>
                {sanitizePlainText(data.wardrobeMatchSummary, 180)}
              </span>
            </div>
          )}

          {data.communitySamples && data.communitySamples.length > 0 && (
            <div className="gen-report-section">
              <h4>
                <BookOpen size={13} /> 可追溯社区样本
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {data.communitySamples.slice(0, 4).map((sample, idx) => {
                  const safeUrl = safeExternalUrl(sample.noteUrl);
                  return (
                    <div
                      key={`${sample.title}-${idx}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '7px 10px',
                        borderRadius: 10,
                        background: 'var(--gen-paper)',
                        border: '1px solid var(--gen-line)',
                        fontSize: 12,
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontWeight: 550,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {sanitizePlainText(sample.title, 48)}
                        </div>
                        <small style={{ color: 'var(--gen-muted)' }}>
                          @{sanitizePlainText(sample.author, 24)}
                        </small>
                      </div>
                      {safeUrl && (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          referrerPolicy="no-referrer"
                          className="gen-btn gen-btn--ghost gen-btn--sm"
                        >
                          原文 <ArrowUpRight size={11} />
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {data.recommendedBuys && data.recommendedBuys.length > 0 && (
            <div className="gen-report-section">
              <h4>推荐补缺买品</h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {data.recommendedBuys.slice(0, 3).map((prod) => (
                  <div
                    key={prod.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 10,
                      border: '1px solid var(--gen-line)',
                      background: '#fff',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <strong style={{ display: 'block' }}>
                        {sanitizePlainText(prod.title, 44)}
                      </strong>
                      <span className="gen-tabular" style={{ color: 'var(--gen-wine)', fontSize: 11.5 }}>
                        {formatFenYuan(prod.priceFen)} · 衣橱增益 +
                        {prod.wardrobeGain.unlockedOutfitCount} 套
                      </span>
                    </div>
                    <button
                      type="button"
                      className="gen-btn gen-btn--sm gen-btn--soft"
                      onClick={() =>
                        emit({
                          id: 'open_product',
                          label: '看详情',
                          targetRef: prod.id,
                          payload: { productId: prod.id, itemName: prod.title },
                        })
                      }
                    >
                      看详情
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Wardrobe Diagnosis Section */}
          {diagnosis && (
            <>
              <div className="gen-report-metrics">
                <div className="gen-metric-box">
                  <strong>{diagnosis.activeCount}</strong>
                  <small>可穿衣物</small>
                </div>
                <div className="gen-metric-box">
                  <strong>{diagnosis.idleCount}</strong>
                  <small>闲置待激活</small>
                </div>
                <div className="gen-metric-box">
                  <strong>{diagnosis.careCount}</strong>
                  <small>洗护中</small>
                </div>
              </div>

              <div className="gen-report-section">
                <h4>
                  <BarChart3 size={13} /> 品类均衡度
                </h4>
                <div className="gen-report-bars">
                  {diagnosis.categoryBalance.map((cat) => {
                    const max = Math.max(
                      1,
                      ...diagnosis.categoryBalance.map((c) => c.count),
                    );
                    const pct = Math.round((cat.count / max) * 100);
                    return (
                      <div key={cat.category} className="gen-bar-row">
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                          }}
                        >
                          <span>{sanitizePlainText(cat.label, 16)}</span>
                          <span className="gen-tabular" style={{ color: 'var(--gen-muted)' }}>
                            {cat.count} 件 ·{' '}
                            {cat.status === 'balanced'
                              ? '均衡'
                              : cat.status === 'surplus'
                                ? '偏多'
                                : '存在缺口'}
                          </span>
                        </div>
                        <div className="gen-bar-track">
                          <div
                            className="gen-bar-fill"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {diagnosis.duplicateWarnings.length > 0 && (
                <div className="gen-status-banner gen-status-banner--warning">
                  <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>
                    <strong>重复预警：</strong>
                    {diagnosis.duplicateWarnings
                      .map((w) => `${w.label}（${w.advice}）`)
                      .join('；')}
                  </span>
                </div>
              )}

              <div className="gen-afterbuy" style={{ padding: 12 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <strong style={{ fontSize: 13, color: 'var(--gen-wine)' }}>
                    {formatFenYuan(diagnosis.budgetUpgradePlan.budgetCapFen)}{' '}
                    预算最大化改造方案
                  </strong>
                  <span className="gen-pill gen-pill--owned gen-tabular">
                    {diagnosis.budgetUpgradePlan.currentCombinations} →{' '}
                    {diagnosis.budgetUpgradePlan.projectedCombinations} 套搭配
                  </span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {diagnosis.budgetUpgradePlan.priorityBuys.map((buy, idx) => (
                    <div key={`${buy.title}-${idx}`} className="gen-afterbuy-combo">
                      <div className="gen-afterbuy-combo-head">
                        <strong>{sanitizePlainText(buy.title, 48)}</strong>
                        <span className="gen-pill gen-pill--candidate gen-tabular">
                          约 {formatFenYuan(buy.estimatedPriceFen)} · +
                          {buy.unlockedOutfits} 套
                        </span>
                      </div>
                      <p className="gen-card-subtitle" style={{ margin: 0 }}>
                        {sanitizePlainText(buy.rationale, 140)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Seasonal Report Section */}
          {seasonal && (
            <>
              <div className="gen-report-metrics">
                <div className="gen-metric-box">
                  <strong>{seasonal.outfitsWornCount}</strong>
                  <small>本季实穿套数</small>
                </div>
                <div className="gen-metric-box">
                  <strong>{Math.round(seasonal.wardrobeUtilizationRate * 100)}%</strong>
                  <small>衣橱利用率</small>
                </div>
                <div className="gen-metric-box">
                  <strong>{seasonal.unwornPurchases.length}</strong>
                  <small>已购未穿</small>
                </div>
              </div>

              {seasonal.highestValueGarment && (
                <div className="gen-gain-strip">
                  <span>
                    <strong>本季最高价值单品：</strong>
                    {sanitizePlainText(seasonal.highestValueGarment.name, 36)}（搭出{' '}
                    {seasonal.highestValueGarment.combinationsCount} 套 ·{' '}
                    {sanitizePlainText(seasonal.highestValueGarment.note, 80)}）
                  </span>
                </div>
              )}

              {seasonal.topGarments.length > 0 && (
                <div className="gen-report-section">
                  <h4>本季高频穿着 Top {seasonal.topGarments.length}</h4>
                  <div className="gen-badge-row">
                    {seasonal.topGarments.map((g) => (
                      <span
                        key={g.garmentId}
                        className="gen-pill gen-pill--owned gen-tabular"
                      >
                        {sanitizePlainText(g.name, 24)} · {g.wearCount} 次
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {data.nextSteps && data.nextSteps.length > 0 && (
            <div className="gen-report-section">
              <h4>建议下一步</h4>
              <div className="gen-badge-row">
                {data.nextSteps.slice(0, 3).map((step) => (
                  <button
                    key={step}
                    type="button"
                    className="gen-btn gen-btn--sm gen-btn--soft"
                    onClick={() =>
                      emit({
                        id: 'ask_lumi',
                        label: step,
                        payload: { prompt: step },
                      })
                    }
                  >
                    {sanitizePlainText(step, 40)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </CardChrome>
  );
}

export default ReportCard;
