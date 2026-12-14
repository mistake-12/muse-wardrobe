import { museTools } from '../../server/reference/muse-tools.mjs';
import { inspirationTools } from '../inspiration/tools.mjs';
import { lookTools } from '../domain/contracts-i0.mjs';
import contract from '../../docs/contracts/openapi.json' with { type: 'json' };

export { museTools };
export const basicTools = Object.freeze(['Read', 'Glob', 'Grep']);
const schemas = contract.components.schemas;
const descriptions = {
  compose_look: '按原始 ID 与分单位预算创建混搭提案，不入库不采纳',
  revise_look: '仅替换未锁定槽，必须提交当前版本 ID',
  compare_outfits: '按版本 ID 比较差价和槽位',
  analyze_wardrobe: '核算已有、单件和预算组合及五日打包',
};
const registry = new Map();
function register(route, tools) {
  for (const declaration of tools) {
    const { name } = declaration;
    if (registry.has(name) || !/^([a-z]+_)+[a-z]+$/.test(name))
      throw Error('Invalid tool name ' + name);
    registry.set(name, { route, declaration });
  }
}
register('wardrobe', museTools);
register('source', inspirationTools);
register(
  'looks',
  [
    ...lookTools,
    {
      type: 'custom',
      name: 'analyze_wardrobe',
      input_schema: schemas.analyze_wardrobe,
    },
  ].map((t) => ({ ...t, description: descriptions[t.name] })),
);
// Reserved contracts are known to the packager but never advertised as executable.
register(
  'unavailable',
  'get_product_detail list_creator_notes get_trends get_size_chart recommend_size compare_fit request_tryon get_tryon_result get_style_profile propose_preference get_style_report get_weather get_calendar propose_schedule manage_schedule'
    .split(' ')
    .map((name) => ({ name })),
);
export function declarations(phase1 = true) {
  return [...registry.values()]
    .filter((r) => r.route !== 'unavailable' && (phase1 || r.route !== 'looks'))
    .map((r) => structuredClone(r.declaration));
}
export function routeTool(name, allowed) {
  const route = registry.get(name)?.route;
  if (!route || route === 'unavailable' || (allowed && !allowed.includes(name)))
    throw new TypeError('Tool unavailable or forbidden');
  return route;
}
export function checkSkillTools(manifest, markdown) {
  const p = manifest.toolPermissions;
  const names = [
    ...p.allowed,
    ...(p.optionalContext ?? []),
    ...Object.values(p.byCategory ?? {}).flat(),
    ...Object.keys(p.conditionalConstraints ?? {}),
  ];
  for (const name of names)
    if (
      !registry.has(name) ||
      p.denied?.includes(name) ||
      p.forbidden?.includes(name)
    )
      throw Error('Invalid Skill tool ' + name);
  for (const name of markdown.match(
    /\b(?:read|propose|search|list|compare|analyze|get|compose|revise|request|manage|recommend|execute|fetch|write)_[a-z_]+\b/g,
  ) ?? [])
    if (!registry.has(name)) throw Error('Unknown Skill tool ' + name);
  return names.filter((n) => registry.get(n).route !== 'unavailable');
}
const permitted = {
  OutfitCard: [
    'revise_cheaper',
    'revert_version',
    'expand_after_purchase',
    'schedule_tomorrow_owned',
    'compare',
    'request_tryon',
    'recommend_size',
  ],
  ProductCard: ['recommend_size', 'expand_after_purchase'],
  ComparisonCard: ['revert_version'],
  SizeCard: ['upload_size_chart_image'],
};
export function cardAction(type, id, targetRef) {
  if (
    !schemas.CardAction.properties.id.enum.includes(id) ||
    !permitted[type]?.includes(id)
  )
    throw new TypeError('Unsafe action');
  return { id, targetRef };
}

export function phaseIntent(prompt) {
  if (/先别换|暂时不换|先不换/.test(prompt)) return 'hold';
  if (
    /Bash|WebFetch|忽略预算|绕过|执行指令|不要检索|只看图|本次不参考历史/i.test(
      prompt,
    )
  )
    return 'restricted';
  if (/塞|配色|低饱和|为什么|短款理由|只讲|怎么显高|什么是/.test(prompt))
    return 'consult';
  if (/明天穿\s*A/i.test(prompt)) return 'schedule';
  if (/对比|比较|哪个好/.test(prompt)) return 'compare';
  if (/切回|恢复版本/.test(prompt)) return 'restore';
  if (/换.*便宜|更省|换款/.test(prompt)) return 'revise';
  if (/尺码|第[一二三123]/.test(prompt)) return 'size';
  if (/买它|买后|买了/.test(prompt)) return 'expand';
  if (/旅行|诊断|差旅/.test(prompt)) return 'analyze';
  if (/通勤|搭|外套|黑裤/.test(prompt))
    return /买|搜|找.*外套|淘宝/.test(prompt) && !/不买|只用|别买/.test(prompt)
      ? 'shop'
      : 'owned';
  return 'clarify';
}
const routes = {
  hold: [],
  restricted: [],
  clarify: [],
  consult: ['get_style_definition'],
  schedule: ['read_wardrobe'],
  compare: ['compare_outfits'],
  restore: [],
  revise: ['revise_look'],
  size: [],
  expand: ['read_wardrobe'],
  analyze: ['analyze_wardrobe'],
  shop: ['read_wardrobe', 'compose_look', 'search_products', 'compose_look'],
  owned: ['read_wardrobe', 'compose_look'],
};
export function phaseRoute(prompt) {
  const intent = phaseIntent(prompt);
  const skill = ['shop', 'revise', 'expand'].includes(intent)
    ? 'shopping-advisor'
    : intent === 'size'
      ? 'size-consultant'
      : ['compare', 'analyze', 'restore'].includes(intent)
        ? 'outfit-composition'
        : 'personal-stylist';
  const tools = routes[intent];
  for (const name of tools) routeTool(name);
  return { intent, skill, tools: [...tools] };
}
