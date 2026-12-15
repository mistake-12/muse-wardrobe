import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Compass,
  LoaderCircle,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import type { ReasoningStage } from '../types/muse2';
import './generative.css';

export const DEFAULT_STYLIST_9_STAGES: ReasoningStage[] = [
  { id: 'scene', label: '理解场景', detail: '拆解场合、着装边界与预算上限', status: 'done' },
  { id: 'style_profile', label: '读取风格档案', detail: '加载显式偏好与近期风格基因', status: 'done' },
  { id: 'weather', label: '获取明日天气', detail: '检查温差、降水与材质忌宜', status: 'done' },
  { id: 'wardrobe', label: '读取衣橱', detail: '筛选当前可用单品与锁定槽位', status: 'done' },
  { id: 'fit_rules', label: '核查合身禁忌', detail: '避开不合适版型与穿后负面反馈', status: 'done' },
  { id: 'sources', label: '检索灵感与商品', detail: '对齐当季参考与预算内候补单品', status: 'running' },
  { id: 'color_ratio', label: '场合与色彩推理', detail: '平衡比例、配色和谐与步行舒适度', status: 'pending' },
  { id: 'after_buy', label: '测算衣橱增益', detail: '核验补购单品解锁的新穿搭组合', status: 'pending' },
  { id: 'three_tiers', label: '生成三套差异化方案', detail: '稳妥纯衣橱 / 风格突破 / 进阶混搭', status: 'pending' },
];

export const DEFAULT_DEEP_RESEARCH_STAGES: ReasoningStage[] = [
  { id: 'scope', label: '界定研究问题', detail: '确认风格主题、季节窗口与费用范围', status: 'done' },
  { id: 'xhs_sample', label: '采样小红书社区', detail: '抓取近 14 天高互动笔记并去重作者', status: 'done' },
  { id: 'extract_dna', label: '提炼核心单品与配色', detail: '归纳廓形比例、材质与代表色板', status: 'running' },
  { id: 'price_band', label: '核算淘宝价格带', detail: '按同口径计算可比价格区间', status: 'pending' },
  { id: 'wardrobe_match', label: '比对我的衣橱', detail: '找出已拥有单品与最值得补齐的缺口', status: 'pending' },
  { id: 'synthesize', label: '生成深度研究报告', detail: '输出趋势结论、个人搭配与局限说明', status: 'pending' },
];

export type DeepResearchBannerProps = {
  mode?: 'deep_research' | 'stylist_trace';
  title?: string;
  subtitle?: string;
  status?: 'running' | 'completed' | 'cancelled' | 'failed';
  stages?: ReasoningStage[];
  progressPercent?: number;
  sourcesLabel?: string;
  costEstimateLabel?: string;
  defaultExpanded?: boolean;
  onCancel?: () => void;
  onOpenReport?: () => void;
};

export function DeepResearchBanner({
  mode = 'deep_research',
  title,
  subtitle,
  status = 'running',
  stages,
  progressPercent,
  sourcesLabel,
  costEstimateLabel,
  defaultExpanded = true,
  onCancel,
  onOpenReport,
}: DeepResearchBannerProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  const resolvedStages =
    stages && stages.length > 0
      ? stages
      : mode === 'stylist_trace'
        ? DEFAULT_STYLIST_9_STAGES
        : DEFAULT_DEEP_RESEARCH_STAGES;

  const doneCount = resolvedStages.filter((s) => s.status === 'done').length;
  const computedPercent =
    typeof progressPercent === 'number' && Number.isFinite(progressPercent)
      ? Math.max(0, Math.min(100, Math.round(progressPercent)))
      : status === 'completed'
        ? 100
        : Math.round(
            ((doneCount +
              resolvedStages.filter((s) => s.status === 'running').length * 0.45) /
              Math.max(1, resolvedStages.length)) *
              100,
          );

  const activeStage = resolvedStages.find((s) => s.status === 'running');

  const resolvedTitle =
    title ||
    (mode === 'stylist_trace'
      ? 'Lumi 造型推理链路'
      : 'Fashion Deep Research · 时尚深度研究');

  const resolvedSubtitle =
    subtitle ||
    (status === 'completed'
      ? `已完成全部 ${resolvedStages.length} 个步骤`
      : status === 'cancelled'
        ? '已停止当前研究，已获取的阶段结果仍可查看'
        : status === 'failed'
          ? '部分步骤未能完成，可稍后重试'
          : activeStage
            ? `正在进行：${activeStage.label}${activeStage.detail ? ` · ${activeStage.detail}` : ''}`
            : '正在整理多源信息…');

  return (
    <section
      className="gen-research"
      aria-label={resolvedTitle}
      data-research-mode={mode}
      data-research-status={status}
    >
      <div className="gen-research-head">
        <div style={{ minWidth: 0, flex: 1 }}>
          <span className="gen-card-kicker">
            {mode === 'stylist_trace' ? (
              <Sparkles size={11} />
            ) : (
              <Compass size={11} />
            )}
            {mode === 'stylist_trace'
              ? 'STYLIST REASONING · 9 STAGES'
              : 'ASYNC DEEP RESEARCH'}
          </span>
          <h3 className="gen-card-title" style={{ marginTop: 3 }}>
            {resolvedTitle}
          </h3>
          <p className="gen-card-subtitle">{resolvedSubtitle}</p>
        </div>

        <div className="gen-badge-row" style={{ flexShrink: 0 }}>
          <span
            className={`gen-pill gen-tabular ${
              status === 'completed'
                ? 'gen-pill--owned'
                : status === 'failed'
                  ? 'gen-pill--candidate'
                  : 'gen-pill--neutral'
            }`}
          >
            {status === 'running' && (
              <LoaderCircle size={11} className="gen-spin" />
            )}
            {status === 'completed'
              ? '已完成'
              : status === 'cancelled'
                ? '已停止'
                : status === 'failed'
                  ? '未完成'
                  : `${computedPercent}%`}
          </span>
          <button
            type="button"
            className="gen-btn gen-btn--ghost gen-btn--sm"
            aria-expanded={expanded}
            aria-label={expanded ? '收起进度详情' : '展开进度详情'}
            onClick={() => setExpanded((prev) => !prev)}
          >
            {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
        </div>
      </div>

      <div
        className="gen-research-bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={computedPercent}
      >
        <div
          className="gen-research-bar-fill"
          style={{ width: `${computedPercent}%` }}
        />
      </div>

      {expanded && (
        <>
          <div className="gen-stage-list">
            {resolvedStages.map((stage, index) => (
              <span
                key={stage.id}
                className={`gen-stage-chip ${
                  stage.status === 'done'
                    ? 'is-done'
                    : stage.status === 'running'
                      ? 'is-running'
                      : ''
                }`}
                title={stage.detail || stage.label}
              >
                {stage.status === 'done' ? (
                  <Check size={11} />
                ) : stage.status === 'running' ? (
                  <LoaderCircle size={11} className="gen-spin" />
                ) : stage.status === 'failed' ? (
                  <X size={11} />
                ) : (
                  <CircleDot size={10} />
                )}
                <span>
                  {index + 1}. {stage.label}
                </span>
              </span>
            ))}
          </div>

          {(sourcesLabel || costEstimateLabel || onCancel || onOpenReport) && (
            <div className="gen-meta-footnote">
              <span>
                {[sourcesLabel, costEstimateLabel].filter(Boolean).join(' · ') ||
                  '多源检索结果仅基于结构化数据计算'}
              </span>
              <div className="gen-badge-row">
                {status === 'running' && onCancel && (
                  <button
                    type="button"
                    className="gen-btn gen-btn--soft gen-btn--sm"
                    onClick={onCancel}
                  >
                    <Square size={10} />
                    停止研究
                  </button>
                )}
                {status === 'completed' && onOpenReport && (
                  <button
                    type="button"
                    className="gen-btn gen-btn--primary gen-btn--sm"
                    onClick={onOpenReport}
                  >
                    查看完整报告
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}

export default DeepResearchBanner;
