import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import {
  applyFitFeedbackToProfile,
  applyStyleQuizResults,
  buildDemoLumiReply,
  buildFriendShareSummary,
  computeSizeRecommendation,
  completeFeedbackFromChart,
  completeLocalFeedbackTargets,
  computeWardrobeDiagnosis,
  createInitialDiscoverFeed,
  createInitialFitProfile,
  createInitialMuse2Garments,
  createInitialProducts,
  createInitialSchedules,
  createInitialStyleProfile,
  createTodayBriefing,
  rankDiscoverFeed,
} from './muse2Fixtures.ts';
import { canonicalSizeProductId, findSizeProduct, openSizeConsultantState, sizeActionOptions } from './size-entry.ts';
import { reviewMerchantChart, normalizeMerchantChart, displayedChartValue } from '../size-measurements.ts';
import { parseBodyGuidance, parseRowChart, mergeBodyGuidance } from '../../apps/api/auto-size-chart.mjs';
import {
  createMuse2Client,
  normalizeRealtimeSession,
  normalizeSnakeToCamel,
  normalizeTodayBriefing,
} from '../api/muse2Client.ts';
import {
  isAllowedIkawnSdkUrl,
  startIkawnMirrorSession,
} from './ikawnAdapter.ts';
import {
  extractCorrectedMemoryStatement,
  extractFitFeedbackTags,
  resolveOutfitFromAction,
} from './lumiActions.ts';

test('Discover 6-factor exploration slider re-ranks familiar vs exploratory looks with exact base weights', () => {
  const feed = createInitialDiscoverFeed();
  const balanced = rankDiscoverFeed(feed, { explorationRatio: 0.5, subTab: 'for_you' });
  assert.equal(balanced.weights.styleMatch, 0.25);
  assert.equal(balanced.weights.wardrobeCompatibility, 0.25);
  assert.equal(balanced.weights.seasonWeather, 0.15);
  assert.equal(balanced.weights.behaviorHistory, 0.15);
  assert.equal(balanced.weights.communityHeat, 0.1);
  assert.equal(balanced.weights.exploration, 0.1);

  const familiar = rankDiscoverFeed(feed, { explorationRatio: 0, subTab: 'for_you' });
  const adventurous = rankDiscoverFeed(feed, { explorationRatio: 1, subTab: 'for_you' });
  const familiarFusion = familiar.items.filter((i) => i.kind === 'fusion_look');
  const adventurousFusion = adventurous.items.filter((i) => i.kind === 'fusion_look');

  assert.equal(familiarFusion[0].id, 'feed-commute-fusion');
  assert.notEqual(familiarFusion[0].id, adventurousFusion[0].id);
  const mountainFamScore = familiar.items.find((i) => i.id === 'feed-mountain-fusion')?.scores.totalScore ?? 0;
  const mountainAdvScore = adventurous.items.find((i) => i.id === 'feed-mountain-fusion')?.scores.totalScore ?? 0;
  assert.ok(mountainAdvScore > mountainFamScore, 'High-exploration look should score higher as slider increases');

  const budgetShop = rankDiscoverFeed(feed, {
    explorationRatio: 0.5,
    subTab: 'shop',
    shopFilter: 'budget',
  });
  assert.ok(budgetShop.items.length >= 2);
  for (const item of budgetShop.items) {
    assert.ok(item.product && item.product.priceFen !== null && item.product.priceFen <= 30000);
    assert.equal(item.product.owned, false);
  }
});

test('Wardrobe diagnosis computes live lifecycle totals and keeps ¥300 priority plan within integer-cent cap', () => {
  const garments = createInitialMuse2Garments();
  const diag = computeWardrobeDiagnosis(garments);
  assert.equal(diag.totalGarments, garments.length);
  assert.ok(diag.activeCount > 0 && diag.careCount >= 1 && diag.idleCount >= 1);
  assert.equal(diag.budgetUpgradePlan.budgetCapFen, 30000);
  const totalBuyFen = diag.budgetUpgradePlan.priorityBuys.reduce(
    (sum, item) => sum + item.estimatedPriceFen,
    0,
  );
  assert.ok(totalBuyFen <= diag.budgetUpgradePlan.budgetCapFen, `Expected ${totalBuyFen} <= 30000`);
  assert.ok(diag.budgetUpgradePlan.projectedCombinations > diag.budgetUpgradePlan.currentCombinations);
});

test('Size Consultant compares garment-to-garment cm deltas, handles missing charts honestly, and applies fit feedback', () => {
  const fitProfile = createInitialFitProfile();
  const products = createInitialProducts();
  const leather = products.find((p) => p.id === 'prod-brown-leather');
  const boots = products.find((p) => p.id === 'prod-chelsea-boots');

  const coatRec = computeSizeRecommendation({...fitProfile, bodyMeasurements:{}}, leather);
  assert.equal(coatRec.recommendedSize, 'L');
  assert.equal(coatRec.confidence, 'low');
  assert.equal(coatRec.deltas.find((d) => d.key === 'chest')?.deltaText, '+2cm');
  assert.equal(coatRec.deltas.find((d) => d.key === 'length')?.deltaText, '+1cm');
  assert.equal(coatRec.deltas.find((d) => d.key === 'shoulder')?.deltaText, '相同');

  const missingChartRec = computeSizeRecommendation(fitProfile, boots);
  assert.equal(missingChartRec.recommendedSize, null);
  assert.equal(missingChartRec.confidence, 'insufficient_data');
  assert.ok(missingChartRec.missingFields.length > 0);

  const updatedFit = applyFitFeedbackToProfile(fitProfile, {
    garmentOrProductId: leather.id,
    itemName: leather.title,
    sizeLabel: 'L',
    tags: ['too_tight'],
  });
  assert.equal(updatedFit.fitPreference, 'relaxed');
  assert.equal(updatedFit.revision, fitProfile.revision + 1);
  assert.equal(updatedFit.fitFeedback[0].tags[0], 'too_tight');
});

test('Shoe charts compare merchant inner length against foot length and preserve size labels', () => {
  const product = createInitialProducts().find((p) => p.category === 'shoes');
  const fit = createInitialFitProfile();
  const chart = {
    rows: [
      { sizeLabel: 'EU 39', footLengthCm: 25.2 },
      { sizeLabel: 'EU 40', footLengthCm: 26 },
    ],
    measurementMethod: 'garment_circumference',
    source: 'user_upload',
  };
  const bodyMeasurements = { ...fit.bodyMeasurements, shoeSizeEu: 39 };
  assert.equal(computeSizeRecommendation({ ...fit, bodyMeasurements }, product, chart).recommendedSize, null);

  bodyMeasurements.footLengthCm = 24.5;
  const recommendation = computeSizeRecommendation({ ...fit, bodyMeasurements }, product, chart);
  assert.equal(recommendation.recommendedSize, 'EU 40');
  assert.equal(recommendation.confidence, 'low');
  assert.equal(recommendation.deltas[0].referenceCm, 25.5);
  assert.equal(recommendation.deltas[0].candidateCm, 26);

  const failed = computeSizeRecommendation({ ...fit, bodyMeasurements }, product, { ...chart, rows: chart.rows.slice(0, 1) });
  assert.equal(failed.recommendedSize, null);
  assert.match(failed.caveat, /更大尺码/);
});

test('Merchant measurement review blocks ambiguous values and applies verified conversions', () => {
  const fit = createInitialFitProfile();
  const product = createInitialProducts().find((p) => p.id === 'prod-brown-leather');
  const chart = {
    productId: product.id, source: 'ocr_image', unit: 'mm', measurementMethod: 'mixed',
    rows: [{sizeLabel:'L',chestCm:570,shoulderCm:440,reviewFields:['chestCm']}],
    fieldMethods: { chestCm: 'unknown', shoulderCm: 'total' },
  };
  const pending = computeSizeRecommendation(fit, product, chart);
  assert.equal(pending.recommendedSize, 'L');
  assert.equal(pending.confidence, 'low');
  assert.equal(pending.sizeMatrix[0].chestCm, undefined);
  assert.ok(pending.pendingReview.some(item => item.includes('胸围')));
  const verified = { ...chart, fieldMethods: {...chart.fieldMethods,chestCm:'flat'}, rows: chart.rows.map(row => ({...row,reviewFields:[]})) };
  const result = computeSizeRecommendation(fit, product, verified);
  assert.equal(result.recommendedSize,'L');
  assert.equal(result.sizeMatrix[0].chestCm,114);
  assert.equal(result.merchantChart.rows[0].chestCm,570);
  assert.equal(result.sizeMatrix[0].shoulderCm,44);
  const onlyLength = {...fit,bodyMeasurements:{},referenceGarments:[{name:'partial',category:'coat',measurementsCm:{length:70}}]};
  assert.equal(computeSizeRecommendation(onlyLength,product,verified).recommendedSize,null);
});

test('Merchant height and weight guidance, confirmed half-width and delayed feedback form one flow', () => {
  const guide = parseBodyGuidance('尺码 身高 体重 衣长\nS 165-175 50-60 63\nM 175-180 60-75 64\nL 180-185 75-80 65\nXL 185-190 80-90 66\nXXL 190-195 85-95 67');
  const garment = parseRowChart('尺码 下摆 胸围 衣长', 'S 37 37 63\nM 39 39 64\nL 41 41 65\nXL 43 43 66\nXXL 45 45 67');
  const rows = mergeBodyGuidance(garment, guide);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows[3].suggestedBody.weightKg, [80,90]);
  const product = { id: '834599731618', title: '商品示例', category: 'top' };
  const fit = { revision: 1, bodyMeasurements:{heightCm:182,weightKg:90}, fitPreference:'fitted', referenceGarments:[], fitFeedback:[] };
  const chart = {productId:product.id,chartRev:1,source:'ocr_image',unit:'cm',measurementMethod:'mixed',rows};
  const preliminary = computeSizeRecommendation(fit,product,chart);
  assert.equal(preliminary.recommendedSize,'XL');
  assert.equal(preliminary.confidence,'low');
  assert.ok(preliminary.pendingReview.some(value => value.includes('胸围')));
  const original = reviewMerchantChart(chart,'merchant');
  const originalRow = normalizeMerchantChart(original,'top').rows[3];
  assert.equal(displayedChartValue(original,originalRow,'chestCm').value,'43 cm');
  assert.equal(originalRow.chestCm,undefined);
  const standard = reviewMerchantChart(chart,'standard');
  const verified = computeSizeRecommendation(fit,product,standard);
  assert.equal(verified.sizeMatrix[3].chestCm,86);
  assert.equal(verified.sizeMatrix[3].lengthCm,66);
  assert.equal(verified.recommendedSize,'XL');
  const input = {garmentOrProductId:product.id,itemName:product.title,sizeLabel:'XL',category:'top',fitPreference:'fitted',tags:['just_right']};
  const saved = applyFitFeedbackToProfile(fit,input);
  const update = completeFeedbackFromChart(saved.fitFeedback[0],verified);
  assert.ok(update);
  const filled = applyFitFeedbackToProfile(saved,update);
  assert.equal(filled.fitFeedback.length,1);
  assert.equal(filled.fitFeedback[0].recordedAt,saved.fitFeedback[0].recordedAt);
  assert.equal(filled.fitFeedback[0].purchasedMeasurementsCm.chestCm,86);
  assert.equal(filled.referenceGarments.length,1);
  assert.equal(filled.referenceGarments[0].measurementsCm.chest,86);
  const next = computeSizeRecommendation(filled,{...product,id:'different-product'},standard);
  assert.equal(next.referenceGarmentName,product.title);
  assert.equal(next.recommendedSize,'XL');
  assert.equal(completeLocalFeedbackTargets(filled).referenceGarments.length,1);
  assert.equal(completeFeedbackFromChart(filled.fitFeedback[0],verified),undefined);
  assert.deepEqual(computeSizeRecommendation(filled,product,standard).feedbackAdjustmentsCm,{});
  const ref = {id:'simulated-ref',name:'模拟参考衣',category:'top',labelSize:'L',measurementsCm:{chest:84,length:66}};
  const deferred = completeLocalFeedbackTargets({...filled,referenceGarments:[ref]});
  assert.equal(deferred.fitFeedback[0].baseTargetCm?.chestCm,undefined);
  const completed = completeLocalFeedbackTargets({...deferred,bodyMeasurements:{...fit.bodyMeasurements,chestCm:78}});
  assert.equal(completed.fitFeedback[0].baseTargetCm.chestCm,84);
  assert.equal(computeSizeRecommendation(completed,product,standard).feedbackAdjustmentsCm.chestCm,0.1);
  const revoked = applyFitFeedbackToProfile(completed,{...input,feedbackId:completed.fitFeedback[0].id,revoke:true,tags:[]});
  assert.equal(completeFeedbackFromChart(revoked.fitFeedback[0],verified),undefined);
  assert.equal(revoked.referenceGarments.filter(ref => ref.id.startsWith('fit-feedback-ref:')).length,0);
  const edited = applyFitFeedbackToProfile(filled,{...input,purchasedMeasurementsCm:{chestCm:86,lengthCm:66},feedbackId:filled.fitFeedback[0].id,tags:['too_tight']});
  assert.equal(edited.referenceGarments.length,0);
  assert.deepEqual(computeSizeRecommendation(revoked,product,standard).feedbackAdjustmentsCm,{});
});

test('Size card actions use the precise product identity and open the correct entry', () => {
  const sample = { id: 'taobao:834599731618', externalId: '834599731618', title: '商品834599731618' };
  const other = { id: 'prod-other', externalId: '12345678900' };
  assert.equal(canonicalSizeProductId('834599731618'),sample.id);
  assert.equal(findSizeProduct([other,sample],'834599731618'),sample);
  assert.equal(findSizeProduct([other,sample],'missing'),undefined);
  assert.equal(findSizeProduct([{...other,externalId:sample.externalId},sample],sample.id),sample);
  const card = {type:'SizeCard',data:{recommendation:{productId:sample.id,recommendedSize:'XL'}}};
  const action = {id:'submit_fit_feedback',label:'记录实穿反馈',targetRef:sample.id};
  const feedbackOptions = sizeActionOptions(action,card);
  assert.deepEqual(feedbackOptions,{feedback:true,suggestedSize:'XL'});
  assert.deepEqual(openSizeConsultantState(sample,feedbackOptions),{open:true,product:sample,options:feedbackOptions});
  const recommendOptions = sizeActionOptions({id:'check_size',label:'查看尺码',targetRef:sample.id},card);
  assert.equal(recommendOptions,undefined);
  assert.equal(openSizeConsultantState(sample,recommendOptions).product,sample);
  assert.equal(openSizeConsultantState().product,null);
});

test('Confirmed purchase feedback changes the next webpage recommendation and revocation restores it', () => {
  const product = createInitialProducts().find((p) => p.id === 'prod-brown-leather');
  const fit = {...createInitialFitProfile(), bodyMeasurements:{}, fitPreference:'fitted'};
  const chart = { source:'user_upload', unit:'cm', measurementMethod:'garment_circumference',
    rows:[{sizeLabel:'M',chestCm:112},{sizeLabel:'L',chestCm:114}] };
  const first = computeSizeRecommendation(fit,product,chart);
  assert.equal(first.recommendedSize,'M');
  const input = {category:'coat',fitPreference:'fitted',tags:['too_tight'],sizeLabel:'L',
    purchasedMeasurementsCm:{chestCm:114},baseTargetCm:first.baseTargetCm,itemName:'已购外套'};
  const one = applyFitFeedbackToProfile(fit,{...input,garmentOrProductId:'p1'});
  const two = applyFitFeedbackToProfile(one,{...input,garmentOrProductId:'p2'});
  assert.equal(computeSizeRecommendation(two,product,chart).recommendedSize,'M');
  let accumulated = two;
  for (let index = 3; index <= 20; index++) {
    accumulated = applyFitFeedbackToProfile(accumulated,{...input,garmentOrProductId:'p'+index});
  }
  assert.equal(computeSizeRecommendation(accumulated,product,chart).recommendedSize,'L');
  const revoked = applyFitFeedbackToProfile(two,{...input,garmentOrProductId:'p2',feedbackId:two.fitFeedback[0].id,revoke:true,tags:[]});
  assert.equal(computeSizeRecommendation(revoked,product,chart).recommendedSize,'M');
});

test('OCR clothing dimensions recover spurious millimeters and decimal points; body measurements take priority', () => {
  const product = {id:'shirt',title:'衬衫',category:'top'};
  const rows = [{sizeLabel:'M',chestCm:104,lengthCm:71.5,sleeveCm:61},{sizeLabel:'L',chestCm:108,lengthCm:73,sleeveCm:62}];
  const chart = {source:'ocr_image',unit:'mm',measurementMethod:'mixed',rows};
  const normalized = normalizeMerchantChart(chart,'top');
  assert.equal(normalized.rows[0].chestCm,104);
  assert.equal(normalized.rows[0].lengthCm,71.5);
  assert.equal(normalized.rows[0].sleeveCm,61);
  const typo = {...chart,unit:'cm',rows:[{sizeLabel:'S',chestCm:98,lengthCm:73,sleeveCm:595,reviewFields:['sleeveCm']}]};
  assert.equal(normalizeMerchantChart(typo,'top').rows[0].sleeveCm,59.5);
  const unknown = {...chart,unit:'unknown',fieldUnits:{lengthCm:'unknown'},rows:[{sizeLabel:'XL',chestCm:126,lengthCm:67,sleeveCm:59}]};
  assert.equal(normalizeMerchantChart(unknown,'top').rows[0].lengthCm,67);
  assert.equal(normalizeMerchantChart(unknown,'top').rows[0].sleeveCm,59);
  const fit = {revision:1,bodyMeasurements:{heightCm:182,weightKg:90,chestCm:98},fitPreference:'fitted',fitFeedback:[],referenceGarments:[{id:'oversized',name:'宽松参考衣',category:'top',labelSize:'XL',measurementsCm:{chest:130,length:62}}]};
  assert.equal(computeSizeRecommendation(fit,product,chart).recommendedSize,'M');
  assert.equal(parseRowChart('尺码 衣长','M 65\nL 67')[1].lengthCm,67);
});

test('Body archive keeps live write failures visible to the editor', async () => {
  const fit = createInitialFitProfile();
  const client = createMuse2Client({
    api: { put: async () => { throw new Error('档案版本已更新'); } },
    capabilities: { mode: 'live' },
  });
  await assert.rejects(client.saveBodyMeasurements(fit, fit.bodyMeasurements, fit.fitPreference), /档案版本已更新/);
});

test('Style Quiz updates Style DNA and adds explicit preference without overwriting prior explicit facts', () => {
  const profile = createInitialStyleProfile();
  const beforeExplicit = profile.memories.filter((m) => m.kind === 'explicit').length;
  const updated = applyStyleQuizResults(profile, [
    { cardId: 'quiz-1', styleTag: '极简通勤', reaction: 'like' },
    { cardId: 'quiz-3', styleTag: '山系户外', reaction: 'want_to_try' },
    { cardId: 'quiz-2', styleTag: '美式复古', reaction: 'dislike' },
  ]);
  assert.equal(updated.revision, profile.revision + 1);
  assert.equal(
    updated.memories.filter((m) => m.kind === 'explicit').length,
    beforeExplicit + 1,
  );
  const mountainBefore = profile.styleDna.find((a) => a.label === '山系户外')?.score ?? 0;
  const mountainAfter = updated.styleDna.find((a) => a.label === '山系户外')?.score ?? 0;
  assert.ok(mountainAfter > mountainBefore);

  const share = buildFriendShareSummary(createTodayBriefing().weather.recommendedOutfit, updated);
  assert.match(share.shareCode, /^MUSE-/);
  assert.match(share.summaryText, /MUSE 好友帮选/);
});

test('iKawn Mirror adapter stays strictly zero-call in Safe Preview and cleanly runs live.set + teardown on mock SDK', async () => {
  assert.equal(isAllowedIkawnSdkUrl('https://api.ikawn.com/sdk/mirror.js'), true);
  assert.equal(isAllowedIkawnSdkUrl('https://evil.example/sdk/mirror.js'), false);

  let sdkLoaded = 0;
  let cameraCalls = 0;
  const safeCtrl = await startIkawnMirrorSession({
    executionMode: 'safe_preview',
    liveQuotaConfirmed: false,
    cameraConsent: false,
    initialPayload: { referenceImageUrl: '/assets/garments/oat.png' },
    loadSdk: async () => {
      sdkLoaded += 1;
      throw new Error('must not load sdk in safe preview');
    },
    captureCamera: async () => {
      cameraCalls += 1;
      throw new Error('must not access camera in safe preview');
    },
  });
  assert.equal(safeCtrl.mode, 'safe_preview');
  await safeCtrl.setGarment({ referenceImageUrl: '/assets/garments/navy.png', prompt: '换件休闲的' });
  await safeCtrl.release();
  assert.equal(sdkLoaded, 0);
  assert.equal(cameraCalls, 0);

  // Guarded live path with 100% offline mocked SDK & MediaStream (0 real network calls)
  let prepared = false;
  let setCalls = 0;
  let disconnected = false;
  let trackStopped = false;
  const fakeStream = {
    getTracks: () => [
      {
        stop: () => {
          trackStopped = true;
        },
      },
    ],
  };

  const liveCtrl = await startIkawnMirrorSession({
    executionMode: 'live_inference',
    liveQuotaConfirmed: true,
    cameraConsent: true,
    sdkUrl: 'https://api.ikawn.com/sdk/mirror.js',
    sessionToken: 'ephemeral_mock_token',
    initialPayload: { referenceImageUrl: '/assets/garments/oat.png' },
    fetchImageBlob: async () => new Blob(['mock'], { type: 'image/png' }),
    captureCamera: async () => fakeStream,
    loadSdk: async () => ({
      prepareMirrorRuntime: () => {
        prepared = true;
      },
      createMirrorClient: () => ({
        connect: async () => ({
          set: async (payload) => {
            setCalls += 1;
            assert.ok(payload.referenceImage instanceof Blob);
            assert.equal(payload.prompt, '换深棕皮衣');
          },
          disconnect: async () => {
            disconnected = true;
          },
        }),
      }),
    }),
  });
  assert.equal(liveCtrl.mode, 'live_inference');
  assert.equal(prepared, true);
  await liveCtrl.setGarment({ referenceImageUrl: '/assets/garments/navy.png', prompt: '换深棕皮衣' });
  assert.equal(setCalls, 1);
  await liveCtrl.release();
  assert.equal(disconnected, true);
  assert.equal(trackStopped, true);
});

test('Muse2Client offline fallback stays truthful and Lumi demo replies cover flagship scenarios', async () => {
  const client = createMuse2Client({ api: null, capabilities: null });
  assert.equal(client.isLive, false);
  const briefing = await client.getTodayBriefing();
  assert.equal(briefing.provenance, 'demo_sample');
  assert.ok(briefing.data.weather.materialWarnings[0].includes('麂皮'));

  const session = await client.createRealtimeTryonSession({
    executionMode: 'live_inference',
    liveQuotaConfirmed: false,
    cameraConsent: false,
    slot: 'coat',
    itemId: 'oat',
  });
  assert.equal(session.data.executionMode, 'safe_preview');
  assert.equal(session.data.liveQuotaConfirmed, false);

  const ctx = {
    garments: createInitialMuse2Garments(),
    products: createInitialProducts(),
    styleProfile: createInitialStyleProfile(),
    fitProfile: createInitialFitProfile(),
    schedules: createInitialSchedules(),
    discoverFeed: createInitialDiscoverFeed(),
  };
  const deepRes = buildDemoLumiReply('山系穿搭深度研究', ctx);
  assert.equal(deepRes.isDeepResearch, true);
  assert.ok(deepRes.envelope.blocks.some((b) => b.kind === 'card' && b.type === 'ReportCard'));

  const tokyoRes = buildDemoLumiReply('东京5天7件行李打包', ctx);
  assert.ok(tokyoRes.envelope.blocks.some((b) => b.kind === 'card' && b.type === 'CalendarCard'));

  const delegRes = buildDemoLumiReply('≤500元深棕皮衣长期委托', ctx);
  assert.ok(delegRes.envelope.blocks.some((b) => b.kind === 'card' && b.type === 'TaskCard'));

  const afterBuyRes = buildDemoLumiReply('黑色西裤混合搭配+买它之后', ctx);
  assert.ok(afterBuyRes.envelope.blocks.some((b) => b.kind === 'card' && b.type === 'OutfitCard'));
  assert.ok(afterBuyRes.envelope.blocks.some((b) => b.kind === 'card' && b.type === 'ComparisonCard'));
});

test('Muse2Client normalizes OpenAPI snake_case live responses and sends initial_slot/initial_item_id', async () => {
  const calls = [];
  const mockApi = {
    get: async (path) => {
      calls.push({ method: 'GET', path });
      if (path === '/wardrobe/diagnosis') {
        return {
          total_garments: 5,
          active_count: 4,
          care_count: 1,
          idle_count: 0,
          category_balance: [{ category: 'coat', label: '外套', count: 2, status: 'balanced' }],
          duplicate_warnings: [],
          hard_to_style_items: [],
          missing_basics: [],
          budget_upgrade_plan: {
            budget_cap_fen: 30000,
            current_combinations: 10,
            projected_combinations: 18,
            priority_buys: [],
          },
        };
      }
      if (path === '/style-profile') {
        return {
          revision: 9,
          base_profile: { city: '北京' },
          memories: [],
          style_dna: [{ id: 'minimal', label: '极简通勤', score: 88 }],
          representative_palette: [],
          signature_garments: [],
          common_formulas: [],
          updated_at: '2026-12-15T00:00:00Z',
        };
      }
      if (path === '/fit-profile') {
        return {
          revision: 4,
          body_measurements: { height_cm: 170, weight_kg: 56 },
          fit_preference: 'relaxed',
          reference_garments: [],
          fit_feedback: [],
          updated_at: '2026-12-15T00:00:00Z',
        };
      }
      throw new Error('unexpected GET ' + path);
    },
    post: async (path, body) => {
      calls.push({ method: 'POST', path, body });
      if (path === '/size-recommendations') {
        return {
          product_id: 'prod-brown-leather',
          product_title: '皮夹克',
          recommended_size: 'L',
          adjacent_sizes: ['M', 'XL'],
          size_matrix: [{ size_label: 'L', chest_cm: 114 }],
          deltas: [{ key: 'chest', label_zh: '胸围', reference_cm: 112, candidate_cm: 114, delta_cm: 2, delta_text: '+2cm' }],
          expected_fit_feel: '正常偏宽松',
          confidence: 'high',
          missing_fields: [],
          caveat: '成衣尺寸比对',
        };
      }
      if (path === '/realtime-tryon-sessions') {
        return {
          session_id: 'sess-ikawn-1',
          provider: 'ikawn',
          capability: 'tryon',
          execution_mode: 'live_inference',
          live_quota_confirmed: true,
          status: 'connecting',
          active_slot: 'coat',
          active_item_id: 'prod-brown-leather',
          model: 'ikawn-mirror',
          sdk_url: 'https://api.ikawn.com/sdk/mirror.js',
          session_token: 'ephemeral_test_tok',
          expires_at: '2026-12-15T01:00:00Z',
        };
      }
      return {};
    },
    patch: async () => ({}),
    put: async () => ({}),
    del: async () => undefined,
  };

  const client = createMuse2Client({
    api: mockApi,
    capabilities: {
      mode: 'live',
      ai_styling: true,
      image_tryon: true,
      realtime_tryon: true,
      ikawn_realtime_tryon: true,
      memory: true,
      dream: true,
    },
  });

  const diag = await client.getWardrobeDiagnosis([]);
  assert.equal(diag.provenance, 'live');
  assert.equal(diag.data.budgetUpgradePlan.budgetCapFen, 30000);
  assert.equal(diag.data.categoryBalance[0].category, 'coat');

  const sp = await client.getStyleProfile();
  assert.equal(sp.provenance, 'live');
  assert.equal(sp.data.styleDna[0].score, 88);

  const fp = await client.getFitProfile();
  assert.equal(fp.provenance, 'live');
  assert.equal(fp.data.bodyMeasurements.heightCm, 170);

  const size = await client.recommendSize(fp.data, createInitialProducts().find((product) => product.id === 'prod-brown-leather'));
  assert.equal(size.provenance, 'live');
  assert.equal(size.data.recommendedSize, 'L');
  assert.equal(size.data.confidenceLabel, '较高');

  const rt = await client.createRealtimeTryonSession({
    executionMode: 'live_inference',
    liveQuotaConfirmed: true,
    cameraConsent: true,
    slot: 'coat',
    itemId: 'prod-brown-leather',
    referenceImageUrl: '/assets/garments/navy.png',
  });
  assert.equal(rt.provenance, 'live');
  assert.equal(rt.data.sessionId, 'sess-ikawn-1');
  assert.equal(rt.data.sessionToken, 'ephemeral_test_tok');
  const rtCall = calls.find((c) => c.path === '/realtime-tryon-sessions');
  assert.equal(rtCall.body.initial_slot, 'coat');
  assert.equal(rtCall.body.initial_item_id, 'prod-brown-leather');
  assert.equal('slot' in rtCall.body, false);
  assert.equal(normalizeSnakeToCamel({ a_b: { c_d: 1 } }).aB.cD, 1);
  assert.equal(normalizeRealtimeSession({ session_id: 's1', client_token: 'ct' }).sessionToken, 'ct');
});

test('Lumi action helpers preserve correctedStatement, tags[], and exact 3-tier outfit selection', () => {
  assert.equal(
    extractCorrectedMemoryStatement({
      id: 'correct_memory',
      label: '纠正偏好',
      payload: { correctedStatement: '我更偏爱浅燕麦与深炭灰，不穿亮紫色' },
    }),
    '我更偏爱浅燕麦与深炭灰，不穿亮紫色',
  );

  assert.deepEqual(
    extractFitFeedbackTags({
      id: 'submit_fit_feedback',
      label: '肩宽偏紧',
      payload: { tags: ['too_tight', 'shoulder_tight'] },
    }),
    ['too_tight', 'shoulder_tight'],
  );

  const ctx = {
    garments: createInitialMuse2Garments(),
    products: createInitialProducts(),
    styleProfile: createInitialStyleProfile(),
    fitProfile: createInitialFitProfile(),
    schedules: createInitialSchedules(),
    discoverFeed: createInitialDiscoverFeed(),
  };
  const reply = buildDemoLumiReply('明天见客户三套方案', ctx);
  const outfitCard = reply.envelope.blocks.find((b) => b.kind === 'card' && b.type === 'OutfitCard');
  const resolvedById = resolveOutfitFromAction(outfitCard, {
    id: 'adopt_draft',
    label: '采纳草稿',
    targetRef: 'lumi-tier-breakthrough',
    payload: { outfitId: 'lumi-tier-breakthrough' },
  });
  assert.equal(resolvedById?.id, 'lumi-tier-breakthrough');
  const resolvedByTier = resolveOutfitFromAction(outfitCard, {
    id: 'try_on',
    label: '试穿',
    payload: { tier: 'advanced' },
  });
  assert.equal(resolvedByTier?.tier, 'advanced');
});

test('Muse2Client live request bodies and query params pass strict OpenAPI Ajv2020 validation across all 13 routes', async () => {
  const openapi = JSON.parse(
    await readFile(new URL('../../docs/contracts/openapi.json', import.meta.url), 'utf8'),
  );
  const ajv = new Ajv2020({ strict: false });
  addFormats(ajv);

  const validateBody = (method, routePath, body) => {
    const schema = openapi.paths[routePath][method].requestBody.content['application/json'].schema;
    const validate = ajv.compile({ ...schema, components: openapi.components });
    const ok = validate(body);
    assert.equal(ok, true, `${method.toUpperCase()} ${routePath} failed Ajv: ${JSON.stringify(validate.errors)} | body=${JSON.stringify(body)}`);
  };

  const calls = [];
  const mockApi = {
    get: async (path) => {
      calls.push({ method: 'get', path });
      if (path === '/today/briefing') {
        return {
          date: '2026-10-20',
          city: '上海',
          temp_min_c: 12,
          temp_max_c: 19,
          condition: '多云转小雨',
          agenda_summary: '下午客户汇报',
          material_warnings: ['今日不建议穿麂皮鞋'],
          recommended_look: createTodayBriefing().weather.recommendedOutfit,
          pending_feedback_count: 1,
          generated_at: '2026-10-20T07:00:00Z',
        };
      }
      if (path.startsWith('/discover?')) {
        return { data: createInitialDiscoverFeed() };
      }
      if (path === '/fit-profile') {
        const reference = calls.findLast((call) => call.path === '/fit-profile/reference-garments');
        return { reference_garments: reference ? [reference.body] : [] };
      }
      return {};
    },
    post: async (path, body) => {
      calls.push({ method: 'post', path, body });
      if (path === '/fit-feedback') {
        return { revision: 5, fit_feedback: [body] };
      }
      if (path === '/realtime-tryon-sessions') {
        return {
          session_id: 'sess-ajv-1',
          provider: 'ikawn',
          capability: 'tryon',
          execution_mode: 'live_inference',
          live_quota_confirmed: true,
          status: 'connecting',
          active_slot: 'coat',
          active_item_id: 'prod-brown-leather',
          model: 'ikawn-mirror',
          sdk_url: 'https://api.ikawn.com/sdk/mirror.js',
          session_token: 'tok-ajv',
          expires_at: '2026-12-15T01:00:00Z',
        };
      }
      return {};
    },
    patch: async (path, body) => {
      calls.push({ method: 'patch', path, body });
      return {};
    },
    put: async (path, body) => {
      calls.push({ method: 'put', path, body });
      if (path === '/fit-profile') {
        return { ...body, revision: body.expected_revision + 1, reference_garments: [], fit_feedback: [] };
      }
      return body;
    },
    del: async (path) => {
      calls.push({ method: 'delete', path });
      return undefined;
    },
  };

  const client = createMuse2Client({
    api: mockApi,
    capabilities: {
      mode: 'live',
      ai_styling: true,
      image_tryon: true,
      realtime_tryon: true,
      ikawn_realtime_tryon: true,
      memory: true,
      dream: true,
    },
  });

  // 1. Flat TodayBriefing response mapping
  const br = await client.getTodayBriefing();
  assert.equal(br.provenance, 'live');
  assert.equal(br.data.weather.city, '上海');
  assert.equal(br.data.weather.tempMaxC, 19);
  assert.ok(br.data.alternatives.length >= 1);
  assert.equal(normalizeTodayBriefing(null), null);

  // 2. Travel packing
  await client.createTravelPacking('东京', 5, 7);
  validateBody('post', '/travel-packing-tasks', calls.at(-1).body);

  // 3. Discover query params
  await client.getDiscoverFeed({ subTab: 'styles', explorationRatio: 0.7, styleChannelId: 'minimal_commute' });
  const discUrl = new URL('http://local' + calls.at(-1).path);
  assert.equal(discUrl.searchParams.get('sub_tab'), 'styles');
  assert.equal(discUrl.searchParams.get('style_id'), 'minimal_commute');
  assert.equal(discUrl.searchParams.get('exploration_ratio'), '0.7');
  assert.equal(discUrl.searchParams.has('tab'), false);

  // 4. Discover saved
  await client.toggleDiscoverSaved('feed-commute-fusion', true, 'inspiration');
  validateBody('post', '/discover/saved', calls.at(-1).body);

  // 5. Garment lifecycle
  await client.updateGarmentLifecycle('g-1', 'care', 1, 3);
  validateBody('post', '/garments/{id}/lifecycle', calls.at(-1).body);

  // 6. Patch memory (confirm / correct)
  await client.updateMemoryStatus('mem-1', 'confirm', '偏好宽松垂感');
  validateBody('patch', '/style-profile/memories/{id}', calls.at(-1).body);

  // 7. Style Quiz
  const profile = createInitialStyleProfile();
  await client.submitStyleQuiz(profile, [
    { cardId: 'quiz-1', styleTag: '极简通勤', reaction: 'like' },
  ]);
  validateBody('post', '/style-profile/quiz', calls.at(-1).body);

  // 8. Growth plan PUT
  await client.updateGrowthPlan(profile.growthPlan);
  validateBody('put', '/style-profile/growth-plan', calls.at(-1).body);

  // 9. Fit profile PUT
  const fit = createInitialFitProfile();
  const measurements = { ...fit.bodyMeasurements, footLengthCm: 24.5, shoeSizeEu: 39 };
  const saved = await client.saveBodyMeasurements(fit, measurements, 'relaxed');
  validateBody('put', '/fit-profile', calls.at(-1).body);
  assert.deepEqual(
    [saved.data.bodyMeasurements.footLengthCm, saved.data.bodyMeasurements.shoeSizeEu],
    [24.5, 39],
  );

  // 10. Reference garment POST
  await client.addReferenceGarment(fit, {
    name: 'COS 燕麦西装',
    category: 'coat',
    labelSize: 'M',
    measurementsCm: { chest: 112, length: 70, shoulder: 44 },
    wearImpression: '肩线挺括',
  });
  validateBody('post', '/fit-profile/reference-garments', calls.findLast((call) => call.method === 'post').body);

  // 11. Size recommendations POST
  await client.recommendSize(fit, createInitialProducts().find((product) => product.id === 'prod-brown-leather'));
  validateBody('post', '/size-recommendations', calls.at(-1).body);

  // 11b. Fit feedback POST
  await client.submitFitFeedback(fit, {
    garmentOrProductId: 'prod-brown-leather',
    itemName: '深棕皮夹克',
    sizeLabel: 'L',
    tags: ['just_right'],
    category: 'coat',
    fitPreference: 'fitted',
    purchasedMeasurementsCm: { chestCm: 114 },
    baseTargetCm: { chestCm: 112 },
  });
  validateBody('post', '/fit-feedback', calls.at(-1).body);

  // 12. Schedules POST
  await client.createSchedule({
    kind: 'long_term_delegation',
    title: '≤¥500 深棕皮衣',
    goal: '匹配现有垂感西裤后通知',
    cadenceLabel: '每 48 小时巡检',
    budgetCapFen: 50000,
    constraints: ['≤¥500'],
  });
  validateBody('post', '/schedules', calls.at(-1).body);

  // 13. Schedules PATCH
  await client.toggleSchedule(createInitialSchedules()[0]);
  validateBody('patch', '/schedules/{id}', calls.at(-1).body);

  // 14. Realtime try-on sessions POST & PATCH
  await client.createRealtimeTryonSession({
    executionMode: 'live_inference',
    liveQuotaConfirmed: true,
    cameraConsent: true,
    slot: 'coat',
    itemId: 'prod-brown-leather',
    referenceImageUrl: '/assets/garments/navy.png',
    prompt: '微松弛廓形',
  });
  validateBody('post', '/realtime-tryon-sessions', calls.at(-1).body);

  await client.switchRealtimeTryonGarment(
    'sess-ajv-1',
    { slot: 'top', itemId: 'prod-striped-shirt', referenceImageUrl: '/images/knit.jpg', prompt: '换条纹衬衫' },
    'live_inference',
  );
  validateBody('patch', '/realtime-tryon-sessions/{id}', calls.at(-1).body);
});
