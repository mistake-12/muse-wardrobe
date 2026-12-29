import { createHash } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';
import { AppError } from '../domain/index.mjs';
import { noteURL } from '../inspiration/domain.mjs';
import { justOneRequest, unconfigured } from './client.mjs';
import { normalizeXhsNotes, normalizeTaobaoSearchV1 } from './normalize.mjs';

const hash = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
const dates = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Shanghai',
  dateStyle: 'short',
});
const shared = new WeakMap();
const budgets = new AsyncLocalStorage();
export function withSearchBudget(taskId, limit, run) {
  return budgets.run({ key: 'task:' + hash(taskId), limit, spent: 0 }, run);
}
const taskLimit = () => new AppError(429, 'search_task_limit', '本次外部查询已达上限，请使用已有结果或衣橱，不要再次查询。');
function sharedState(store) {
  if (!shared.has(store))
    shared.set(store, { pending: new Map(), daily: new Map(), monthly: 0 });
  return shared.get(store);
}

function quotaError(period) {
  return new AppError(
    429,
    'justoneapi_' + period + '_limit',
    period === 'daily' ? '今日查询额度已用完' : '本月查询额度已用完',
  );
}
function reserveLocal(state, { month, day, owner, dailyLimit, monthlyLimit }) {
  if (state.month !== month) {
    state.month = month;
    state.monthly = 0;
  }
  if (state.day !== day) {
    state.day = day;
    state.daily.clear();
  }
  const used = state.daily.get(owner) ?? 0;
  if (used >= dailyLimit) throw quotaError('daily');
  if (state.monthly >= monthlyLimit) throw quotaError('monthly');
  state.daily.set(owner, used + 1);
  state.monthly++;
}

// Explicit opt-in. The caller provisions the tables once via init() before serving traffic.
// Other adapters implement async get(key), set(key,entry,ttlMs) and optionally reserveQuota().
export class PostgresJustOneCacheStore {
  constructor(pool) {
    this.pool = pool;
  }
  async init() {
    await this.pool.query(
      'CREATE TABLE IF NOT EXISTS justoneapi_cache (key text PRIMARY KEY, payload jsonb NOT NULL, expires_at timestamptz NOT NULL); ' +
        'CREATE TABLE IF NOT EXISTS justoneapi_usage (bucket text PRIMARY KEY, used bigint NOT NULL)',
    );
  }
  async get(key) {
    const { rows } = await this.pool.query(
      'SELECT payload FROM justoneapi_cache WHERE key=$1 AND expires_at>now()',
      [key],
    );
    return rows[0]?.payload;
  }
  async set(key, entry) {
    await this.pool.query(
      'INSERT INTO justoneapi_cache(key,payload,expires_at) VALUES($1,$2,$3) ON CONFLICT(key) DO UPDATE SET payload=EXCLUDED.payload,expires_at=EXCLUDED.expires_at',
      [key, entry, new Date(entry.expiresAt)],
    );
  }
  async reserveQuota({ month, day, owner, dailyLimit, monthlyLimit, budget, guard }) {
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      if (guard) {
        const claimed = await db.query(`INSERT INTO justoneapi_cache(key,payload,expires_at)
          VALUES($1,$2,now()+interval '5 minutes')
          ON CONFLICT(key) DO UPDATE SET payload=excluded.payload,expires_at=excluded.expires_at
          WHERE justoneapi_cache.expires_at<=now() RETURNING key`,
          [guard,{blocked:true}]);
        if (!claimed.rowCount) throw new AppError(429,'source_pending','相同查询正在处理，请勿重复请求');
      }
      for (const [key, limit, period] of [
        ...(budget ? [[budget.key, budget.limit, 'task']] : []),
        [month, monthlyLimit, 'monthly'],
        [day + ':' + owner, dailyLimit, 'daily'],
      ]) {
        if (!limit) throw quotaError(period);
        const result = await db.query(
          'INSERT INTO justoneapi_usage(bucket,used) VALUES($1,1) ON CONFLICT(bucket) DO UPDATE SET used=justoneapi_usage.used+1 WHERE justoneapi_usage.used<$2 RETURNING used',
          [key, limit],
        );
        if (!result.rowCount) throw period === 'task' ? taskLimit() : quotaError(period);
      }
      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK');
      throw error;
    } finally {
      db.release();
    }
  }
}
export class JustOneApiService {
  #state;
  #stats = {
    upstream_calls: 0,
    cache_hits: 0,
    deduplicated: 0,
    failures: 0,
    cost_units: 0,
    uncertain_calls: 0,
  };
  constructor({
    client,
    cacheStore = new Map(),
    dailyLimit = 20,
    monthlyLimit = 300,
    clock = Date.now,
    ttlMs = 3600000,
  } = {}) {
    if (
      ![dailyLimit, monthlyLimit, ttlMs].every(
        (n) => Number.isSafeInteger(n) && n >= 0,
      )
    )
      throw new TypeError('Invalid quota or TTL');
    Object.assign(this, {
      client,
      cacheStore,
      dailyLimit,
      monthlyLimit,
      clock,
      ttlMs,
    });
    this.#state = sharedState(cacheStore);
  }
  get stats() {
    return { ...this.#stats };
  }
  getStats() {
    return this.stats;
  }
  async request(method, params = {}, options = {}) {
    const [path, query] = justOneRequest(method, params);
    if (query.keyword) query.keyword = query.keyword.trim().replace(/\s+/g,' ');
    const key = hash([
      this.client?.offline ? 'demo' : 'live',
      options.scope ?? 'shared',
      path,
      query,
    ]);
    const pending = this.#state.pending;
    if (pending.has(key)) {
      this.#stats.deduplicated++;
      const result = await pending.get(key);
      return { ...structuredClone(result), cached: true, cost_units: 0 };
    }
    // Snapshot only the allowlisted query: owner/scope and UI filters stay local,
    // and mutation during the cache read cannot change what is sent upstream.
    const ownerId =
      options.ownerId ??
      options.userId ??
      params.ownerId ??
      (method !== 'getUserNotes' ? params.userId : null) ??
      'anonymous';
    const work = this.#load(
      key,
      method,
      method === 'getTaobaoItemDetail'
        ? { ...query, version: params.version }
        : query,
      { ownerId, ttlMs: options.ttlMs },
    );
    pending.set(key, work);
    try {
      return structuredClone(await work);
    } finally {
      pending.delete(key);
    }
  }
  async #load(key, method, params, options) {
    const { client, cacheStore, dailyLimit, monthlyLimit } = this;
    const entry = await cacheStore.get(key);
    const now = new Date(this.clock());
    if (entry?.expiresAt > now.getTime()) {
      this.#stats.cache_hits++;
      return { ...entry.payload, cached: true, cost_units: 0 };
    }
    if (
      !client ||
      client.configured === false ||
      ('apiKey' in client && !client.apiKey) ||
      typeof client[method] !== 'function'
    )
      throw unconfigured();
    const day = dates.format(now);
    const owner = hash(options.ownerId);
    const budget = budgets.getStore();
    const guard = 'hold:' + key;
    const circuit = 'blocked:justoneapi';
    const quota = {
      budget, guard,
      day,
      month: day.slice(0, 7),
      owner,
      dailyLimit,
      monthlyLimit,
    };
    const ttl = options.ttlMs ?? this.ttlMs;
    if (!Number.isSafeInteger(ttl) || ttl < 0)
      throw new TypeError('Invalid TTL');
    const hold = async (target, seconds, reason) => {
      const duration = seconds * 1000;
      await cacheStore.set(target, {payload:{blocked:true,reason},expiresAt:Date.now()+duration},duration);
    };
    const check = async target => {
      const lock = await cacheStore.get(target);
      if (lock?.expiresAt > Date.now() && lock.payload?.blocked)
        throw new AppError(429, 'source_cooldown',
          '查询已暂停（'+(lock.payload.reason ?? '处理中')+'），请使用已有结果，不要重试。');
    };
    if (budget && budget.spent >= budget.limit) throw taskLimit();
    await check(circuit);
    await check(guard);
    if (cacheStore.reserveQuota) await cacheStore.reserveQuota(quota);
    else reserveLocal(this.#state, quota);
    if (budget) budget.spent++;
    // Reserve attempts even on timeouts. Never infer a currency price from an API call.
    this.#stats.upstream_calls++;
    let raw;
    try {
      raw = await client[method](params);
    } catch (error) {
      this.#stats.failures++;
      if (error.uncertain) this.#stats.uncertain_calls++;
      const reason = error instanceof AppError ? error.message : '来源暂时不可用';
      const account = [100,303,601,602].includes(error.providerCode);
      await hold(account ? circuit : guard, account ? 900 : error.uncertain ? 1800 : 90, reason);
      throw error;
    }
    const cost_units = client.offline ? 0 : 1;
    this.#stats.cost_units += cost_units;
    const fetched = new Date(this.clock());
    const payload = {
      code: raw.code,
      data: raw.data,
      fetched_at: fetched.toISOString(),
    };
    if (ttl) {
      if (cacheStore instanceof Map && cacheStore.size >= 256)
        cacheStore.delete(cacheStore.keys().next().value);
      try {
        await cacheStore.set(
          key,
          { payload, expiresAt: fetched.getTime() + ttl },
          ttl,
        );
      } catch {
        // A cache write failure must not replay a successful paid call.
        this.#stats.cache_write_failures =
          (this.#stats.cache_write_failures ?? 0) + 1;
      }
    }
    if (cacheStore.reserveQuota)
      await hold(guard, 0, 'completed').catch(() => {});
    return { ...payload, cached: false, cost_units };
  }
  searchNotes(p, o) {
    return this.request('searchNotes', p, o);
  }
  getNoteDetail(p, o) {
    return this.request('getNoteDetail', p, o);
  }
  getUserNotes(p, o) {
    return this.request('getUserNotes', p, o);
  }
  getHotSearch(p = {}, o) {
    return this.request('getHotSearch', p, o);
  }
  resolveShareUrl(p, o) {
    return this.request('resolveShareUrl', p, o);
  }
  searchTaobaoProducts(p, o) {
    return this.request('searchTaobaoProducts', p, o);
  }
  getTaobaoItemDetail(p, o) {
    return this.request('getTaobaoItemDetail', p, o);
  }
}

export function createJustOneInspirationProvider(service) {
  return {
    providerName: 'justoneapi',
    async submit(action, params, platform = 'xiaohongshu', context = {}) {
      const options = {
        ownerId: context.ownerId,
        scope: context.ownerId ?? context.scope,
      };
      let payload,
        units = 0,
        result;
      try {
        if (platform === 'taobao' && action === 'search') {
          payload = await service.searchTaobaoProducts(params, options);
          units += payload.cost_units ?? 1;
          result = normalizeTaobaoSearchV1(payload, { params });
        } else if (
          platform === 'xiaohongshu' &&
          ['search', 'note'].includes(action)
        ) {
          if (action === 'search')
            payload = await service.searchNotes(params, options);
          else {
            let ref = noteURL(params.url);
            if (/^https:\/\/(?:www\.)?xhslink\.com\//i.test(ref)) {
              const share = await service.resolveShareUrl(
                { shareUrl: ref },
                options,
              );
              units += share.cost_units ?? 1;
              ref =
                share.data?.noteId ??
                share.data?.note_id ??
                share.data?.url ??
                share.data?.originalUrl ??
                share.data?.longUrl ??
                share.data;
            }
            payload = await service.getNoteDetail({ noteId: ref }, options);
          }
          units += payload.cost_units ?? 1;
          result = normalizeXhsNotes(payload, action);
        } else throw new AppError(400, 'invalid_action', '不支持的来源操作');
      } catch (error) {
        if (units) error.costUnits = units;
        throw error;
      }
      return {
        http_status: 200,
        result,
        billing: { charged: units > 0, units },
      };
    },
  };
}
