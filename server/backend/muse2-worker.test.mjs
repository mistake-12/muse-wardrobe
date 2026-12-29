import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { readFileSync } from 'node:fs';
import { Worker } from '../../apps/worker/runtime.mjs';
import {
  executeMuse2Tool,
  MUSE2_TOOL_NAMES,
} from '../../apps/worker/muse2-tools-executor.mjs';
import {
  JustOneApiService,
  createOfflineJustOneApiClient,
} from '../../packages/justoneapi/index.mjs';
import { productInput } from '../../packages/products/domain.mjs';
const { components } = JSON.parse(
  readFileSync(
    new URL('../../docs/contracts/openapi.json', import.meta.url),
    'utf8',
  ),
);
const validEnvelope = addFormats(new Ajv2020({ strict: false })).compile({
  components,
  $ref: '#/components/schemas/LumiReplyEnvelope',
});

const id = (n) => '10000000-0000-4000-8000-' + String(n).padStart(12, '0');
const owner = id(1),
  taskId = id(2),
  person = id(3),
  other = id(4),
  scheduleId = id(5);
const product_id = '798100002211';
const chart = [
  { size: 'M', chest: 110, shoulder: 47, length: 66, sleeve: 59 },
  { size: 'L', chest: 114, shoulder: 48, length: 68, sleeve: 60 },
];
const garments = ['coat', 'top', 'bottom', 'shoes', 'top', 'bag'].map(
  (category, i) => ({
    id: id(i + 10),
    category,
    image_asset_id: id(i + 20),
    owner_id: owner,
    name: ['夹克', '衬衫', '直筒裤', '皮鞋', '卫衣', '手提包'][i],
    measurements:
      i === 0 ? { chest: 112, shoulder: 48, length: 67, sleeve: 60 } : {},
    lifecycle_state: i === 5 ? 'care' : 'active',
    wear_count: 1,
  }),
);
const item = (i) => ({
  slot: garments[i].category,
  ref_id: garments[i].id,
  source: 'owned',
});
const look = {
  id: id(30),
  revision: 2,
  scene: 'daily',
  locked_slots: ['bottom'],
  items: [item(1), item(2)],
};
const pref = {
  layer: 'explicit_preference',
  scope: 'persistent',
  kind: 'explicit',
  statement: '喜欢衬衫',
};
const memory = {
  ...pref,
  id: id(40),
  owner_id: owner,
  status: 'active',
  evidence_refs: [],
};
const delegated = {
  id: scheduleId,
  kind: 'long_term_delegation',
  owner_id: owner,
  timezone: 'Asia/Shanghai',
  cron_or_rule: '09:00',
  cadence_label: 'daily',
  budget_cap_fen: 10000,
  paused: false,
  constraints: [],
};
const products = [1, 2, 3, 2].map((n) => ({
  external_id: String(n),
  title: '风衣',
  category: 'coat',
  price_fen: n * 5000,
}));
const rows = (...values) => ({ rows: values, rowCount: values.length });

function fixture(type = 'styling', input = {}, extra = {}) {
  const task = {
    id: taskId,
    owner_id: owner,
    type,
    input_snapshot: input,
    status: 'queued',
    ...extra,
  };
  const calls = [],
    errors = [];
  const pool = {
    async connect() {
      return this;
    },
    release() {},
    async query(sql, args = []) {
      const q = sql.replace(/\s+/g, ' ').trim();
      calls.push({ q, args });
      try {
        if (/^(BEGIN|COMMIT|ROLLBACK|SAVEPOINT|RELEASE SAVEPOINT)/.test(q))
          return rows();
        if (q.startsWith('SELECT * FROM tasks WHERE status IN'))
          return rows(task);
        if (q.startsWith('UPDATE tasks SET lease_token=')) {
          task.lease_token = args[1];
          task.status = 'running';
          return rows(task);
        }
        if (q.startsWith('SELECT * FROM tasks WHERE id=$1 AND lease_token=')) {
          assert.deepEqual(args, [taskId, task.lease_token]);
          return rows(task);
        }
        if (q.startsWith('SELECT deleting FROM users')) {
          assert.equal(args[0], owner);
          return rows({ deleting: false });
        }
        if (q.startsWith('UPDATE tasks SET status=')) {
          assert.equal(args[0], taskId);
          for (const [, key, index] of q.matchAll(/(\w+)=\$(\d+)/g))
            task[key] = args[Number(index) - 1];
          return rows(task);
        }
        if (q.startsWith('UPDATE tasks SET last_event_seq'))
          return rows({ last_event_seq: 1 });
        if (
          /^(UPDATE tasks SET lease_until|INSERT INTO task_events|UPDATE usage_ledger|SELECT id FROM provider_operations)/.test(
            q,
          )
        )
          return rows();
        if (q.startsWith('SELECT pg_try_advisory_lock'))
          return rows({ ok: true });
        if (q.startsWith('SELECT pg_advisory_unlock')) return rows();
        if (q.includes('FROM inspiration_cache')) {
          assert.equal(
            args[0],
            productInput({ keyword: '风衣' }, owner).cache_key,
          );
          return rows({
            data: { kind: 'product_search_result', data: [] },
            expires_at: new Date('2099-01-01'),
          });
        }
        if (q.includes('FROM media_assets')) {
          assert.match(q, /owner_id=\$2/);
          assert.equal(args[1], owner);
          if (
            args[0] !== person &&
            !garments.some((g) => g.image_asset_id === args[0])
          )
            return rows();
          return rows({
            id: args[0],
            kind: args[0] === person ? 'person' : 'garment',
            status: 'ready',
            owner_id: owner,
          });
        }
        if (q.startsWith('SELECT * FROM tool_calls')) return rows();
        if (q.startsWith('SELECT * FROM agent_sessions'))
          return rows({
            owner_id: owner,
            task_id: taskId,
            qoder_session_id: 'session',
          });
        if (q.startsWith('SELECT * FROM provider_operations WHERE task_id'))
          return rows();
        if (q.startsWith('SELECT call_event_id,result,is_error,name FROM tool_calls')) {
          if (this.sourceError) {
            assert.deepEqual(args, [owner, 'session', ['search']]);
            return rows({ call_event_id: 'search', is_error: true, name: 'search_products', result: this.sourceError });
          }
          assert.deepEqual(args, [owner, 'session', ['proposal']]);
          return rows({ call_event_id: 'proposal', result: this.proposal });
        }
        if (q.startsWith('INSERT INTO tool_calls'))
          return rows({
            result: args[5],
            state: 'returned',
            is_error: args[6],
          });
        assert.match(q, /owner_id/);
        assert.equal(args[0], owner, q);
        if (q.includes('FROM garments')) {
          assert.match(q, /owner_id=\$1/);
          return rows(...garments);
        }
        if (q.includes('FROM wear_feedback'))
          return rows({
            id: id(60),
            owner_id: owner,
            actually_worn: true,
            comment: '舒适',
            consent_to_memory: true,
          });
        if (q.includes('FROM style_profiles'))
          return rows({ revision: 2, owner_id: owner });
        if (q.includes('FROM memory_entries')) {
          if (q.includes('FOR UPDATE'))
            return args[1] === memory.id
              ? rows(memory)
              : args[1] === id(41)
                ? rows({
                    ...memory,
                    id: id(41),
                    status: 'pending_confirmation',
                    kind: 'inferred',
                    confidence: 0.6,
                  })
                : rows();
          return rows(memory, {
            ...memory,
            id: id(41),
            kind: 'inferred',
            confidence: '0.7',
            status: 'pending_confirmation',
            evidence_refs: ['wear:1'],
          });
        }
        if (q.includes('FROM fit_profiles'))
          return rows({
            owner_id: owner,
            revision: 7,
            reference_garments: [garments[0]],
          });
        if (q.includes('FROM product_snapshots')) return rows();
        if (q.includes('FROM tasks') && q.includes("type IN ('styling','ai_recommend','lumi_chat')"))
          return rows();
        if (q.includes('FROM tool_calls c')) {
          assert.equal(args[1], taskId);
          return rows();
        }
        if (q.includes('FROM looks'))
          return [id(30), id(31)].includes(args[1])
            ? rows({ data: { ...look, id: args[1] }, current_revision: 2 })
            : rows();
        if (q.includes("type='tryon'"))
          return args[1] === id(32)
            ? rows({
                status: 'succeeded',
                id: id(32),
                result: { kind: 'tryon_result' },
              })
            : rows();
        if (q.includes('FROM schedules'))
          return args[1] === scheduleId ? rows(delegated) : rows();
        if (q.includes('FROM schedule_runs')) return rows({ external_id: '1' });
        if (/^(INSERT INTO schedules|UPDATE schedules SET kind)/.test(q))
          return rows({
            id: args[1],
            kind: args[2],
            cron_or_rule: args[6],
            paused: args[10],
            next_run_at: args[11],
            constraints: JSON.parse(args[9]),
          });
        if (/^INSERT INTO memory_entries/.test(q)) return rows({ id: args[1] });
        if (
          /^(INSERT INTO|UPDATE|DELETE FROM) (style_profiles|dream_reviews|memory_entries|schedules|schedule_runs|tasks|product_snapshots)/.test(
            q,
          )
        )
          return rows();
        assert.fail(q);
      } catch (e) {
        errors.push(e);
        throw e;
      }
    },
  };
  const client = createOfflineJustOneApiClient();
  const detail = client.getTaobaoItemDetail;
  client.getTaobaoItemDetail = async (args) => {
    const payload = await detail(args);
    payload.data.sizeChart = chart;
    return payload;
  };
  const justoneapi = new JustOneApiService({ client });
  let liveCalls = 0;
  const unexpected = () => {
    liveCalls++;
    assert.fail('unapproved generation or live connection');
  };
  const services = {
    justoneapi,
    ikawn: { createSession: unexpected, endSession: unexpected },
    seedream: { generate: unexpected },
  };
  const config = { ikawnEnabled: true, realtimeTryonEnabled: true };
  const worker = new Worker({ pool, config, ...services });
  const tool = (name, input, context = { ownerId: owner, taskId }) =>
    executeMuse2Tool({
      call: { name, input },
      context,
      config,
      services,
      db: pool,
    });
  async function run() {
    assert.equal(await worker.runOnce(), true);
    if (errors.length) throw errors[0];
    assert.equal(task.status, 'succeeded', JSON.stringify(task.error));
    assert.ok(
      calls.some(({ q }) => q.startsWith('UPDATE tasks SET lease_until=NULL')),
    );
    assert.equal(liveCalls, 0);
    if (type === 'product_search') return task.result;
    assert.ok(
      validEnvelope(task.reply_envelope),
      JSON.stringify(validEnvelope.errors),
    );
    assert.deepEqual(task.result, task.reply_envelope);
    return task.result.blocks[0].data;
  }
  return { tool, task, worker, calls, run, justoneapi, live: () => liveCalls };
}

test('get_wardrobe filters by owner, IDs, lifecycle and category and rejects injected scope', async () => {
  const { tool } = fixture();
  assert.equal(MUSE2_TOOL_NAMES.size, 21);
  const { garments: result } = await tool('get_wardrobe', {
    wearable_only: true,
    garment_ids: [id(10), id(15), other],
  });
  assert.deepEqual(
    result.map((g) => g.id),
    [id(10)],
  );
  assert.equal(
    (await tool('get_wardrobe', { category: 'top' })).garments.length,
    2,
  );
  await assert.rejects(tool('get_wardrobe', { owner_id: other }));
  await assert.rejects(tool('get_wardrobe', {}, { ownerId: owner }));
});
test('create_outfit verifies caps in fen, wearable locks and all three tiers', async () => {
  const { tool } = fixture();
  const args = {
    scene: 'daily',
    locked_slots: { top: id(11) },
    candidate_product_ids: [product_id],
  };
  for (const cap of [1.1, -1, '100', Number.MAX_SAFE_INTEGER + 1])
    await assert.rejects(
      tool('create_outfit', { ...args, max_added_budget_fen: cap }),
    );
  await assert.rejects(
    tool('create_outfit', { ...args, locked_slots: { top: other } }),
  );
  await assert.rejects(
    tool('create_outfit', { ...args, locked_slots: { bag: id(15) } }),
  );
  const result = await tool('create_outfit', {
    ...args,
    max_added_budget_fen: 26990,
  });
  assert.deepEqual(
    result.outfits.map((o) => o.added_budget_fen),
    [0, 0, 26990],
  );
  assert.ok(
    result.outfits.every((o) =>
      o.items.some((i) => i.locked && i.ref_id === id(11)),
    ),
  );
  assert.equal(
    (await tool('create_outfit', { ...args, max_added_budget_fen: 26989 }))
      .outfits.length,
    2,
  );
});
test('revise_outfit checks revision, locks and ownership, compare_outfits loads owner looks', async () => {
  const { tool } = fixture();
  const args = { outfit_id: look.id, revision: 2, replacement: item(4) };
  assert.equal((await tool('revise_outfit', args)).outfit.revision, 3);
  await assert.rejects(tool('revise_outfit', { ...args, revision: 1 }), {
    code: 'revision_conflict',
  });
  await assert.rejects(
    tool('revise_outfit', { ...args, replacement: item(2) }),
    { code: 'locked_slot_changed' },
  );
  await assert.rejects(
    tool('revise_outfit', {
      ...args,
      replacement: { ...item(4), ref_id: other },
    }),
  );
  assert.equal(
    (await tool('compare_outfits', { outfit_ids: [look.id, id(31)] })).entries
      .length,
    2,
  );
  await assert.rejects(
    tool('compare_outfits', { outfit_ids: [look.id, other] }),
  );
  assert.equal(
    (await tool('analyze_wardrobe', { max_added_budget_fen: 0 })).report_card
      .type,
    'ReportCard',
  );
});
test('create_tryon guards confirmation, validates both sources and reads existing results without generating', async () => {
  const { tool, live } = fixture();
  const args = {
    person_asset_id: person,
    items: [
      item(1),
      { slot: 'coat', ref_id: product_id, source: 'candidate_product' },
    ],
  };
  for (const confirmed of [false, 'true', undefined])
    await assert.rejects(tool('create_tryon', { ...args, confirmed }), {
      code: 'confirmation_required',
    });
  await assert.rejects(
    tool('create_tryon', { ...args, person_asset_id: other, confirmed: true }),
  );
  await assert.rejects(
    tool('create_tryon', {
      ...args,
      items: [{ ...item(1), ref_id: other }],
      confirmed: true,
    }),
  );
  const plan = await tool('create_tryon', { ...args, confirmed: true });
  assert.equal(plan.added_budget_fen, 26990);
  assert.equal(
    (await tool('get_tryon_result', { task_id: id(32) })).status,
    'succeeded',
  );
  await assert.rejects(tool('get_tryon_result', { task_id: other }));
  assert.equal(live(), 0);
});
test('open_realtime_tryon defaults to safe preview even with a configured client', async () => {
  const { tool, live } = fixture();
  const result = await tool('open_realtime_tryon', { items: [item(2)] });
  assert.equal(result.mode, 'safe_preview');
  assert.match(result.truthful_fit_notice, /合身/);
  assert.equal(result.card.data.live, false);
  assert.equal(live(), 0);
});
test('search_inspirations, read_inspiration and get_trends retain attribution and enforce cache and quota', async () => {
  const { tool, justoneapi } = fixture();
  const input = { keyword: '秋日通勤' };
  const search = await tool('search_inspirations', input);
  await tool('search_inspirations', input);
  assert.equal(justoneapi.stats.cache_hits, 1);
  const note = await tool('read_inspiration', { url: search.data[0].url });
  assert.ok(note.data[0].author);
  assert.equal(note.data[0].id, search.data[0].id);
  const trends = await tool('get_trends', { topic: input.keyword });
  assert.ok(trends.sample_count);
  assert.ok(trends.sources[0].url);
  justoneapi.dailyLimit = 0;
  await assert.rejects(tool('search_inspirations', { keyword: '新查询' }), {
    code: 'justoneapi_daily_limit',
  });
});
test('search_products filters integer prices and get_product_detail extracts SKU labels', async () => {
  const { tool } = fixture();
  const { data } = await tool('search_products', {
    keyword: '风衣',
    min_price_fen: 26990,
    max_price_fen: 26990,
  });
  assert.equal(data.length, 1);
  assert.equal(data[0].price_fen, 26990);
  assert.ok(data[0].wardrobe_gain.combinations);
  await assert.rejects(
    tool('search_products', { keyword: '风衣', min_price_fen: 0.01 }),
  );
  const result = await tool('get_product_detail', { product_id: data[0].id });
  assert.deepEqual(result.size_info.sku_size_labels, ['S', 'M', 'L']);
});
test('get_size_chart, recommend_size and compare_fit use owner profile and exact cm deltas', async () => {
  const { tool } = fixture();
  assert.equal(
    (await tool('get_size_chart', { product_id })).size_chart.rows.length,
    2,
  );
  const args = { product_id, reference_garment_id: id(10) };
  const result = await tool('recommend_size', args);
  assert.equal(result.card.type, 'SizeCard');
  assert.equal(result.recommendation.profile_revision, 7);
  const { comparisons } = await tool('compare_fit', {
    ...args,
    size_labels: ['L'],
  });
  assert.equal(comparisons.length, 1);
  assert.equal(
    comparisons[0].deltas.find((d) => d.key === 'chest').delta_cm,
    2,
  );
  await assert.rejects(
    tool('recommend_size', { ...args, reference_garment_id: other }),
  );
});

test('get_style_profile separates facts and inferences and save_preference protects user decisions', async () => {
  const { tool, calls } = fixture();
  const result = await tool('get_style_profile', {});
  assert.equal(result.explicit.length, 1);
  assert.equal(result.inferred.length, 1);
  const args = { operation: 'save', ...pref };
  await assert.rejects(
    tool('save_preference', {
      ...args,
      memory_id: memory.id,
      kind: 'inferred',
      confidence: 1,
      evidence_refs: ['wear:1'],
    }),
    { code: 'explicit_preference_protected' },
  );
  assert.equal(
    calls.some(({ q }) => q.startsWith('UPDATE memory_entries')),
    false,
  );
  assert.equal((await tool('save_preference', args)).memory.status, 'active');
  for (const operation of ['confirm', 'correct', 'revoke']) {
    const { memory: m } = await tool('save_preference', {
      ...args,
      operation,
      memory_id: operation === 'confirm' ? id(41) : memory.id,
    });
    assert.equal(m.status, operation === 'revoke' ? 'revoked' : 'active');
  }
  await assert.rejects(
    tool('save_preference', {
      ...args,
      operation: 'correct',
      memory_id: other,
    }),
  );
});
test('research reuses search tools and preserves evidence when quota is exhausted', async () => {
  const { tool, justoneapi } = fixture();
  justoneapi.dailyLimit = 1;
  const topic = '都市极简';
  await tool('search_inspirations', { keyword: topic });
  const result = await tool('get_style_report', { kind: 'deep_research', topic });
  assert.equal(result.report.sample_count, 2);
  assert.match(result.report.limitations.join(''), /淘宝查询未完成/);
  const trends = await tool('get_trends', { topic });
  assert.equal(trends.sources.length, 2);
  assert.match(trends.limitations[0], /热搜查询未完成/);
  assert.equal(justoneapi.stats.upstream_calls, 1);
});
test('weekly buyer combines both sources and reports blocked requests without retrying', async () => {
  const buyer = fixture('proactive_buyer', { keyword: '通勤外套' });
  await buyer.run();
  assert.equal(buyer.justoneapi.stats.upstream_calls, 2);
  assert.ok(buyer.task.reply_envelope.blocks.some(block => block.type === 'InspirationCard'));
  const blocked = fixture('proactive_buyer', { keyword: '通勤外套' });
  blocked.justoneapi.dailyLimit = 0;
  await blocked.run();
  assert.equal(blocked.justoneapi.stats.upstream_calls, 0);
  assert.match(blocked.task.reply_envelope.blocks.at(-1).text, /淘宝查询未完成.*小红书查询未完成/);
});
test('get_style_report produces each report kind with a ReportCard', async () => {
  const { tool } = fixture();
  for (const kind of [
    'dream',
    'seasonal_report',
    'growth_plan',
    'deep_research',
  ]) {
    const r = await tool('get_style_report', { kind, topic: '都市极简' });
    assert.equal((r.card ?? r.blocks[0]).type, 'ReportCard');
  }
});
test('create_schedule and manage_schedule require confirmation, validate cadence and scope all actions', async () => {
  const { tool, calls } = fixture();
  const input = {
    kind: 'daily_outfit',
    timezone: 'Asia/Shanghai',
    frequency: 'daily',
    local_time: '09:00',
  };
  await assert.rejects(tool('create_schedule', input), {
    code: 'confirmation_required',
  });
  await assert.rejects(
    tool('create_schedule', { ...input, confirmed: true, timezone: 'invalid' }),
  );
  const created = await tool('create_schedule', { ...input, confirmed: true });
  assert.match(created.schedule.next_run_at, /T01:00/);
  const args = { schedule_id: scheduleId, action: 'pause' };
  await assert.rejects(tool('manage_schedule', args), {
    code: 'confirmation_required',
  });
  await assert.rejects(
    tool('manage_schedule', { ...args, schedule_id: other, confirmed: true }),
  );
  for (const action of ['pause', 'resume', 'edit', 'run_now', 'cancel']) {
    const { schedule, status } = await tool('manage_schedule', {
      ...args,
      action,
      confirmed: true,
      ...(action === 'edit' ? { changes: { local_time: '11:00' } } : {}),
    });
    if (action === 'cancel') {
      assert.equal(status, 'cancelled');
      continue;
    }
    assert.equal(schedule.paused, action === 'pause');
    if (action === 'edit') assert.equal(schedule.cron_or_rule, '11:00');
  }
  assert.equal(
    calls.filter(({ q }) => q.startsWith('INSERT INTO tasks')).length,
    1,
  );
});
test('Worker.tool executes new tools within the lease fence and stores a replayable result', async () => {
  const { worker, task, calls } = fixture();
  await worker.tool(
    task,
    { owner_id: owner, task_id: taskId, qoder_session_id: 'session' },
    { id: 'call', name: 'get_wardrobe', input: { category: 'top' } },
  );
  const index = (part) => calls.findIndex(({ q }) => q.includes(part));
  assert.ok(index('lease_until>now()') < index('FROM garments'));
  assert.equal(
    calls[index('INSERT INTO tool_calls')].args[5].garments.length,
    2,
  );
  await assert.rejects(
    worker.tool(
      task,
      { owner_id: other, task_id: taskId },
      { id: 'call', name: 'get_wardrobe', input: {} },
    ),
    { code: 'invalid_context' },
  );
});
test('a search failure stays visible even when the Agent only returns wardrobe advice', async () => {
  const { worker, task } = fixture('styling', { draft: { scene: 'daily', slots: {} } });
  worker.config.justOneApiEnabled = true;
  worker.pool.sourceError = { error: { code: 'justoneapi_insufficient_balance', message: '来源账户余额不足' } };
  worker.qoder = { connectEvents: async () => ({ events: [], close() {} }) };
  worker.history = async () => [
    { id: 'user', type: 'user.message' },
    { id: 'search', type: 'agent.custom_tool_use', name: 'search_products' },
    { id: 'answer', type: 'agent.message', content: [{ type: 'text', text: '先试试已有的外套' }] },
    { id: 'idle', type: 'session.status_idle', stop_reason: { type: 'end_turn' } },
  ];
  await worker.runOnce();
  assert.equal(task.status, 'succeeded', JSON.stringify(task.error));
  assert.ok(validEnvelope(task.reply_envelope));
  assert.match(task.reply_envelope.blocks.at(-1).text, /淘宝：来源账户余额不足/);
});
test('a Lumi styling turn can complete with a validated tool card and no legacy proposal', async () => {
  const { worker, tool, task } = fixture('styling', {
    draft: { scene: 'daily', slots: {} },
  });
  worker.pool.proposal = await tool('create_outfit', { scene: 'daily' });
  worker.qoder = { connectEvents: async () => ({ events: [], close() {} }) };
  worker.history = async () => [
    { id: 'user', type: 'user.message' },
    { id: 'proposal', type: 'agent.custom_tool_use', name: 'create_outfit' },
    {
      id: 'answer',
      type: 'agent.message',
      content: [{ type: 'text', text: '今日搭配' }],
    },
    {
      id: 'idle',
      type: 'session.status_idle',
      stop_reason: { type: 'end_turn' },
    },
  ];
  await worker.runOnce();
  assert.equal(task.status, 'succeeded', JSON.stringify(task.error));
  assert.ok(validEnvelope(task.reply_envelope));
  assert.equal(task.reply_envelope.blocks[1].type, 'OutfitCard');
});
test('worker rejects a foreign schedule, fractional cap and unowned intake asset before persisting results', async () => {
  for (const [type, input, code] of [
    ['long_term_delegation', { schedule_id: other }, 'schedule_not_found'],
    [
      'long_term_delegation',
      { max_added_budget_fen: 1.9 },
      'invalid_money_fen',
    ],
    ['garment_extract', { asset_ids: [other] }, 'not_found'],
    ['dream_review', {}, 'confirmation_required'],
  ]) {
    const { worker, task, calls } = fixture(type, input, {
      confirmation_required: type === 'dream_review',
    });
    await worker.runOnce();
    assert.equal(task.status, 'failed');
    assert.equal(task.error.code, code);
    assert.ok(
      !calls.some(({ q }) =>
        /INSERT INTO (schedule_runs|garments|dream_reviews)/i.test(q),
      ),
    );
  }
});
for (const [type, input, card] of [
  ['deep_research', { topic: '都市极简' }, 'ReportCard'],
  [
    'travel_packing',
    {
      destination: '上海',
      days_count: 3,
      start_date: '2027-01-02',
      max_items: 4,
    },
    'CalendarCard',
  ],
  ['dream_review', {}, 'ReportCard'],
  ['wardrobe_diagnosis', { budget_fen: 10000 }, 'ReportCard'],
  [
    'size_recommendation',
    { product_id, size_chart: chart, category: 'coat' },
    'SizeCard',
  ],
  ['proactive_daily', { scene: 'daily' }, 'WeatherCard'],
  ['proactive_buyer', { candidate_products: products }, 'TaskCard'],
  [
    'long_term_delegation',
    { candidate_products: products, max_added_budget_fen: 20000 },
    'TaskCard',
  ],
]) {
  test(
    'Worker.runOnce completes ' +
      type +
      ' with a fenced reply and scoped writes',
    async () => {
      const scheduled =
        type.startsWith('proactive_') || type === 'long_term_delegation';
      const { run, task, calls } = fixture(
        type,
        input,
        scheduled ? { schedule_id: scheduleId } : {},
      );
      const result = await run();
      assert.equal(task.reply_envelope.blocks[0].type, card);
      assert.equal(task.reply_envelope.turn_id, taskId);
      if (type === 'deep_research') assert.equal(result.sample_count, 2);
      if (type === 'travel_packing') {
        assert.equal(result.days, 3);
        assert.equal(result.day_by_day[0].weather.date, '2027-01-02');
        assert.ok(!result.packed_garment_ids.includes(id(15)));
      }
      if (type === 'dream_review') {
        assert.equal(result.profile.revision, 3);
        assert.ok(calls.some(({ q }) => q.startsWith('UPDATE style_profiles')));
        assert.ok(
          calls.some(({ q }) => q.startsWith('INSERT INTO dream_reviews')),
        );
      }
      if (scheduled)
        assert.ok(
          calls.some(({ q }) => q.startsWith('INSERT INTO schedule_runs')),
        );
      if (type === 'long_term_delegation')
        assert.deepEqual(
          result.matched_products.map((p) => p.external_id),
          ['2'],
        );
      if (type === 'proactive_buyer')
        assert.ok(result.known_subtotal_fen <= 10000);
    },
  );
}
test('Worker.runOnce garment_extract only returns unconfirmed previews', async () => {
  const pending = fixture(
    'garment_extract',
    { asset_ids: [id(21)], auto_commit: false },
    { confirmation_required: true },
  );
  pending.worker.media = {
    read: async (asset) => {
      assert.equal(asset.owner_id, owner);
      return sharp({
        create: { width: 24, height: 24, channels: 3, background: '#224466' },
      })
        .png()
        .toBuffer();
    },
  };
  const [preview] = (await pending.run()).candidates;
  assert.equal(preview.confirmed, false);
  assert.match(preview.color, /^#[a-f0-9]{6}$/);
  const { run, calls } = fixture('garment_extract', {
    items: [
      { asset_id: id(21), name: '白衬衫' },
      { asset_id: id(22), name: '牛仔裤' },
    ],
  });
  const result = await run();
  assert.equal(result.candidates.length, 2);
  assert.equal(result.candidates[0].category, 'top');
  assert.ok(
    result.candidates.every((c) => !c.confirmed && c.confirmation_required),
  );
  assert.ok(!calls.some(({ q }) => /INSERT INTO garments/i.test(q)));
});
test('product_search uses the Taobao owner cache without upstream traffic', async () => {
  const { run, justoneapi } = fixture('product_search', { keyword: '风衣' });
  assert.equal((await run()).kind, 'product_search_result');
  assert.equal(justoneapi.stats.upstream_calls, 0);
});
test('cancelled dream review writes no profile or review', async () => {
  const { worker, task, calls } = fixture(
    'dream_review',
    {},
    { cancel_requested_at: new Date() },
  );
  await worker.runOnce();
  assert.equal(task.status, 'cancelled');
  assert.ok(
    !calls.some(
      ({ q }) => q.includes('style_profiles') || q.includes('dream_reviews'),
    ),
  );
});
