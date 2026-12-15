import {
  EXTENDED_SCENES,
  GARMENT_CATEGORIES,
  FIT_PREFERENCES,
  OUTFIT_ITEM_SOURCES,
  MEMORY_LAYERS,
  MEMORY_SCOPES,
  MEMORY_ASSERTION_KINDS,
  SCHEDULE_KINDS,
} from '../domain/muse2.mjs';

const str = (maxLength = 128) => ({ type: 'string', minLength: 1, maxLength });
const choice = (values) => ({ type: 'string', enum: values });
const obj = (properties, required = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const list = (items, minItems = 1, maxItems = 10) => ({
  type: 'array',
  items,
  minItems,
  maxItems,
  uniqueItems: true,
});
const tool = (name, description, props, required) => ({
  type: 'custom',
  name,
  description,
  input_schema: obj(props, required),
});
const id = str(),
  text = str(500),
  category = choice(GARMENT_CATEGORIES),
  scene = choice(EXTENDED_SCENES);
const fen = {
  type: 'integer',
  minimum: 0,
  maximum: Number.MAX_SAFE_INTEGER,
  description: '人民币整数分',
};
const locks = obj(
  Object.fromEntries(GARMENT_CATEGORIES.map((slot) => [slot, id])),
);
const item = obj(
  { slot: category, source: choice(OUTFIT_ITEM_SOURCES), ref_id: id },
  ['slot', 'source', 'ref_id'],
);
const product = { product_id: id };
const schedule = {
  timezone: id,
  frequency: id,
  local_time: { type: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
  instructions: text,
  max_added_budget_fen: fen,
  ends_at: id,
};

export const muse2Tools = [
  tool('get_wardrobe', '读取当前用户衣橱，核对可穿状态和真实衣物引用。', {
    category,
    garment_ids: list(id, 1, 100),
    wearable_only: { type: 'boolean' },
  }),
  tool(
    'create_outfit',
    '生成三档搭配，保留锁定槽位并计算买入后的新组合与预算。',
    {
      scene,
      occasion: text,
      locked_slots: locks,
      candidate_product_ids: list(id),
      max_added_budget_fen: fen,
    },
    ['scene'],
  ),
  tool(
    'revise_outfit',
    '按版本替换未锁定槽位，其余衣物保持不变。',
    {
      outfit_id: id,
      revision: { type: 'integer', minimum: 0 },
      replacement: item,
      locked_slots: locks,
      max_added_budget_fen: fen,
    },
    ['outfit_id', 'revision', 'replacement'],
  ),
  tool('analyze_wardrobe', '统计品类、闲置、重复款与预算内可补缺口。', {
    scene,
    season: id,
    max_added_budget_fen: fen,
  }),
  tool(
    'compare_outfits',
    '比较多套搭配的来源、场合、衣橱增益和新增金额。',
    { outfit_ids: list(id, 2, 6), occasion: text },
    ['outfit_ids'],
  ),
  tool(
    'create_tryon',
    '仅在用户确认后，使用人物原图和所选单品创建照片试穿。',
    {
      person_asset_id: id,
      items: list(item, 1, 5),
      confirmed: { type: 'boolean', const: true },
    },
    ['person_asset_id', 'items', 'confirmed'],
  ),
  tool(
    'get_tryon_result',
    '按原任务查询试穿状态和已保存结果，不重复生成。',
    { task_id: id },
    ['task_id'],
  ),
  tool(
    'open_realtime_tryon',
    '打开 iKawn Mirror，默认 Safe Preview。授权消耗额度后才可实时换装 live.set({ referenceImage })，退出结束会话。视觉效果不代表合身。',
    {
      items: list(item, 1, 5),
      live_inference_confirmed: { type: 'boolean', default: false },
    },
  ),
  tool(
    'search_inspirations',
    '用公开关键词搜索社区灵感，保留作者和原文。',
    { keyword: str(100), style_id: id },
    ['keyword'],
  ),
  tool(
    'read_inspiration',
    '按来源链接读取选定的一篇社区笔记。',
    { url: str(2048) },
    ['url'],
  ),
  tool(
    'search_products',
    '按关键词和整数分价格区间检索淘宝候选，商品未拥有。',
    {
      keyword: str(100),
      category,
      min_price_fen: fen,
      max_price_fen: fen,
      tmall_only: { type: 'boolean' },
    },
    ['keyword'],
  ),
  tool(
    'get_product_detail',
    '核验候选商品详情、店铺、价格口径和查询时间。',
    product,
    ['product_id'],
  ),
  tool(
    'get_trends',
    '按主题、时间窗和地区查询带来源的趋势线索。',
    { topic: id, timeframe: id, region: id },
    ['topic'],
  ),
  tool('get_size_chart', '获取指定商品尺码表、量法和单位。', product, [
    'product_id',
  ]),
  tool(
    'recommend_size',
    '结合参照衣物、松紧偏好及反馈返回尺码和置信度。',
    {
      ...product,
      reference_garment_id: id,
      fit_preference: choice(FIT_PREFERENCES),
    },
    ['product_id'],
  ),
  tool(
    'compare_fit',
    '按相容量法比较参照衣物与候选尺码的厘米差。',
    { ...product, reference_garment_id: id, size_labels: list(id) },
    ['product_id', 'reference_garment_id', 'size_labels'],
  ),
  tool('get_style_profile', '读取授权的风格档案，分开明确偏好和待确认推断。', {
    layers: list(choice(MEMORY_LAYERS), 1, 5),
  }),
  tool(
    'save_preference',
    '按授权提交记忆，推断须附证据且不能覆盖明示事实。',
    {
      operation: choice(['save', 'confirm', 'correct', 'revoke']),
      memory_id: id,
      layer: choice(MEMORY_LAYERS),
      kind: choice(MEMORY_ASSERTION_KINDS),
      scope: choice(MEMORY_SCOPES),
      statement: text,
      evidence_refs: list(id),
      confidence: { type: 'number', minimum: 0, maximum: 1 },
    },
    ['operation', 'kind', 'statement', 'scope', 'layer'],
  ),
  tool(
    'get_style_report',
    '查看风格归纳、季节复盘或三个月成长计划。',
    {
      kind: choice([
        'dream',
        'seasonal_report',
        'growth_plan',
        'deep_research',
      ]),
      season: id,
      topic: id,
    },
    ['kind'],
  ),
  tool(
    'create_schedule',
    '经用户确认后按时区与频率建立穿搭或选购任务。',
    {
      kind: choice(SCHEDULE_KINDS),
      ...schedule,
      confirmed: { type: 'boolean', const: true },
    },
    ['kind', 'timezone', 'frequency', 'local_time', 'confirmed'],
  ),
  tool(
    'manage_schedule',
    '按授权暂停、恢复、编辑、立即运行或取消任务。',
    {
      schedule_id: id,
      action: choice(['pause', 'resume', 'edit', 'run_now', 'cancel']),
      changes: obj(schedule),
      confirmed: { type: 'boolean', const: true },
    },
    ['schedule_id', 'action', 'confirmed'],
  ),
];
export const MUSE2_TOOL_NAMES = new Set(muse2Tools.map((t) => t.name));
