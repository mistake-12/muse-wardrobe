import { setTimeout as sleep } from 'node:timers/promises';
import { redactEvent } from '../domain/redact.mjs';
import {
  endpoints,
  immutable,
  sourceIntent,
  requireInput,
} from './source-intent.mjs';
import { memoryLedger, postgresLedger, shanghaiDay } from './source-ledger.mjs';

const transient = [301, 302, 500, 503];
function classify(code, op, day) {
  if ([100, 101, 600].includes(code))
    return {
      status: 'disabled',
      gate: { scope: op, reason: 'permission', code },
    };
  if ([202, 300, 400, 404].includes(code)) return { status: 'invalid_request' };
  if ([303, 601, 602].includes(code))
    return {
      status: 'blocked',
      gate: {
        scope: '*',
        reason: { 303: 'daily_quota', 601: 'balance', 602: 'token_quota' }[
          code
        ],
        code,
        ...(code === 303 ? { untilDay: day } : {}),
      },
    };
  if (transient.includes(code)) return { status: 'busy' };
  return { status: 'unknown' };
}
async function send(i, fetchImpl, token) {
  try {
    const url = new URL(endpoints[i.operation], 'https://api.justoneapi.com');
    url.search = new URLSearchParams(i.params).toString();
    const options = {
      method: 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(120000),
    };
    url.searchParams.set('token', token);
    const response = await fetchImpl(url.href, options);
    if (
      !/^application\/(?:[\w.-]+\+)?json\b/i.test(
        response.headers.get('content-type') ?? '',
      )
    )
      return null;
    const raw = await response.text();
    const payload = JSON.parse(raw, (_k, v, context) =>
      typeof v === 'number' &&
      !Number.isSafeInteger(v) &&
      /^-?\d+$/.test(context.source)
        ? context.source
        : v,
    );
    if (
      !/^\d{1,3}$/.test(String(payload?.code)) ||
      !['number', 'string'].includes(typeof payload.code)
    )
      return null;
    const code = Number(payload.code);
    if (code === 0 && !response.ok) return null;
    // Never propagate provider messages, request URLs, headers or exception causes.
    const data =
      code === 0
        ? redactEvent(payload.data, { JUSTONEAPI_TOKEN: token })
        : null;
    const retryAfter = Number(response.headers.get('retry-after'));
    return {
      code,
      data,
      free: payload.billing?.charged === false || payload.charged === false,
      retryAfter,
    };
  } catch {
    return null;
  }
}
export function createSourceClient({
  pool,
  config = {},
  offlineFetch,
  ledger,
  now = Date.now,
  delay = sleep,
  log = (event) => {
    if (
      ['disabled', 'blocked', 'schema_error', 'unknown'].includes(event.status)
    )
      console.warn('justoneapi', event);
  },
  fixtureSecret = 'offline',
} = {}) {
  const offline = typeof offlineFetch === 'function';
  const store = offline ? (ledger ?? memoryLedger()) : postgresLedger(pool);
  const flights = new Map();
  async function run(i, ctx, parse) {
    const secret = offline ? fixtureSecret : process.env.JUSTONEAPI_TOKEN;
    if (
      !offline &&
      (!pool ||
        !ctx.task ||
        ctx.task.owner_id !== ctx.owner ||
        !config.justOneApiLiveEnabled ||
        process.env.JUSTONEAPI_LIVE_ENABLED !== 'true' ||
        !secret)
    )
      return { status: 'unconfigured' };
    requireInput(!JSON.stringify(i.params).includes(secret));
    for (let attempt = 1; attempt <= 2; attempt++) {
      if (ctx.signal?.aborted) return { status: 'cancelled' };
      const q = {
        intent: i,
        config,
        owner: ctx.owner,
        task: ctx.task,
        taskId: ctx.task?.id,
        refresh: ctx.refresh === true,
        now: now(),
        attempt,
        callLimit: ctx.callLimit ?? 3,
      };
      const reservation = await store.reserve(q);
      if (!reservation.entry) return reservation;
      const e = reservation.entry;
      const response = await send(
        i,
        offline ? offlineFetch : globalThis.fetch,
        secret,
      );
      const code = response?.code ?? null;
      const at = now(),
        fetchedAt = new Date(at).toISOString(),
        expiresAt = new Date(at + i.cache_hours * 3600000).toISOString();
      let { status, gate } = classify(code, i.operation, shanghaiDay(at));
      const operation = {
        provider: i.provider,
        operation:
          i.operation === 'get_product_description_images'
            ? 'get_size_chart'
            : i.operation,
        operationId: e.operationId,
        adapterVersion: i.adapterVersion,
      };
      let result;
      if (code === 0) {
        try {
          const data = parse(response.data, i.params, {
            fetchedAt,
            expiresAt,
            providerVersion:
              'justoneapi/' + i.operation + '/' + i.adapterVersion,
          });
          result = {
            status: 'ok',
            data,
            fetchedAt,
            expiresAt,
            cached: false,
            operation,
          };
        } catch {
          status = 'schema_error';
          gate = { scope: i.operation, reason: 'schema', code };
        }
      }
      if (status === 'busy' && !response.free) status = 'unknown';
      const billing =
        code === 0 ? 'settled' : status === 'unknown' ? 'reserved' : 'released';
      result ??= {
        status,
        code,
        operation,
        reason: gate?.reason,
        reserved: billing === 'reserved',
      };
      const out = {
        state:
          billing === 'reserved'
            ? 'unconfirmed'
            : billing === 'settled'
              ? 'done'
              : 'rejected',
        billing,
        code,
        gate,
        result,
        parse: code === 0 ? result.status : null,
      };
      await store.finish(q, e, out);
      try {
        log({
          operationId: e.operationId,
          operation: i.operation,
          durationMs: at - q.now,
          code,
          status: result.status,
          count: result.data?.length ?? result.data?.cards?.length ?? 0,
        });
      } catch {}
      if (
        status === 'busy' &&
        attempt === 1 &&
        !ctx.noRetry &&
        Number.isFinite(response.retryAfter) &&
        response.retryAfter <= 120
      ) {
        await delay(Math.max(1000, response.retryAfter * 1000));
        continue;
      }
      if (status === 'blocked') {
        return {
          ...result,
          stale: reservation.stale,
          lastUpdated: reservation.stale?.fetchedAt ?? null,
        };
      }
      return result;
    }
  }
  return async function request(operation, args, ctx, parse) {
    const i = sourceIntent(operation, args, ctx.owner, ctx);
    if (ctx.signal?.aborted) return { status: 'cancelled' };
    if (!offline && (!ctx.task || ctx.task.owner_id !== ctx.owner))
      return { status: 'unconfigured' };
    // Keep personalization, consent and local filtering outside the shared promise.
    const key = offline ? i.cache_key : i.cache_key + ':' + ctx.task.id;
    if (!flights.has(key))
      flights.set(
        key,
        run(i, ctx, parse)
          .then(immutable)
          .finally(() => flights.delete(key)),
      );
    return flights.get(key);
  };
}
