import { createHash } from 'node:crypto';
import styles from '../inspiration/styles.json' with { type: 'json' };
import { AppError } from '../domain/index.mjs';

export const endpoints = Object.freeze({
  search_inspirations: '/api/xiaohongshu/search-note/v6',
  read_inspiration_note: '/api/xiaohongshu/get-note-detail/v6',
  list_creator_notes: '/api/xiaohongshu/get-user-note-list/v4',
  get_trends: '/api/xiaohongshu/get-creator-hot-inspiration-feed/v1',
  search_products: '/api/taobao/search-item-list/v2',
  get_product_detail: '/api/taobao/get-item-detail/v12',
  get_product_description_images: '/api/taobao/get-item-description/v1',
});
export const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
export function requireInput(ok) {
  if (!ok)
    throw new AppError(
      400,
      'invalid_source_input',
      '请使用公开穿搭关键词或有效来源标识',
    );
}
export function rawId(value) {
  if (Number.isSafeInteger(value)) value = String(value);
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,96}$/.test(value)
    ? value
    : null;
}
function xhsId(value, creator = false) {
  if (rawId(value)) return rawId(value);
  requireInput(typeof value === 'string');
  const links = value.match(/https:\/\/[^\s<>"，。]+/g) ?? [];
  requireInput(links.length === 1 && URL.canParse(links[0]));
  const u = new URL(links[0]);
  requireInput(
    ['https://www.xiaohongshu.com', 'https://xiaohongshu.com'].includes(
      u.origin,
    ) &&
      !u.username &&
      !u.password,
  );
  const match = creator
    ? u.pathname.match(/^\/user\/profile\/([\w-]+)\/?$/)
    : u.pathname.match(/^\/(?:explore|discovery\/item)\/([\w-]+)\/?$/);
  requireInput(rawId(match?.[1]));
  return match[1];
}
// Compile only catalog terms. Unknown free text is rejected, never forwarded verbatim.
const terms =
  '春季 夏季 秋季 冬季 春夏 秋冬 初秋 盛夏 早春 换季 湿冷 干冷 湿热 炎热 温暖 凉爽 防雨 防晒 保暖 轻薄 防风 通勤 日常 上课 约会 运动 旅行 聚会 看展 周末 职场 正式 面试 休闲 商务 穿搭 搭配 叠穿 山系 山野 户外 城市 都市 极简 风 简约 韩系 日系 美式 复古 法式 学院 新中式 静奢 松弛感 干净 甜酷 工装 芭蕾 时尚 新品 高腰 直筒 宽松 阔腿 修身 短款 中长款 长款 基础款 女 男 装 色 黑 白 灰 浅 深 米 奶油 大地 卡其 棕 燕麦 蓝 藏青 藏 绿 红 粉 驼 黄 紫 条纹 格纹 拼接 牛仔 羊毛 羊绒 毛呢 针织 纯棉 棉 麻 亚麻 真丝 丝绒 皮革 羽绒 防水 麂皮 丹宁 冲锋衣 外套 大衣 西装 西服 衬衫 衬衣 开衫 风衣 毛衣 内搭 上衣 毛衫 卫衣 夹克 羽绒服 棉服 马甲 背心 T恤 短袖 长袖 半身裙 连衣裙 裙 裤 长裤 短裤 西裤 牛仔裤 鞋 靴 包 围巾 帽 配饰 乐福 小白 单品 轻量 低饱和 度 质感 温柔 清爽 层次 自然 亮 点缀 剪裁 浅色系 轻 松弛 软壳 硬壳 防滑 短 长 款 薄 厚'
    .split(' ')
    .sort((a, b) => b.length - a.length);
function inCatalog(keyword) {
  const ends = new Set([0]);
  for (const start of ends) {
    if (keyword[start] === ' ') ends.add(start + 1);
    for (const word of terms)
      if (keyword.startsWith(word, start)) ends.add(start + word.length);
  }
  return ends.has(keyword.length);
}
export function publicKeyword(value) {
  requireInput(typeof value === 'string' && value.length <= 100);
  const keyword = value.normalize('NFKC').trim().replace(/\s+/g, ' ');
  requireInput(
    keyword.length > 0 &&
      (styles.some((s) => s.keyword === keyword) || inCatalog(keyword)),
  );
  return keyword;
}
export const filters = Object.freeze({
  sortType: Object.freeze([
    'general',
    'popularity_descending',
    'time_descending',
    'comment_descending',
    'collect_descending',
  ]),
  noteType: Object.freeze(['NORMAL_NOTE', 'ALL', 'VIDEO_NOTE']),
  timeFilter: Object.freeze(['ALL', 'ONE_DAY', 'ONE_WEEK', 'HALF_YEAR']),
});
export function sourceIntent(
  operation,
  args,
  owner,
  { publicQuery = false } = {},
) {
  requireInput(
    Object.hasOwn(endpoints, operation) &&
      typeof owner === 'string' &&
      owner.length,
  );
  const path = endpoints[operation],
    adapterVersion = path.split('/').at(-1);
  const params = {};
  if (operation.startsWith('search_')) {
    const style = styles.find((s) => s.id === args.style_id);
    requireInput(args.style_id === undefined || style);
    params.keyword = publicKeyword(args.keyword ?? style?.keyword);
    params.page = args.page ?? 1;
    requireInput(Number.isSafeInteger(params.page) && params.page >= 1);
    if (operation === 'search_inspirations') {
      for (const [key, allowed] of Object.entries(filters)) {
        params[key] = args[key] ?? allowed[0];
        requireInput(allowed.includes(params[key]));
      }
      if (
        style?.keyword === params.keyword ||
        (params.timeFilter === 'ONE_WEEK' &&
          /^(春季|夏季|秋季|冬季|春夏|秋冬) (通勤|日常|上课|约会|旅行|运动) 穿搭$/.test(
            params.keyword,
          ))
      )
        publicQuery = true;
    }
  } else if (operation === 'read_inspiration_note')
    params.noteId = xhsId(args.noteId ?? args.url);
  else if (operation === 'list_creator_notes')
    params.userId = xhsId(args.userId, true);
  else if (operation !== 'get_trends') {
    params.itemId = rawId(args.itemId);
    requireInput(params.itemId && /^\d+$/.test(params.itemId));
  }
  const cursorKey =
    operation === 'list_creator_notes'
      ? 'lastCursor'
      : operation === 'get_trends'
        ? 'cursor'
        : null;
  if (cursorKey && args[cursorKey] != null) {
    const c = args[cursorKey];
    requireInput(typeof c === 'string' && /^[\w+/:=.-]{1,512}$/.test(c));
    params[cursorKey] = c;
  }
  const secret = process.env.JUSTONEAPI_TOKEN;
  if (secret) requireInput(!JSON.stringify(params).includes(secret));
  const cache_hours =
    operation === 'search_inspirations' &&
    publicQuery &&
    params.timeFilter === 'ALL'
      ? 168
      : path.includes('/taobao/')
        ? 6
        : 24;
  const unit = 'call',
    provider = 'justoneapi';
  const cache_key = hash([
    provider,
    path,
    unit,
    publicQuery ? ['public'] : ['private', owner],
    params,
  ]);
  return {
    provider,
    operation,
    adapterVersion,
    unit,
    params,
    cache_key,
    cache_hours,
    publicQuery,
  };
}
export function imageUrl(value, platform) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const u = new URL(value.startsWith('//') ? 'https:' + value : value);
    const allowed =
      platform === 'taobao'
        ? /^(?:img|gw|gd|g|imgextra|img\d+)\.alicdn\.com$/
        : /^(?:sns-[\w-]+|ci|picasso-static)\.xhscdn\.com$/;
    if (
      u.protocol !== 'https:' ||
      u.port ||
      u.username ||
      u.password ||
      !allowed.test(u.hostname) ||
      !/^\/[\w.!@/~-]+$/.test(u.pathname) ||
      /redirect|\.html?$|\.svg$|\.js$/i.test(u.pathname) ||
      /token|redirect|https?:/i.test(decodeURIComponent(u.search))
    )
      return null;
    u.hash = '';
    return u.href;
  } catch {
    return null;
  }
}
export function immutable(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) immutable(child);
    Object.freeze(value);
  }
  return value;
}
export function list(rows) {
  if (!Array.isArray(rows)) throw new TypeError('schema');
  return rows;
}
export const str = (v, n = 180) =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f<>]/g, ' ')
        .trim()
        .slice(0, n)
    : '';
