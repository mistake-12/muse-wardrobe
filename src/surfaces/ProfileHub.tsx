import { useMemo, useState, type ReactNode } from 'react';
import initialStyle from '../../packages/domain/initial-style.json' with { type: 'json' };
import {
  ArrowRight,
  Bell,
  Brain,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  Layers,
  Palette,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Ruler,
  Share2,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
  UserRound,
} from 'lucide-react';
import {
  QUIZ_REACTIONS,
  QUIZ_REACTION_LABELS,
  formatFenYuan,
  type GarmentCategory,
  type MemoryEntry,
  type MuseGarment,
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

const initialMemories = initialStyle.profile.memories.filter(m => m.status === 'active');

function initialSection(): ProfileSection {
  if (typeof window === 'undefined') return 'dna';
  const query = new URLSearchParams(window.location.search);
  if (query.get('tab') === 'body' || query.get('screen') === 'body') return 'dna';
  const section = query.get('section');
  return section === 'memory' || section === 'reports' || section === 'schedules' ? section : 'dna';
}

type MemoryClusterId = 'scene' | 'palette_material' | 'silhouette_style' | 'wear_fit';

const CATEGORY_META: Array<{ key: GarmentCategory; label: string; idealMin: number }> = [
  { key: 'coat', label: '外套', idealMin: 2 },
  { key: 'top', label: '上装', idealMin: 3 },
  { key: 'bottom', label: '下装', idealMin: 3 },
  { key: 'shoes', label: '鞋履', idealMin: 2 },
  { key: 'bag', label: '配饰', idealMin: 2 },
];

const COLOR_SWATCH_MAP: Array<[RegExp, string]> = [
  [/燕麦|米|奶油/, '#E5DCCB'],
  [/白|象牙/, '#F5F4F0'],
  [/灰褐|卡其|驼/, '#9C8B7E'],
  [/灰/, '#A8ABB2'],
  [/海军|藏蓝|深蓝/, '#1E324B'],
  [/蓝|丹宁|牛仔/, '#6089B8'],
  [/红|酒红|樱桃/, '#9E2B3B'],
  [/紫|丁香/, '#B49BCC'],
  [/绿|薄荷/, '#9BCBB8'],
  [/棕|焦糖|栗/, '#7B543E'],
  [/黑|炭/, '#232326'],
];

function inferColorHex(colorName: string | undefined): string {
  if (!colorName) return '#D4D6DC';
  for (const [re, hex] of COLOR_SWATCH_MAP) {
    if (re.test(colorName)) return hex;
  }
  return '#CBD5E1';
}

function classifyMemoryCluster(mem: MemoryEntry): MemoryClusterId {
  const text = `${mem.statement} ${mem.evidenceSummary || ''}`;
  if (mem.layer === 'wear_feedback' || /雨|麂皮|磨脚|尺码|合身|偏紧|偏松|透气|起球/.test(text)) {
    return 'wear_fit';
  }
  if (/色|羊毛|羊绒|纯棉|牛皮|材质|面料|荧光|低饱和|黑白|大地色/.test(text)) {
    return 'palette_material';
  }
  if (mem.layer === 'base_profile' || /上海|北京|通勤|写字楼|客户|汇报|预算|周末|出差/.test(text)) {
    return 'scene';
  }
  return 'silhouette_style';
}

function sourceTagLabel(mem: MemoryEntry): string {
  if (mem.evidenceRefs?.some(ref => ref.startsWith('profile:initial:'))) return '初始穿搭偏好';
  const src = `${mem.id} ${mem.evidenceSummary || ''}`;
  if (/closet|garment|衣橱/.test(src)) return '来自衣橱结构';
  if (/quiz|测试/.test(src)) return '来自风格测试';
  if (/wear|实穿/.test(src)) return '来自实穿记录';
  return '来自对话观察';
}

function StyleDnaRadar({ axes }: { axes: StyleProfile['styleDna'] }) {
  const cx = 74;
  const cy = 72;
  const maxR = 40;
  const count = Math.max(3, axes.length);
  const pointAt = (index: number, ratio: number) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    return [cx + Math.cos(angle) * maxR * ratio, cy + Math.sin(angle) * maxR * ratio] as const;
  };
  const ring = (ratio: number) =>
    axes.map((_, i) => pointAt(i, ratio).join(',')).join(' ');
  const dataPoints = axes
    .map((axis, i) => pointAt(i, Math.max(0.18, axis.score / 100)).join(','))
    .join(' ');

  return (
    <svg
      width="150"
      height="144"
      viewBox="0 0 156 144"
      role="img"
      aria-label="个人风格多维雷达图"
      style={{ flexShrink: 0 }}
    >
      {[0.33, 0.66, 1].map((r) => (
        <polygon
          key={r}
          points={ring(r)}
          fill="none"
          stroke="#e4e7ee"
          strokeWidth="1"
        />
      ))}
      {axes.map((axis, i) => {
        const [x, y] = pointAt(i, 1);
        const [lx, ly] = pointAt(i, 1.28);
        return (
          <g key={axis.id}>
            <line x1={cx} y1={cy} x2={x} y2={y} stroke="#ebeef3" strokeWidth="1" />
            <text
              x={lx}
              y={ly + 3}
              textAnchor="middle"
              fontSize="9"
              fill="#64748b"
              fontWeight="500"
            >
              {axis.label.slice(0, 4)}
            </text>
          </g>
        );
      })}
      <polygon
        points={dataPoints}
        fill="rgba(37, 99, 235, 0.16)"
        stroke="#2563eb"
        strokeWidth="2"
      />
      {axes.map((axis, i) => {
        const [x, y] = pointAt(i, Math.max(0.18, axis.score / 100));
        return <circle key={axis.id} cx={x} cy={y} r="3" fill="#2563eb" />;
      })}
    </svg>
  );
}

function DonutGauge({
  percent,
  label,
  sublabel,
  size = 92,
  color = '#2563eb',
}: {
  percent: number;
  label: string;
  sublabel?: string;
  size?: number;
  color?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const stroke = 8;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div className="m2-donut-wrap" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`${label} ${clamped}%`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="#e8edf5"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 0.5s ease' }}
        />
      </svg>
      <div className="m2-donut-center">
        <strong className="m2-tabular">{clamped}%</strong>
        <span>{sublabel || label}</span>
      </div>
    </div>
  );
}

export interface ProfileHubProps {
  displayName: string;
  provenance: DataProvenance;
  styleProfile: StyleProfile;
  schedules: ProactiveSchedule[];
  currentOutfitForShare: Parameters<typeof buildFriendShareSummary>[0] | null;
  garments?: MuseGarment[];
  garmentCount: number;
  savedLookCount: number;
  onMemoryAction: (memoryId: string, action: 'confirm' | 'dismiss' | 'correct', statement?: string) => void;
  onAddMemory?: (input: { layer: MemoryEntry['layer']; statement: string }) => void;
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
  onLeaveBody?: () => void;
  onOpenFittingRoom: (product?: MuseProduct) => void;
  onOpenProductGain: (product: MuseProduct) => void;
  onAskLumi: (prompt: string) => void;
  accountSlot?: ReactNode;
  stylingSlot?: ReactNode;
  editingBody?: boolean;
}

export function ProfileHub({
  displayName,
  provenance,
  styleProfile,
  schedules,
  currentOutfitForShare,
  garments = [],
  garmentCount,
  savedLookCount,
  onMemoryAction,
  onAddMemory,
  onTriggerDream,
  dreamBusy,
  dreamNotice,
  onSubmitQuiz,
  onToggleMilestone,
  onToggleSchedule,
  onRunScheduleNow,
  onCreateSchedule,
  onOpenSizeConsultant,
  onLeaveBody,
  onOpenFittingRoom,
  onOpenProductGain,
  onAskLumi,
  accountSlot,
  stylingSlot,
  editingBody,
}: ProfileHubProps) {
  const [section, setSection] = useState<ProfileSection>(initialSection);
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizCards] = useState(() => createStyleQuizCards());
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizAnswers, setQuizAnswers] = useState<
    Array<{ cardId: string; styleTag: string; reaction: StyleQuizReaction }>
  >([]);
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editingMemText, setEditingMemText] = useState('');
  const [dossierOpen, setDossierOpen] = useState(false);
  const [addingMemory, setAddingMemory] = useState(false);
  const [newMemText, setNewMemText] = useState('');
  const [newSchedOpen, setNewSchedOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newBudgetYuan, setNewBudgetYuan] = useState('400');
  const [newGoal, setNewGoal] = useState('持续关注适合通勤叠穿的燕麦色针织，可搭现有垂感西裤时提醒我');
  const [shareCopied, setShareCopied] = useState(false);
  const [friendVote, setFriendVote] = useState<'a' | 'b' | null>(null);

  const activeMemories = styleProfile.memories.filter((m) =>
    m.status !== 'revoked' && m.scope !== 'session_only' && (!m.expiresAt || Date.parse(m.expiresAt) > Date.now()),
  );
  const pendingMemories = activeMemories.filter(
    (m) => m.status === 'pending_confirmation' || (m.kind === 'inferred' && m.status !== 'active'),
  );
  const confirmedMemories = activeMemories.filter(
    (m) => m.status !== 'pending_confirmation' && (m.kind === 'explicit' || m.status === 'active'),
  );

  const initialPortrait = confirmedMemories.length === initialMemories.length &&
    initialMemories.every(entry => confirmedMemories.some(m => m.statement === entry.statement));
  const primaryStyle = [...styleProfile.styleDna].sort((a, b) => b.score - a.score)[0];
  const styleTitle = styleProfile.baseProfile.commuteStyle ||
    (primaryStyle?.id === 'minimal_commute' ? initialStyle.profile.baseProfile.commuteStyle : primaryStyle?.label);

  // Real wardrobe analytics derived from actual garments
  const wardrobeStats = useMemo(() => {
    const active = garments.filter((g) => g.lifecycleState !== 'archived');
    const total = active.length;
    const taggedCount = active.filter(
      (g) => Boolean(g.color || g.material || (g.tags && g.tags.length > 0)),
    ).length;

    const catCounts = CATEGORY_META.map((c) => {
      const count = active.filter((g) => g.category === c.key).length;
      return {
        ...c,
        count,
        status: count < c.idealMin ? 'thin' : count > c.idealMin + 2 ? 'rich' : 'balanced',
      };
    });

    const colorMap = new Map<string, { name: string; hex: string; count: number }>();
    const tagFreq = new Map<string, number>();
    const materialSet = new Set<string>();
    for (const g of active) {
      if (g.color) {
        const hex = inferColorHex(g.color);
        const prev = colorMap.get(g.color);
        colorMap.set(g.color, { name: g.color, hex, count: (prev?.count || 0) + 1 });
      }
      if (g.material) {
        const matShort = /羊毛|羊绒/.test(g.material)
          ? '羊毛/羊绒'
          : /牛皮|植鞣/.test(g.material)
            ? '小牛皮'
            : /棉|丹宁/.test(g.material)
              ? '纯棉/丹宁'
              : g.material.slice(0, 6);
        materialSet.add(matShort);
      }
      for (const t of g.tags || []) {
        tagFreq.set(t, (tagFreq.get(t) || 0) + 1);
      }
    }

    const palette = [...colorMap.values()].sort((a, b) => b.count - a.count).slice(0, 6);
    const topTags = [...tagFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([tag]) => tag);

    const topWorn = [...active]
      .sort((a, b) => (b.wearCount || 0) - (a.wearCount || 0))
      .slice(0, 5);

    return {
      total,
      taggedCount,
      catCounts,
      palette,
      topTags,
      materials: [...materialSet].slice(0, 4),
      topWorn,
    };
  }, [garments]);

  const reportColors = wardrobeStats.palette.length
    ? wardrobeStats.palette
    : styleProfile.representativePalette.map(sw => ({ ...sw, count: 1 }));

  const memoryClusters = useMemo(() => {
    const defs: Array<{
      id: MemoryClusterId;
      title: string;
      layer: MemoryEntry['layer'];
      icon: typeof Compass;
      fallbackPills: string[];
    }> = [
      {
        id: 'scene',
        title: '场合与生活节奏',
        layer: 'base_profile',
        icon: Compass,
        fallbackPills: ['写字楼通勤', '客户汇报', '周末松弛'],
      },
      {
        id: 'palette_material',
        title: '色彩与材质偏好',
        layer: 'explicit_preference',
        icon: Palette,
        fallbackPills:
          wardrobeStats.materials.length > 0
            ? [...wardrobeStats.materials, '低饱和中性色']
            : ['羊毛/羊绒', '纯棉透气', '低饱和中性色'],
      },
      {
        id: 'silhouette_style',
        title: '版型、风格与边界',
        layer: 'explicit_preference',
        icon: Layers,
        fallbackPills:
          wardrobeStats.topTags.length > 0
            ? wardrobeStats.topTags.slice(0, 4)
            : ['微廓形垂感', '不穿紧绷包身', '极简混搭'],
      },
      {
        id: 'wear_fit',
        title: '实穿与避坑经验',
        layer: 'wear_feedback',
        icon: ShieldCheck,
        fallbackPills: ['雨天避开麂皮', '舒适不磨脚', '高腰显比例'],
      },
    ];

    return defs.map((d) => ({
      ...d,
      items: confirmedMemories.filter((m) => classifyMemoryCluster(m) === d.id),
    }));
  }, [confirmedMemories, wardrobeStats]);

  const shareCard = currentOutfitForShare && buildFriendShareSummary(currentOutfitForShare, styleProfile);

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
    if (!shareCard) return;
    try {
      await navigator.clipboard?.writeText(shareCard.summaryText);
    } catch {
      /* ignore */
    }
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 2400);
  };

  const handleConfirmAllPending = () => {
    for (const mem of pendingMemories) {
      onMemoryAction(mem.id, 'confirm');
    }
  };

  const handleSubmitNewMemory = (layer: MemoryEntry['layer']) => {
    const clean = newMemText.trim();
    if (!clean) return;
    if (onAddMemory) {
      onAddMemory({ layer, statement: clean });
    } else {
      onAskLumi(`请记住我的这条穿搭偏好：${clean}`);
    }
    setNewMemText('');
    setAddingMemory(false);
  };

  const growthPlan = styleProfile.growthPlan;
  const completedMilestones = growthPlan
    ? growthPlan.milestones.filter((m) => m.completed).length
    : 0;
  const growthPct = growthPlan && growthPlan.milestones.length > 0
    ? Math.round((completedMilestones / growthPlan.milestones.length) * 100)
    : 0;

  return (
    <div className="m2-surface">
      <header className="m2-masthead">
        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
          <span
            style={{
              width: 44,
              height: 44,
              borderRadius: '50%',
              background: 'var(--m2-wine-soft)',
              color: 'var(--m2-wine)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid #cfe0ff',
            }}
          >
            <UserRound size={20} />
          </span>
          <div>
            <span className="m2-eyebrow">个人风格档案</span>
            <h1 className="m2-title" style={{ fontSize: 20, marginTop: 2 }}>{displayName}</h1>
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
          衣橱 <strong>{garmentCount}</strong> 件 · 收藏 <strong>{savedLookCount}</strong> 套 · 偏好 <strong>{activeMemories.length}</strong> 条
        </span>
        <span className={`m2-badge ${provenance === 'live' ? 'sage' : ''}`}>
          {provenance === 'live' ? '实时同步' : '本地档案'}
        </span>
      </div>

      {/* Crisp Segmented Section Switcher */}
      <div className="m2-fit-seg" role="tablist" aria-label="我的风格中心分区" style={{ marginBottom: 14 }}>
        {(
          [
            ['dna', '风格档案'],
            ['memory', `风格记忆${pendingMemories.length ? ` (${pendingMemories.length})` : ''}`],
            ['reports', '报告与成长'],
            ['schedules', '定时提醒'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={section === id}
            className={section === id ? 'active' : ''}
            onClick={() => {
              if (id !== 'dna') onLeaveBody?.();
              setSection(id);
              const url = new URL(window.location.href);
              url.searchParams.set('section', id);
              history.replaceState(history.state, '', url);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* SECTION 1: Style DNA + Real Wardrobe Palette + Friend Share */}
      {section === 'dna' && (
        <>
          {editingBody && stylingSlot}
          <section className="m2-card featured" aria-label="个人风格画像">
            <div className="m2-card-head">
              <div>
                <span className="m2-eyebrow">你的核心风格</span>
                <h2 style={{ fontFamily: 'var(--m2-serif)', fontSize: 19, marginTop: 3 }}>
                  {styleTitle || '探索你的风格'}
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
                风格测试
              </button>
            </div>

            {styleProfile.styleDna.length > 0 && <div className="m2-dna-layout">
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
            </div>}

            {(wardrobeStats.palette.length > 0 || styleProfile.representativePalette.length > 0) && <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--m2-line)' }}>
              <span className="m2-eyebrow">衣橱代表色盘</span>
              <div className="m2-swatches">
                {(wardrobeStats.palette.length >= 3 || !styleProfile.representativePalette.length
                  ? wardrobeStats.palette.slice(0, 5)
                  : styleProfile.representativePalette
                ).map((sw) => (
                  <div className="m2-swatch" key={sw.name}>
                    <i style={{ background: sw.hex }} />
                    <span>{sw.name}</span>
                  </div>
                ))}
              </div>
            </div>}

            {Boolean(styleProfile.commonFormulas.length || wardrobeStats.topTags.length) && <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--m2-line)' }}>
              <span className="m2-eyebrow">高频穿搭公式</span>
              {styleProfile.commonFormulas.map((formula) => (
                <p key={formula} style={{ fontSize: 12.5, fontWeight: 600, margin: '6px 0 0', color: 'var(--m2-ink)' }}>
                  · {formula}
                </p>
              ))}
              {wardrobeStats.topTags.length > 0 && (
                <div className="m2-briefing-meta" style={{ marginTop: 10, marginBottom: 0 }}>
                  {wardrobeStats.topTags.slice(0, 5).map((tag) => (
                    <span className="m2-badge" key={tag}>#{tag}</span>
                  ))}
                </div>
              )}
            </div>}
          </section>

          {!editingBody && stylingSlot}
          {shareCard && <section className="m2-card paper" aria-label="好友帮选穿搭分享卡">
            <div className="m2-card-head">
              <div>
                <span className="m2-eyebrow">好友帮选</span>
                <h3>{shareCard.title?.replace(/·\s*$/, '') || '今日穿搭分享'}</h3>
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
                赞同这套 {provenance === 'live' ? '' : (friendVote === 'a' ? '(4)' : '(3)')}
              </button>
              <button
                type="button"
                className={`m2-btn sm ${friendVote === 'b' ? 'wine' : 'secondary'}`}
                onClick={() => setFriendVote('b')}
              >
                {friendVote === 'b' && <Check size={12} />}
                换亮色内搭 {provenance === 'live' ? '' : (friendVote === 'b' ? '(2)' : '(1)')}
              </button>
            </div>
            <div className="m2-btn-row stretch" style={{ marginTop: 8 }}>
              <button type="button" className="m2-btn primary" onClick={() => void copyFriendShare()}>
                {shareCopied ? <Check size={14} /> : <Copy size={14} />}
                {shareCopied ? '已复制分享口令' : '复制分享卡'}
              </button>
              <button type="button" className="m2-btn soft" onClick={() => onOpenFittingRoom()}>
                <Share2 size={13} />
                附试穿图
              </button>
            </div>
          </section>}
        </>
      )}

      {/* SECTION 2: Clean Editorial Memory Dossier + Quiet Dream Review */}
      {section === 'memory' && (
        <div className="m2-prof-stack">
          {/* Compact 1-Row Dream Consolidation Bar */}
          <section className="m2-dream-strip" aria-label="记忆整理">
            <div className="m2-dream-strip-icon">
              <Brain size={16} />
            </div>
            <div className="m2-dream-strip-text">
              <strong>重新认识我</strong>
              <span>结合近期衣橱与对话提炼新偏好</span>
            </div>
            <button
              type="button"
              className="m2-btn sm wine"
              disabled={dreamBusy}
              onClick={onTriggerDream}
            >
              <RefreshCw size={12} className={dreamBusy ? 'live-spinner' : undefined} />
              {dreamBusy ? '整理中' : '整理记忆'}
            </button>
          </section>

          {dreamNotice && (
            <div className="m2-alert-bar sage" role="status" style={{ margin: 0 }}>
              <Sparkles size={13} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{dreamNotice}</span>
            </div>
          )}

          {/* Single Unified Editorial Memory Dossier Card (Claude / ChatGPT Memory style) */}
          <section className="m2-dossier-card" aria-label="Lumi 对我的个人穿搭记忆">
            <div className="m2-dossier-head">
              <div>
                <span className="m2-dossier-eyebrow">个人穿搭记忆档案</span>
                <h3>Lumi 眼中的你</h3>
              </div>
              <span className="m2-dossier-count">{confirmedMemories.length} 条记忆</span>
            </div>

            <p className="m2-dossier-portrait">
              {initialPortrait ? (
                <>常驻{styleProfile.baseProfile.city || initialStyle.profile.baseProfile.city}的<strong>极简松弛通勤派</strong>。日常偏爱燕麦米、暖灰褐与焦糖棕等低饱和中性色，看重羊毛、纯棉与植鞣牛皮的亲肤垂感。职场以微廓形西装配高腰长裤保持利落，周末偏爱柔和针织叠穿，避开紧绷包身与大面积荧光色。</>
              ) : confirmedMemories.slice(0, 2).map(memory => memory.statement).join(' ') ||
                '还没有确认过的穿搭偏好。告诉 Lumi 你常穿的搭配，或在下方补充一条记忆。'}
            </p>

            <div className="m2-dossier-traits">
              {initialPortrait ? ['极简松弛通勤', '低饱和大地色', '羊毛 · 纯棉 · 植鞣皮', '微廓形垂感', '雨天避麂皮']
                .map(tag => <span key={tag}>{tag}</span>) : memoryClusters.filter((cluster) => cluster.items.length > 0).map((cluster) => (
                <span key={cluster.id}>{cluster.title} · {cluster.items.length}</span>
              ))}
            </div>

            {dossierOpen && (
              <div className="m2-dossier-sheet">
                {memoryClusters
                  .filter((c) => c.items.length > 0)
                  .map((cluster) => {
                    const Icon = cluster.icon;
                    return (
                      <div className="m2-dossier-group" key={cluster.id}>
                        <div className="m2-dossier-group-title">
                          <Icon size={13} />
                          <span>{cluster.title}</span>
                          <small>{cluster.items.length}</small>
                        </div>
                        <ul className="m2-dossier-list">
                          {cluster.items.map((mem) => {
                            const isEditing = editingMemId === mem.id;
                            return (
                              <li key={mem.id}>
                                {isEditing ? (
                                  <div style={{ width: '100%' }}>
                                    <input
                                      className="m2-input"
                                      value={editingMemText}
                                      onChange={(e) => setEditingMemText(e.target.value)}
                                    />
                                    <div className="m2-btn-row" style={{ marginTop: 7 }}>
                                      <button
                                        type="button"
                                        className="m2-btn sm wine"
                                        onClick={() => {
                                          if (editingMemText.trim()) {
                                            onMemoryAction(mem.id, 'correct', editingMemText.trim());
                                          }
                                          setEditingMemId(null);
                                        }}
                                      >
                                        保存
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
                                  <>
                                    <span className="m2-dossier-bullet" aria-hidden="true" />
                                    <p>{mem.statement}</p>
                                    <div className="m2-mem-row-tools">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingMemId(mem.id);
                                          setEditingMemText(mem.statement);
                                        }}
                                      >
                                        修改
                                      </button>
                                      <button
                                        type="button"
                                        aria-label="删除记忆"
                                        onClick={() => onMemoryAction(mem.id, 'dismiss')}
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    </div>
                                  </>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    );
                  })}

                {addingMemory ? (
                  <div className="m2-mem-add-form" style={{ marginTop: 10 }}>
                    <input
                      className="m2-input"
                      placeholder="写下一条希望 Lumi 记住的穿搭偏好…"
                      value={newMemText}
                      onChange={(e) => setNewMemText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSubmitNewMemory('explicit_preference');
                      }}
                    />
                    <div className="m2-btn-row" style={{ marginTop: 7 }}>
                      <button
                        type="button"
                        className="m2-btn sm wine"
                        onClick={() => handleSubmitNewMemory('explicit_preference')}
                      >
                        记住这条偏好
                      </button>
                      <button
                        type="button"
                        className="m2-btn sm ghost"
                        onClick={() => {
                          setAddingMemory(false);
                          setNewMemText('');
                        }}
                      >
                        取消
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="m2-mem-add-trigger"
                    style={{ marginTop: 8 }}
                    onClick={() => {
                      setAddingMemory(true);
                      setNewMemText('');
                    }}
                  >
                    <Plus size={13} />
                    补充一条新记忆
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              className="m2-dossier-toggle"
              aria-expanded={dossierOpen}
              onClick={() => setDossierOpen((v) => !v)}
            >
              <span>
                {dossierOpen
                  ? '收起完整记忆档案'
                  : `查看全部 ${confirmedMemories.length} 条风格记忆`}
              </span>
              {dossierOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
          </section>

          {/* Quiet Pending Dream Insights */}
          {pendingMemories.length > 0 && (
            <section className="m2-dream-inbox" aria-label="待确认的新发现">
              <div className="m2-section-bar" style={{ marginTop: 2, marginBottom: 4 }}>
                <h2>待你确认的新发现 ({pendingMemories.length})</h2>
                {pendingMemories.length >= 2 && (
                  <button
                    type="button"
                    className="m2-inline-blue-btn"
                    onClick={handleConfirmAllPending}
                  >
                    <CheckCheck size={13} />
                    全部记住
                  </button>
                )}
              </div>

              {pendingMemories.map((mem) => {
                const isEditing = editingMemId === mem.id;
                return (
                  <article className="m2-mem-quiet-card" key={mem.id}>
                    <span className="m2-mem-quiet-src">
                      {mem.evidenceSummary || sourceTagLabel(mem)}
                    </span>

                    {isEditing ? (
                      <div style={{ marginTop: 8 }}>
                        <input
                          className="m2-input"
                          aria-label="微调记忆内容"
                          value={editingMemText}
                          onChange={(e) => setEditingMemText(e.target.value)}
                        />
                        <div className="m2-btn-row" style={{ marginTop: 8 }}>
                          <button
                            type="button"
                            className="m2-btn sm wine"
                            onClick={() => {
                              if (editingMemText.trim()) {
                                onMemoryAction(mem.id, 'correct', editingMemText.trim());
                              }
                              setEditingMemId(null);
                            }}
                          >
                            保存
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
                      <>
                        <p>{mem.statement}</p>
                        <div className="m2-mem-actions">
                          <button
                            type="button"
                            className="m2-btn sm soft"
                            onClick={() => onMemoryAction(mem.id, 'confirm')}
                          >
                            <Check size={12} />
                            记住
                          </button>
                          <button
                            type="button"
                            className="m2-btn sm ghost"
                            onClick={() => {
                              setEditingMemId(mem.id);
                              setEditingMemText(mem.statement);
                            }}
                          >
                            微调
                          </button>
                          <button
                            type="button"
                            className="m2-btn sm ghost"
                            onClick={() => onMemoryAction(mem.id, 'dismiss')}
                          >
                            忽略
                          </button>
                        </div>
                      </>
                    )}
                  </article>
                );
              })}
            </section>
          )}
        </div>
      )}

      {/* SECTION 3: Visual Seasonal Report + Visual Growth Journey */}
      {section === 'reports' && (
        <div className="m2-prof-stack">
          {styleProfile.seasonalReport && (
            <section className="m2-card paper" aria-label="季节穿搭可视化报告">
              <div className="m2-card-head">
                <div>
                  <span className="m2-eyebrow">季节穿搭洞察</span>
                  <h3>{styleProfile.seasonalReport.seasonLabel}</h3>
                </div>
                <span className="m2-badge sage">
                  {wardrobeStats.total || garmentCount ? `共 ${wardrobeStats.total || garmentCount} 件在穿` : '季节档案'}
                </span>
              </div>

              {/* Donut Gauge + KPI Highlights */}
              <div className="m2-report-hero-viz">
                <DonutGauge
                  percent={styleProfile.seasonalReport.wardrobeUtilizationRate * 100}
                  label="衣橱利用率"
                  sublabel="利用率"
                />
                <div className="m2-report-kpis">
                  <div className="m2-kpi-tile">
                    <span>本季实穿</span>
                    <strong className="m2-tabular">
                      {styleProfile.seasonalReport.outfitsWornCount} 套
                    </strong>
                  </div>
                  <div className="m2-kpi-tile">
                    <span>王牌单品</span>
                    <strong>
                      {styleProfile.seasonalReport.highestValueGarment?.name ||
                        wardrobeStats.topWorn[0]?.name ||
                        '白色针织上装'}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Real Wardrobe Proportional Color DNA Strip */}
              {reportColors.length > 0 && (
                <div className="m2-viz-block">
                  <div className="m2-viz-block-head">
                    <span>{wardrobeStats.palette.length ? '衣橱色彩比例' : '风格代表色'}</span>
                    <small>{wardrobeStats.palette.length ? '按单品颜色统计' : '来自风格档案'}</small>
                  </div>
                  <div className="m2-color-stack-bar" aria-label={wardrobeStats.palette.length ? '衣橱色彩占比分布' : '风格色盘'}>
                    {reportColors.map((c) => (
                      <div
                        key={c.name}
                        title={wardrobeStats.palette.length ? `${c.name} (${c.count}件)` : c.name}
                        style={{
                          flex: c.count,
                          background: c.hex,
                        }}
                      />
                    ))}
                  </div>
                  <div className="m2-color-legend">
                    {reportColors.slice(0, 5).map((c) => (
                      <span key={c.name}>
                        <i style={{ background: c.hex }} />
                        {c.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Category Balance Bar Chart */}
              {wardrobeStats.total > 0 && (
                <div className="m2-viz-block">
                  <div className="m2-viz-block-head">
                    <span>品类结构均衡度</span>
                    <small>按衣橱真实单品统计</small>
                  </div>
                  <div className="m2-cat-bars">
                    {wardrobeStats.catCounts.map((c) => {
                      const max = Math.max(3, ...wardrobeStats.catCounts.map((x) => x.count));
                      const widthPct = Math.round((c.count / max) * 100);
                      return (
                        <div className="m2-cat-bar-row" key={c.key}>
                          <span className="m2-cat-label">{c.label}</span>
                          <div className="m2-bar-track">
                            <div
                              className={`m2-bar-fill${c.status === 'thin' ? ' amber' : ' wine'}`}
                              style={{ width: `${Math.max(12, widthPct)}%` }}
                            />
                          </div>
                          <span className={`m2-cat-status${c.status === 'thin' ? ' thin' : ''}`}>
                            {c.count} 件{c.status === 'thin' ? ' · 偏少' : ''}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Visual Top Worn Garments Ranking with Thumbnails */}
              <div className="m2-viz-block">
                <div className="m2-viz-block-head">
                  <span>高频实穿单品排行</span>
                  <small>穿得最多的单品</small>
                </div>
                <div className="m2-top-worn-list">
                  {(!styleProfile.seasonalReport.topGarments.length
                    ? wardrobeStats.topWorn.map((g) => ({
                        id: g.id,
                        name: g.name,
                        count: g.wearCount || 0,
                        imageUrl: g.imageUrl,
                      }))
                    : styleProfile.seasonalReport.topGarments.map((g) => ({
                        id: g.garmentId,
                        name: g.name,
                        count: g.wearCount,
                        imageUrl: g.imageUrl || garments.find((x) => x.id === g.garmentId || x.name === g.name)?.imageUrl,
                      }))
                  ).map((item, idx, arr) => {
                    const maxCount = Math.max(1, ...arr.map((x) => x.count));
                    const pct = Math.round((item.count / maxCount) * 100);
                    return (
                      <div className="m2-top-worn-row" key={item.id}>
                        <span className={`m2-rank-num${idx === 0 ? ' top' : ''}`}>0{idx + 1}</span>
                        <div className="m2-top-worn-thumb">
                          <GarmentThumb src={item.imageUrl} alt={item.name} />
                        </div>
                        <div className="m2-top-worn-bar-col">
                          <div className="m2-top-worn-meta">
                            <strong>{item.name}</strong>
                            <span className="m2-tabular">{item.count} 次</span>
                          </div>
                          <div className="m2-bar-track" style={{ height: 5 }}>
                            <div className="m2-bar-fill wine" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Actionable Idle Activation & Gap Banner */}
              <div className="m2-report-action-box">
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <TrendingUp size={15} style={{ color: 'var(--m2-wine)', flexShrink: 0, marginTop: 2 }} />
                  <div style={{ fontSize: 12, lineHeight: 1.55, color: 'var(--m2-ink-soft)' }}>
                    <strong style={{ color: 'var(--m2-ink)', display: 'block' }}>
                      闲置激活 &amp; 下季补缺建议
                    </strong>
                    待激活：{styleProfile.seasonalReport.unwornPurchases.map((u) => u.name).join('、') || '薄荷绿长裤'}；
                    建议补足：{styleProfile.seasonalReport.nextSeasonGaps.join('、')}。
                  </div>
                </div>
                <button
                  type="button"
                  className="m2-btn sm soft full"
                  style={{ marginTop: 9 }}
                  onClick={() =>
                    onAskLumi(
                      `结合我衣橱里的低频单品（${styleProfile.seasonalReport?.unwornPurchases.map((u) => u.name).join('、') || '薄荷绿长裤'}），帮我出两套日常好穿的激活搭配方案。`,
                    )
                  }
                >
                  <Sparkles size={13} />
                  让 Lumi 帮我激活低频单品
                </button>
              </div>
            </section>
          )}

          {/* Visual 3-Month Growth Journey */}
          {growthPlan && (
            <section className="m2-card featured" aria-label="个人风格成长路线图">
              <div className="m2-growth-header">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <span className="m2-eyebrow">3 个月风格成长计划</span>
                  <h3 style={{ fontSize: 16, marginTop: 3 }}>{growthPlan.title}</h3>
                  <div className="m2-style-shift-pill">
                    <span>{growthPlan.fromStyle}</span>
                    <ArrowRight size={12} />
                    <strong>{growthPlan.targetStyle}</strong>
                  </div>
                </div>
                <DonutGauge
                  percent={growthPct}
                  label="成长进度"
                  sublabel={`${completedMilestones}/${growthPlan.milestones.length} 阶段`}
                  size={74}
                />
              </div>

              {/* Connected Visual Milestone Stepper */}
              <div className="m2-growth-timeline">
                {growthPlan.milestones.map((ms, idx) => {
                  const isNext =
                    !ms.completed &&
                    growthPlan.milestones.findIndex((m) => !m.completed) === idx;
                  return (
                    <button
                      key={ms.id}
                      type="button"
                      className={`m2-tl-node${ms.completed ? ' done' : ''}${isNext ? ' current' : ''}`}
                      onClick={() => onToggleMilestone(growthPlan, ms.id)}
                    >
                      <div className="m2-tl-rail">
                        <span className="m2-tl-dot">
                          {ms.completed ? <Check size={11} /> : idx + 1}
                        </span>
                        {idx < growthPlan.milestones.length - 1 && <i className="m2-tl-line" />}
                      </div>
                      <div className="m2-tl-content">
                        <div className="m2-tl-head">
                          <strong>{ms.phaseLabel}</strong>
                          <span className="m2-badge">{ms.focusElement}</span>
                        </div>
                        <p>{ms.goal}</p>
                        {ms.evidenceNote && <small>{ms.evidenceNote}</small>}
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className="m2-btn full wine"
                style={{ marginTop: 12 }}
                onClick={() => {
                  const nextStep =
                    growthPlan.milestones.find((m) => !m.completed) || growthPlan.milestones[0];
                  onAskLumi(
                    `我正在推进风格成长计划的「${nextStep.phaseLabel}」（目标：${nextStep.goal}），请结合我的衣橱给我推荐本周可执行的一套搭配。`,
                  );
                }}
              >
                <Sparkles size={14} />
                让 Lumi 推进当前成长阶段
              </button>
            </section>
          )}
        </div>
      )}

      {/* SECTION 4: Proactive Schedules */}
      {section === 'schedules' && (
        <div className="m2-prof-stack">
          <div className="m2-section-bar" style={{ marginTop: 2 }}>
            <h2>穿搭定时提醒与找衣委托</h2>
            <button type="button" onClick={() => setNewSchedOpen(true)}>
              <Plus size={14} />
              新建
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
                      {sched.cadenceLabel?.startsWith('daily')
                        ? '每天 ' + sched.cronOrRule : sched.cadenceLabel || sched.cronOrRule}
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

              {sched.goal !== sched.title && (
                <p className="m2-subtitle" style={{ marginTop: 6, color: 'var(--m2-ink-soft)' }}>
                  {sched.goal}
                </p>
              )}

              {sched.lastRunSummary && (
                <div className="m2-alert-bar sage" style={{ margin: '8px 0' }}>
                  <Bell size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{sched.lastRunSummary}</span>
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
                      可解锁 +{sched.matchedProductPreview.wardrobeGain.unlockedOutfitCount} 套搭配
                    </small>
                  </div>
                  <button
                    type="button"
                    className="m2-btn sm soft"
                    onClick={() => onOpenProductGain(sched.matchedProductPreview!)}
                  >
                    看搭配
                  </button>
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 }}>
                <span style={{ fontSize: 10.5, color: 'var(--m2-muted)', display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Clock size={11} />
                  {sched.paused ? '已暂停' : `下次：${sched.nextRunAt && Number.isFinite(Date.parse(sched.nextRunAt))
                    ? new Date(sched.nextRunAt).toLocaleString('zh-CN', { timeZone: sched.timezone, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
                    : sched.nextRunAt || '按计划'}`}
                </span>
                <button
                  type="button"
                  className="m2-btn sm secondary"
                  disabled={sched.paused}
                  onClick={() => onRunScheduleNow(sched)}
                >
                  <CalendarClock size={12} />
                  立即运行
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {accountSlot && <div className="m2-account-quiet">{accountSlot}</div>}

      {/* AI Style Personality Quiz Modal */}
      <MuseSheet
        open={quizOpen}
        title="风格倾向测试"
        subtitle={`第 ${quizIndex + 1} / ${quizCards.length} 组 · 区分「好看」与「适合我」`}
        onClose={() => setQuizOpen(false)}
      >
        {quizCards[quizIndex] && (
          <div>
            <div className="m2-quiz-stage">
              <div className="m2-quiz-photo" style={{ maxHeight: 240, overflow: 'hidden' }}>
                <img
                  src={quizCards[quizIndex].imageUrl}
                  alt={quizCards[quizIndex].title}
                  style={{ width: '100%', height: 240, objectFit: 'cover', display: 'block' }}
                />
                <span className="m2-badge ink" style={{ position: 'absolute', left: 12, top: 12 }}>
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
        title="新建穿搭关注"
        subtitle="设定单品偏好与搭配条件，匹配后自动提醒"
        onClose={() => setNewSchedOpen(false)}
      >
        <div style={{ display: 'grid', gap: 12 }}>
          <label className="m2-field">
            淘宝搜索关键词（每 48 小时查询，空格分隔，请勿填个人信息）
            <input
              className="m2-input"
              value={newTitle}
              placeholder="如：燕麦色 针织"
              maxLength={60}
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </label>
          <label className="m2-field">
            参考预算上限（元）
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
            搭配目标与要求
            <input
              className="m2-input"
              value={newGoal}
              onChange={(e) => setNewGoal(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="m2-btn full wine"
            disabled={!newTitle.trim()}
            onClick={() => {
              const yuan = Math.max(0, Math.round(Number(newBudgetYuan) || 0));
              onCreateSchedule({
                kind: 'long_term_delegation',
                title: newTitle.trim() || '长期关注',
                goal: newGoal.trim() || '满足衣橱搭配条件后通知',
                cadenceLabel: '每 48 小时检查',
                budgetCapFen: yuan * 100,
                constraints: newTitle.trim().split(/\s+/),
              });
              setNewSchedOpen(false);
            }}
          >
            <Check size={15} />
            确认创建
          </button>
        </div>
      </MuseSheet>
    </div>
  );
}
