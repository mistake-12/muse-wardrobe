import test from 'node:test';
import assert from 'node:assert/strict';
import { U1, U2 } from '../domain/fixtures-i0.mjs';
import { sqlTest, makeDb, provider, probes } from './test-db.mjs';
import {
  activate,
  prepareReview,
  verifyIsolation,
  profileDocument,
} from './review.mjs';
import { first, rows } from './sql.mjs';
import { ManagedQoder } from '../qoder/client.mjs';
import { maintainMemory } from '../../apps/worker/main.mjs';
import { runDreamCommand } from '../../apps/worker/memory-command.mjs';
import {
  proposePreference,
  readContext,
  confirmPreference,
  forget,
} from './profile.mjs';
import {
  startDream,
  reconcileDream,
  cleanWithdrawn,
} from '../qoder/memory.mjs';

async function seed(db, count = 205, owner = U1, store = 'store-a') {
  await db.query(
    `WITH t AS (INSERT INTO tasks(id,owner_id,type,status,input_snapshot,created_at,updated_at)
 SELECT gen_random_uuid(),$1,'styling','succeeded','{}','2020-01-01','2020-01-02' FROM generate_series(1,$2::int)
 RETURNING *) INSERT INTO agent_sessions(task_id,owner_id,qoder_session_id,agent_version,memory_store_id,store_generation,review_allowed)
 SELECT id,owner_id,'sess_'||id,1,$3,0,true FROM t`,
    [owner, count, store],
  );
}
const prepare = async (pool, client) => ({
  pool,
  client,
  owner: U1,
  accounts: probes(client),
  reviewId: (await prepareReview(pool, U1)).id,
});
const advance = (args) => reconcileDream({ ...args, jobId: args.reviewId });

function stubMemory(client) {
  const memory = provider();
  for (const name of [
    'listMemories',
    'createMemory',
    'getMemory',
    'deleteMemory',
  ])
    client[name] = memory[name];
}

async function dreamWorker(t, count, onPost, onPoll, onList) {
  const pool = await makeDb(t);
  await pool.query(
    "UPDATE memory_bindings SET active_store_id='memstore_a' WHERE owner_id=$1",
    [U1],
  );
  await seed(pool, count, U1, 'memstore_a');
  const posts = [],
    polls = [];
  const makeClient = (accessToken) =>
    new ManagedQoder({
      accessToken,
      fetchImpl: async (url, { method, body }) => {
        const { pathname } = new URL(url);
        if (method === 'POST') {
          const remote = {
            id: 'drm_' + (posts.length + 1),
            ...JSON.parse(body),
          };
          posts.push(remote);
          return onPost(remote);
        }
        if (pathname.endsWith('/dreams'))
          return onList?.() ?? Response.json({ data: posts });
        const id = pathname.split('/').at(-1);
        polls.push(id);
        return (
          onPoll?.(polls.length) ??
          Response.json({
            id,
            status: 'completed',
            outputs: [
              { type: 'memory_store', memory_store_id: 'memstore_' + id },
            ],
          })
        );
      },
    });
  const qoder = makeClient('offline');
  stubMemory(qoder);
  const start = async () => {
    const { id } = await prepareReview(pool, U1);
    await activate(pool, U1, id);
    return id;
  };
  const tick = (client = qoder) =>
    maintainMemory({
      pool,
      qoder: client,
      probes: probes(client),
      config: { memoryEnabled: true, dreamEnabled: true },
    });
  const jobs = (id) =>
    rows(
      pool,
      'SELECT status,provider_id,error FROM dream_jobs WHERE review_id=$1 ORDER BY batch_index',
      [id],
    );
  return { pool, qoder, makeClient, start, tick, posts, polls, jobs };
}

test('M23 M25 temporary wedding and ephemeral requests do not touch any store', async () => {
  assert.deepEqual(proposePreference('这次出席婚礼穿正式点'), {
    scope: 'once',
    constraint: '这次出席婚礼穿正式点',
  });
  assert.deepEqual(await readContext(null, U1, { text: '本次不要参考历史' }), {
    ephemeralNoMemory: true,
  });
});
test('U1/U2 positive canaries and injected cross-account reads, boolean bypass rejected', async () => {
  const client = provider();
  assert.equal((await verifyIsolation(probes(client), [])).proof.length, 2);
  await assert.rejects(verifyIsolation(true, []), /two_probes/);
  const exposed = probes(client);
  exposed[0].client.getMemory = client.getMemory;
  await assert.rejects(verifyIsolation(exposed, []), /canary_leak/);
  client.listMemories = () => ({
    data: [...client.items('probe1'), ...client.items('probe2')],
  });
  await assert.rejects(verifyIsolation(probes(client), []), /canary_leak/);
});

test(
  'M26 worker and CLI recover lost batch 2 via ManagedQoder list, then release workspace',
  sqlTest,
  async (t) => {
    const pool = await makeDb(t);
    await pool.query(
      "UPDATE memory_bindings SET active_store_id='memstore_a' WHERE owner_id=$1",
      [U1],
    );
    await seed(pool, 205, U1, 'memstore_a');
    await pool.query(
      "UPDATE memory_bindings SET active_store_id='memstore_b' WHERE owner_id=$1",
      [U2],
    );
    await seed(pool, 1, U2, 'memstore_b');
    const accepted = [],
      requests = [];
    let visible,
      reject = false;
    const client = new ManagedQoder({
      accessToken: 'offline',
      fetchImpl: async (url, { method, body }) => {
        const { pathname, search } = new URL(url);
        requests.push(method + ' ' + pathname + search);
        if (method === 'POST') {
          if (reject) return new Response(null, { status: 409 });
          const remote = {
            id: 'drm_' + (accepted.length + 1),
            ...JSON.parse(body),
          };
          accepted.push(remote);
          if (accepted.length === 2) throw Error('lost receipt');
          return Response.json(remote);
        }
        if (pathname.endsWith('/dreams'))
          return Response.json({ data: visible });
        const id = pathname.split('/').at(-1);
        return Response.json({
          id,
          status: 'completed',
          outputs: [
            { type: 'memory_store', memory_store_id: 'memstore_' + id },
          ],
        });
      },
    });
    stubMemory(client);
    const accounts = probes(client);
    const { id } = await prepareReview(pool, U1);
    const run = (command, ownerOrJob, store) =>
      runDreamCommand(command, { pool, client, accounts, ownerOrJob, store });
    const tick = () =>
      maintainMemory({
        pool,
        qoder: client,
        probes: accounts,
        config: { memoryEnabled: true, dreamEnabled: true },
      });
    const batch = () =>
      first(
        pool,
        'SELECT status,provider_id FROM dream_jobs WHERE review_id=$1 AND batch_index=2',
        [id],
      );
    assert.equal((await run('dream', U1, id)).batch, 1);
    await tick();
    await tick();
    assert.deepEqual(await batch(), {
      status: 'unconfirmed',
      provider_id: null,
    });
    const second = accepted[1];
    const wrong = structuredClone(second);
    wrong.inputs[1].session_ids.pop();
    visible = [wrong, { ...second, instructions: accepted[0].instructions }];
    assert.equal((await run('reconcile-dream', id)).status, 'unconfirmed');
    visible = [second, { ...second, id: 'drm_duplicate' }];
    await tick();
    assert.equal((await batch()).provider_id, null);
    visible = [second, accepted[0]];
    await tick();
    assert.deepEqual(await batch(), {
      status: 'running',
      provider_id: 'drm_2',
    });
    await tick();
    await tick();
    await tick();
    assert.equal(
      (await first(pool, 'SELECT state FROM memory_reviews WHERE id=$1', [id]))
        .state,
      'promoted',
    );
    const batches = accepted.map((x) => x.inputs[1].session_ids);
    assert.deepEqual(
      batches.map((x) => x.length),
      [100, 100, 5],
    );
    assert.equal(new Set(batches.flat()).size, 205);
    assert.equal(
      requests.filter((r) => r.startsWith('GET /api/v1/cloud/dreams?')).length,
      3,
    );
    const next = await prepareReview(pool, U2);
    reject = true;
    assert.deepEqual(await run('dream', U2, next.id), {
      status: 'failed',
      reason: 'remote_rejected',
    });
    reject = false;
    assert.equal(
      (await run('dream', U2, (await prepareReview(pool, U2)).id)).batch,
      1,
    );
  },
);

test(
  'M26 createDream 422 stops every batch and frees the workspace for U1',
  sqlTest,
  async (t) => {
    const { pool, start, tick, posts, jobs } = await dreamWorker(
      t,
      101,
      (remote) =>
        remote.id === 'drm_1'
          ? new Response(null, { status: 422 })
          : Response.json(remote),
    );
    const id = await start();
    await tick();
    assert.equal(
      (await first(pool, 'SELECT state FROM memory_reviews WHERE id=$1', [id]))
        .state,
      'failed',
    );
    assert.deepEqual(
      await jobs(id),
      Array(2).fill({
        status: 'failed',
        provider_id: null,
        error: { code: 'remote_rejected' },
      }),
    );
    const next = await start();
    await tick();
    assert.equal((await jobs(next))[0].provider_id, 'drm_2');
    assert.equal(posts.length, 2);
  },
);

test(
  'M26 lookupDream rejects a reused provider ID even on a 23505 race and worker survives',
  sqlTest,
  async (t) => {
    const { pool, start, tick, posts, polls, jobs } = await dreamWorker(
      t,
      101,
      (remote) => {
        if (remote.id === 'drm_1') return Response.json(remote);
        remote.id = 'drm_1';
        throw Error('lost receipt');
      },
    );
    const id = await start();
    await tick();
    await tick();
    await tick();
    const expected = [
      { status: 'checked', provider_id: 'drm_1', error: null },
      {
        status: 'unconfirmed',
        provider_id: null,
        error: { code: 'provider_id_conflict' },
      },
    ];
    await tick();
    assert.deepEqual(await jobs(id), expected);

    // Simulate a stale pre-check. The real unique index must reject the UPDATE.
    const connect = pool.connect.bind(pool);
    let race,
      injectFailure = false;
    const log = t.mock.method(console, 'error', () => {});
    const hook = t.mock.method(pool, 'connect', async () => {
      const db = await connect();
      const query = db.query;
      db.query = async (sql, args) => {
        if (sql.includes('FOR UPDATE') && injectFailure)
          throw Error('private upstream payload');
        if (sql.startsWith('SELECT') && sql.includes('WHERE provider_id='))
          return { rows: [] };
        try {
          return await query(sql, args);
        } catch (error) {
          race = error.code;
          throw error;
        }
      };
      return db;
    });
    await pool.query('UPDATE dream_jobs SET error=NULL WHERE batch_index=2');
    await tick();
    assert.equal(race, '23505');
    assert.deepEqual(await jobs(id), expected);
    assert.equal(log.mock.callCount(), 0);
    injectFailure = true;
    await tick();
    assert.equal(log.mock.callCount(), 1);
    assert.deepEqual(JSON.parse(log.mock.calls[0].arguments[0]), {
      metric: 'worker_maintenance_errors_total',
      step: 'reconcileDream',
      delta: 1,
    });
    assert.doesNotMatch(
      JSON.stringify(log.mock.calls[0].arguments),
      /private upstream payload/,
    );
    hook.mock.restore();
    posts[1].id = 'drm_2';
    await tick();
    assert.deepEqual((await jobs(id))[1], {
      status: 'running',
      provider_id: 'drm_2',
      error: null,
    });
    assert.deepEqual(polls, ['drm_1']);
    assert.equal(posts.length, 2);
  },
);

for (const source of ['direct', 'stored']) {
  test(
    `M26 invalid ${source} Dream ID recovers via lookup without reposting and releases U2`,
    sqlTest,
    async (t) => {
      const { pool, qoder, start, tick, posts, polls, jobs } = await dreamWorker(
        t,
        1,
        (remote) => {
          if (source === 'direct' && remote.id === 'drm_1')
            remote.id = 'invalid_id';
          return Response.json(remote);
        },
      );
      const lookup = t.mock.method(qoder, 'listDreams');
      const id = await start();
      await tick();
      if (source === 'stored') {
        posts[0].id = 'invalid_id';
        await pool.query(
          "UPDATE dream_jobs SET provider_id='invalid_id' WHERE review_id=$1",
          [id],
        );
        await tick();
      }
      const expected = {
        status: 'unconfirmed',
        provider_id: null,
        error: { code: 'invalid_dream_id' },
      };
      assert.deepEqual((await jobs(id))[0], expected);
      await tick();
      assert.equal(lookup.mock.callCount(), 1);
      assert.deepEqual((await jobs(id))[0], expected);
      posts[0].id = 'drm_1';
      await tick();
      assert.equal(lookup.mock.callCount(), 2);
      assert.deepEqual((await jobs(id))[0], {
        status: 'running',
        provider_id: 'drm_1',
        error: null,
      });
      await tick();
      assert.equal((await jobs(id))[0].status, 'promoted');
      assert.deepEqual(polls, ['drm_1']);
      assert.equal(posts.length, 1);

      await pool.query(
        "UPDATE memory_bindings SET active_store_id='memstore_b' WHERE owner_id=$1",
        [U2],
      );
      await seed(pool, 1, U2, 'memstore_b');
      const next = await prepareReview(pool, U2);
      await activate(pool, U2, next.id);
      await tick();
      await tick();
      assert.equal((await jobs(next.id))[0].status, 'promoted');
      assert.equal(posts.length, 2);
    },
  );
}

for (const stage of ['intact', 'rebound', 'running']) {
  test(
    `M26 pinned Dream output rejects a changed store (${stage})`,
    sqlTest,
    async (t) => {
      const { pool, qoder, start, tick, posts, polls } = await dreamWorker(
        t,
        1,
        (r) => Response.json(r),
        (n) =>
          Response.json({
            id: 'drm_1',
            status: 'completed',
            outputs: [
              {
                type: 'memory_store',
                memory_store_id: n === 1 ? 'memstore_first' : 'memstore_other',
              },
            ],
          }),
      );
      const jobId = await start();
      await tick();
      const run = () =>
        reconcileDream({ pool, client: qoder, jobId, accounts: probes(qoder) });
      const read = t.mock.method(qoder, 'listMemories', () => {
        throw Error('interrupted after pinning');
      });
      await assert.rejects(run(), /interrupted after pinning/);
      read.mock.restore();
      const job = () =>
        first(
          pool,
          'SELECT status,provider_id,output_store_id,error FROM dream_jobs WHERE review_id=$1',
          [jobId],
        );
      const pinned = {
        status: 'reconciling',
        provider_id: 'drm_1',
        output_store_id: 'memstore_first',
        error: null,
      };
      assert.deepEqual(await job(), pinned);
      if (stage === 'rebound') {
        await pool.query(
          "UPDATE dream_jobs SET provider_id='broken' WHERE review_id=$1",
          [jobId],
        );
        await tick();
        assert.deepEqual(await job(), {
          ...pinned,
          provider_id: null,
          error: { code: 'invalid_dream_id' },
        });
        await tick();
        assert.deepEqual(await job(), pinned);
      } else if (stage === 'running') {
        await pool.query(
          "UPDATE dream_jobs SET status='running' WHERE review_id=$1",
          [jobId],
        );
      }
      assert.deepEqual(await run(), {
        status: 'failed',
        reason: 'output_changed',
      });
      assert.deepEqual(await job(), {
        ...pinned,
        status: 'failed',
        error: { code: 'output_changed' },
      });
      assert.equal(
        (
          await first(
            pool,
            'SELECT active_store_id FROM memory_bindings WHERE owner_id=$1',
            [U1],
          )
        ).active_store_id,
        'memstore_a',
      );
      assert.equal(posts.length, 1);
      assert.deepEqual(polls, ['drm_1', 'drm_1']);
    },
  );
}

test(
  'M26 promotion rechecks the pinned output under lock after reading the store',
  sqlTest,
  async (t) => {
    const { pool, qoder, start, tick, jobs } = await dreamWorker(t, 1, (r) =>
      Response.json(r),
    );
    const id = await start();
    await tick();
    const list = qoder.listMemories;
    t.mock.method(qoder, 'listMemories', async (store, page) => {
      if (store === 'memstore_drm_1')
        await pool.query(
          "UPDATE dream_jobs SET output_store_id='memstore_first' WHERE review_id=$1",
          [id],
        );
      return list(store, page);
    });
    await tick();
    assert.deepEqual((await jobs(id))[0], {
      status: 'failed',
      provider_id: 'drm_1',
      error: { code: 'output_changed' },
    });
  },
);

function diagnostics(log) {
  return log.mock.calls.map(({ arguments: args }) => {
    assert.equal(args.length, 1);
    const { metric, step, delta, ...details } = JSON.parse(args[0]);
    assert.equal(metric, 'worker_maintenance_errors_total');
    assert.equal(step, 'reconcileDream');
    assert.equal(delta, 1);
    return details;
  });
}

test(
  'M26 pre-send Dream failures fail the review without POST, count once and release U2',
  sqlTest,
  async (t) => {
    const { pool, makeClient, start, tick, posts, jobs } = await dreamWorker(
      t,
      1,
      (r) => Response.json(r),
    );
    const log = t.mock.method(console, 'error', () => {});
    const expected = [];
    for (const [store, session, token] of [
      ['memstore_a', 'invalid session', 'offline'],
      ['invalid store', 'sess_valid', 'offline'],
      ['memstore_a', 'sess_valid', 'offline\r\nprivate header'],
    ]) {
      await pool.query(
        'UPDATE memory_bindings SET active_store_id=$2 WHERE owner_id=$1',
        [U1, store],
      );
      await pool.query(
        'UPDATE agent_sessions SET memory_store_id=$2,qoder_session_id=$3 WHERE owner_id=$1',
        [U1, store, session],
      );
      const id = await start();
      await tick(makeClient(token));
      assert.equal(posts.length, 0);
      assert.deepEqual(await jobs(id), [
        {
          status: 'failed',
          provider_id: null,
          error: { code: 'local_create_error' },
        },
      ]);
      assert.deepEqual(
        await first(pool, 'SELECT state FROM memory_reviews WHERE id=$1', [id]),
        { state: 'failed' },
      );
      expected.push({ code: 'local_create_error' });
      assert.deepEqual(diagnostics(log), expected);
    }
    await pool.query(
      "UPDATE memory_bindings SET active_store_id='memstore_b' WHERE owner_id=$1",
      [U2],
    );
    await seed(pool, 1, U2, 'memstore_b');
    const next = await prepareReview(pool, U2);
    await activate(pool, U2, next.id);
    await tick();
    await tick();
    assert.equal((await jobs(next.id))[0].status, 'promoted');
    assert.equal(posts.length, 1);
    assert.deepEqual(diagnostics(log), expected);
  },
);

function truncatedResponse(code = 'UND_ERR_RES_CONTENT_LENGTH_MISMATCH') {
  const response = new Response(null, { status: 200 });
  response.json = async () => {
    throw new TypeError('terminated', { cause: { code } });
  };
  return response;
}

test(
  'M26 HTTP 200 Undici truncation keeps the receipt until the next successful GET',
  sqlTest,
  async (t) => {
    let code = 'UND_ERR_RES_CONTENT_LENGTH_MISMATCH';
    const { pool, qoder, start, tick, posts, polls, jobs } = await dreamWorker(
      t,
      1,
      (r) => Response.json(r),
      () => code && truncatedResponse(code),
    );
    const log = t.mock.method(console, 'error', () => {});
    const jobId = await start();
    await tick();
    for (code of [
      'UND_ERR_SOCKET',
      'UND_ERR_BODY_TIMEOUT',
      'UND_ERR_HEADERS_TIMEOUT',
      'UND_ERR_CONNECT_TIMEOUT',
      'UND_ERR_ABORTED',
      'UND_ERR_CLOSED',
      'UND_ERR_DESTROYED',
      'UND_ERR_RES_CONTENT_LENGTH_MISMATCH',
    ]) {
      await assert.rejects(qoder.getDream('drm_1'), {
        code: 'connection_failed',
      });
      assert.deepEqual(await reconcileDream({ pool, client: qoder, jobId }), {
        status: 'running',
        reason: 'poll_unavailable',
      });
    }
    await tick();
    assert.deepEqual(await jobs(jobId), [
      { status: 'running', provider_id: 'drm_1', error: null },
    ]);
    code = undefined;
    await tick();
    assert.equal((await jobs(jobId))[0].status, 'promoted');
    assert.equal(posts.length, 1);
    assert.deepEqual(polls.slice(-2), ['drm_1', 'drm_1']);
    assert.deepEqual(diagnostics(log), []);
  },
);

test(
  'M26 listDreams counts only non-transport errors and recovers without repeating POST',
  sqlTest,
  async (t) => {
    let list;
    const { makeClient, start, tick, posts, jobs } = await dreamWorker(
      t,
      1,
      () => {
        throw new TypeError('private post-dispatch failure');
      },
      undefined,
      () => list?.(),
    );
    const log = t.mock.method(console, 'error', () => {});
    const id = await start();
    const pending = async (client) => {
      await tick(client);
      assert.deepEqual(await jobs(id), [
        { status: 'unconfirmed', provider_id: null, error: null },
      ]);
      assert.equal(posts.length, 1);
    };
    await pending();
    list = () => truncatedResponse();
    await pending();
    list = () => new Response(null, { status: 503 });
    await pending();
    assert.deepEqual(diagnostics(log), []);
    await pending(makeClient('offline\nprivate header'));
    const expected = [{ code: 'local_lookup_error' }];
    assert.deepEqual(diagnostics(log), expected);
    for (const code of [
      'UND_ERR_INVALID_ARG',
      'UND_ERR_INVALID_RETURN_VALUE',
      'UND_ERR_NOT_SUPPORTED',
    ]) {
      list = () => {
        throw new TypeError('private header', { cause: { code } });
      };
      await pending();
      expected.push({ code: 'local_lookup_error' });
      assert.deepEqual(diagnostics(log), expected);
    }
    list = () => new Response('private malformed JSON', { status: 200 });
    await pending();
    expected.push({ code: 'invalid_response', status: 200 });
    assert.deepEqual(diagnostics(log), expected);
    list = undefined;
    await tick();
    await tick();
    assert.equal((await jobs(id))[0].status, 'promoted');
    assert.equal(posts.length, 1);
    assert.deepEqual(diagnostics(log), expected);
  },
);

test(
  'M26 ManagedQoder propagates local fetch TypeErrors, logs safely and frees the workspace',
  sqlTest,
  async (t) => {
    let failure = new TypeError('Invalid header: private value', {
      cause: { code: 'UND_ERR_INVALID_ARG' },
    });
    const { start, qoder, tick, jobs, posts } = await dreamWorker(
      t,
      1,
      (r) => Response.json(r),
      () => {
        throw failure;
      },
    );
    const jobId = await start();
    await tick();
    const log = t.mock.method(console, 'error', () => {});
    await assert.rejects(qoder.getDream('drm_1'), (error) => error === failure);
    await tick();
    assert.deepEqual(
      log.mock.calls.map((call) => JSON.parse(call.arguments[0])),
      [
        {
          metric: 'worker_maintenance_errors_total',
          step: 'reconcileDream',
          delta: 1,
        },
      ],
    );
    assert.deepEqual((await jobs(jobId))[0], {
      status: 'failed',
      provider_id: 'drm_1',
      error: { code: 'local_poll_error' },
    });
    failure = new TypeError('fetch failed');
    const next = await start();
    await tick();
    await tick();
    assert.equal((await jobs(next))[0].status, 'failed');
    assert.equal(log.mock.callCount(), 2);
    assert.equal(posts.length, 2);
  },
);

test(
  'M26 ManagedQoder retries transport failures before and after HTTP 200 and reports malformed JSON',
  sqlTest,
  async (t) => {
    let failure, body;
    const { pool, qoder, start, tick, posts, polls, jobs } = await dreamWorker(
      t,
      1,
      (r) => Response.json(r),
      () => {
        if (!failure) return;
        if (!body) throw failure;
        const response = new Response(null, { status: 200 });
        response.json = async () => {
          throw failure;
        };
        return response;
      },
    );
    const jobId = await start();
    await tick();
    const run = () => reconcileDream({ pool, client: qoder, jobId });
    const reset = new TypeError('fetch failed', {
      cause: { code: 'ECONNRESET' },
    });
    const log = t.mock.method(console, 'error', () => {});
    for ([body, failure] of [
      [false, reset],
      [true, new DOMException('timeout', 'TimeoutError')],
      [true, reset],
      [
        true,
        new TypeError('terminated', { cause: { code: 'UND_ERR_SOCKET' } }),
      ],
    ]) {
      await assert.rejects(qoder.getDream('drm_1'), {
        name: 'QoderError',
        code: 'connection_failed',
      });
      assert.deepEqual(await run(), {
        status: 'running',
        reason: 'poll_unavailable',
      });
    }
    failure = new SyntaxError('private body');
    await assert.rejects(run(), {
      name: 'QoderError',
      code: 'invalid_response',
      status: 200,
    });
    await tick();
    assert.deepEqual(
      log.mock.calls.map((call) => JSON.parse(call.arguments[0])),
      [
        {
          metric: 'worker_maintenance_errors_total',
          step: 'reconcileDream',
          delta: 1,
          status: 200,
        },
      ],
    );
    failure = null;
    await tick();
    assert.equal((await jobs(jobId))[0].status, 'promoted');
    assert.equal(posts.length, 1);
    assert.deepEqual(polls, Array(11).fill('drm_1'));
  },
);

test(
  'M26 getDream surfaces local validation errors and retries only transient failures',
  sqlTest,
  async (t) => {
    const { pool, qoder, start, tick, posts } = await dreamWorker(t, 1, (r) =>
      Response.json(r),
    );
    const jobId = await start();
    await tick();
    let failure;
    const poll = t.mock.method(qoder, 'getDream', () => {
      throw failure;
    });
    const run = () => reconcileDream({ pool, client: qoder, jobId });
    for (failure of [
      Error('local failure'),
      Object.assign(Error(), { status: 501 }),
    ])
      await assert.rejects(run(), (error) => error === failure);
    for (failure of [
      ...[408, 429, 500, 502, 503, 504].map((status) => ({ status })),
      new DOMException('abort', 'AbortError'),
      new DOMException('timeout', 'TimeoutError'),
      new TypeError('fetch failed', { cause: { code: 'ECONNRESET' } }),
      Object.assign(Error('reset'), { code: 'EPIPE' }),
      { code: 'connection_failed' },
    ])
      assert.deepEqual(await run(), {
        status: 'running',
        reason: 'poll_unavailable',
      });
    failure = new TypeError('Invalid drm_ identifier');
    await assert.rejects(run(), (error) => error === failure);
    poll.mock.restore();
    await tick();
    assert.equal(posts.length, 1);
  },
);

test(
  'M26 getDream 503 after reconciliation retries only GET and completes on next tick',
  sqlTest,
  async (t) => {
    const log = t.mock.method(console, 'error', () => {});
    const { pool, start, tick, posts, polls, jobs } = await dreamWorker(
      t,
      1,
      () => new Response(null, { status: 502 }),
      (n) => (n === 1 ? new Response(null, { status: 503 }) : undefined),
    );
    const id = await start();
    await tick();
    assert.equal((await jobs(id))[0].status, 'unconfirmed');
    await tick();
    assert.equal((await jobs(id))[0].provider_id, 'drm_1');
    await tick();
    assert.equal((await jobs(id))[0].status, 'running');
    assert.deepEqual(polls, ['drm_1']);
    await tick();
    assert.equal(
      (await first(pool, 'SELECT state FROM memory_reviews WHERE id=$1', [id]))
        .state,
      'promoted',
    );
    assert.deepEqual(polls, ['drm_1', 'drm_1']);
    assert.equal(posts.length, 1);
    assert.equal(log.mock.callCount(), 0);
  },
);

test(
  'M26 S09 frozen, isolated 205 sessions, uncertain batch two and concurrent resume',
  sqlTest,
  async (t) => {
    const pool = await makeDb(t),
      client = provider();
    await seed(pool);
    for (const [owner, status, allowed, revoked, gen] of [
      [U1, 'running', true, null, 0],
      [U1, 'succeeded', true, new Date(), 0],
      [U1, 'succeeded', true, null, 1],
      [U1, 'succeeded', false, null, 0],
      [U2, 'succeeded', true, null, 0],
    ]) {
      const id = crypto.randomUUID();
      await pool.query(
        "INSERT INTO tasks(id,owner_id,type,status,input_snapshot) VALUES($1,$2,'styling',$3,'{}')",
        [id, U1, status],
      );
      await pool.query(
        "INSERT INTO agent_sessions(task_id,owner_id,qoder_session_id,agent_version,memory_store_id,review_allowed,revoked_at,store_generation) VALUES($1,$2,$3,1,'store-a',$4,$5,$6)",
        [id, owner, 'skip' + id, allowed, revoked, gen],
      );
    }
    await pool.query(
      "UPDATE tasks SET created_at='2020-01-01', updated_at='2020-01-02'",
    );
    const args = await prepare(pool, client);
    const { manifest } = await first(
      pool,
      'SELECT manifest FROM memory_reviews',
    );
    assert.equal(manifest.total, 210);
    assert.deepEqual(manifest.skipped, {
      running: 1,
      deleted: 1,
      unauthorized: 1,
      crossOwner: 1,
      historicalStore: 1,
      unindexed: 0,
      failed: 0,
      duplicate: 0,
    });
    await seed(pool, 1);
    const create = client.createDream;
    client.createDream = (...a) => {
      const remote = create(...a);
      if (remote.id === 'drm_2') throw Error('timeout');
      return remote;
    };
    assert.equal((await startDream(args)).batch, 1);
    assert.equal((await advance(args)).status, 'queued');
    await Promise.all([advance(args), advance(args)]);
    assert.equal((await advance(args)).status, 'unconfirmed');
    const lookupDream = (j) => ({
      id: 'drm_2',
      reviewId: j.review_id,
      inputDigest: j.input_digest,
    });
    await advance({ ...args, lookupDream });
    await advance(args);
    await advance(args);
    const p = await first(pool, 'SELECT * FROM preferences WHERE owner_id=$1', [
      U1,
    ]);
    client.createMemory('output-drm_3', {
      path: 'preferences/profile.md',
      content: profileDocument(p),
    });
    await confirmPreference(
      pool,
      U1,
      proposePreference('以后通勤别推窄肩', { profileRev: 0 }),
    );
    const result = await advance(args);
    assert.equal(result.status, 'promoted');
    assert.equal(result.coverage.profileRev, 1);
    assert.equal((await advance(args)).status, 'promoted');
    assert.deepEqual(
      client.submits.map((x) => x.length),
      [100, 100, 5],
    );
    assert.equal(new Set(client.submits.flat()).size, 205);
    assert.ok(client.submits.flat().every((id) => id.startsWith('sess_')));
    assert.equal((await readContext(pool, U2)).memoryStoreId, 'store-b');
    const jobs = await rows(
      pool,
      'SELECT * FROM dream_jobs ORDER BY batch_index',
    );
    assert.ok(
      jobs.every(
        (j) => j.input_digest && j.provider_id && j.proof.proof.length === 2,
      ),
    );
  },
);
test(
  'S09 leaked canary or unsupported inference never changes active',
  sqlTest,
  async (t) => {
    const pool = await makeDb(t),
      client = provider();
    await seed(pool, 1);
    const args = await prepare(pool, client);
    await startDream(args);
    const list = client.listMemories;
    client.listMemories = (s) =>
      s === 'probe1' ? { items: client.items('probe2') } : list(s);
    assert.equal((await advance(args)).reason, 'canary_leak');
    client.listMemories = list;
    const other = await prepare(pool, client);
    await startDream(other);
    client.createMemory('output-drm_2', {
      path: 'inferred',
      content: 'counterfactual',
    });
    assert.equal((await advance(other)).reason, 'unsupported_evidence');
    assert.equal((await readContext(pool, U1)).memoryStoreId, 'store-a');
  },
);
test(
  'M27 deletion while running, artifacts cleared, cleanup barrier and clean rerun',
  sqlTest,
  async (t) => {
    const pool = await makeDb(t),
      client = provider();
    await seed(pool, 1);
    const id = crypto.randomUUID();
    await pool.query(
      "INSERT INTO wear_feedback(id,owner_id,outfit_version_id,actually_worn,consent_to_memory,comment) VALUES($1,$2,gen_random_uuid(),true,true,'removed-secret')",
      [id, U1],
    );
    for (const kind of ['report', 'summary', 'cache'])
      await pool.query(
        "INSERT INTO style_artifacts VALUES($1,gen_random_uuid(),$2,'{}')",
        [U1, kind],
      );
    const args = await prepare(pool, client);
    await startDream(args);
    for (const store of ['store-a', 'output-drm_1'])
      client.createMemory(store, {
        path: 'derived',
        content: 'removed-secret',
      });
    assert.equal((await forget(pool, U1, id)).deletionGeneration, 1);
    assert.equal((await rows(pool, 'SELECT * FROM style_artifacts')).length, 0);
    assert.equal((await readContext(pool, U1)).memoryStoreId, undefined);
    assert.equal(
      (await cleanWithdrawn(args)).status,
      'cleanup_pending_verification',
    );
    assert.equal((await advance(args)).reason, 'withdrawn');
    assert.equal((await cleanWithdrawn(args)).status, 'ready');
    assert.ok(client.versions.every((v) => v.redacted));
    assert.ok(!JSON.stringify([...client.stores]).includes('removed-secret'));
    assert.equal((await prepareReview(pool, U1)).scope.cloud.eligible, 0);
    await seed(pool, 1);
    await pool.query(
      'UPDATE agent_sessions SET store_generation=1 WHERE qoder_session_id NOT IN (SELECT jsonb_array_elements_text(session_ids) FROM dream_jobs)',
    );
    const rerun = await prepare(pool, client);
    await startDream(rerun);
    assert.equal((await advance(rerun)).status, 'promoted');
    assert.equal((await readContext(pool, U1)).feedback.length, 0);
    assert.ok(!JSON.stringify([...client.stores]).includes('removed-secret'));
  },
);
import {
  cardReply,
  registerStyleRoutes,
  buildReport,
  localSummary,
} from './integration-manifest.mjs';
import { atomic } from './sql.mjs';
test(
  'K routes, idempotent transaction and report invalidation',
  sqlTest,
  async (t) => {
    const pool = await makeDb(t),
      routes = new Map();
    const draft = proposePreference('以后通勤别推窄肩', { profileRev: 0 });
    registerStyleRoutes({
      pool,
      route: (m, path, f) => routes.set(m + path, f),
      config: {},
      idempotent: (req, reply, work) => atomic(pool, work),
      resolveConfirmation: (_, owner, action, token) =>
        owner === U1 && action === 'preference' && token === 'trusted'
          ? draft
          : null,
      fail: (status) => {
        throw Error(String(status));
      },
    });
    const request = { user: { id: U1 }, body: { confirmation: 'trusted' } };
    const commit = routes.get('POST/profile/preferences');
    await assert.rejects(commit({ ...request, user: { id: U2 } }), /403/);
    await commit(request);
    const profile = await routes.get('GET/profile')(request);
    assert.equal(profile.rules.length, 1);
    assert.ok(!profile.memoryStoreId);
    const report = await buildReport(pool, U1, {}, () => ({
      events: [],
      garments: [],
      periodStart: '2026-09-01',
      periodEnd: '2026-11-30',
      timezone: 'Asia/Shanghai',
    }));
    const getReport = routes.get('GET/reports/:id');
    const query = { ...request, params: { id: report.id } };
    assert.equal((await getReport(query)).kind, 'ReportCard');
    assert.equal(cardReply('turn', [report]).blocks[0].type, 'ReportCard');
    await assert.rejects(getReport({ ...query, user: { id: U2 } }), /404/);
    await forget(pool, U1, draft.id);
    await assert.rejects(getReport(query), /404/);
  },
);
test(
  'E-Dream same cutoff, conflict, deleted event and foreign evidence, exact local recall',
  sqlTest,
  async (t) => {
    const pool = await makeDb(t),
      client = provider();
    await seed(pool);
    const draft = proposePreference('以后通勤别推窄肩', { profileRev: 0 });
    await confirmPreference(pool, U1, draft);
    for (const [owner, note, deleted] of [
      [U1, 'confirmed', false],
      [U1, 'removed', true],
      [U2, 'foreign', false],
    ]) {
      await pool.query(
        "INSERT INTO wear_feedback(id,owner_id,outfit_version_id,actually_worn,consent_to_memory,comment,deleted_at,created_at) VALUES(gen_random_uuid(),$1,gen_random_uuid(),true,true,$2,CASE WHEN $3 THEN now() END,'2020-02-01')",
        [owner, note, deleted],
      );
    }
    const args = await prepare(pool, client);
    const ctx = await readContext(pool, U1);
    const local = localSummary(U1, ctx);
    assert.equal(local.evidenceRefs.length, 1);
    assert.equal(ctx.feedback[0].comment, 'confirmed');
    assert.deepEqual(local.excludes, ['narrow_shoulder']);
    await startDream(args);
    await advance(args);
    await advance(args);
    await advance(args);
    await advance(args);
    client.createMemory('output-drm_3', {
      path: 'inferred',
      content: 'prefers narrow shoulders',
    });
    assert.equal((await advance(args)).reason, 'unsupported_evidence');
    assert.equal(client.submits.flat().length, 205);
    assert.equal((await readContext(pool, U1)).memoryStoreId, 'store-a');
    assert.equal(
      (await first(pool, 'SELECT manifest FROM memory_reviews')).manifest.local
        .authorizedFeedback,
      1,
    );
  },
);
