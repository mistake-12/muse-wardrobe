import { readConversationTaskIndex } from './conversation.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import ReactMarkdown from 'react-markdown';
import {
  MUSE2_TOOL_LABELS,
  composeStylingMessage,
  conversationStorageKey,
  conversationHistoryKey,
  conversationTitle,
  deriveReasoningStages,
  extractGenerativeCards,
  extractTaskReplyEnvelopes,
  newConversationThread,
  readConversationHistory,
  updateConversationThread,
  displayUserMessage,
  displayAgentText,
  emptyRecord,
  mergeNativeEvents,
  mergeTask,
  projectConversation,
  projectNativeEvents,
  readConversationRecord,
  safeConversationImageUrl,
  safeConversationUrl,
  shouldFollowConversation,
} from './conversation.ts';
const text = (id, value, type = 'agent.message') => ({
  id,
  type,
  content: [{ type: 'text', text: value }],
});
test('structured needs_input is readable without reclassifying ordinary message text', () => {
  assert.equal(
    displayAgentText('{"kind":"needs_input","question":"明天去哪里？"}'),
    '明天去哪里？',
  );
  assert.equal(
    displayAgentText('Thought: 今天穿什么？'),
    'Thought: 今天穿什么？',
  );
  assert.equal(
    displayAgentText('{"question":"普通正文"}'),
    '{"question":"普通正文"}',
  );
});
test('Lumi removes only internal references from product advice and preserves budget and caveats', () => {
  const ref = '9dd0e0ab-fa3c-474f-8077-800abd309039';
  const markdown = [
    '**候选 A｜卡其色风衣 — ¥227**',
    '- 搭配 `' + ref + '`（进阶方案，新增 ¥227，预算余 ¥123）',
    '- 卡片 `' + ref + '`',
    '',
    '1. 新外套 + 红色针织衫 `c8d64de9…` + 直筒牛仔裤 ac8c09a9…',
    '并排比较卡 ' + ref + ' 显示，原有搭配仍为 0 元（`2259ca7e…`）。',
    '**限制**：`get_product_detail` 今天对候选返回抓取失败（`justoneapi_scrape_failed`），暂未核到面料和尺码。',
  ].join('\n');
  const expected = [
    '**候选 A｜卡其色风衣 — ¥227**',
    '- 搭配（进阶方案，新增 ¥227，预算余 ¥123）',
    '',
    '1. 新外套 + 红色针织衫 + 直筒牛仔裤',
    '并排比较卡显示，原有搭配仍为 0 元。',
    '**限制**：暂时无法获取候选商品的详情，暂未核到面料和尺码。',
  ].join('\n');
  const [env] = extractTaskReplyEnvelopes({ result: {
    schema_version: 1, blocks: [{ kind: 'text', id: ref, text: markdown }],
  }});
  assert.equal(displayAgentText(env.blocks[0].text), expected);
  assert.equal(env.blocks[0].text, markdown);
  assert.equal(env.blocks[0].id, ref);
  assert.equal(displayUserMessage(markdown), markdown);
  assert.equal(displayAgentText(expected), expected);
});
test('display references never rewrite product anchors, media links or garment numbers', () => {
  const original = [
    '**商品卡 1 ｜风衣**（taobao:123456789012）',
    '款号 12345678、色号 f4a913cd，参考价 ¥307。',
    '[预览](/api/v1/media/9dd0e0ab-fa3c-474f-8077-800abd309039/content)',
  ].join('\n');
  assert.equal(displayAgentText(original), original);
});
test('native event structure retains public text order and pairs tool results to call IDs', () => {
  const events = [
    text('user1', '明天怎么穿', 'user.message'),
    text('a1', 'Thought: 蓝色也很适合。'),
    {
      id: 'call',
      type: 'agent.custom_tool_use',
      name: 'read_wardrobe',
      input: { categories: ['coat'] },
    },
    text('a2', '看看衣橱里的选择。'),
    {
      id: 'result',
      type: 'user.custom_tool_result',
      custom_tool_use_id: 'call',
      content: [{ type: 'text', text: '{"garments":[]}' }],
    },
    text('a3', '**推荐这套。**'),
    {
      id: 'idle',
      type: 'session.status_idle',
      stop_reason: { type: 'end_turn' },
    },
  ];
  const parts = projectNativeEvents(events);
  assert.deepEqual(
    parts.map((part) => part.id),
    ['user1', 'a1', 'call', 'a2', 'a3'],
  );
  assert.equal(parts[1].type, 'text');
  assert.equal(parts[1].phase, 'intermediate');
  assert.equal(parts[2].status, 'succeeded');
  assert.deepEqual(parts[2].output, [
    { type: 'text', text: '{"garments":[]}' },
  ]);
  assert.equal(parts.at(-1).phase, 'final');
});
test('requires_action and text keywords never turn intermediate messages into final answers or tools', () => {
  const parts = projectNativeEvents([
    text('a', 'Action: 保留外套。'),
    {
      id: 'i',
      type: 'session.status_idle',
      stop_reason: { type: 'requires_action' },
    },
  ]);
  assert.deepEqual(parts, [
    {
      id: 'a',
      type: 'text',
      text: 'Action: 保留外套。',
      phase: 'intermediate',
    },
  ]);
});
test('native built-in results pair with tool_use_id and failed status stays failed', () => {
  const parts = projectNativeEvents([
    {
      id: 'tool',
      type: 'agent.tool_use',
      name: 'Read',
      input: { path: '/redacted' },
    },
    {
      id: 'result',
      type: 'agent.tool_result',
      tool_use_id: 'tool',
      is_error: true,
    },
  ]);
  assert.equal(parts[0].status, 'failed');
  assert.equal(parts[0].output, undefined);
});
test('duplicate events and replayed native IDs do not duplicate messages or move a tool row', () => {
  const initial = [
    text('u', '你好', 'user.message'),
    { id: 'c', type: 'agent.custom_tool_use', name: 'read_wardrobe' },
  ];
  const merged = mergeNativeEvents(initial, [
    initial[0],
    text('a', '搭好了'),
    {
      id: 'r',
      type: 'user.custom_tool_result',
      custom_tool_use_id: 'c',
      output: { count: 2 },
    },
  ]);
  assert.deepEqual(
    merged.map((event) => event.id),
    ['u', 'c', 'a', 'r'],
  );
  assert.deepEqual(
    projectNativeEvents(merged).map((part) => part.id),
    ['u', 'c', 'a'],
  );
  assert.equal(projectNativeEvents(merged)[1].status, 'succeeded');
});
test('needs-input continuation remains another chronological user turn with its own stable ID', () => {
  const parts = projectNativeEvents([
    text('u1', '搭一套', 'user.message'),
    text('a1', '什么场合？'),
    {
      id: 'i1',
      type: 'session.status_idle',
      stop_reason: { type: 'end_turn' },
    },
    text('u2', '去上课', 'user.message'),
    text('a2', '好的'),
  ]);
  assert.deepEqual(
    parts.map((part) => [part.id, part.type]),
    [
      ['u1', 'user'],
      ['a1', 'text'],
      ['u2', 'user'],
      ['a2', 'text'],
    ],
  );
  assert.equal(parts[1].phase, 'final');
  assert.equal(parts[3].phase, 'intermediate');
});
test('task snapshots never regress on stale event sequence', () => {
  const done = { id: 't', last_event_seq: 10, status: 'succeeded' };
  assert.equal(
    mergeTask(done, { id: 't', last_event_seq: 9, status: 'running' }),
    done,
  );
});
test('owner scoped pending requests restore exact idempotency key, payload and source draft', () => {
  const record = {
    ...emptyRecord(),
    ids: ['t'],
    messages: { t: '上课穿什么' },
    contexts: { t: { scene: 'daily', draftId: 'd', revision: 2 } },
    pending: {
      key: 'stable-key',
      path: '/styling-tasks',
      message: '换一件',
      body: { message: '完整原始请求' },
      context: { scene: 'weekend', draftId: 'd2', revision: 4 },
    },
  };
  const storage = {
    getItem: (key) =>
      key === conversationStorageKey('one') ? JSON.stringify(record) : null,
  };
  assert.deepEqual(readConversationRecord(storage, 'one'), record);
  assert.deepEqual(readConversationRecord(storage, 'two'), emptyRecord());
  assert.deepEqual(
    readConversationRecord({ getItem: () => 'broken-json' }, 'one'),
    emptyRecord(),
  );
});
test('follow-up context respects API maximum and never truncates latest request to fit history', () => {
  const prompt = '请保留我的蓝外套';
  const message = composeStylingMessage(prompt, [
    { assistant: '此前建议'.repeat(1800) },
  ]);
  assert.ok(message.length <= 2000);
  assert.ok(message.endsWith(prompt));
  assert.equal(
    composeStylingMessage('新'.repeat(2000), [{}]),
    '新'.repeat(2000),
  );
});
test('initial native user JSON unwraps actual prompt while plain text stays intact', () => {
  assert.equal(
    displayUserMessage(
      JSON.stringify({
        message: '明天上课',
        scene: 'daily',
        instruction: 'internal',
      }),
    ),
    '明天上课',
  );
  assert.equal(displayUserMessage('保留外套'), '保留外套');
  assert.equal(
    displayUserMessage('{"message":"普通JSON文本"}'),
    '{"message":"普通JSON文本"}',
  );
});
test('bottom-follow stops while reading upward and resumes only near bottom', () => {
  assert.equal(shouldFollowConversation(1000, 300, 400), false);
  assert.equal(shouldFollowConversation(1000, 590, 400), true);
  assert.equal(shouldFollowConversation(200, 0, 400), true);
});
test('safe streaming markdown tolerates partial fences and rejects raw HTML and unsafe URLs', () => {
  const render = (value) =>
    renderToStaticMarkup(
      React.createElement(
        ReactMarkdown,
        {
          skipHtml: true,
          urlTransform: safeConversationUrl,
          components: {
            img: ({ alt }) => React.createElement('span', {}, alt),
          },
        },
        value,
      ),
    );
  assert.doesNotThrow(() => render('推荐 **蓝色\n\n```json\n{"coat":'));
  const html = render(
    '<script>alert(1)</script>\n\n[x](javascript:alert(1))\n\n![x](data:image/svg+xml,bad)',
  );
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(!html.includes('data:image'));
  assert.equal(
    safeConversationUrl('https://example.com'),
    'https://example.com',
  );
});

test('saved initial prompt replaces wrapped contextual user payload while later answers stay native', () => {
  const events = [
    text(
      'u1',
      JSON.stringify({ scene: 'daily', message: '此前搭配上下文 + 当前请求' }),
      'user.message',
    ),
    text('a1', '想保留外套吗？'),
    text('u2', '保留', 'user.message'),
  ];
  const parts = projectConversation(events, '明天上课怎么穿');
  assert.equal(parts[0].text, '明天上课怎么穿');
  assert.equal(parts[2].text, '保留');
});
test('inline media allows protected app media and owned assets while blocking arbitrary remote images', () => {
  const origin = 'https://muse.example';
  const media =
    '/api/v1/media/12345678-1234-1234-1234-123456789abc/content?token=signed';
  assert.equal(safeConversationImageUrl(media, origin), origin + media);
  assert.equal(
    safeConversationImageUrl('https://tracker.example/pixel.png', origin),
    '',
  );
  assert.equal(safeConversationImageUrl('data:image/svg+xml,bad', origin), '');
  assert.equal(safeConversationImageUrl('javascript:alert(1)', origin), '');
  assert.equal(
    safeConversationImageUrl('/assets/wardrobe.jpg', origin, [
      '/assets/wardrobe.jpg',
    ]),
    origin + '/assets/wardrobe.jpg',
  );
  assert.equal(
    safeConversationImageUrl(origin + '/assets/wardrobe.jpg', origin, [
      '/assets/wardrobe.jpg',
    ]),
    origin + '/assets/wardrobe.jpg',
  );
  assert.equal(
    safeConversationImageUrl('https://signed.example/outfit.png?x=1', origin, [
      'https://signed.example/outfit.png?x=1',
    ]),
    'https://signed.example/outfit.png?x=1',
  );
});

test('history migrates the legacy transcript and scene tasks exactly once, preserving pending recovery', () => {
  const legacy = {
    ...emptyRecord(),
    ids: ['first'],
    messages: { first: '明天的上课搭配' },
    pending: {
      key: 'original-key',
      path: '/styling-tasks',
      body: { message: 'original-body' },
      message: '继续',
      createdAt: '2026-11-17T01:00:00Z',
    },
  };
  const values = new Map([
    [conversationStorageKey('owner'), JSON.stringify(legacy)],
    ['muse-live:owner:task:styling:daily', JSON.stringify({ taskId: 'first' })],
    [
      'muse-live:owner:task:styling:weekend',
      JSON.stringify({ taskId: 'second' }),
    ],
  ]);
  const storage = { getItem: (key) => values.get(key) || null };
  const migrated = readConversationHistory(storage, 'owner');
  assert.equal(migrated.threads.length, 1);
  assert.deepEqual(migrated.threads[0].ids, ['first', 'second']);
  assert.equal(migrated.threads[0].title, '明天的上课搭配');
  assert.deepEqual(migrated.threads[0].pending, legacy.pending);
  const fresh = newConversationThread('new');
  const saved = {
    ...migrated,
    activeId: fresh.id,
    threads: [fresh, ...migrated.threads],
  };
  values.set(conversationHistoryKey('owner'), JSON.stringify(saved));
  assert.deepEqual(readConversationHistory(storage, 'owner'), saved);
  assert.deepEqual(
    readConversationHistory(storage, 'owner').threads[0].ids,
    [],
  );
  assert.equal(
    readConversationHistory(storage, 'other-owner').threads[0].ids.length,
    0,
  );
});

test('late accepted requests update their originating chat and leave the selected chat intact', () => {
  const first = {
    ...newConversationThread('a'),
    pending: {
      key: 'stable',
      path: '/styling-tasks',
      message: '第一条',
      body: { message: '第一条' },
    },
  };
  const second = newConversationThread('b');
  const history = { version: 2, activeId: 'b', threads: [first, second] };
  const completed = updateConversationThread(history, 'a', (thread) => ({
    ...thread,
    ids: ['accepted-task'],
    pending: undefined,
  }));
  assert.equal(completed.activeId, 'b');
  assert.equal(completed.threads[1], second);
  assert.deepEqual(completed.threads[1].ids, []);
  assert.deepEqual(completed.threads[1].messages, {});
  assert.equal(completed.threads[1].pending, undefined);
  assert.deepEqual(completed.threads[0].ids, ['accepted-task']);
  assert.equal(first.pending.key, 'stable');
});

test('chat titles normalize whitespace and malformed saved history safely falls back', () => {
  assert.equal(conversationTitle('  明天   上课\n怎么穿 '), '明天 上课 怎么穿');
  assert.equal(conversationTitle('长'.repeat(40)).length, 24);
  assert.equal(conversationTitle('  '), '新对话');
  const thread = newConversationThread('kept');
  const read = readConversationHistory(
    {
      getItem: (key) =>
        key.endsWith(':v2')
          ? JSON.stringify({
              version: 2,
              activeId: 'missing',
              threads: [null, { ...thread, updatedAt: null }, thread],
            })
          : null,
    },
    'owner',
  );
  assert.equal(read.activeId, 'kept');
  assert.equal(read.threads.length, 1);
  assert.equal(typeof read.threads[0].updatedAt, 'string');
  assert.equal(
    readConversationHistory({ getItem: () => 'malformed' }, 'owner').threads[0]
      .title,
    '新对话',
  );
});

test('new chat IDs work on LAN HTTP where crypto.randomUUID is unavailable', () => {
  const descriptor = Object.getOwnPropertyDescriptor(crypto, 'randomUUID');
  Object.defineProperty(crypto, 'randomUUID', {
    value: undefined,
    configurable: true,
  });
  try {
    const first = newConversationThread();
    const second = newConversationThread();
    assert.match(first.id, /^[a-f0-9]{40}$/);
    assert.notEqual(first.id, second.id);
  } finally {
    if (descriptor) Object.defineProperty(crypto, 'randomUUID', descriptor);
    else delete crypto.randomUUID;
  }
});

test('home cards retain scene origins from every v2 thread regardless of active conversation', () => {
  const first = {
    ...newConversationThread('first'),
    ids: ['task-daily'],
    contexts: { 'task-daily': { scene: 'daily', draftId: 'd1', revision: 2 } },
  };
  const second = {
    ...newConversationThread('second'),
    ids: ['task-meeting'],
    contexts: {
      'task-meeting': { scene: 'meeting', draftId: 'd2', revision: 4 },
    },
  };
  const index = readConversationTaskIndex(
    {
      getItem: (key) =>
        key.endsWith(':v2')
          ? JSON.stringify({
              version: 2,
              activeId: 'second',
              threads: [first, second],
            })
          : null,
    },
    'owner',
  );
  assert.deepEqual(index.ids, ['task-daily', 'task-meeting']);
  assert.equal(index.contexts['task-daily'].scene, 'daily');
  assert.equal(index.contexts['task-meeting'].scene, 'meeting');
});

test('MUSE 2.0 reply envelope extraction surfaces structured cards without reclassifying ordinary text', () => {
  const envelope = {
    schemaVersion: 1,
    replyId: 'reply-m2-1',
    turnId: 'turn-m2-1',
    state: 'complete',
    blocks: [
      { kind: 'text', text: '为你生成三套方案。' },
      {
        kind: 'card',
        id: 'card-size-1',
        type: 'SizeCard',
        rev: 1,
        status: 'ready',
        title: '建议选择 L 码',
        updatedAt: '2026-12-15T07:00:00Z',
        actions: [{ id: 'add_to_fitting_room', label: '加入试衣间' }],
        data: {},
      },
    ],
  };

  const task = {
    id: 'task-m2',
    status: 'succeeded',
    last_event_seq: 5,
    result: { reply_envelope: envelope },
  };
  const events = [
    text('a-plain', '普通聊天文本不会被误判为卡片'),
    {
      id: 'tool-1',
      type: 'agent.custom_tool_use',
      name: 'get_wardrobe',
    },
    {
      id: 'res-1',
      type: 'user.custom_tool_result',
      custom_tool_use_id: 'tool-1',
      content: [{ type: 'text', text: JSON.stringify(envelope) }],
    },
  ];

  const envelopes = extractTaskReplyEnvelopes(task, events);
  assert.equal(envelopes.length, 1);
  assert.equal(envelopes[0].replyId, 'reply-m2-1');

  const cards = extractGenerativeCards(task, events);
  assert.equal(cards.length, 1);
  assert.equal(cards[0].type, 'SizeCard');

  const stages = deriveReasoningStages(projectNativeEvents(events), true);
  assert.equal(stages.length, 1);
  assert.equal(stages[0].label, MUSE2_TOOL_LABELS.get_wardrobe);
  assert.equal(stages[0].status, 'done');
  assert.equal(MUSE2_TOOL_LABELS.open_realtime_tryon, '准备 iKawn Mirror 实时试衣');
});

test('extractTaskReplyEnvelopes accepts backend snake_case schema_version envelopes from task.result and agent events', () => {
  const snakeEnvelope = {
    schema_version: 1,
    reply_id: 'reply-wire-snake',
    turn_id: 'turn-wire-snake',
    state: 'complete',
    blocks: [
      { kind: 'text', text: '服务端 snake_case 回复' },
      {
        kind: 'card',
        id: 'card-wire-1',
        type: 'ProductCard',
        rev: 1,
        status: 'ready',
        title: '候选外套',
        entity_ref: 'prod-1',
        evidence_refs: ['ev-1'],
        updated_at: '2026-12-15T07:00:00Z',
        actions: [{ id: 'after_buying', label: '买它之后', target_ref: 'prod-1' }],
        data: {
          product: {
            id: 'prod-1',
            external_id: '123456',
            title: '候选外套',
            price_fen: 21900,
            price_basis: 'page',
            image_urls: ['/assets/garments/navy.png'],
            url: 'https://item.taobao.com/item.htm?id=123456',
            wardrobe_gain: { unlocked_outfit_count: 5, matched_garment_ids: ['trouser'] },
          },
        },
      },
    ],
  };

  const fromTask = extractTaskReplyEnvelopes({
    id: 't-snake',
    result: { envelope: snakeEnvelope },
  });
  assert.equal(fromTask.length, 1);
  assert.equal(fromTask[0].replyId, 'reply-wire-snake');

  const fromEvent = extractGenerativeCards(null, [
    text('agent-snake', JSON.stringify(snakeEnvelope)),
  ]);
  assert.equal(fromEvent.length, 1);
  assert.equal(fromEvent[0].type, 'ProductCard');
  assert.equal(fromEvent[0].entityRef, 'prod-1');
  assert.equal(fromEvent[0].actions[0].targetRef, 'prod-1');
  assert.equal(fromEvent[0].data.product.priceFen, 21900);
});
