import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { migrate, one } from '../../packages/db/index.mjs';
import { Worker, dreamMessages } from '../../apps/worker/runtime.mjs';
import { dispatchDueSchedules } from '../../apps/worker/schedule-dispatch.mjs';
import { startDream } from '../../packages/qoder/memory.mjs';
import { JustOneApiClient, JustOneApiService, PostgresJustOneCacheStore, withSearchBudget } from '../../packages/justoneapi/index.mjs';

test('balance failure trips a shared circuit, cached hits remain usable', async () => {
  let requests = 0;
  const service = new JustOneApiService({client:new JustOneApiClient({
    apiKey:randomUUID(),
    fetchImpl:async () => Response.json(++requests === 1 ? {code:0,data:{notes:[]}} : {code:601}),
  })});
  await service.searchNotes({keyword:'通勤'});
  await assert.rejects(service.searchTaobaoProducts({keyword:'夹克'}),{code:'justoneapi_insufficient_balance'});
  await assert.rejects(service.searchNotes({keyword:'大衣'}),{code:'source_cooldown'});
  assert.equal((await service.searchNotes({keyword:' 通勤 '})).cached,true);
  assert.equal(requests,2);
});

const database = process.env.TEST_DATABASE_URL;
test('real PostgreSQL history, schedule dispatch and durable attempt budgets', {skip:!database}, async t => {
  const schema = 'test_lumi_' + randomUUID().replaceAll('-','');
  const admin = new pg.Pool({connectionString:database});
  const pool = new pg.Pool({connectionString:database, options:'-c search_path='+schema});
  await admin.query('CREATE SCHEMA '+schema);
  t.after(async ()=>{
    await pool.end();
    await admin.query('DROP SCHEMA '+schema+' CASCADE');
    await admin.end();
  });
  await migrate(pool);
  const owner = randomUUID(), other = randomUUID();
  for (const id of [owner,other])
    await pool.query('INSERT INTO users(id,identity_subject) VALUES($1,$2)',[id,id]);
  const worker = new Worker({pool, config:{}});
  await t.test('125 conversations, owner isolation, incremental scope, native batches',async ()=>{
    await pool.query(`INSERT INTO tasks(id,owner_id,type,status,input_snapshot,updated_at)
      SELECT gen_random_uuid(),$1,'styling','succeeded',jsonb_build_object('message','通勤 '||n),now()-n*interval '1 day'
      FROM generate_series(0,124) n`,[owner]);
    await pool.query(`INSERT INTO tasks(id,owner_id,type,status,input_snapshot) VALUES
      (gen_random_uuid(),$1,'styling','succeeded','{"message":"other"}'),
      (gen_random_uuid(),$2,'styling','succeeded','{"message":"private","scope":"session_only"}')`,[other,owner]);
    assert.equal((await dreamMessages(pool,owner,'full_history')).length,125);
    assert.equal((await dreamMessages(pool,owner,'incremental_weekly')).length,7);
    await pool.query(`INSERT INTO tasks(id,owner_id,type,input_snapshot) VALUES(gen_random_uuid(),$1,'dream_review','{"scope":"full_history"}')`,[owner]);
    await worker.runOnce();
    const task = await one(pool,"SELECT * FROM tasks WHERE type='dream_review'");
    assert.equal(task.status,'succeeded',JSON.stringify(task.error));
    assert.equal((await one(pool,'SELECT count(*)::int AS n FROM memory_entries')).n,125);
    await pool.query("INSERT INTO memory_bindings(owner_id,active_store_id) VALUES($1,'memstore_old')",[owner]);
    await pool.query(`INSERT INTO agent_sessions(task_id,owner_id,qoder_session_id,agent_version,memory_store_id)
      SELECT id,owner_id,'sess_'||id,1,'memstore_old' FROM tasks WHERE type='styling'`);
    const seen = new Set();
    const client = {createDream:async (store,ids)=>{
      for (const id of ids) { assert.ok(!seen.has(id)); seen.add(id); }
      return {id:'drm_'+randomUUID()};
    }};
    await startDream({pool,owner,client});
    assert.equal(seen.size,100);
    await pool.query("UPDATE dream_jobs SET status='promoted',output_store_id='memstore_new'");
    await pool.query("UPDATE memory_bindings SET active_store_id='memstore_new'");
    await startDream({pool,owner,client});
    assert.equal(seen.size,125);
  });
  await t.test('two schedulers enqueue one daily briefing and skip paused plans',async ()=>{
    await pool.query(`INSERT INTO schedules(id,owner_id,kind,title,goal,cron_or_rule,timezone,next_run_at,paused)
      SELECT gen_random_uuid(),$1,'daily_outfit','daily','daily','07:00','Asia/Shanghai',now()-interval '1 hour',paused
      FROM unnest(array[true,false]) paused`,[owner]);
    const counts = await Promise.all([dispatchDueSchedules(pool),dispatchDueSchedules(pool)]);
    assert.equal(counts[0]+counts[1],1);
    await worker.runOnce();
    const task = await one(pool,"SELECT * FROM tasks WHERE type='proactive_daily'");
    assert.equal(task.status,'succeeded',JSON.stringify(task.error));
    assert.equal((await one(pool,'SELECT count(*)::int AS n FROM schedule_runs')).n,1);
    assert.equal(await dispatchDueSchedules(pool),0);
  });
  await t.test('a due weekly buyer records degraded results and makes no follow-up call after 601', async () => {
    let attempts = 0;
    const justoneapi = new JustOneApiService({
      client: new JustOneApiClient({
        apiKey: randomUUID(),
        fetchImpl: async () => {
          attempts++;
          return Response.json({code:601});
        },
      }),
      cacheStore: new PostgresJustOneCacheStore(pool),
    });
    const schedule = await one(pool, `INSERT INTO schedules(id,owner_id,kind,title,goal,cron_or_rule,timezone,next_run_at)
      VALUES(gen_random_uuid(),$1,'weekly_buyer','buyer','buyer','FRI 18:00','Asia/Shanghai',now()-interval '1 hour')
      RETURNING id`, [owner]);
    assert.equal(await dispatchDueSchedules(pool), 1);
    await new Worker({pool,justoneapi}).runOnce();
    const run = await one(pool,'SELECT * FROM schedule_runs WHERE schedule_id=$1',[schedule.id]);
    assert.match(run.summary,/余额不足/);
    assert.equal(attempts,1);
  });
  await t.test('task cap survives worker restart',async ()=>{
    await pool.query("DELETE FROM justoneapi_cache WHERE key='blocked:justoneapi'");
    const client = {searchNotes:async ()=>({code:0,data:{notes:[]}})};
    const query = keyword => withSearchBudget(owner,1,()=>new JustOneApiService({
      client, cacheStore:new PostgresJustOneCacheStore(pool),
    }).searchNotes({keyword},{ownerId:owner}));
    await query('a');
    assert.equal((await query('a')).cached,true);
    await assert.rejects(query('b'),{code:'search_task_limit'});
  });
});
