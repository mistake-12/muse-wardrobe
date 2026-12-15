import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { migrate, one, transaction } from '../db/index.mjs';
import { Worker } from '../../apps/worker/runtime.mjs';
import { enqueueInspiration } from '../inspiration/enqueue.mjs';
import { inspirationInput } from '../inspiration/domain.mjs';
import { productInput } from '../products/domain.mjs';
import {
  JustOneApiService,
  createJustOneInspirationProvider,
  createOfflineJustOneApiClient,
  PostgresJustOneCacheStore,
} from './index.mjs';

const database = process.env.TEST_DATABASE_URL;
test(
  'Postgres cache, atomic quotas and synchronous worker settlement across both platforms',
  { skip: !database },
  async (t) => {
    const schema = 'test_gateway_' + randomUUID().replaceAll('-', '');
    const admin = new pg.Pool({ connectionString: database });
    const pool = new pg.Pool({
      connectionString: database,
      options: '-c search_path=' + schema,
    });
    t.after(async () => {
      await pool.end();
      await admin.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
      await admin.end();
    });
    await admin.query('CREATE SCHEMA ' + schema);
    await migrate(pool);
    const owner = randomUUID();
    await pool.query('INSERT INTO users(id,identity_subject) VALUES($1,$2)', [
      owner,
      owner,
    ]);
    const store = new PostgresJustOneCacheStore(pool);
    await store.init();
    const { searchNotes, searchTaobaoProducts } =
      createOfflineJustOneApiClient();
    const client = { searchNotes, searchTaobaoProducts };
    const options = {
      cacheStore: store,
      client,
      dailyLimit: 2,
      monthlyLimit: 3,
    };
    const service = new JustOneApiService(options);
    const config = {
      sourceProvider: 'justoneapi',
      inspirationEnabled: true,
      inspirationDailyLimit: 0,
      inspirationSearchLimit: 0,
      productSearchLimit: 0,
    };
    for (const input of [
      inspirationInput({ action: 'search', style_id: 'city' }, owner),
      productInput({ keyword: '风衣' }, owner),
    ]) {
      const worker = new Worker({
        pool,
        config,
        inspiration: createJustOneInspirationProvider(service),
      });
      if (input.platform === 'taobao') {
        worker.justoneapi = service;
        worker.inspiration = null;
      }
      const { task_id } = await transaction(pool, (db) =>
        enqueueInspiration(db, input, owner, config),
      );
      await worker.runOnce();
      const task = await one(pool, 'SELECT * FROM tasks WHERE id=$1', [
        task_id,
      ]);
      assert.equal(task.status, 'succeeded', JSON.stringify(task.error));
      assert.equal(
        task.result.kind,
        input.platform === 'taobao'
          ? 'product_search_result'
          : 'inspiration_result',
      );
      const op = await one(
        pool,
        'SELECT * FROM provider_operations WHERE task_id=$1',
        [task_id],
      );
      assert.equal(op.provider, 'justoneapi');
      assert.equal(op.state, 'done');
      const ledger = await one(
        pool,
        'SELECT * FROM usage_ledger WHERE task_id=$1',
        [task_id],
      );
      assert.equal(ledger.provider, 'justoneapi');
      assert.equal(ledger.unit, 'calls');
      assert.equal(ledger.state, 'completed');
      assert.equal(Number(ledger.settled), 1);
      const disabled = new JustOneApiService({
        cacheStore: new PostgresJustOneCacheStore(pool),
      });
      assert.equal(
        (
          await createJustOneInspirationProvider(disabled).submit(
            'search',
            input.params,
            input.platform,
            { ownerId: owner, scope: input.cache_key },
          )
        ).result.cached,
        true,
      );
    }
    await assert.rejects(
      service.searchNotes({ keyword: 'extra' }, { ownerId: owner }),
      { code: 'justoneapi_daily_limit' },
    );
    const others = await Promise.allSettled(
      ['alice', 'bob'].map((ownerId) =>
        new JustOneApiService({
          ...options,
          cacheStore: new PostgresJustOneCacheStore(pool),
        }).searchNotes({ keyword: ownerId }, { ownerId }),
      ),
    );
    assert.equal(others.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal(
      others.find((x) => x.status === 'rejected').reason.code,
      'justoneapi_monthly_limit',
    );
  },
);
