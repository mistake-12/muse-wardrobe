import { useState, type ReactNode } from 'react';
import {
  Bell,
  Brain,
  CalendarClock,
  Check,
  Clock,
  Copy,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Ruler,
  Share2,
  Sparkles,
  Trash2,
  TrendingUp,
  UserRound,
} from 'lucide-react';
import {
  MEMORY_LAYER_LABELS,
  QUIZ_REACTIONS,
  QUIZ_REACTION_LABELS,
  formatFenYuan,
  type MemoryEntry,
  type MuseOutfit,
  type MuseProduct,
  type ProactiveSchedule,
  type StyleGrowthPlan,
  type StyleProfile,
  type StyleQuizReaction,
} from '../types/muse2.ts';
import {
  buildFriendShareSummary,
  createStyleQuizCards,
  type DataProvenance,
} from './muse2Fixtures.ts';
import { GarmentThumb } from './GarmentThumb.tsx';
import { MuseSheet } from './MuseSheet.tsx';

type ProfileSection = 'dna' | 'memory' | 'reports' | 'schedules';

function StyleDnaRadar({ axes }: { axes: StyleProfile['styleDna'] }) {
  const cx = 62;
  const cy = 62;
  const maxR = 46;
  const count = Math.max(3, axes.length);
  const pointAt = (index: number, ratio: number) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    return [cx + Math.cos(angle) * maxR * ratio, cy + Math.sin(angle) * maxR * ratio] as const;
  };
  const ring = (ratio: number) =>
    axes.map((_, i) => pointAt(i, ratio).join(',')).join(' ');
  const dataPoints = axes
    .map((axis, i) => pointAt(i, Math.max(0.15, axis.score / 100)).join(','))
    .join(' ');

  return (
    <svg
      width="124"
      height="124"
      viewBox="0 0 124 124"
      role="img"
      aria-label="个人风格 DNA 五维雷达图"
    >
      {[0.33, 0.66, 1].map((r) => (
        <polygon
          key={r}
          points={ring(r)}
          fill="none"
          stroke="#e2dddd"
          strokeWidth="1"
        />
      ))}
      {axes.map((axis, i) => {
        const [x, y] = pointAt(i, 1);
        return (
          <line
            key={axis.id}
            x1={cx}
            y1={cy}
            x2={x}
            y2={y}
            stroke="#eae6e6"
            strokeWidth="1"
          />
        );
      })}
      <polygon
        points={dataPoints}
        fill="rgba(123, 40, 60, 0.16)"
        stroke="#7b283c"
        strokeWidth="2"
      />
      {axes.map((axis, i) => {
        const [x, y] = pointAt(i, Math.max(0.15, axis.score / 100));
        return <circle key={axis.id} cx={x} cy={y} r="3" fill="#7b283c" />;
      })}
    </svg>
  );
}

export interface ProfileHubProps {
  displayName: string;
  provenance: DataProvenance;
  styleProfile: StyleProfile;
  schedules: ProactiveSchedule[];
  currentOutfitForShare: MuseOutfit;
  garmentCount: number;
  savedLookCount: number;
  onMemoryAction: (memoryId: string, action: 'confirm' | 'dismiss' | 'correct', statement?: string) => void;
  onTriggerDream: () => void;
  dreamBusy: boolean;
  dreamNotice?: string;
  onSubmitQuiz: (answers: Array<{ cardId: string; styleTag: string; reaction: StyleQuizReaction }>) => void;
  onToggleMilestone: (plan: StyleGrowthPlan, milestoneId: string) => void;
  onToggleSchedule: (schedule: ProactiveSchedule) => void;
  onRunScheduleNow: (schedule: ProactiveSchedule) => void;
  onCreateSchedule: (input: {
    kind: ProactiveSchedule['kind'];
    title: string;
    goal: string;
    cadenceLabel: string;
    budgetCapFen?: number | null;
    constraints?: string[];
  }) => void;
  onOpenSizeConsultant: () => void;
  onOpenFittingRoom: (product?: MuseProduct) => void;
  onOpenProductGain: (product: MuseProduct) => void;
  onAskLumi: (prompt: string) => void;
  accountSlot?: ReactNode;
}

export function ProfileHub({
  displayName,
  provenance,
  styleProfile,
  schedules,
  currentOutfitForShare,
  garmentCount,
  savedLookCount,
  onMemoryAction,
  onTriggerDream,
  dreamBusy,
  dreamNotice,
  onSubmitQuiz,
  onToggleMilestone,
  onToggleSchedule,
  onRunScheduleNow,
  onCreateSchedule,
  onOpenSizeConsultant,
  onOpenFittingRoom,
  onOpenProductGain,
  onAskLumi,
  accountSlot,
}: ProfileHubProps) {
  const [section, setSection] = useState<ProfileSection>('dna');
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizCards] = useState(() => createStyleQuizCards());
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<
    Array<{ cardId: string; styleTag: string; reaction: StyleQuizReaction }>
  >([]);
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editingMemText, setEditingMemText] = useState('');
  const [newSchedOpen, setNewSchedOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('长期委托 · ≤¥400 燕麦羊绒针织');
  const [newBudgetYuan, setNewBudgetYuan] = useState('400');
  const [newGoal, setNewGoal] = useState('持续检索 ≤¥400 燕麦色高领针织，可搭现有垂感西裤和牛仔裤时通知我');
  const [shareCopied, setShareCopied] = useState(false);
  const [friendVote, setFriendVote] = useState<'a' | 'b' | null>(null);

  const activeMemories = styleProfile.memories.filter((m) => m.status !== 'revoked');
  const explicitMemories = activeMemories.filter((m) => m.kind === 'explicit');
  const inferredMemories = activeMemories.filter((m) => m.kind === 'inferred');

  const shareCard = buildFriendShareSummary(currentOutfitForShare, styleProfile);

  const handleQuizReaction = (reaction: StyleQuizReaction) => {
    const card = quizCards[quizIndex];
    if (!card) return;
    const nextAnswers = [...quizAnswers, { cardId: card.id, styleTag: card.styleTag, reaction }];
    if (quizIndex + 1 >= quizCards.length) {
      onSubmitQuiz(nextAnswers);
      setQuizOpen(false);
      setQuizIndex(0);
      setQuizAnswers([]);
    } else {
      setQuizAnswers(nextAnswers);
      setQuizIndex(quizIndex + 1);
    }
  };

  const copyFriendShare = async () => {
    try {
      await navigator.clipboard?.writeText(shareCard.summaryText);
    } catch {
      /* Clipboard may be restricted in non-HTTPS contexts */
    }
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2400);
  };

  const renderMemoryCard = (mem: MemoryEntry) => {
    const isEditing = editingMemId === mem.id;
    return (
      <article
        className={`m2-memory-item${mem.status === 'pending_confirmation' ? ' pending' : ''}`}
        key={mem.id}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
          <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
            <span className={`m2-badge ${mem.kind === 'explicit' ? 'ink' : 'wine'}`}>
              {mem.kind === 'explicit' ? '用户明确偏好' : '近期观察推测 · 待确认'}
            </span>
            <span className="m2-badge">{MEMORY_LAYER_LABELS[mem.layer]}</span>
          </div>
          {mem.confidence !== null && mem.kind === 'inferred' && (
            <span className="m2-tabular" style={{ fontSize: 10, color: 'var(--m2-muted)' }}>
              置信度 {Math.round(mem.confidence * 100)}%
            </span>
          )}
        </div>

        {isEditing ? (
          <div style={{ marginTop: 8 }}>
            <input
              className="m2-input"
              aria-label="纠正记忆内容"
              value={editingMemText}
              onChange={(e) => setEditingMemText(e.target.value)}
            />
            <div className="m2-btn-row" style={{ marginTop: 8 }}>
              <button
                type="button"
                className="m2-btn sm primary"
                onClick={() => {
                  if (editingMemText.trim()) {
                    onMemoryAction(mem.id, 'correct', editingMemText.trim());
                  }
                  setEditingMemId(null);
                }}
              >
                保存纠正
              </button>
              <button
                type="button"
                className="m2-btn sm ghost"
                onClick={() => setEditingMemId(null)}
              >
                取消
              </button>
            </div>
          </div>
        ) : (
          <p>{mem.statement}</p>
        )}

        <small>来源：{mem.evidenceSummary || '历史交互记录'}</small>

        {!isEditing && (
          <div className="m2-btn-row" style={{ marginTop: 8 }}>
            {mem.status === 'pending_confirmation' && (
              <button
                type="button"
                className="m2-btn sm wine"
                onClick={() => onMemoryAction(mem.id, 'confirm')}
              >
                <Check size={12} />
                确认记住
              </button>
            )}
            <button
              type="button"
              className="m2-btn sm secondary"
              onClick={() => {
                setEditingMemId(mem.id);
                setEditingMemText(mem.statement);
              }}
            >
              纠正
            </button>
            <button
              type="button"
              className="m2-btn sm ghost"
              onClick={() => onMemoryAction(mem.id, 'dismiss')}
            >
              <Trash2 size={11} />
              删除
            </button>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="m2-surface">
      <header className="m2-masthead">
        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
          <span
            style={{
              width: 46,
              height: 46,
              borderRadius: '50%',
              background: 'var(--m2-wine-soft)',
              color: 'var(--m2-wine)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid #ead4da',
            }}
          >
            <UserRound size={22} />
          </span>
          <div>
            <span className="m2-eyebrow">PERSONAL ARCHIVE · 风格与记忆中心</span>
            <h1 className="m2-title" style={{ fontSize: 22, marginTop: 2 }}>{displayName}</h1>
          </div>
        </div>
        <button
          type="button"
          className="m2-btn sm secondary"
          onClick={onOpenSizeConsultant}
        >
          <Ruler size={13} />
          尺码顾问
        </button>
      </header>

      <div className="m2-provenance-strip">
        <span>
          衣橱 <strong>{garmentCount}</strong> 件 · 保存搭配 <strong>{savedLookCount}</strong> 套 · 记忆 <strong>{activeMemories.length}</strong> 条
        </span>
        <span className={`m2-badge ${provenance === 'live' ? 'sage' : ''}`}>
          {provenance === 'live' ? '云端同步' : '演示档案'}
        </span>
      </div>

      {/* Section Switcher */}
      <div className="m2-rail" role="tablist" aria-label="我的风格中心分区">
        <button
          type="button"
          role="tab"
          aria-selected={section === 'dna'}
          className={`m2-pill wine-active${section === 'dna' ? ' active' : ''}`}
          onClick={() => setSection('dna')}
        >
          Style DNA &amp; 测试
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'memory'}
          className={`m2-pill wine-active${section === 'memory' ? ' active' : ''}`}
          onClick={() => setSection('memory')}
        >
          五层记忆 &amp; Dream
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'reports'}
          className={`m2-pill wine-active${section === 'reports' ? ' active' : ''}`}
          onClick={() => setSection('reports')}
        >
          季节报告 &amp; 成长计划
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'schedules'}
          className={`m2-pill wine-active${section === 'schedules' ? ' active' : ''}`}
          onClick={() => setSection('schedules')}
        >
          主动委托 ({schedules.filter((s) => !s.paused).length})
        </button>
      </div>

      {/* SECTION 1: YOUR STYLE DNA + AI Style Quiz + Friend Collaboration Share */}
      {section === 'dna' && (
        <>
          <section className="m2-card featured" aria-label="YOUR STYLE DNA 个人风格档案">
            <div className="m2-card-head">
              <div>
                <span className="m2-eyebrow">YOUR STYLE DNA · 个人风格档案</span>
                <h2 style={{ fontFamily: 'var(--m2-serif)', fontSize: 20, marginTop: 3 }}>
                  {styleProfile.baseProfile.commuteStyle || '极简松弛通勤'}
                </h2>
              </div>
              <button
                type="button"
                className="m2-btn sm wine"
                onClick={() => {
                  setQuizIndex(0);
                  setQuizAnswers([]);
                  setQuizOpen(true);
                }}
              >
                <Sparkles size={12} />
                风格人格测试
              </button>
            </div>

            <div className="m2-dna-layout">
              <StyleDnaRadar axes={styleProfile.styleDna} />
              <div className="m2-dna-bars m2-tabular">
                {styleProfile.styleDna.map((axis, idx) => (
                  <div className="m2-dna-row" key={axis.id}>
                    <span style={{ color: 'var(--m2-ink-soft)', fontWeight: 500 }}>{axis.label}</span>
                    <div className="m2-bar-track">
                      <div
                        className={`m2-bar-fill${idx === 0 ? ' wine' : ''}`}
                        style={{ width: `${axis.score}%` }}
                      />
                    </div>
                    <strong style={{ textAlign: 'right' }}>{axis.score}</strong>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--m2-line)' }}>
              <span className="m2-eyebrow">代表 5 色色板 · SIGNATURE PALETTE</span>
              <div className="m2-swatches">
                {styleProfile.representativePalette.map((sw) => (
                  <div className="m2-swatch" key={sw.name}>
                    <i style={{ background: sw.hex }} />
                    <span>{sw.name}</span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--m2-line)' }}>
              <span className="m2-eyebrow">高频穿搭公式 &amp; 代表单品</span>
              {styleProfile.commonFormulas.map((formula) => (
                <p key={formula} style={{ fontSize: 12, fontWeight: 600, margin: '6px 0 0', color: 'var(--m2-ink)' }}>
                  · {formula}
                </p>
              ))}
              <div className="m2-briefing-meta" style={{ marginTop: 10, marginBottom: 0 }}>
                {styleProfile.signatureGarments.map((item) => (
                  <span className="m2-badge" key={item}>{item}</span>
                ))}
              </div>
            </div>
          </section>

          {/* Friend Collaboration Share Card */}
          <section className="m2-card paper" aria-label="好友协作穿搭分享卡">
            <div className="m2-card-head">
              <div>
                <span className="m2-eyebrow">FRIEND COLLAB · 好友协作穿搭分享卡</span>
                <h3>{shareCard.title}</h3>
              </div>
              <span className="m2-badge m2-tabular">{shareCard.shareCode}</span>
            </div>
            <p className="m2-subtitle" style={{ color: 'var(--m2-ink-soft)', marginTop: 0 }}>
              {shareCard.summaryText}
            </p>
            <div className="m2-btn-row stretch">
              <button
                type="button"
                className={`m2-btn sm ${friendVote === 'a' ? 'wine' : 'secondary'}`}
                onClick={() => setFriendVote('a')}
              >
                {friendVote === 'a' && <Check size={12} />}
                赞同这套 ({friendVote === 'a' ? 4 : 3})
              </button>
              <button
                type="button"
                className={`m2-btn sm ${friendVote === 'b' ? 'wine' : 'secondary'}`}
                onClick={() => setFriendVote('b')}
              >
                {friendVote === 'b' && <Check size={12} />}
                试试换亮色内搭 ({friendVote === 'b' ? 2 : 1})
              </button>
            </div>
            <div className="m2-btn-row stretch" style={{ marginTop: 8 }}>
              <button type="button" className="m2-btn primary" onClick={() => void copyFriendShare()}>
                {shareCopied ? <Check size={14} /> : <Copy size={14} />}
                {shareCopied ? '已复制分享口令' : '复制好友帮选卡'}
              </button>
              <button
                type="button"
                className="m2-btn soft"
                onClick={() => onOpenFittingRoom()}
              >
                <Share2 size={13} />
                附试穿图分享
              </button>
            </div>
          </section>
        </>
      )}

      {/* SECTION 2: 5-Layer Memory Management + Dream ("重新认识我") */}
      {section === 'memory' && (
        <div style={{ marginTop: 8 }}>
          <section className="m2-card featured">
            <div className="m2-card-head">
              <div>
                <span className="m2-eyebrow">DREAM CONSOLIDATION · 全历史记忆整理</span>
                <h3>「重新认识我」</h3>
              </div>
              <span className="m2-badge">
                <Brain size={11} />
                v{styleProfile.revision}
              </span>
            </div>
            <p className="m2-subtitle" style={{ marginTop: 0 }}>
              综合你的实穿记录、收藏与对话提炼新风格洞察。严格遵循：<strong>显式偏好优先级高于一切 AI 推测</strong>，且推测须由你确认后才生效。
            </p>
            {dreamNotice && (
              <div className="m2-alert-bar sage" role="status">
                <Sparkles size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>{dreamNotice}</span>
              </div>
            )}
            <div className="m2-btn-row">
              <button
                type="button"
                className="m2-btn full wine"
                disabled={dreamBusy}
                onClick={onTriggerDream}
              >
                <RefreshCw size={14} className={dreamBusy ? 'live-spinner' : undefined} />
                {dreamBusy ? '正在运行 Dream 全历史整理…' : '触发「重新认识我」Dream 整理'}
              </button>
            </div>
          </section>

          <div className="m2-section-bar">
            <h2>待确认观察（AI 推测 · {inferredMemories.length}）</h2>
          </div>
          {inferredMemories.length ? (
            inferredMemories.map(renderMemoryCard)
          ) : (
            <div className="m2-card paper">
              <p className="m2-subtitle" style={{ marginTop: 0 }}>暂无待确认的 AI 推测，点击上方 Dream 整理可提炼近期新趋势。</p>
            </div>
          )}

          <div className="m2-section-bar">
            <h2>用户明确偏好（不可被覆盖 · {explicitMemories.length}）</h2>
          </div>
          {explicitMemories.map(renderMemoryCard)}
        </div>
      )}

      {/* SECTION 3: Seasonal Style Report + 3-Month Growth Plan */}
      {section === 'reports' && (
        <div style={{ marginTop: 8 }}>
          {styleProfile.seasonalReport && (
            <section className="m2-card paper" aria-label="季节穿搭报告">
              <div className="m2-card-head">
                <div>
                  <span className="m2-eyebrow">SEASONAL STYLE REPORT</span>
                  <h3>{styleProfile.seasonalReport.seasonLabel}</h3>
                </div>
                <span className="m2-badge sage m2-tabular">
                  利用率 {Math.round(styleProfile.seasonalReport.wardrobeUtilizationRate * 100)}%
                </span>
              </div>
              <p className="m2-subtitle" style={{ marginTop: 0, color: 'var(--m2-ink-soft)' }}>
                {styleProfile.seasonalReport.summary}
              </p>

              <div className="m2-delta-grid m2-tabular">
                <div className="m2-delta-cell">
                  <span>本季实穿记录</span>
                  <strong>{styleProfile.seasonalReport.outfitsWornCount} 次</strong>
                  <small>覆盖 3 大高频场景</small>
                </div>
                <div className="m2-delta-cell">
                  <span>最高价值单品</span>
                  <strong style={{ fontSize: 12 }}>
                    {styleProfile.seasonalReport.highestValueGarment?.name}
                  </strong>
                  <small>
                    {styleProfile.seasonalReport.highestValueGarment?.combinationsCount} 套可行组合
                  </small>
                </div>
              </div>

              <span className="m2-eyebrow" style={{ marginTop: 12, marginBottom: 6 }}>
                实穿 TOP 5 单品
              </span>
              <div style={{ display: 'grid', gap: 7 }}>
                {styleProfile.seasonalReport.topGarments.map((g, idx) => (
                  <div
                    key={g.garmentId}
                    style={{ display: 'grid', gridTemplateColumns: '20px 1fr 48px', alignItems: 'center', gap: 8, fontSize: 12 }}
                  >
                    <span className="m2-tabular" style={{ color: 'var(--m2-wine)', fontWeight: 700 }}>
                      0{idx + 1}
                    </span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {g.name}
                    </span>
                    <strong className="m2-tabular" style={{ textAlign: 'right' }}>{g.wearCount} 次</strong>
                  </div>
                ))}
              </div>

              <div className="m2-alert-bar" style={{ marginTop: 12 }}>
                <TrendingUp size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong style={{ display: 'block' }}>买了没穿 &amp; 下季过渡补缺</strong>
                  <span>
                    未高频穿着：{styleProfile.seasonalReport.unwornPurchases.map((u) => `${u.name}(${u.daysSinceAdded}天)`).join('、')}。下季建议补足：{styleProfile.seasonalReport.nextSeasonGaps.join('、')}。
                  </span>
                </div>
              </div>
            </section>
          )}

          {styleProfile.growthPlan && (
            <section className="m2-card featured" aria-label="3个月个人风格成长计划">
              <div className="m2-card-head">
                <div>
                  <span className="m2-eyebrow">3-MONTH STYLE GROWTH PLAN</span>
                  <h3>{styleProfile.growthPlan.title}</h3>
                </div>
                <span className="m2-badge wine m2-tabular">
                  {styleProfile.growthPlan.milestones.filter((m) => m.completed).length}/
                  {styleProfile.growthPlan.milestones.length} 阶段
                </span>
              </div>
              <p className="m2-subtitle" style={{ marginTop: 0 }}>
                {styleProfile.growthPlan.fromStyle} → <strong>{styleProfile.growthPlan.targetStyle}</strong>
              </p>

              <div style={{ marginTop: 8 }}>
                {styleProfile.growthPlan.milestones.map((ms) => (
                  <button
                    key={ms.id}
                    type="button"
                    className="m2-milestone"
                    style={{ width: '100%', textAlign: 'left' }}
                    onClick={() => onToggleMilestone(styleProfile.growthPlan!, ms.id)}
                  >
                    <span className={`m2-milestone-dot${ms.completed ? ' done' : ''}`}>
                      <Check size={12} />
                    </span>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                        <strong style={{ fontSize: 12 }}>{ms.phaseLabel}</strong>
                        <span className="m2-badge">{ms.focusElement}</span>
                      </div>
                      <p className="m2-subtitle" style={{ marginTop: 3, color: 'var(--m2-ink-soft)' }}>
                        {ms.goal}
                      </p>
                      {ms.evidenceNote && (
                        <small style={{ fontSize: 10, color: 'var(--m2-sage)' }}>{ms.evidenceNote}</small>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* SECTION 4: Proactive Schedules & Long-Term Delegation Center */}
      {section === 'schedules' && (
        <div style={{ marginTop: 8 }}>
          <div className="m2-section-bar" style={{ marginTop: 6 }}>
            <h2>主动服务与长期委托中心</h2>
            <button type="button" onClick={() => setNewSchedOpen(true)}>
              <Plus size={14} />
              新建委托
            </button>
          </div>

          {schedules.map((sched) => (
            <article
              key={sched.id}
              className={`m2-schedule-card${sched.paused ? ' paused' : ''}`}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                <div>
                  <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 4 }}>
                    <span className={`m2-badge ${sched.paused ? '' : sched.kind === 'long_term_delegation' ? 'wine' : 'sage'}`}>
                      {sched.paused ? '已暂停' : sched.cadenceLabel}
                    </span>
                    {sched.budgetCapFen !== null && sched.budgetCapFen !== undefined && sched.budgetCapFen > 0 && (
                      <span className="m2-badge m2-tabular">
                        预算 ≤ {formatFenYuan(sched.budgetCapFen)}
                      </span>
                    )}
                  </div>
                  <strong style={{ fontSize: 14, display: 'block' }}>{sched.title}</strong>
                </div>
                <button
                  type="button"
                  className="m2-icon-btn"
                  aria-label={sched.paused ? `恢复 ${sched.title}` : `暂停 ${sched.title}`}
                  onClick={() => onToggleSchedule(sched)}
                >
                  {sched.paused ? <Play size={14} /> : <Pause size={14} />}
                </button>
              </div>

              <p className="m2-subtitle" style={{ marginTop: 6, color: 'var(--m2-ink-soft)' }}>
                {sched.goal}
              </p>

              <div className="m2-briefing-meta" style={{ marginTop: 8 }}>
                {sched.constraints.map((c) => (
                  <span className="m2-badge" key={c}>{c}</span>
                ))}
              </div>

              {sched.lastRunSummary && (
                <div className="m2-alert-bar sage" style={{ margin: '8px 0' }}>
                  <Bell size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>
                    {sched.lastRunAt ? `${sched.lastRunAt} · ` : ''}
                    {sched.lastRunSummary}
                  </span>
                </div>
              )}

              {sched.matchedProductPreview && (
                <div className="m2-hotspot-detail-strip" style={{ marginBottom: 8 }}>
                  <GarmentThumb
                    src={sched.matchedProductPreview.imageUrls[0]}
                    alt={sched.matchedProductPreview.title}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong style={{ display: 'block', fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {sched.matchedProductPreview.title}
                    </strong>
                    <small style={{ fontSize: 11, color: 'var(--m2-wine)', fontWeight: 600 }}>
                      {formatFenYuan(sched.matchedProductPreview.priceFen)} · 衣橱增益 +{sched.matchedProductPreview.wardrobeGain.unlockedOutfitCount} 套
                    </small>
                  </div>
                  <button
                    type="button"
                    className="m2-btn sm soft"
                    onClick={() => onOpenProductGain(sched.matchedProductPreview!)}
                  >
                    买它之后
                  </button>
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                <span style={{ fontSize: 10, color: 'var(--m2-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Clock size={11} />
                  {sched.paused ? '已暂停执行' : `下次执行：${sched.nextRunAt || '按计划'}`}
                </span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="m2-btn sm secondary"
                    onClick={() => onRunScheduleNow(sched)}
                  >
                    <CalendarClock size={12} />
                    立即试跑
                  </button>
                  <button
                    type="button"
                    className="m2-btn sm ghost"
                    onClick={() => onAskLumi(`帮我调整主动任务「${sched.title}」的筛选条件或预算上限。`)}
                  >
                    交给 Lumi
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {accountSlot && <div style={{ marginTop: 18 }}>{accountSlot}</div>}

      {/* AI Style Personality Quiz Modal */}
      <MuseSheet
        open={quizOpen}
        title="AI 风格人格测试"
        subtitle={`第 ${quizIndex + 1} / ${quizCards.length} 组 · 精准区分「好看」与「适合我」`}
        onClose={() => setQuizOpen(false)}
      >
        {quizCards[quizIndex] && (
          <div>
            <div className="m2-quiz-stage">
              <div className="m2-quiz-photo">
                <img
                  src={quizCards[quizIndex].imageUrl}
                  alt={quizCards[quizIndex].title}
                />
                <span
                  className="m2-badge ink"
                  style={{ position: 'absolute', left: 12, top: 12 }}
                >
                  {quizCards[quizIndex].styleTag}
                </span>
              </div>
              <div style={{ padding: 14 }}>
                <strong style={{ fontSize: 16, display: 'block' }}>
                  {quizCards[quizIndex].title}
                </strong>
                <p className="m2-subtitle" style={{ marginTop: 4 }}>
                  {quizCards[quizIndex].subtitle} · 廓形：{quizCards[quizIndex].silhouette}
                </p>
                <div className="m2-swatches" style={{ marginTop: 10 }}>
                  {quizCards[quizIndex].palette.map((hex) => (
                    <span className="m2-swatch" key={hex}>
                      <i style={{ background: hex, width: 20, height: 20 }} />
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="m2-quiz-actions" style={{ marginTop: 14 }}>
              {QUIZ_REACTIONS.map((reaction) => (
                <button
                  key={reaction}
                  type="button"
                  className={`m2-btn ${
                    reaction === 'like'
                      ? 'wine'
                      : reaction === 'want_to_try'
                        ? 'primary'
                        : 'secondary'
                  }`}
                  onClick={() => handleQuizReaction(reaction)}
                >
                  {QUIZ_REACTION_LABELS[reaction]}
                </button>
              ))}
            </div>
          </div>
        )}
      </MuseSheet>

      {/* New Long-Term Delegation Modal */}
      <MuseSheet
        open={newSchedOpen}
        title="新建长期委托"
        subtitle="设定品类、预算上限与衣橱匹配条件，命中才通知不打扰"
        onClose={() => setNewSchedOpen(false)}
      >
        <div style={{ display: 'grid', gap: 12 }}>
          <label className="m2-field">
            委托名称
            <input
              className="m2-input"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </label>
          <label className="m2-field">
            预算上限（元，服务端自动按整数分核算）
            <input
              className="m2-input m2-tabular"
              type="number"
              min={50}
              max={5000}
              value={newBudgetYuan}
              onChange={(e) => setNewBudgetYuan(e.target.value)}
            />
          </label>
          <label className="m2-field">
            目标与衣橱匹配约束
            <input
              className="m2-input"
              value={newGoal}
              onChange={(e) => setNewGoal(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="m2-btn full wine"
            onClick={() => {
              const yuan = Math.max(0, Math.round(Number(newBudgetYuan) || 0));
              onCreateSchedule({
                kind: 'long_term_delegation',
                title: newTitle.trim() || '长期商品委托',
                goal: newGoal.trim() || '满足预算与衣橱匹配后通知',
                cadenceLabel: '每 48 小时巡检',
                budgetCapFen: yuan * 100,
                constraints: [`预算上限 ≤ ¥${yuan}`, '匹配现有衣橱 ≥3 件', '需含成衣尺码表'],
              });
              setNewSchedOpen(false);
            }}
          >
            <Check size={15} />
            确认创建长期委托
          </button>
        </div>
      </MuseSheet>
    </div>
  );
}
