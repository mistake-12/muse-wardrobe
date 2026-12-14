import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareGarmentPart,
  computeBodyNetEaseGuidance,
  evaluateFitRecommendation,
  formatSignedDeltaCm,
  normalizeToCm,
  scopeFitFeedbackToSku,
  validateChartSkuBinding,
} from './fitMath.ts';

const REFERENCE_COAT_S08 = {
  id: 'ref-grey-coat',
  name: '自有灰色通勤外套',
  category: 'coat',
  brand: 'MUSE Lab',
  styleCode: 'ML-COAT-09',
  sizeLabel: 'L',
  measuredAt: '2026-12-10',
  fabricStretch: 'none',
  fitCut: 'relaxed',
  postWashNotes: '干洗一次后衣长无明显缩水',
  measurements: {
    chest: { value: 112, unit: 'cm', method: 'garment_circumference' },
    length: { value: 67, unit: 'cm', method: 'garment_linear' },
    shoulder: { value: 48, unit: 'cm', method: 'garment_linear' },
    sleeve: { value: null, unit: 'cm', method: 'garment_linear' },
  },
};

const BODY_NET_PROFILE = {
  consentGranted: true,
  heightCm: 170,
  weightKg: 60,
  chestNetCm: 92,
  shoulderNetCm: 41,
  waistNetCm: 72,
  hipNetCm: 96,
  inseamCm: 76,
  fitPreference: 'relaxed',
  updatedAt: '2026-12-10T00:00:00Z',
  revision: 1,
};

const NAVY_SKU = {
  itemId: 'p-navy-219',
  skuId: 'sku-navy-219',
  productTitle: '219元 藏蓝色短款通勤外套',
  category: 'coat',
  brand: 'Commute Studio',
};

const NAVY_CHART_OK = {
  chartId: 'chart-navy-v1',
  chartRevision: 1,
  itemId: 'p-navy-219',
  skuId: 'sku-navy-219',
  productTitle: '219元 藏蓝色短款通勤外套',
  category: 'coat',
  sourceKind: 'merchant_table',
  sourceLabel: '淘宝详情页商家尺码表',
  sourceRef: 'https://item.taobao.com/item.htm?id=9900219',
  defaultUnit: 'cm',
  defaultCircumferenceMethod: 'garment_circumference',
  updatedAt: '2026-12-15T01:00:00Z',
  rows: [
    {
      sizeLabel: 'M',
      measurements: {
        chest: { value: 108, unit: 'cm', method: 'garment_circumference' },
        length: { value: 65, unit: 'cm', method: 'garment_linear' },
        shoulder: { value: 46.5, unit: 'cm', method: 'garment_linear' },
      },
    },
    {
      sizeLabel: 'L',
      measurements: {
        chest: { value: 114, unit: 'cm', method: 'garment_circumference' },
        length: { value: 68, unit: 'cm', method: 'garment_linear' },
        shoulder: { value: 48, unit: 'cm', method: 'garment_linear' },
      },
    },
    {
      sizeLabel: 'XL',
      measurements: {
        chest: { value: 120, unit: 'cm', method: 'garment_circumference' },
        length: { value: 70, unit: 'cm', method: 'garment_linear' },
        shoulder: { value: 49.5, unit: 'cm', method: 'garment_linear' },
      },
    },
  ],
};

test('M19 & S08: reference coat 112/67/48 cm vs L 114/68/48 outputs +2/+1/0 cm, lists adjacent M diff, and isolates unknown sleeve', () => {
  const result = evaluateFitRecommendation({
    currentSku: NAVY_SKU,
    chart: NAVY_CHART_OK,
    referenceGarment: REFERENCE_COAT_S08,
    bodyProfile: BODY_NET_PROFILE,
    fitPreference: 'relaxed',
  });

  assert.equal(result.status, 'ready');
  assert.equal(result.chartValidForCurrentSku, true);
  assert.equal(result.recommendedSize, 'L');
  assert.equal(result.adjacentSize, 'M');

  const recParts = result.recommendedEvaluation?.parts ?? [];
  const chest = recParts.find((p) => p.part === 'chest');
  const length = recParts.find((p) => p.part === 'length');
  const shoulder = recParts.find((p) => p.part === 'shoulder');
  const sleeve = recParts.find((p) => p.part === 'sleeve');

  assert.equal(chest?.status, 'comparable');
  assert.equal(chest?.deltaCm, 2);
  assert.equal(formatSignedDeltaCm(chest?.deltaCm ?? null), '+2 cm');

  assert.equal(length?.status, 'comparable');
  assert.equal(length?.deltaCm, 1);
  assert.equal(formatSignedDeltaCm(length?.deltaCm ?? null), '+1 cm');

  assert.equal(shoulder?.status, 'comparable');
  assert.equal(shoulder?.deltaCm, 0);
  assert.equal(formatSignedDeltaCm(shoulder?.deltaCm ?? null), '0 cm');

  // Sleeve unknown is isolated separately (S08)
  assert.equal(sleeve?.status, 'unknown_missing');
  assert.equal(sleeve?.deltaCm, null);
  assert.equal(result.unknownParts.some((u) => u.part === 'sleeve'), true);

  // Adjacent size differences (L vs M) listed explicitly (M19)
  const adjChest = result.adjacentDiffs.find((d) => d.part === 'chest');
  const adjLen = result.adjacentDiffs.find((d) => d.part === 'length');
  assert.equal(adjChest?.stepDiffCm, 6);
  assert.equal(adjLen?.stepDiffCm, 3);

  // Voluntary body net ease kept in separate guidance block (114 - 92 = +22 cm)
  assert.equal(result.bodyEaseGuidance.length, 2);
  assert.equal(result.bodyEaseGuidance[0].easeCm, 22);
});

test('M20: missing size chart refuses to report a definite recommended size and enables image upload recovery', () => {
  const noChartResult = evaluateFitRecommendation({
    currentSku: NAVY_SKU,
    chart: null,
    referenceGarment: REFERENCE_COAT_S08,
  });

  assert.equal(noChartResult.status, 'missing_chart');
  assert.equal(noChartResult.recommendedSize, null);
  assert.equal(noChartResult.adjacentSize, null);
  assert.equal(noChartResult.allowImageUploadRecovery, true);
  assert.ok(noChartResult.missingRequirements.length > 0);

  const missingKindResult = evaluateFitRecommendation({
    currentSku: NAVY_SKU,
    chart: { ...NAVY_CHART_OK, sourceKind: 'missing', rows: [] },
    referenceGarment: REFERENCE_COAT_S08,
  });
  assert.equal(missingKindResult.status, 'missing_chart');
  assert.equal(missingKindResult.recommendedSize, null);
});

test('M21: unknown measurement method (chest = 56 cm) MUST REFUSE auto-doubling, while explicitly confirmed half-flat converts transparently', () => {
  const ambiguousChart = {
    ...NAVY_CHART_OK,
    chartId: 'chart-ambiguous-56',
    defaultCircumferenceMethod: 'unknown',
    rows: [
      {
        sizeLabel: 'L',
        measurements: {
          chest: { value: 56, unit: 'cm', method: 'unknown' },
          length: { value: 68, unit: 'cm', method: 'garment_linear' },
          shoulder: { value: 48, unit: 'cm', method: 'garment_linear' },
        },
      },
    ],
  };

  const blocked = evaluateFitRecommendation({
    currentSku: NAVY_SKU,
    chart: ambiguousChart,
    referenceGarment: REFERENCE_COAT_S08,
  });

  assert.equal(blocked.status, 'method_unknown');
  assert.equal(blocked.recommendedSize, null);
  assert.equal(blocked.adjacentSize, null);
  assert.ok(blocked.blockedMethodParts.length > 0);
  assert.equal(blocked.blockedMethodParts[0].deltaCm, null);
  assert.equal(blocked.blockedMethodParts[0].suspectedHalfFlat, true);
  assert.match(blocked.headlineConclusion, /拒绝自动翻倍/);

  // Once user explicitly verifies the merchant table says half-flat (平铺半围), conversion is allowed & flagged
  const confirmedHalfFlat = compareGarmentPart(
    'chest',
    { value: 112, unit: 'cm', method: 'garment_circumference' },
    { value: 56, unit: 'cm', method: 'garment_half_flat' },
  );
  assert.equal(confirmedHalfFlat.status, 'comparable');
  assert.equal(confirmedHalfFlat.deltaCm, 0);
  assert.equal(confirmedHalfFlat.normalizedFromConfirmedHalfFlat, true);
});

test('M22: switching to another item or SKU immediately invalidates the old size chart and forbids carrying over L recommendation', () => {
  const switchedSku = {
    itemId: 'p-oat-289',
    skuId: 'sku-oat-289',
    productTitle: '289元 燕麦色短款通勤外套',
    category: 'coat',
    brand: 'Oat Atelier',
  };

  const binding = validateChartSkuBinding(NAVY_CHART_OK, switchedSku);
  assert.equal(binding.valid, false);
  assert.equal(binding.reasonCode, 'STALE_SKU_MISMATCH');

  const staleEval = evaluateFitRecommendation({
    currentSku: switchedSku,
    chart: NAVY_CHART_OK,
    referenceGarment: REFERENCE_COAT_S08,
  });

  assert.equal(staleEval.status, 'stale_sku_mismatch');
  assert.equal(staleEval.chartValidForCurrentSku, false);
  assert.equal(staleEval.canReusePreviousConclusion, false);
  assert.equal(staleEval.recommendedSize, null);
  assert.equal(staleEval.adjacentSize, null);

  // Even same itemId with different SKU ID invalidates SKU-bound chart
  const sameItemDifferentSku = { ...NAVY_SKU, skuId: 'sku-navy-219-tall-edition' };
  const skuMismatch = validateChartSkuBinding(NAVY_CHART_OK, sameItemDifferentSku);
  assert.equal(skuMismatch.valid, false);
  assert.equal(skuMismatch.reasonCode, 'STALE_SKU_MISMATCH');
});

test('body net measurements are strictly separated from garment deltas, inch units convert accurately, and fit feedback stays scoped per item', () => {
  // Refuses direct subtraction of body_net against garment_circumference
  const mixed = compareGarmentPart(
    'chest',
    { value: 92, unit: 'cm', method: 'body_net' },
    { value: 114, unit: 'cm', method: 'garment_circumference' },
  );
  assert.equal(mixed.status, 'body_net_separate_blocked');
  assert.equal(mixed.deltaCm, null);

  // Explicit inch conversion works; null unit blocked
  assert.equal(normalizeToCm(44, 'inch'), 111.8);
  assert.equal(normalizeToCm(112, null), null);

  // Body ease respects consentGranted: false
  const deniedEase = computeBodyNetEaseGuidance(
    { ...BODY_NET_PROFILE, consentGranted: false },
    NAVY_CHART_OK.rows[1],
    'coat',
  );
  assert.equal(deniedEase.length, 0);

  // Fit feedback scoped to matching item only; other brands produce explicit notice
  const scoped = scopeFitFeedbackToSku(
    [
      {
        id: 'fb-1',
        itemId: 'p-navy-219',
        brand: 'Commute Studio',
        sizeLabel: 'L',
        part: 'shoulder',
        feeling: 'just_right',
        measurementConditions: '内搭针织',
        recordedAt: '2026-12-12',
      },
      {
        id: 'fb-2',
        itemId: 'other-brand-999',
        brand: 'OtherBrand',
        sizeLabel: 'L',
        part: 'shoulder',
        feeling: 'too_tight',
        measurementConditions: '窄肩西装版型',
        recordedAt: '2026-11-01',
      },
    ],
    NAVY_SKU,
  );
  assert.equal(scoped.matchingRecords.length, 1);
  assert.equal(scoped.otherBrandRecordsCount, 1);
  assert.match(scoped.crossBrandNotice ?? '', /跨品牌.*不自动迁移/);
});
