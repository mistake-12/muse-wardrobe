import test from 'node:test';
import assert from 'node:assert/strict';
import '../tryon-ikawn/offline-guard.mjs';
import {
  createFitService,
  parseOCR,
  readChart,
  recommendSize,
} from './index.mjs';
import { U1, U2 } from '../domain/fixtures-i0.mjs';
import { tables, mirror } from './experiment.mjs';
test('experiment variant without skuId, unsafe rows, late frames and resource counts', async () => {
  for (const format of ['ocr', 'vision']) {
    const stats = tables(format);
    assert.equal(stats.refusedUnsafe, 5);
    assert.equal(stats.accepted, format === 'ocr' ? 4 : 5);
    assert.equal(stats.wrongRows, 0);
    assert.deepEqual(stats.states.slice(5), [
      'chart_not_found',
      'unit_unknown',
      'method_unknown',
      'row_mismatch',
      'chart_stale',
    ]);
  }
  for (const rebuild of [true, false]) {
    const stats = await mirror(rebuild);
    assert.equal(stats.creates, rebuild ? 11 : 1);
    assert.equal(stats.dropped, 10);
    assert.equal(stats.released, stats.creates);
    assert.equal(stats.settled, stats.creates);
    assert.equal(stats.active, 0);
  }
});
const target = {
  itemId: '1234',
  skuId: 'oat',
  variant: 'short',
  snapshotId: 's1',
  chartRev: 1,
  sourceRef: 'img1',
  category: 'coat',
};
const text =
  '单位 cm 整围\n尺码 胸围 衣长 肩宽\nM 110 66 47\nL 114 68 48\nXL 118 70 49';
const evidence = { ...target, text };
const field = (value, method = 'flat') => ({ value, method, unit: 'cm' });
const reference = {
  id: 'g',
  category: 'coat',
  name: '外套',
  brand: 'A',
  styleCode: 'A123',
  sizeLabel: 'L',
  fitCut: 'regular',
  fabricStretch: 'low',
  measuredAt: '2026-12-01',
  postWashDeltaCm: { length: -1 },
  postWashNotes: '缩水',
  measurements: {
    chest: field(112, 'circumference'),
    length: field(67),
    shoulder: field(48),
  },
};
const bodyMeasurements = { consentGranted: true, chestNetCm: 93.7 };
const profile = {
  confirmed: true,
  revision: 0,
  bodyMeasurements,
  referenceGarments: [reference],
  feedback: [
    {
      itemId: '1234',
      skuId: 'oat',
      measurementConditions: 'sweater',
      part: 'shoulder',
      feeling: 'too_tight',
    },
  ],
};
function service(ports) {
  const s = createFitService(ports);
  s.select(U1, target);
  s.saveProfile(U1, profile);
  return s;
}
test('M19_reference_garment_112_vs_L_114_delta_plus_2', () => {
  const s = service();
  s.upload(U1, target, evidence);
  const card = s.recommend(U1, target, 'g', true);
  assert.equal(card.recommendedSize, 'L');
  assert.deepEqual(
    card.rows.map((r) => r.sizeLabel),
    ['M', 'L', 'XL'],
  );
  assert.deepEqual(
    card.rows.map((r) => r.deltas.map((d) => d.deltaCm)),
    [
      [-2, -1, -1, null],
      [2, 1, 0, null],
      [6, 3, 1, null],
    ],
  );
  assert.deepEqual(card.unknownParts, ['sleeve']);
  assert.deepEqual(
    card.rows[1].deltas.map((d) => d.label),
    ['+2 cm', '+1 cm', '0 cm', '未知'],
  );
  assert.ok(card.limitations.includes('视觉试穿预览不能证明真实合身'));
});
test('S08 private profile, consent, no body leakage, singleflight and exact feedback scope', async () => {
  const sent = [];
  const s = service({
    getDescriptionImages: async (...args) => {
      sent.push(args);
      return {
        data: { detail_imgs: ['fashion', 'chart'], detail_html: 'ignored' },
      };
    },
    selectImage: (images) => images[1],
    recognize: (image, b) => {
      sent.push([image, b]);
      return evidence;
    },
  });
  await assert.rejects(s.getChart(U1, target, false), /CONSENT_REQUIRED/);
  await Promise.all([
    s.getChart(U1, target, true),
    s.getChart(U1, target, true),
  ]);
  await s.getChart(U1, target, false);
  assert.deepEqual(sent, [['1234'], ['chart', target]]);
  assert.ok(
    !JSON.stringify(s.recommend(U1, target, 'g', true)).includes('93.7'),
  );
  assert.equal(
    s.privateProfile(U1, true).referenceGarments[0].postWashDeltaCm.length,
    -1,
  );
  assert.equal(s.privateProfile(U2, true), undefined);
  assert.throws(
    () =>
      s.saveProfile(U2, {
        ...profile,
        bodyMeasurements: { consentGranted: false },
      }),
    /CONSENT_REQUIRED/,
  );
  assert.throws(() => s.recommend(U1, target, 'g', false), /CONSENT_REQUIRED/);
  assert.throws(() => s.saveProfile(U1, profile), /REVISION_CONFLICT/);
  const q = { ...target, measurementConditions: 'sweater' };
  assert.equal(s.authorizedFeedback(U1, q, true).length, 1);
  assert.equal(
    s.authorizedFeedback(U1, { ...q, skuId: 'blue' }, true).length,
    0,
  );
  assert.throws(() => s.authorizedFeedback(U1, q, false), /CONSENT_REQUIRED/);
});
test('M20_sku_labels_only_refuse_guess_offer_upload', async () => {
  const s = service({ getDescriptionImages: async () => [] });
  assert.equal((await s.getChart(U1, target, true)).status, 'chart_not_found');
  s.upload(U1, target, { ...target, text: 'S/M/L' });
  const card = s.recommend(U1, target, 'g', true);
  assert.equal(card.recommendedSize, null);
  assert.ok(card.actions.includes('upload_size_chart_photo'));
  assert.equal(card.unknownParts.length, 4);
  assert.equal(parseOCR('cm 整围\n尺码 胸围\nM 1oo').status, 'ocr_failed');
  assert.equal(parseOCR('cm 整围\n尺码 胸围\nM 100 80').status, 'row_mismatch');
});
test('M21_ambiguous_56_chest_never_auto_doubled', () => {
  const chart = readChart(target, {
    ...target,
    text: 'cm\n尺码 胸围 衣长\nL 56 68',
  });
  const card = recommendSize(target, chart, reference);
  assert.equal(card.status, 'method_unknown');
  assert.equal(card.recommendedSize, null);
  assert.equal(card.rows[0].deltas[0].merchant.value, 56);
  assert.equal(card.rows[0].deltas[0].deltaCm, null);
  assert.equal(parseOCR(text.replace('cm', '')).status, 'unit_unknown');
  assert.equal(
    recommendSize(
      target,
      readChart(target, { ...target, text: text.replace('整围', '平铺') }),
      reference,
    ).status,
    'method_mismatch',
  );
  assert.equal(
    recommendSize(
      target,
      readChart(target, {
        ...target,
        text: 'inch 整围\n尺码 胸围 衣长\nM 44 26',
      }),
      reference,
    ).rows[0].deltas[0].deltaCm,
    -0.24,
  );
});
test('M22_invalidate_size_chart_across_product_switch', async () => {
  for (const patch of [
    { itemId: '4321' },
    { skuId: 'navy' },
    { variant: 'long' },
    { snapshotId: 's2' },
    { chartRev: 2 },
    { sourceRef: 'img2' },
  ]) {
    const s = service();
    s.upload(U1, target, evidence);
    const next = { ...target, ...patch };
    s.select(U1, next);
    assert.equal(s.recommend(U1, target, 'g', true).status, 'chart_stale');
    assert.equal(s.recommend(U1, next, 'g', true).recommendedSize, null);
    assert.equal(s.upload(U1, next, evidence).status, 'chart_stale');
    s.select(U1, target);
    assert.equal(s.recommend(U1, target, 'g', true).recommendedSize, null);
  }
  const gate = Promise.withResolvers();
  const s = service({
    getDescriptionImages: () => gate.promise,
    selectImage: (x) => x[0],
    recognize: () => evidence,
  });
  const delayed = s.getChart(U1, target, true);
  s.select(U1, { ...target, skuId: 'blue' });
  s.select(U1, target);
  gate.resolve(['image']);
  assert.equal((await delayed).status, 'chart_stale');
  assert.equal(s.recommend(U1, target, 'g', true).recommendedSize, null);
});
