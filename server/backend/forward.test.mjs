import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { ensureUser, migrate, one, transaction } from '../../packages/db/index.mjs';
import { ForwardQoder } from '../../packages/qoder/forward.mjs';
import { forwardDreamStep } from '../../packages/qoder/forward-dream.mjs';
import { queueMemory } from '../../apps/api/app.mjs';
import { dreamMessages } from '../../apps/worker/runtime.mjs';
import { syncMemoryJobs } from '../../packages/qoder/memory.mjs';
import { syncForwardSchedules, triggerPolicy } from '../../apps/worker/forward-schedule.mjs';
import { dispatchDueSchedules } from '../../apps/worker/schedule-dispatch.mjs';

const principal = { type: 'identity_template', identity_id: 'idn_user', template_id: 'tmpl_lumi' };
const sessions = { type: 'sessions', session_ids: ['sess_allowed'] };

test('Forward Dream pins the default before POST and uses mutually exclusive inputs', async () => {
  const writes = [];
  const client = new ForwardQoder({
    accessToken: randomUUID(),
    templateId: principal.template_id,
    fetchImpl: async (url, init) => {
      assert.ok(url.startsWith('https://api.qoder.com.cn/api/v1/forward/'));
      if (init.method === 'POST') {
        assert.ok(url.endsWith('/dreams'));
        writes.push(JSON.parse(init.body));
        return Response.json({ id: 'drm_result' });
      }
      return Response.json({
        data: [
          {
            ...principal,
            system_managed: true,
            status: 'active',
            memory_store_id: 'memstore_current',
          },
        ],
      });
    },
  });
  const submit = (store, ids = sessions.session_ids) => client.dream('idn_user', ids, store, 'job');
  await assert.rejects(submit('memstore_old'), /changed/);
  await assert.rejects(submit('memstore_current', []), TypeError);
  await assert.rejects(
    submit(
      'memstore_current',
      Array.from({ length: 101 }, () => 'sess_' + randomUUID()),
    ),
    TypeError,
  );
  await submit('memstore_current');
  assert.equal(writes.length, 1);
  assert.deepEqual(writes[0].inputs, [principal, sessions]);
  assert.ok(writes[0].instructions.startsWith('[MUSE:job]'));
  assert.throws(() =>
    client.verifySession(
      { id: 'sess_allowed', identity_id: 'idn_other', template: { id: 'tmpl_lumi' } },
      'idn_user',
    ),
  );
});

test('Forward preserves local schedule weekday, timezone and intervals', () => {
  const schedule = { kind: 'daily_outfit', timezone: 'Asia/Shanghai' };
  assert.deepEqual(triggerPolicy({ ...schedule, cron_or_rule: 'FRI 07:05' }), {
    type: 'cron',
    expression: '5 7 * * 5',
    timezone: 'Asia/Shanghai',
  });
  assert.deepEqual(triggerPolicy({ ...schedule, cron_or_rule: 'every_6h' }), {
    type: 'interval',
    expression: 'PT6H',
  });
});

test('closing a Forward turn releases a pending SSE read even when fetch ignores abort', {timeout: 2000}, async () => {
  let cancelled = false;
  const client = new ForwardQoder({
    templateId: 'tmpl_lumi',
    accessToken: randomUUID(),
    fetchImpl: async () => new Response(new ReadableStream({
      cancel() {
        cancelled = true;
        return new Promise(() => {});
      },
    }), { headers: { 'Content-Type': 'text/event-stream' } }),
  });
  const connection = await client.connectEvents('sess_pending');
  const pending = connection.events.next();
  connection.close();
  assert.equal((await pending).done, true);
  assert.equal(cancelled, true);
});

const database = process.env.TEST_DATABASE_URL;
test(
  'Forward reconciliation and schedule rollback in PostgreSQL',
  { skip: !database },
  async (suite) => {
    const schema = 'test_forward_' + randomUUID().replaceAll('-', '');
    const admin = new pg.Pool({ connectionString: database });
    const pool = new pg.Pool({ connectionString: database, options: '-c search_path=' + schema });
    await admin.query('CREATE SCHEMA ' + schema);
    suite.after(async () => {
      await pool.end();
      await admin.query('DROP SCHEMA ' + schema + ' CASCADE');
      await admin.end();
    });
    await migrate(pool);
    const owner = randomUUID(),
      other = randomUUID();
    await ensureUser(pool, owner);
    await ensureUser(pool, other);
    await pool.query(
      "INSERT INTO forward_identities(owner_id,identity_id,template_id,active_store_id) VALUES($1,'idn_user','tmpl_lumi','memstore_old')",
      [owner],
    );
    await suite.test(
      'lost receipt, mismatched sessions, wrong mount and promotion without replay',
      async () => {
        const qoder = { mode: 'forward', templateId: 'tmpl_lumi' };
        for (const [user, sid, input] of [
          [owner, 'sess_allowed', { qoder, message: '我的通勤搭配代号是什么？' }],
          [other, 'sess_other', { qoder }],
          [owner, 'sess_legacy', { message: '旧衣橱记录' }],
          [owner, 'sess_private', { qoder, scope: 'session_only' }],
          [owner, 'sess_declined', { qoder, consent_to_memory: false }],
        ]) {
          const taskId = randomUUID();
          await pool.query(
            "INSERT INTO tasks(id,owner_id,type,status,input_snapshot) VALUES($1,$2,'styling','succeeded',$3)",
            [taskId, user, input],
          );
          await pool.query(
            'INSERT INTO agent_sessions(task_id,owner_id,qoder_session_id,agent_version) VALUES($1,$2,$3,1)',
            [taskId, user, sid],
          );
        }
        const task = await one(
          pool,
          "INSERT INTO tasks(id,owner_id,type,status,input_snapshot,confirmed_at) VALUES($1,$2,'dream_review','running','{}',now()) RETURNING *",
          [randomUUID(), owner],
        );
        const receipt = {
          id: 'drm_result',
          status: 'completed',
          inputs: [principal, sessions],
          outputs: [{ type: 'memory_store', memory_store_id: 'memstore_new' }],
        };
        let posts = 0,
          mount = 'memstore_old';
        const client = new ForwardQoder({ templateId: 'tmpl_lumi', accessToken: randomUUID() });
        client.getSession = async (id) => ({
          id,
          template: { id: 'tmpl_lumi' },
          identity_id: 'idn_user',
        });
        client.defaultStore = async () => mount;
        client.listMemories = async () => ({ data: [] });
        client.createMemory = async (store) => assert.equal(store, 'memstore_new');
        client.request = async (path, options) => {
          if (options?.method === 'POST') {
            posts++;
            assert.deepEqual(options.body.inputs, receipt.inputs);
            receipt.instructions = options.body.instructions;
            throw Object.assign(new Error('lost receipt'), { uncertain: true });
          }
          assert.ok(path.startsWith('/dreams?'));
          return { data: [receipt] };
        };
        client.getDream = async () => receipt;
        const step = () => forwardDreamStep(pool, client, task);
        assert.equal(await step(), 'waiting');
        receipt.inputs = [principal, { type: 'sessions', session_ids: ['sess_other'] }];
        await assert.rejects(step(), /receipt/);
        receipt.inputs = [principal, sessions];
        await assert.rejects(step(), /mounted default/);
        assert.equal((await dreamMessages(pool, owner, 'full_history')).length, 2);
        mount = 'memstore_new';
        assert.equal(await step(), 'completed');
        const local = await dreamMessages(pool, owner, 'full_history');
        assert.deepEqual(local.map(row => row.text), ['旧衣橱记录']);
        assert.equal(await step(), 'completed');
        assert.equal(posts, 1);
        const binding = await one(pool, 'SELECT * FROM forward_identities WHERE owner_id=$1', [
          owner,
        ]);
        assert.equal(binding.active_store_id, 'memstore_new');
        assert.equal(binding.generation, 1);
      },
    );
    await suite.test(
      'pending preference writes cannot switch providers after rollback',
      async () => {
        await transaction(pool, async (db) => {
          await queueMemory(db, owner, 'preferences', 'forward');
          await queueMemory(db, owner, 'preferences', 'managed');
        });
        const client = {
          templateId: 'tmpl_lumi',
          listMemories: async () => ({ data: [] }),
          createMemory: async (store) => assert.equal(store, 'memstore_new'),
        };
        await syncMemoryJobs({ pool, client });
        const jobs = (
          await pool.query(
            'SELECT resource_key,generation,state FROM memory_sync_jobs ORDER BY resource_key',
          )
        ).rows;
        assert.deepEqual(jobs, [
          { resource_key: 'forward:preferences', generation: 1, state: 'done' },
          { resource_key: 'preferences', generation: 0, state: 'queued' },
        ]);
      },
    );
    await suite.test(
      'native dispatch is delivered once, then archived before Managed dispatch',
      async () => {
        const id = randomUUID();
        await pool.query(
          `INSERT INTO schedules(id,owner_id,kind,title,goal,cron_or_rule,timezone,next_run_at)
      VALUES($1,$2,'daily_outfit','Test','Test','07:00','UTC',now())`,
          [id, owner],
        );
        const remote = { ...principal, id: 'sched_test', metadata: { muse_binding: id + ':0' } };
        const run = {
          ...principal,
          id: 'srun_once',
          schedule_id: remote.id,
          status: 'completed',
          trigger_context: { type: 'schedule' },
        };
        const client = {
          templateId: 'tmpl_lumi',
          request: async (path, options) => {
            if (path.startsWith('/schedules?')) return { data: [remote] };
            if (path.startsWith('/schedule_runs?')) return { data: [run] };
            if (path === '/schedules/sched_test/archive' && options.method === 'POST')
              remote.archived_at = new Date();
            return remote;
          },
        };
        const sync = (mode) =>
          syncForwardSchedules(pool, client, { qoderMode: mode, schedulerEnabled: true });
        await sync('forward');
        assert.equal(await dispatchDueSchedules(pool), 0);
        await sync('forward');
        await sync('forward');
        assert.equal(
          (await one(pool, 'SELECT count(*)::int AS total FROM tasks WHERE schedule_id=$1', [id]))
            .total,
          1,
        );
        await sync('managed');
        assert.ok(remote.archived_at);
        assert.equal(
          (await one(pool, 'SELECT count(*)::int AS total FROM forward_schedules')).total,
          0,
        );
      },
    );
  },
);
