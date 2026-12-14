import { createHash } from 'node:crypto';

export function check(ok, code = 'INVALID_INPUT', status = 422) {
  if (!ok) throw Object.assign(new Error(code), { code, status });
}
export function id(value) {
  check(typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value));
  return value;
}
export function key(value) {
  check(
    typeof value === 'string' && /^[A-Za-z0-9_-]{8,128}$/.test(value),
    'INVALID_IDEMPOTENCY_KEY',
  );
  return value;
}
export function digest(data) {
  return createHash('sha256').update(JSON.stringify(data)).digest('hex');
}

export class LiveIkawnTransport {
  async request(method, path, body, requestKey) {
    check(
      process.env.IKAWN_LIVE_CALLS_ENABLED === 'true',
      'IKAWN_LIVE_DISABLED',
      503,
    );
    const secret = process.env.IKAWN_API_KEY;
    check(secret, 'IKAWN_UNAVAILABLE', 503);
    check(
      method === 'GET'
        ? /^\/(usage|sessions\/[\w-]+)$/.test(path)
        : method === 'POST' &&
            /^\/sessions(\/[\w-]+\/(queue|connection|heartbeat|end))?$/.test(
              path,
            ),
    );
    const headers = {
      Authorization: 'Bearer ' + secret,
      'Content-Type': 'application/json',
    };
    if (path === '/sessions') headers['Idempotency-Key'] = key(requestKey);
    let response, data;
    try {
      response = await fetch('https://api.ikawn.com/v1' + path, {
        method,
        headers,
        body: JSON.stringify(body),
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      data = await response.json();
    } catch {
      check(false, 'IKAWN_OUTCOME_UNKNOWN', 503);
    }
    check(
      response.ok,
      'IKAWN_REQUEST_FAILED',
      [409, 429].includes(response.status) ? response.status : 502,
    );
    check(
      data &&
        typeof data === 'object' &&
        !JSON.stringify(data).includes(secret),
      'IKAWN_INVALID_RESPONSE',
      502,
    );
    return { status: response.status, data };
  }
}

// Keep HTTP status separate so the SDK receives the complete scoped session JSON.
export function createIkawnClient(
  transport = process.env.IKAWN_LIVE_CALLS_ENABLED === 'true'
    ? new LiveIkawnTransport()
    : new MockIkawnTransport({ clock: Date.now }),
) {
  const post = (action) => (session) =>
    transport.request('POST', '/sessions/' + id(session) + '/' + action, {});
  return {
    mock: transport instanceof MockIkawnTransport,
    create(requestKey, model = 'mirror-1') {
      check(['mirror-1', 'mirror-pro-1'].includes(model), 'INVALID_MODEL');
      return transport.request(
        'POST',
        '/sessions',
        { capability: 'tryon', model, queue: true },
        key(requestKey),
      );
    },
    get: (session) => transport.request('GET', '/sessions/' + id(session)),
    queue: post('queue'),
    heartbeat: post('heartbeat'),
    connection: post('connection'),
    end: post('end'),
    usage: () => transport.request('GET', '/usage'),
  };
}

// Logical milliseconds. Costs are synthetic seconds only. No network or SDK import.
export class MockIkawnTransport {
  #sessions = new Map();
  #keys = new Map();
  #waiting = [];
  constructor({ capacity = 1, now = 0, clock } = {}) {
    this.capacity = capacity;
    this.clock = clock;
    this.now = clock?.() ?? now;
    this.ledger = [];
    this.calls = [];
  }
  get active() {
    return [...this.#sessions.values()].filter((s) => s.status === 'active')
      .length;
  }
  // Companion to the local REST mock. Capture a sequence before a delayed delivery.
  live(sessionId, { setMs = 80 } = {}) {
    const s = this.#sessions.get(sessionId);
    check(s?.status === 'active', 'SESSION_INACTIVE', 409);
    let closed = false;
    return {
      set: async ({ referenceImage }) => {
        check(
          !closed && s.status === 'active' && referenceImage,
          'SESSION_INACTIVE',
          409,
        );
        this.advance(setMs);
        check(s.status === 'active', 'SESSION_INACTIVE', 409);
        s.sets = (s.sets ?? 0) + 1;
      },
      capture: (swapSeq) => () => ({ sessionId, swapSeq }),
      disconnect: () => {
        closed = true;
      },
      get sets() {
        return s.sets ?? 0;
      },
    };
  }
  advance(ms) {
    check(Number.isFinite(ms) && ms >= 0);
    this.now += ms;
    for (const s of this.#sessions.values()) {
      if (
        (s.status === 'queued' &&
          (this.now - s.last >= 30000 || this.now - s.created >= 300000)) ||
        (s.status === 'active' && this.now - s.last >= 30000)
      )
        this.#release(s, 'expired');
    }
  }
  #seconds(s) {
    return s.started == null
      ? 0
      : Math.ceil(((s.ended ?? this.now) - s.started) / 1000);
  }
  #release(s, status) {
    if (s.ended != null) return;
    this.#waiting = this.#waiting.filter((x) => x !== s);
    s.ended = this.now;
    s.status = status;
    this.ledger.push({
      sessionId: s.id,
      usage_seconds: this.#seconds(s),
      chargedUnits: 0,
    });
  }
  #activate(s) {
    s.status = 'active';
    s.started = s.last = this.now;
    s.rev = 1;
  }
  async request(method, path, body, requestKey) {
    if (this.clock) this.advance(Math.max(0, this.clock() - this.now));
    this.calls.push({ method, path });
    if (path === '/usage')
      return {
        status: 200,
        data: {
          used_seconds: this.ledger.reduce((n, x) => n + x.usage_seconds, 0),
          chargedUnits: 0,
        },
      };
    const [, , sessionId, op] = path.split('/');
    let s = this.#sessions.get(sessionId),
      status = 200;
    if (path === '/sessions') {
      s = this.#keys.get(requestKey);
      if (s) check(s.model === body.model, 'KEY_CONFLICT', 409);
      else {
        s = {
          id: 'mock-' + (this.#keys.size + 1),
          created: this.now,
          last: this.now,
          model: body.model,
          status: 'queued',
        };
        this.#keys.set(requestKey, s);
        this.#sessions.set(s.id, s);
        if (this.active < this.capacity && !this.#waiting.length) {
          this.#activate(s);
          status = 201;
        } else this.#waiting.push(s);
      }
    }
    check(s, 'NOT_FOUND', 404);
    if (op === 'end') this.#release(s, 'ended');
    if (op === 'queue' && s.status === 'queued') {
      s.last = this.now;
      if (this.active < this.capacity && this.#waiting[0] === s) {
        this.#waiting.shift();
        this.#activate(s);
      }
    }
    if (op === 'heartbeat' || op === 'connection') {
      check(s.status === 'active', 'SESSION_INACTIVE', 409);
      if (op === 'connection') {
        s.rev++;
        s.renewed = this.now;
      } else s.last = this.now;
    }
    const data = {
      session_id: s.id,
      status: s.status,
      model: s.model,
      usage_seconds: this.#seconds(s),
      billable: s.status === 'active',
    };
    if (s.ended == null) {
      data.session_token = 'mock-' + s.id + '-' + (s.rev ?? 0);
      data.expires_at = new Date(
        (s.renewed ?? s.started ?? s.created) +
          (s.started == null ? 300000 : 60000),
      ).toISOString();
      if (s.status === 'queued') {
        data.position = this.#waiting.indexOf(s) + 1;
        if (method === 'POST') status = 202;
      } else data.connection = { revision: s.rev };
    }
    return { status, data };
  }
}
