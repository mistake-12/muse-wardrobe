import { randomUUID } from 'node:crypto';
import {
  formatFenYuan,
  validateGenerativeBlock,
  validateLumiReplyEnvelope,
} from '../domain/muse2.mjs';

export const FIT_NOTICE = '视觉生成仅供审美参考，松紧合身度请结合尺码卡片判断';
const labels = {
  try_on: '试穿',
  after_buying: '买它之后',
  swap_item: '换一件',
  toggle_lock_slot: '锁定或解锁',
  adopt_draft: '采纳搭配',
  save_look: '收藏造型',
  check_size: '查看尺码',
  add_to_fitting_room: '加入试衣间',
  open_source: '查看来源',
  open_product: '查看商品',
  replicate_wardrobe: '衣橱复刻',
  ask_lumi: '问 Lumi',
  compare_items: '并排对比',
  submit_fit_feedback: '反馈合身度',
  wear_outfit: '记录穿着',
  select_calendar_day: '选择日期',
  start_deep_research: '深入研究',
  open_diagnosis_plan: '查看改造计划',
  confirm_memory: '确认',
  dismiss_memory: '不符合',
  correct_memory: '纠正',
  start_dream: '重新认识我',
  toggle_schedule: '切换任务',
  run_schedule_now: '立即运行',
  edit_schedule: '编辑任务',
};
const cleanRef = (value) =>
  typeof value === 'string' &&
  /^[\w.:/-]{1,256}$/u.test(value) &&
  !value.includes('://')
    ? value
    : null;
function display(value) {
  if (value instanceof Date) return value.toJSON();
  if (Array.isArray(value)) return value.map(display);
  if (!value || typeof value !== 'object') return value;
  const data = {};
  for (const [key, v] of Object.entries(value)) {
    if (
      /authorization|token|password|credential|secret|api[_-]?key|cookie|bytes|^(__proto__|constructor|prototype)$/i.test(
        key,
      )
    )
      continue;
    if (key.endsWith('_fen') && (v === null || typeof v !== 'object')) {
      if (v !== null && !Number.isSafeInteger(v))
        throw new TypeError('Expected integer fen');
      data[key.slice(0, -4) + '_display'] = formatFenYuan(v);
    }
    data[key] = display(v);
  }
  return data;
}

function card(type, title, actions, entity, data, options = {}) {
  const ref = cleanRef(
    options.entity_ref ??
      entity.id ??
      entity.external_id ??
      entity.note_id ??
      entity.session_id ??
      entity.task_id,
  );
  const evidence = options.evidence_refs ?? entity.evidence_refs ?? [];
  return validateGenerativeBlock({
    kind: 'card',
    type,
    id: options.id ?? randomUUID(),
    title: options.title || entity.title || title,
    rev: entity.revision ?? 1,
    status: options.status ?? 'ready',
    entity_ref: ref,
    evidence_refs: [...new Set(evidence.map(cleanRef).filter(Boolean))],
    actions: actions.map((id) => ({ id, label: labels[id] })),
    data: display(data),
  });
}
export function buildOutfitCard(outfit, options = {}) {
  const outfits = outfit.outfits ?? [outfit];
  const first = outfits[0] ?? outfit;
  const mixed = outfits.some((o) => o.items?.some((i) => i.source !== 'owned'));
  return card(
    'OutfitCard',
    '搭配方案',
    [
      'try_on',
      ...(mixed ? ['after_buying', 'open_product'] : []),
      'swap_item',
      'toggle_lock_slot',
      'adopt_draft',
      'save_look',
    ],
    first,
    {
      outfits,
      active_tier: first.tier,
      budget_cap_fen: options.budgetCapFen ?? null,
    },
    {
      evidence_refs: outfits.flatMap((o) => [
        ...(o.evidence_refs ?? []),
        ...(o.items?.map((i) => i.ref_id) ?? []),
      ]),
      ...options,
    },
  );
}
export function buildProductCard(product, options) {
  return card(
    'ProductCard',
    '淘宝候选',
    [
      'after_buying',
      'check_size',
      'try_on',
      'add_to_fitting_room',
      'open_source',
    ],
    product,
    {
      product: {
        ...product,
        owned: false,
        source: 'candidate_product',
        price_fen: product.price_fen ?? null,
      },
    },
    options,
  );
}
export const buildInspirationCard = (note, options) =>
  card(
    'InspirationCard',
    '灵感来源',
    ['replicate_wardrobe', 'try_on', 'ask_lumi', 'open_source', 'open_product'],
    note,
    { analysis_basis: 'text_summary', hotspots: [], ...note },
    options,
  );
export const buildComparisonCard = (comparison, options) =>
  card(
    'ComparisonCard',
    '并排比较',
    ['adopt_draft', 'try_on', 'check_size', 'open_product', 'ask_lumi'],
    comparison,
    comparison,
    options,
  );
export const buildTryOnCard = (look, options) =>
  card(
    'TryOnCard',
    '虚拟试衣间',
    ['ask_lumi', 'compare_items', 'check_size', 'save_look', 'try_on'],
    look,
    {
      ...look,
      ...(look.mode === 'realtime' ||
      look.mode === 'safe_preview' ||
      look.mode === 'live_ikawn'
        ? {
            provider: 'ikawn',
            provider_label: 'iKawn Mirror',
            live: look.mode === 'live_ikawn' && look.status === 'active',
          }
        : {}),
      truthful_fit_notice: FIT_NOTICE,
    },
    options,
  );
export const buildSizeCard = (recommendation, options) =>
  card(
    'SizeCard',
    '尺码建议',
    ['submit_fit_feedback', 'add_to_fitting_room', 'open_source', 'ask_lumi'],
    recommendation,
    { recommendation },
    options,
  );
export const buildWeatherCard = (forecast, options) =>
  card(
    'WeatherCard',
    '天气与穿搭',
    ['wear_outfit', 'swap_item', 'try_on', 'ask_lumi'],
    forecast,
    forecast,
    options,
  );
export const buildCalendarCard = (calendar, options) =>
  card(
    'CalendarCard',
    '穿搭日历',
    ['select_calendar_day', 'adopt_draft', 'swap_item', 'ask_lumi'],
    calendar,
    calendar,
    options,
  );
export const buildReportCard = (report, options) =>
  card(
    'ReportCard',
    '风格报告',
    [
      'start_deep_research',
      'open_diagnosis_plan',
      'try_on',
      'open_product',
      'ask_lumi',
    ],
    report,
    report,
    options,
  );
export const buildMemoryCard = (memory, options) =>
  card(
    'MemoryCard',
    '风格记忆',
    ['confirm_memory', 'dismiss_memory', 'correct_memory', 'start_dream'],
    memory,
    {
      headline: '风格记忆',
      entries: memory.entries ?? memory.memories ?? [memory],
    },
    options,
  );
export const buildTaskCard = (task, options) =>
  card(
    'TaskCard',
    '任务进度',
    task.schedule_id || task.frequency || task.cron_or_rule
      ? ['toggle_schedule', 'run_schedule_now', 'edit_schedule', 'ask_lumi']
      : ['ask_lumi'],
    task,
    task,
    options,
  );

export function buildLumiReplyEnvelope({
  replyId = randomUUID(),
  turnId = randomUUID(),
  state = 'complete',
  blocks,
}) {
  return validateLumiReplyEnvelope({
    reply_id: replyId,
    turn_id: turnId,
    state,
    blocks,
  });
}
