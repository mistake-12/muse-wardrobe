import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GENERATIVE_CARD_TYPES,
  formatFenYuan,
} from '../types/muse2.ts';
import {
  ALLOWED_ACTION_IDS,
  formatActionFollowUp,
  formatBudgetSummary,
  formatCents,
  formatDeltaCm,
  formatMeasureCm,
  isGenerativeCardType,
  parseLumiReplyEnvelope,
  parseSharedInput,
  safeCardImageUrl,
  safeExternalUrl,
  sanitizeGenerativeAction,
  sanitizePlainText,
} from './utils.ts';
import {
  DEGRADED_CARD_FIXTURES,
  NORMAL_CARD_FIXTURES,
  createDemoLumiReplyEnvelope,
} from './fixtures.ts';

test('integer-cent formatting handles CNY fen accurately and never turns unknown prices into ¥0', () => {
  assert.equal(formatCents(21900), '¥219');
  assert.equal(formatCents(21950), '¥219.50');
  assert.equal(formatCents(0), '¥0');
  assert.equal(formatCents(21900, { exactDecimals: true }), '¥219.00');
  assert.equal(formatCents(null), '价格待确认');
  assert.equal(formatCents(undefined), '价格待确认');
  assert.equal(formatCents(-100), '价格待确认');
  assert.equal(formatCents(12.34), '价格待确认');
  assert.equal(formatFenYuan(50000), '¥500');

  assert.equal(formatBudgetSummary(0, 30000), '零新增预算');
  assert.equal(formatBudgetSummary(21900, 30000), '补购 ¥219 · 预算余 ¥81');
  assert.equal(formatBudgetSummary(35000, 30000), '补购 ¥350 · 超出预算 ¥50');
  assert.equal(
    formatBudgetSummary(null, 30000, false, 16900),
    '已知补购 ¥169（含待确认价格单品）',
  );
  assert.equal(
    formatBudgetSummary(null, 30000, false, 0),
    '部分候补商品价格待确认',
  );
});

test('measurement and cm delta formatters distinguish positive, negative, identical, and unknown values', () => {
  assert.equal(formatDeltaCm(2), '+2cm');
  assert.equal(formatDeltaCm(-1.5), '-1.5cm');
  assert.equal(formatDeltaCm(0), '相同');
  assert.equal(formatDeltaCm(null), '未知');
  assert.equal(formatDeltaCm(undefined), '未知');

  assert.equal(formatMeasureCm(112), '112cm');
  assert.equal(formatMeasureCm(59.5), '59.5cm');
  assert.equal(formatMeasureCm(0), '未知');
  assert.equal(formatMeasureCm(null), '未知');
});

test('XSS and URL safety guards reject script injections, unsafe schemes, credentials, and untrusted trackers', () => {
  assert.equal(safeExternalUrl('https://item.taobao.com/item.htm?id=784512369012'), 'https://item.taobao.com/item.htm?id=784512369012');
  assert.equal(safeExternalUrl('javascript:alert(1)'), '');
  assert.equal(safeExternalUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(safeExternalUrl('file:///etc/passwd'), '');
  assert.equal(safeExternalUrl('https://user:pass@evil.example/path'), '');

  assert.equal(safeCardImageUrl('/assets/garments/navy.png'), '/assets/garments/navy.png');
  assert.equal(
    safeCardImageUrl('/api/v1/media/12345678-1234-1234-1234-123456789abc/content?token=ok'),
    '/api/v1/media/12345678-1234-1234-1234-123456789abc/content?token=ok',
  );
  assert.equal(
    safeCardImageUrl('https://sns-webpic-qc.xhscdn.com/photo/abc/format/heic'),
    'https://sns-webpic-qc.xhscdn.com/photo/abc/format/webp',
  );
  assert.equal(
    safeCardImageUrl('https://img.alicdn.com/imgextra/coat.jpg'),
    'https://img.alicdn.com/imgextra/coat.jpg',
  );
  assert.equal(safeCardImageUrl('https://tracker.evil.example/pixel.png'), '');
  assert.equal(safeCardImageUrl('data:image/svg+xml,<svg onload=alert(1)>'), '');
  assert.equal(safeCardImageUrl('javascript:alert(1)'), '');

  const cleaned = sanitizePlainText('<b>外套</b><script>alert(1)</script> 午夜蓝');
  assert.equal(cleaned, '外套 午夜蓝');
  assert.ok(!cleaned.includes('<script'));
});

test('all 11 Generative UI card types have valid normal and degraded fixtures that round-trip through parseLumiReplyEnvelope', () => {
  assert.equal(GENERATIVE_CARD_TYPES.length, 11);

  for (const cardType of GENERATIVE_CARD_TYPES) {
    assert.ok(isGenerativeCardType(cardType));
    const normal = NORMAL_CARD_FIXTURES[cardType];
    const degraded = DEGRADED_CARD_FIXTURES[cardType];
    assert.equal(normal.type, cardType);
    assert.equal(degraded.type, cardType);

    const parsed = parseLumiReplyEnvelope(
      JSON.stringify({
        schemaVersion: 1,
        replyId: `r-${cardType}`,
        turnId: `t-${cardType}`,
        state: 'complete',
        blocks: [
          { kind: 'text', text: `说明：${cardType}` },
          normal,
          degraded,
        ],
      }),
    );

    assert.ok(parsed, `Envelope failed for ${cardType}`);
    assert.equal(parsed.blocks.length, 3);
    assert.equal(parsed.blocks[1].kind, 'card');
    assert.equal(parsed.blocks[1].type, cardType);
    assert.equal(parsed.blocks[2].kind, 'card');
    assert.equal(parsed.blocks[2].type, cardType);
  }
});

test('parseLumiReplyEnvelope sanitizes XSS, filters unregistered actionIds, and preserves safe summary for unknown card types', () => {
  const envelope = parseLumiReplyEnvelope({
    schemaVersion: 1,
    replyId: 'r-sec',
    turnId: 't-sec',
    state: 'partial',
    blocks: [
      { kind: 'text', text: '安全正文<script>alert(1)</script>' },
      {
        kind: 'card',
        id: 'c-outfit',
        type: 'OutfitCard',
        rev: 1,
        status: 'ready',
        title: '<img src=x onerror=alert(1)>三套推荐',
        updatedAt: '2026-12-15T07:00:00Z',
        actions: [
          { id: 'try_on', label: '试穿' },
          { id: 'eval_arbitrary_js', label: '非法动作' },
        ],
        data: NORMAL_CARD_FIXTURES.OutfitCard.data,
      },
      {
        kind: 'card',
        id: 'c-future',
        type: 'FutureARCardV9',
        rev: 1,
        status: 'ready',
        title: '未来卡片',
        subtitle: '仅新版客户端支持',
        updatedAt: '2026-12-15T07:00:00Z',
        actions: [],
        data: {},
      },
    ],
  });

  assert.ok(envelope);
  assert.equal(envelope.blocks.length, 3);
  assert.equal(envelope.blocks[0].kind, 'text');
  assert.ok(!envelope.blocks[0].text.includes('<script'));

  const outfitCard = envelope.blocks[1];
  assert.equal(outfitCard.kind, 'card');
  assert.equal(outfitCard.title, '三套推荐');
  assert.equal(outfitCard.actions.length, 1);
  assert.equal(outfitCard.actions[0].id, 'try_on');

  const unknown = envelope.blocks[2];
  assert.equal(unknown.kind, 'unknown_card');
  assert.equal(unknown.rawType, 'FutureARCardV9');
  assert.equal(unknown.summary, '仅新版客户端支持');

  assert.equal(parseLumiReplyEnvelope({ schemaVersion: 2, blocks: [] }), null);
  assert.equal(sanitizeGenerativeAction({ id: 'drop_table', label: 'bad' }), null);
  assert.ok(ALLOWED_ACTION_IDS.has('after_buying'));
});

test('OutfitCard and ProductCard fixtures carry verifiable "买它之后" and "衣橱增益" evidence without auto-owning candidates', () => {
  const outfitCard = NORMAL_CARD_FIXTURES.OutfitCard;
  assert.equal(outfitCard.type, 'OutfitCard');
  assert.equal(outfitCard.data.outfits.length, 3);
  assert.deepEqual(
    outfitCard.data.outfits.map((o) => o.tier),
    ['safe', 'breakthrough', 'advanced'],
  );

  const advanced = outfitCard.data.outfits.find((o) => o.tier === 'advanced');
  assert.ok(advanced?.afterBuying);
  assert.equal(advanced.afterBuying.unlockedCount, 8);
  assert.ok(advanced.afterBuying.combinations.length >= 3);
  assert.ok(
    advanced.afterBuying.combinations.every(
      (c) => c.garmentIds.length > 0 && c.rationale.length > 0,
    ),
  );

  const productCard = NORMAL_CARD_FIXTURES.ProductCard;
  assert.equal(productCard.type, 'ProductCard');
  assert.equal(productCard.data.product.owned, false);
  assert.equal(productCard.data.product.priceFen, 21900);
  assert.equal(productCard.data.product.wardrobeGain.unlockedOutfitCount, 8);

  const degradedProduct = DEGRADED_CARD_FIXTURES.ProductCard;
  assert.equal(degradedProduct.type, 'ProductCard');
  assert.equal(safeExternalUrl(degradedProduct.data.product.url), '');
  assert.equal(degradedProduct.data.product.priceFen, null);
});

test('TryOnCard reflects iKawn Mirror for realtime mode and carries mandatory truthful fit boundary', () => {
  const normalTryOn = NORMAL_CARD_FIXTURES.TryOnCard;
  const degradedTryOn = DEGRADED_CARD_FIXTURES.TryOnCard;
  assert.equal(normalTryOn.type, 'TryOnCard');
  assert.equal(degradedTryOn.type, 'TryOnCard');
  assert.ok(normalTryOn.data.truthfulFitNotice.includes('视觉生成仅供审美参考'));
  assert.equal(normalTryOn.data.provider, 'seedream');
  assert.equal(degradedTryOn.data.mode, 'realtime');
  assert.equal(degradedTryOn.data.provider, 'ikawn');
  assert.equal(degradedTryOn.data.executionMode, 'safe_preview');
  assert.ok(
    degradedTryOn.data.provenanceTags.some((tag) => tag.includes('iKawn Mirror')),
  );
});

test('parseSharedInput detects Xiaohongshu, Taobao, Tmall URLs and Chinese share copy cleanly', () => {
  const xhs = parseSharedInput(
    '「冬季短外套通勤」 https://www.xiaohongshu.com/explore/67a1b2c3d4e5f6a7b8c9d0e1',
  );
  assert.ok(xhs);
  assert.equal(xhs.platform, 'xiaohongshu');
  assert.equal(xhs.noteId, '67a1b2c3d4e5f6a7b8c9d0e1');
  assert.equal(xhs.suggestedIntent, 'xhs_link_extract');
  assert.equal(
    xhs.canonicalUrl,
    'https://www.xiaohongshu.com/explore/67a1b2c3d4e5f6a7b8c9d0e1',
  );

  const tb = parseSharedInput(
    '【淘宝】极简短款藏蓝毛呢外套 ¥219 https://item.taobao.com/item.htm?id=784512369012',
  );
  assert.ok(tb);
  assert.equal(tb.platform, 'taobao');
  assert.equal(tb.itemId, '784512369012');
  assert.equal(tb.extractedPriceFen, 21900);
  assert.equal(tb.suggestedIntent, 'taobao_link_size_tryon');

  const tmall = parseSharedInput(
    '【天猫】复古深棕皮衣 ¥469.50 https://detail.tmall.com/item.htm?id=819204561128',
  );
  assert.ok(tmall);
  assert.equal(tmall.platform, 'tmall');
  assert.equal(tmall.itemId, '819204561128');
  assert.equal(tmall.extractedPriceFen, 46950);

  const kouling = parseSharedInput('【淘宝】复古宽松夹克 ￥AbCdEf12345￥ 打开淘宝');
  assert.ok(kouling);
  assert.equal(kouling.platform, 'taobao');
  assert.equal(kouling.suggestedIntent, 'taobao_link_size_tryon');

  assert.equal(parseSharedInput('javascript:alert(1)'), null);
  assert.equal(parseSharedInput('今天天气不错'), null);
});

test('demo scenario router and structured action follow-up helper cover key MUSE 2.0 journeys', () => {
  const research = createDemoLumiReplyEnvelope('山系穿搭深度研究');
  assert.equal(research.blocks[1].kind, 'card');
  assert.equal(research.blocks[1].type, 'ReportCard');

  const travel = createDemoLumiReplyEnvelope('东京5天7件行李打包');
  assert.equal(travel.blocks[1].kind, 'card');
  assert.equal(travel.blocks[1].type, 'CalendarCard');

  const delegation = createDemoLumiReplyEnvelope('≤500元深棕皮衣长期委托');
  assert.equal(delegation.blocks[1].kind, 'card');
  assert.equal(delegation.blocks[1].type, 'TaskCard');

  assert.match(
    formatActionFollowUp({
      id: 'after_buying',
      label: '买它之后',
      payload: { itemName: '午夜蓝短外套' },
    }),
    /买它之后/,
  );
  assert.match(
    formatActionFollowUp({
      id: 'swap_item',
      label: '换一件',
      payload: { slot: 'coat' },
    }),
    /外套/,
  );
});

test('parseLumiReplyEnvelope round-trips backend snake_case envelopes and packages/qoder/cards.mjs builders', async () => {
  const backendCards = await import('../../packages/qoder/cards.mjs');

  const rawBackendEnvelope = backendCards.buildLumiReplyEnvelope({
    replyId: 'reply-snake-1',
    turnId: 'turn-snake-1',
    state: 'complete',
    blocks: [
      { kind: 'text', text: '后端生成的 snake_case 回复。' },
      backendCards.buildOutfitCard(
        {
          id: 'look-snake-1',
          revision: 2,
          scene: 'meeting',
          tier: 'advanced',
          title: '藏蓝短外套混搭方案',
          locked_slots: ['bottom'],
          owned_count: 4,
          candidate_count: 1,
          added_budget_fen: 21900,
          known_subtotal_fen: 21900,
          cost_complete: true,
          unlocked_combinations_count: 6,
          styling_tip: '短外套露出高腰线',
          rationale: '兼顾通勤与步行',
          items: [
            {
              slot: 'coat',
              source: 'candidate_product',
              ref_id: 'prod-7845',
              name: '午夜蓝短外套',
              image_url: '/assets/garments/navy.png',
              locked: false,
              price_fen: 21900,
              product_url: 'https://item.taobao.com/item.htm?id=784512369012',
              shop_name: '示范买手店',
            },
          ],
          after_buying: {
            candidate_product_id: 'prod-7845',
            candidate_name: '午夜蓝短外套',
            candidate_price_fen: 21900,
            unlocked_count: 6,
            matched_owned_count: 5,
            combinations: [
              {
                combination_id: 'c1',
                title: '通勤组合',
                scene: 'meeting',
                garment_ids: ['trouser', 'tee'],
                garment_names: ['黑西裤', '白T'],
                rationale: '利落显高',
              },
            ],
          },
        },
        { budgetCapFen: 30000 },
      ),
      backendCards.buildProductCard({
        id: 'prod-tb-1',
        external_id: '784512369012',
        title: '午夜蓝短外套',
        price_fen: 21900,
        price_basis: 'page',
        image_urls: ['/assets/garments/navy.png'],
        url: 'https://item.taobao.com/item.htm?id=784512369012',
        shop_name: '示范店',
        is_tmall: true,
        wardrobe_gain: {
          matched_garment_ids: ['trouser', 'tee'],
          matched_garment_count: 2,
          unlocked_outfit_count: 6,
          duplicate_warning: false,
          duplicate_garment_ids: [],
          combinations: [],
        },
      }),
      backendCards.buildTryOnCard({
        id: 'tryon-rt-1',
        mode: 'safe_preview',
        outfit_title: '实时试穿预览',
        outfit_revision: 2,
        person_source_label: '安全预览模型',
        result_image_url: '/assets/models/female.png',
        is_stale_draft: false,
        provenance_tags: ['iKawn Mirror'],
      }),
      backendCards.buildComparisonCard({
        id: 'cmp-1',
        subject: 'product',
        price_comparison_allowed: true,
        recommended_entry_id: 'e1',
        dimensions: [{ key: 'price_band', label: '价格' }],
        entries: [
          {
            id: 'e1',
            title: '藏蓝款',
            price_fen: 21900,
            wardrobe_gain_count: 6,
            metrics: { price_band: '¥219' },
          },
        ],
        verdict: '藏蓝款更百搭',
      }),
      backendCards.buildTaskCard({
        schedule_id: 'sched-brown-jacket',
        title: '持续关注 ≤¥500 深棕皮衣',
        goal: '匹配现有西裤',
        frequency: '每 48 小时',
        budget_cap_fen: 50000,
        constraints: ['预算 ≤ ¥500'],
        paused: false,
        next_run_at: '2026-12-17T02:00:00.000Z',
      }),
    ],
  });

  // Verify backend actually emits snake_case wire format
  assert.equal(rawBackendEnvelope.schema_version, 1);
  assert.equal(rawBackendEnvelope.reply_id, 'reply-snake-1');

  const parsed = parseLumiReplyEnvelope(JSON.stringify(rawBackendEnvelope));
  assert.ok(parsed);
  assert.equal(parsed.schemaVersion, 1);
  assert.equal(parsed.replyId, 'reply-snake-1');
  assert.equal(parsed.turnId, 'turn-snake-1');
  assert.equal(parsed.blocks.length, 6);

  const outfitCard = parsed.blocks[1];
  assert.equal(outfitCard.kind, 'card');
  assert.equal(outfitCard.type, 'OutfitCard');
  assert.equal(outfitCard.entityRef, 'look-snake-1');
  assert.equal(outfitCard.data.activeTier, 'advanced');
  assert.equal(outfitCard.data.budgetCapFen, 30000);
  assert.equal(outfitCard.data.outfits[0].addedBudgetFen, 21900);
  assert.equal(outfitCard.data.outfits[0].afterBuying?.unlockedCount, 6);
  assert.equal(outfitCard.data.outfits[0].items[0].priceFen, 21900);

  const productCard = parsed.blocks[2];
  assert.equal(productCard.kind, 'card');
  assert.equal(productCard.type, 'ProductCard');
  assert.equal(productCard.data.product.priceFen, 21900);
  assert.equal(productCard.data.product.owned, false);
  assert.equal(productCard.data.product.shop.name, '示范店');
  assert.equal(productCard.data.product.wardrobeGain.unlockedOutfitCount, 6);

  const tryonCard = parsed.blocks[3];
  assert.equal(tryonCard.kind, 'card');
  assert.equal(tryonCard.type, 'TryOnCard');
  assert.equal(tryonCard.data.mode, 'realtime');
  assert.equal(tryonCard.data.provider, 'ikawn');
  assert.equal(tryonCard.data.executionMode, 'safe_preview');

  const cmpCard = parsed.blocks[4];
  assert.equal(cmpCard.kind, 'card');
  assert.equal(cmpCard.type, 'ComparisonCard');
  assert.equal(cmpCard.data.recommendedEntryId, 'e1');
  // Preserve dictionary key in entry.metrics so entry.metrics[dim.key] matches
  assert.equal(cmpCard.data.entries[0].metrics.price_band, '¥219');

  const taskCard = parsed.blocks[5];
  assert.equal(taskCard.kind, 'card');
  assert.equal(taskCard.type, 'TaskCard');
  assert.equal(taskCard.data.schedule?.budgetCapFen, 50000);
  assert.equal(taskCard.data.schedule?.cadenceLabel, '每 48 小时');
  assert.equal(taskCard.data.taskKind, 'delegation');

  const daily = backendCards.buildLumiReplyEnvelope({
    blocks: [backendCards.buildTaskCard({
      id: 'sched-daily',
      kind: 'daily_outfit',
      cadence_label: 'daily · 至 2026-12-17T02:30:00.000Z',
      cron_or_rule: '10:00',
      next_run_at: new Date('2026-12-17T02:00:00.000Z'),
    })],
  });
  const reminder = parseLumiReplyEnvelope(JSON.stringify(daily)).blocks[0];
  assert.equal(reminder.data.taskKind, 'schedule');
  assert.equal(reminder.data.schedule.cadenceLabel, '每天 10:00');
  assert.equal(reminder.data.schedule.nextRunAt, '2026-12-17T02:00:00.000Z');
});
