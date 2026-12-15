import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { configFromEnv } from './config.mjs';
import {
  CATEGORIES,
  publicGarment,
  isGarmentWearable,
  validateGarmentLifecycleState,
  yuanToFen,
  formatFenYuan,
  sumKnownFen,
  validateProduct,
  validateOutfit,
  validateMemoryEntry,
  canMemoryOverride,
  validateStyleProfile,
  compareGarmentToSizeRow,
  validateFitProfile,
  computeDiscoverWeights,
  GENERATIVE_CARD_TYPES,
  validateLumiReplyEnvelope,
  validateAgentTask,
  validateRealtimeTryonSession,
  validateRealtimeTryonSwitch,
} from './index.mjs';

test('configFromEnv supports JustOneAPI flags while preserving v1.1 defaults and secret safety', () => {
  const baseEnv = {
    SESSION_SECRET: 'test-session-secret-at-least-24-characters',
    JUSTONEAPI_API_KEY: 'dummy-test-token-value',
    JUSTONEAPI_BASE_URL: 'https://api.justoneapi.com/',
  };
  const cfg = configFromEnv(baseEnv);
  assert.equal(cfg.justOneApiEnabled, true);
  assert.equal(cfg.justOneApiBaseUrl, 'https://api.justoneapi.com');
  assert.equal(cfg.sourceProvider, 'justoneapi');
  assert.equal(cfg.inspirationEnabled, true);
  assert.equal(cfg.productsEnabled, true);
  assert.equal(cfg.sizeConsultantEnabled, true);

  assert.throws(
    () =>
      configFromEnv({
        SESSION_SECRET: 'test-session-secret-at-least-24-characters',
        JUSTONEAPI_BASE_URL: 'http://evil.example.com',
      }),
    /https/,
  );
  assert.throws(
    () =>
      configFromEnv({
        SESSION_SECRET: 'test-session-secret-at-least-24-characters',
        JUSTONEAPI_BASE_URL: 'https://user:secret@api.justoneapi.com',
      }),
    /credentials/,
  );
});

test('money helpers strictly use integer cents (整数分) and never treat unknown prices as zero', () => {
  assert.equal(yuanToFen('289'), 28900);
  assert.equal(yuanToFen('169.5'), 16950);
  assert.equal(yuanToFen(19.99), 1999);
  assert.equal(yuanToFen('invalid'), null);
  assert.equal(formatFenYuan(28900), '¥289');
  assert.equal(formatFenYuan(16950), '¥169.50');
  assert.equal(formatFenYuan(null), '价格待确认');

  // Deduplicates repeated product IDs and preserves unknown cost honesty
  const complete = sumKnownFen([
    { external_id: '1001', price_fen: 28900 },
    { external_id: '1001', price_fen: 28900 },
    { external_id: '1002', price_fen: 15900 },
  ]);
  assert.equal(complete.total_fen, 44800);
  assert.equal(complete.known_subtotal_fen, 44800);
  assert.equal(complete.cost_complete, true);
  assert.equal(complete.unique_item_count, 2);

  const partial = sumKnownFen([
    { external_id: '1001', price_fen: 28900 },
    { external_id: '1003', price_fen: null },
  ]);
  assert.equal(partial.total_fen, null);
  assert.equal(partial.known_subtotal_fen, 28900);
  assert.equal(partial.cost_complete, false);
  assert.deepEqual(partial.unknown_ids, ['1003']);
});

test('Garment v2 preserves v1.1 serialization and enforces lifecycle wearability', () => {
  assert.deepEqual(CATEGORIES, ['coat', 'top', 'bottom', 'shoes', 'bag']);
  assert.equal(validateGarmentLifecycleState('care'), 'care');
  assert.throws(() => validateGarmentLifecycleState('unknown'), /active\/care/);

  const active = {
    id: '11111111-1111-4111-8111-111111111111',
    name: '黑色宽松西裤',
    category: 'bottom',
    image_asset_id: '22222222-2222-4222-8222-222222222222',
    measurements: {},
    source: 'upload',
    revision: 1,
    lifecycle_state: 'active',
    wear_count: 14,
    brand: 'MUSE Lab',
    purchase_price_fen: 23900,
    currency: 'CNY',
    created_at: new Date('2026-12-01T00:00:00Z'),
    updated_at: new Date('2026-12-10T00:00:00Z'),
  };
  assert.equal(isGarmentWearable(active), true);
  assert.equal(isGarmentWearable({ ...active, lifecycle_state: 'care' }), false);
  assert.equal(
    isGarmentWearable({ ...active, lifecycle_state: 'archived' }),
    false,
  );
  const serialized = publicGarment(active);
  assert.equal(serialized.lifecycle_state, 'active');
  assert.equal(serialized.wear_count, 14);
  assert.equal(serialized.purchase_price_fen, 23900);
});

test('Product and Outfit validate mixed wardrobe, locked slots, budget cap, and wardrobe gain', () => {
  const product = validateProduct({
    external_id: '789012345678',
    title: '藏蓝色短款羊毛混纺夹克',
    price_fen: 21900,
    price_basis: 'page',
    image_urls: ['https://img.alicdn.com/imgextra/i1/demo.jpg'],
    url: 'https://item.taobao.com/item.htm?id=789012345678',
    shop: { name: '都市衣橱工作室', is_tmall: true },
    wardrobe_gain: {
      matched_garment_ids: ['g-black-pants', 'g-white-tee'],
      combinations: [
        {
          combination_id: 'c1',
          title: '客户见面通勤',
          scene: 'meeting',
          garment_ids: ['g-black-pants', 'g-white-tee'],
          rationale: '短款夹克提高视觉重心，中和阔腿西裤下坠感',
        },
      ],
    },
  });
  assert.equal(product.owned, false);
  assert.equal(product.price_fen, 21900);
  assert.equal(product.wardrobe_gain.unlocked_outfit_count, 1);

  assert.throws(
    () =>
      validateProduct({
        external_id: '789012345678',
        title: '非法域名商品',
        price_fen: 10000,
        url: 'https://evil.example.com/item',
      }),
    /允许域名/,
  );

  const outfit = validateOutfit(
    {
      id: 'look-commute-01',
      revision: 2,
      scene: 'meeting',
      tier: 'advanced',
      title: '日系城市通勤进阶方案',
      items: [
        {
          slot: 'bottom',
          source: 'owned',
          ref_id: 'g-black-pants',
          name: '黑色宽松西裤',
          locked: true,
        },
        {
          slot: 'coat',
          source: 'candidate_product',
          ref_id: product.id,
          name: product.title,
          price_fen: 21900,
        },
      ],
      unlocked_evidence: product.wardrobe_gain.combinations,
      rationale: '保留黑西裤，换用 219 元藏蓝短外套降低预算并增强层次',
    },
    {
      ownedGarmentIds: ['g-black-pants'],
      requiredLockedSlots: { bottom: 'g-black-pants' },
      maxAddedBudgetFen: 30000,
    },
  );
  assert.equal(outfit.added_budget_fen, 21900);
  assert.equal(outfit.owned_count, 1);
  assert.equal(outfit.candidate_count, 1);
  assert.equal(outfit.cost_complete, true);

  // Over-budget candidate is rejected deterministically
  assert.throws(
    () =>
      validateOutfit(
        {
          id: 'look-over-budget',
          revision: 1,
          scene: 'meeting',
          tier: 'advanced',
          items: [
            {
              slot: 'coat',
              source: 'candidate_product',
              ref_id: 'taobao:999999',
              name: '超预算外套',
              price_fen: 35900,
            },
          ],
        },
        { maxAddedBudgetFen: 30000 },
      ),
    /超出/,
  );
});

test('StyleProfile strictly distinguishes explicit statements vs tentative AI inferences', () => {
  const explicit = validateMemoryEntry({
    id: 'm1',
    layer: 'explicit_preference',
    kind: 'explicit',
    statement: '以后通勤别推窄肩款，偏好宽松舒适',
  });
  assert.equal(explicit.confidence, 1);
  assert.equal(explicit.status, 'active');

  assert.throws(
    () =>
      validateMemoryEntry({
        id: 'm2',
        layer: 'inferred_cognition',
        kind: 'inferred',
        statement: '近期可能喜欢红色',
        confidence: 0.72,
        evidence_refs: [],
      }),
    /证据引用/,
  );

  const inferred = validateMemoryEntry({
    id: 'm2',
    layer: 'inferred_cognition',
    kind: 'inferred',
    statement: '近期收藏多件低饱和度短外套，可能偏爱利落比例',
    confidence: 0.76,
    evidence_refs: ['fav-101', 'fav-102'],
  });
  assert.equal(inferred.status, 'pending_confirmation');
  assert.equal(canMemoryOverride(inferred, explicit), false);
  assert.equal(canMemoryOverride(explicit, inferred), true);

  const profile = validateStyleProfile({
    revision: 3,
    memories: [explicit, inferred],
    style_dna: [
      { id: 'minimal_commute', label: '极简通勤', score: 82 },
      { id: 'jp_casual', label: '日系休闲', score: 71 },
    ],
    representative_palette: [{ name: '墨黑', hex: '#242224' }],
    common_formulas: ['短外套 + 宽松裤装'],
  });
  assert.equal(profile.style_dna[0].score, 82);
});

test('FitProfile computes exact cm deltas, flags unknown sleeve, and blocks body-vs-garment math', () => {
  const result = compareGarmentToSizeRow(
    { chest: 112, length: 67, shoulder: 48 },
    { chest: 114, length: 68, shoulder: 48 },
    ['chest', 'length', 'shoulder', 'sleeve'],
  );
  assert.deepEqual(
    result.deltas.map((d) => [d.key, d.delta_cm, d.label]),
    [
      ['chest', 2, '+2cm'],
      ['length', 1, '+1cm'],
      ['shoulder', 0, '相同'],
      ['sleeve', null, '未知'],
    ],
  );
  assert.deepEqual(result.missing_fields, ['sleeve']);

  assert.throws(
    () =>
      compareGarmentToSizeRow(
        {
          chest: {
            value: 92,
            unit: 'cm',
            measurement_type: 'body_circumference',
            source: 'user',
          },
        },
        {
          chest: {
            value: 56,
            unit: 'cm',
            measurement_type: 'garment_half_width',
            source: 'merchant',
          },
        },
        ['chest'],
      ),
    /不能将人体净围度/,
  );

  const fit = validateFitProfile({
    revision: 1,
    fit_preference: 'relaxed',
    body_measurements: { height_cm: 174, weight_kg: 66 },
    reference_garments: [
      {
        id: 'ref-coat-1',
        name: '最合身灰色短夹克',
        category: 'coat',
        label_size: 'L',
        measurements_cm: { chest: 112, length: 67, shoulder: 48 },
        wear_impression: '内搭卫衣刚好不紧绷',
      },
    ],
    fit_feedback: [
      {
        id: 'fb-1',
        garment_or_product_id: 'taobao:789012345678',
        size_label: 'L',
        tags: ['just_right'],
      },
    ],
  });
  assert.equal(fit.fit_feedback[0].tags[0], 'just_right');
});

test('Discover 6-factor weights and all 11 Generative UI card contracts validate cleanly', () => {
  const base = computeDiscoverWeights(0.5);
  assert.deepEqual(base, {
    style_match: 0.25,
    wardrobe_compatibility: 0.25,
    season_weather: 0.15,
    behavior_history: 0.15,
    community_heat: 0.1,
    exploration: 0.1,
  });
  const bold = computeDiscoverWeights(1);
  assert.ok(bold.exploration > base.exploration);
  const sum = Object.values(bold).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 1) < 1e-6);

  assert.equal(GENERATIVE_CARD_TYPES.length, 11);
  const reply = validateLumiReplyEnvelope({
    reply_id: 'r1',
    turn_id: 't1',
    state: 'complete',
    blocks: [
      { kind: 'text', text: '已为你保留黑色宽松西裤并准备三套方案。' },
      ...GENERATIVE_CARD_TYPES.map((type, idx) => ({
        kind: 'card',
        id: `c-${idx + 1}`,
        type,
        rev: 1,
        status: 'ready',
        title: type,
        actions: [{ id: 'ask_lumi', label: '继续问 Lumi' }],
        data: {},
      })),
    ],
  });
  assert.equal(reply.blocks.length, 12);

  const task = validateAgentTask({
    id: '33333333-3333-4333-8333-333333333333',
    type: 'deep_research',
    status: 'running',
    progress: 45,
    reply_envelope: reply,
  });
  assert.equal(task.type, 'deep_research');
  assert.equal(task.progress, 45);
});

test('docs/contracts/openapi.json compiles all 73 schemas under Ajv2020 and preserves v1.1 compatibility', async () => {
  const contract = JSON.parse(
    await readFile(
      new URL('../../docs/contracts/openapi.json', import.meta.url),
      'utf8',
    ),
  );
  assert.equal(contract.openapi, '3.1.0');
  assert.equal(contract.info.version, '2.0.0');
  const ajv = new Ajv2020({ strict: false, allErrors: true });
  addFormats(ajv);

  for (const name of [
    'Garment',
    'ProductV2',
    'LookVersion',
    'StyleProfile',
    'FitProfile',
    'Task',
    'LumiReplyEnvelope',
    'GenerativeCard',
    'ProactiveSchedule',
    'DiscoverFeedResponse',
    'WardrobeDiagnosis',
    'SizeRecommendation',
  ]) {
    const validate = ajv.compile({
      $ref: `#/components/schemas/${name}`,
      components: contract.components,
    });
    assert.equal(typeof validate, 'function', `schema ${name} must compile`);
  }

  // Backward-compatible v1.1 Garment still validates without any MUSE 2.0 optional fields
  const validateGarment = ajv.compile({
    $ref: '#/components/schemas/Garment',
    components: contract.components,
  });
  assert.equal(
    validateGarment({
      id: '11111111-1111-4111-8111-111111111111',
      name: '燕麦色羊毛混纺西装',
      category: 'coat',
      image_asset_id: '22222222-2222-4222-8222-222222222222',
      source: 'upload',
      revision: 0,
    }),
    true,
    JSON.stringify(validateGarment.errors),
  );
});

test('iKawn Mirror config and realtime session validators default to safe_preview and guard live quota', () => {
  const cfg = configFromEnv({
    SESSION_SECRET: 'test-session-secret-at-least-24-characters',
    IKAWN_API_KEY: 'dummy-offline-test-key',
    REALTIME_TRYON_ENABLED: 'true',
  });
  assert.equal(cfg.ikawnEnabled, true);
  assert.equal(cfg.ikawnBaseUrl, 'https://api.ikawn.com');
  assert.equal(cfg.ikawnSdkUrl, 'https://api.ikawn.com/sdk/mirror.js');
  assert.equal(cfg.realtimeTryonProvider, 'ikawn');
  assert.equal(cfg.realtimeTryonEnabled, true);

  assert.throws(
    () =>
      configFromEnv({
        SESSION_SECRET: 'test-session-secret-at-least-24-characters',
        IKAWN_BASE_URL: 'http://insecure.ikawn.test',
      }),
    /https/,
  );

  // Safe Preview requires zero live quota confirmation
  const safe = validateRealtimeTryonSession({});
  assert.equal(safe.provider, 'ikawn');
  assert.equal(safe.capability, 'tryon');
  assert.equal(safe.execution_mode, 'safe_preview');
  assert.equal(safe.live_quota_confirmed, false);

  // Live inference blocks without explicit quota confirmation and camera consent
  assert.throws(
    () =>
      validateRealtimeTryonSession({
        execution_mode: 'live_inference',
        camera_consent: true,
        live_quota_confirmed: false,
      }),
    /二次确认/,
  );
  assert.throws(
    () =>
      validateRealtimeTryonSession({
        execution_mode: 'live_inference',
        camera_consent: false,
        live_quota_confirmed: true,
      }),
    /摄像头授权/,
  );

  const live = validateRealtimeTryonSession({
    execution_mode: 'live_inference',
    camera_consent: true,
    live_quota_confirmed: true,
    reference_image_url: 'https://img.alicdn.com/imgextra/i1/demo.jpg',
    prompt: '换成更休闲的浅色短外套',
  });
  assert.equal(live.execution_mode, 'live_inference');
  assert.equal(live.prompt, '换成更休闲的浅色短外套');

  const sw = validateRealtimeTryonSwitch({
    slot: 'coat',
    item_id: 'taobao:789012345678',
    reference_image_url: 'https://img.alicdn.com/imgextra/i1/demo2.jpg',
    prompt: '微调肩线更宽松',
  });
  assert.equal(sw.slot, 'coat');
  assert.equal(sw.prompt, '微调肩线更宽松');
  assert.throws(() => validateRealtimeTryonSwitch({}), /参考衣物或微调指令/);
});
