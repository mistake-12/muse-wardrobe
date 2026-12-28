import { randomUUID } from 'node:crypto';

export const IKAWN_API_BASE_URL = 'https://api.ikawn.com/v1';
export const IKAWN_BROWSER_SDK_URL = 'https://api.ikawn.com/sdk/mirror.js';

function sessionPath(id, suffix = '') {
  if (typeof id !== 'string' || !/^[-A-Za-z0-9_]{1,160}$/.test(id))
    throw new TypeError('Invalid iKawn session id');
  return '/sessions/' + id + suffix;
}
function failure(status, reason = null) {
  return Object.assign(new Error('iKawn Mirror request failed'), {
    status,
    code: 'ikawn_request_failed',
    reason,
  });
}

export class IkawnMirrorClient {
  #apiKey;
  #fetch;
  #base;
  #timeout;
  constructor({
    apiKey,
    baseUrl = IKAWN_API_BASE_URL,
    fetchImpl = globalThis.fetch,
    timeoutMs = 30000,
  } = {}) {
    if (typeof apiKey !== 'string' || !apiKey.trim() || /\s/.test(apiKey))
      throw new TypeError('Missing or invalid server credential');
    let url;
    try {
      url = new URL(baseUrl);
    } catch {
      throw new TypeError('Invalid iKawn API URL');
    }
    if (
      url.protocol !== 'https:' ||
      url.password ||
      url.username ||
      url.search ||
      url.hash
    )
      throw new TypeError('Invalid iKawn API URL');
    if (
      !Number.isSafeInteger(timeoutMs) ||
      timeoutMs <= 0 ||
      typeof fetchImpl !== 'function'
    )
      throw new TypeError('Invalid iKawn transport');
    this.#apiKey = apiKey;
    this.#fetch = fetchImpl;
    const normalized = url.href.replace(/\/+$/, '');
    this.#base = normalized.endsWith('/v1') ? normalized : `${normalized}/v1`;
    this.#timeout = timeoutMs;
  }
  async #request(path, body, idempotencyKey) {
    const headers = { Authorization: 'Bearer ' + this.#apiKey };
    if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
    if (body) headers['Content-Type'] = 'application/json';
    let response;
    try {
      response = await this.#fetch(this.#base + path, {
        method: body ? 'POST' : 'GET',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(this.#timeout),
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch (error) {
      // Do not log fetch options, response bodies, API keys or scoped tokens.
      const code = error?.cause?.code ?? error?.code;
      const reason = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ECONNRESET',
        'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT', 'CERT_HAS_EXPIRED',
        'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN'].includes(code)
        ? code : error?.name === 'TimeoutError' ? 'TIMEOUT' : 'NETWORK';
      throw failure(null, reason);
    }
    const status = response.status;
    if (status === 409 || status === 429) {
      await response.body?.cancel?.().catch(() => {});
      return {
        http_status: status,
        status: status === 409 ? 'pending' : 'queue_full',
        billable: false,
      };
    }
    if (![200, 201, 202].includes(status)) {
      await response.body?.cancel?.().catch(() => {});
      throw failure(status);
    }
    let result;
    try {
      result = await response.json();
      if (!result || Array.isArray(result) || typeof result !== 'object')
        throw new Error();
      // Check decoded JSON too, including escaped characters in echoed diagnostics.
      result = JSON.parse(
        JSON.stringify(result, (name, value) => {
          if (
            name.includes(this.#apiKey) ||
            /authorization|api[_-]?key|secret|debug|headers|diagnostic/i.test(
              name,
            )
          )
            return undefined;
          return typeof value === 'string' && value.includes(this.#apiKey)
            ? undefined
            : value;
        }),
      );
    } catch {
      throw failure(status);
    }
    const ending = path.endsWith('/end');
    const state = ending
      ? status === 202
        ? 'ending'
        : (result.status ?? 'ended')
      : status === 202
        ? 'queued'
        : (result.status ?? (status === 201 ? 'allocated' : undefined));
    return {
      ...result,
      http_status: status,
      status: state,
      ...(state === 'queued' ? { billable: false } : {}),
    };
  }
  async createSession({
    capability = 'tryon',
    queue = true,
    model,
    resolution,
    idempotencyKey = randomUUID(),
  } = {}) {
    if (
      typeof idempotencyKey !== 'string' ||
      !/^[-A-Za-z0-9_]{8,128}$/.test(idempotencyKey)
    )
      throw new TypeError('Invalid Idempotency-Key');
    if (typeof queue !== 'boolean' || !['tryon', 'video_edit'].includes(capability))
      throw new TypeError('Invalid Mirror session options');
    return this.#request(
      '/sessions',
      { capability, queue, ...(model?.trim() ? { model: model.trim() } : {}),
        ...(resolution ? { resolution } : {}) },
      idempotencyKey,
    );
  }
  getSession(id) {
    return this.#request(sessionPath(id));
  }
  pollQueue(id) {
    return this.#request(sessionPath(id, '/queue'), {});
  }
  heartbeat(id) {
    return this.#request(sessionPath(id, '/heartbeat'), {});
  }
  renewConnection(id) {
    return this.#request(sessionPath(id, '/connection'), {});
  }
  endSession(id) {
    return this.#request(sessionPath(id, '/end'), {});
  }
}
