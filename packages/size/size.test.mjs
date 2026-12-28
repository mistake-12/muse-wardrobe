import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareGarmentToSizeRow,
  validateFitProfile,
  validateGenerativeBlock,
  FIT_CONFIDENCE_LEVELS,
  FIT_FEEDBACK_TAGS,
} from '../domain/index.mjs';
import {
  parseSizeChart,
  normalizeBodyArchive,
  normalizeReferenceGarment,
  selectBestReferenceGarment,
  applyFitFeedback,
  completeFeedbackTargets,
  compareSizesAgainstReference,
  recommendSize,
  toSizeCardBlock,
} from './index.mjs';

const referenceGarment = {
  id: 'r1',
  garment_id: 'g1',
  category: 'coat',
  name: '短夹克',
  brand: 'MUSE',
  label_size: 'L',
  fit_feel: 'regular',
  wash_notes: '冷水洗',
  measurements: { chest: 112, length: 67, shoulder: 48, sleeve: 60 },
};
const product = { id: 'p1', category: 'coat' };
const fitProfile = { revision: 2, reference_garments: [referenceGarment] };
const sizeChart = parseSizeChart([
  { size: 'M', chest: 110, length: 66, shoulder: 47, sleeve: 59 },
  { size: 'L', chest: 114, length: 68, shoulder: 48, sleeve: 60 },
  { size: 'XL', chest: 118, length: 69, shoulder: 49, sleeve: 61 },
]);
const recommend = (overrides = {}) =>
  recommendSize({ fitProfile, sizeChart, product, ...overrides });
const fallback =
  '该商品未提供完整尺码表，请上传商家尺码表截图或粘贴尺寸参数，以便与你最合身的参考衣物做厘米级对比。';

test('Chinese OCR rows keep raw text, normalized ranges and empty column positions', () => {
  const chart = parseSizeChart(
    '单位：厘米\n尺码，胸围，衣长，肩宽，袖长\nＭ，106 - 110，67，，60\nL，112，69，48，62',
    { source: 'ocr' },
  );
  assert.equal(chart.unit, 'cm');
  assert.equal(chart.source, 'ocr');
  assert.equal(chart.rows[0].size, 'M');
  assert.equal(chart.rows[0].raw_row, 'Ｍ，106 - 110，67，，60');
  const { chest, sleeve } = chart.rows[0].measurements;
  assert.equal(chest.value_cm, 108);
  assert.deepEqual(chest.range, [106, 110]);
  assert.equal(sleeve.value, 60);
  assert.equal(chart.measurement_type_by_key.chest, 'garment_circumference');
  assert.equal(chart.measurement_type_by_key.shoulder, 'length');
  assert.deepEqual(chart.missing_dimensions, ['shoulder']);
});

test('English headers, per-column units, cell overrides and inch ranges', () => {
  const chart = parseSizeChart(
    'Size (inch) Chest Length Shoulder Sleeve Length\nM 40~42 26 18 60cm',
  );
  const m = chart.rows[0].measurements;
  assert.equal(m.chest.value, 104.1);
  assert.deepEqual(m.chest.range, [101.6, 106.7]);
  assert.equal(m.shoulder.value, 45.7);
  assert.equal(m.length.value, 66);
  assert.equal(m.sleeve.value, 60);
  const pants = parseSizeChart('Size | Waist (in) | Hip (cm) | Inseam (in)\n30 | 30 | 98 | 32');
  assert.deepEqual(
    Object.values(pants.rows[0].measurements).map((m) => m.value),
    [76.2, 98, 81.3],
  );
  assert.deepEqual(pants.missing_dimensions, ['length']);
  assert.equal(
    parseSizeChart([{ size: 'M', chest: 40 }], { unit: 'inch' }).rows[0].measurements.chest.value,
    101.6,
  );
});

test('bilingual headers, slashes, flat table context and explicit full girths', () => {
  const chart = parseSizeChart('尺码/Size 胸围/Chest 衣长/Length\nL 110 67');
  assert.equal(chart.rows[0].measurements.chest.value, 110);
  assert.equal(chart.rows[0].measurements.length.value, 67);
  const skirt = parseSizeChart('尺码表 平铺（cm）\n尺码/腰围/臀围整围/裙长\nM/35/96/50');
  assert.deepEqual(skirt.measurement_type_by_key, {
    waist: 'garment_half_width',
    hip: 'garment_circumference',
    length: 'length',
  });
  const flat = parseSizeChart('尺码（平铺） 胸围 衣长\nL 55 68');
  assert.equal(flat.measurement_type_by_key.chest, 'garment_half_width');
  assert.equal(flat.measurement_type_by_key.length, 'length');
  assert.equal(
    parseSizeChart('尺码 半腰围 臀围 裤长\n32 40 104 100').rows[0].measurements.length.value,
    100,
  );
});

test('trouser sizing compares full length and preserves separately labeled inseam data', () => {
  const chart = parseSizeChart('尺码 腰围 裤长 裤内长\nM 80 100 74\nL 80 104 70', { category: 'bottom' });
  assert.equal(chart.rows[0].measurements.length.value, 100);
  assert.equal(chart.rows[0].measurements.inseam.value, 74);
  const result = recommendSize({
    category: 'bottom',
    sizeChart: chart,
    fitProfile: {
      fit_preference: 'fitted',
      reference_garments: [{ category: 'bottom', measurements: { waist: 80, length: 100, inseam: 70 } }],
    },
  });
  assert.equal(result.recommended_size, 'M');
  assert.deepEqual(result.comparisons[0].deltas.map(({ key }) => key), ['waist', 'hip', 'length']);
  const innerOnly = parseSizeChart('尺码 腰围 裤内长\nM 80 74', { category: 'bottom' });
  assert.ok(innerOnly.missing_dimensions.includes('length'));
  assert.equal(innerOnly.rows[0].measurements.length, undefined);
});

test('half-width conversion works across and within measurement types', () => {
  const flat = parseSizeChart('尺码 半胸围 衣长\nL 57 68');
  const m = flat.rows[0].measurements;
  assert.equal(compareGarmentToSizeRow({ chest: 112 }, m, ['chest']).deltas[0].label, '+2cm');
  const flatRef = {
    measurements: { chest: { value: 56, measurement_type: 'garment_half_width' } },
  };
  for (const chart of [flat, sizeChart]) {
    const row = compareSizesAgainstReference({ referenceGarment: flatRef, sizeChart: chart }).find(
      (r) => r.size === 'L',
    );
    assert.equal(row.deltas[0].label, '+2cm');
    assert.equal(row.deltas[0].reference_cm, 112);
  }
});

test('body guidance stays tagged and can never enter garment subtraction', () => {
  for (const raw of ['尺码 建议腰围\nM 80', '人体围度\n尺码 腰围\nM 80', 'Size Body Waist\nM 80']) {
    const chart = parseSizeChart(raw);
    assert.equal(chart.measurement_type_by_key.waist, 'body_circumference');
    assert.ok(chart.warnings.length);
    assert.throws(
      () => compareGarmentToSizeRow({ waist: 82 }, chart.rows[0].measurements, ['waist']),
      { code: 'incompatible_measurement_type' },
    );
    const result = recommend({
      category: 'bottom',
      sizeChart: chart,
      fitProfile: { body_measurements: { waist_cm: 80 } },
    });
    assert.equal(result.recommended_size, null);
    assert.equal(result.comparisons[0].deltas[0].label, '未知');
  }
  const both = parseSizeChart('尺码 建议胸围 胸围\nL 100 114');
  assert.equal(both.rows[0].measurements.chest.value, 114);
  assert.ok(both.warnings.length);
  const conflict = parseSizeChart('尺码 建议胸围\nM 92', {
    measurement_type_by_key: { chest: 'garment_circumference' },
  });
  assert.equal(conflict.measurement_type_by_key.chest, 'body_circumference');
  assert.throws(
    () =>
      normalizeReferenceGarment({
        measurements: normalizeBodyArchive({ chest_cm: 92 }).measurements,
      }),
    { code: 'incompatible_measurement_type' },
  );
});

test('pre-structured chart metadata also protects raw body girths', () => {
  const chart = {
    available: true,
    measurement_type_by_key: { chest: 'body_circumference' },
    rows: [{ size: 'L', measurements: { chest: 112 } }],
  };
  const result = recommend({ sizeChart: chart });
  assert.equal(result.recommended_size, null);
  assert.equal(result.comparisons[0].deltas[0].delta_cm, null);
});

test('body archive is voluntary, positive, and keeps weight and shoe labels out of cm math', () => {
  const body = normalizeBodyArchive({
    height_cm: 175,
    weight_kg: 60,
    shoe_size_eu: 41,
    chest_cm: 90,
    foot_length_cm: 25,
  });
  assert.equal(body.measurements.chest.measurement_type, 'body_circumference');
  assert.equal(body.measurements.height.measurement_type, 'length');
  assert.equal(body.measurements.foot_length.value, 25);
  assert.equal(body.measurements.weight, undefined);
  assert.equal(body.shoe_size_eu, 41);
  assert.deepEqual(normalizeBodyArchive().measurements, {});
  for (const bad of [0, -1, '80', false, NaN, Infinity])
    assert.throws(() => normalizeBodyArchive({ waist_cm: bad }), { code: 'invalid_measurement' });
});

test('references normalize once, match category, respect explicit IDs and prefer coverage', () => {
  const partial = { id: 'partial', category: 'coat', measurements_cm: { chest: 100 } };
  const wrong = { ...referenceGarment, id: 'wrong', category: 'top' };
  const profile = { reference_garments: [wrong, partial, referenceGarment] };
  const select = (id) =>
    selectBestReferenceGarment(profile, { category: 'coat', referenceGarmentId: id });
  assert.equal(select('wrong').id, 'r1');
  assert.equal(select('partial').measurements.chest.value_cm, 100);
  assert.equal(select('g1').id, 'r1');
  assert.equal(selectBestReferenceGarment(profile, { category: 'bottom' }), null);
  const ref = normalizeReferenceGarment({ measurements: { chest: { value: 40, unit: 'inch' } } });
  assert.equal(ref.measurements.chest.value_cm, 101.6);
  assert.deepEqual(normalizeReferenceGarment(ref), ref);
  assert.throws(() => normalizeReferenceGarment({ measurements: { chest: -1 } }), {
    code: 'invalid_measurement',
  });
});

test('all merchant rows retain exact signed deltas and reference-only recommendations are provisional', () => {
  const result = recommend();
  assert.equal(result.recommended_size, 'L');
  assert.equal(result.confidence, 'low');
  assert.equal(result.reference_garment.garment_id, 'g1');
  assert.equal(result.expected_fit_feel, '正常合身');
  assert.deepEqual(
    result.comparisons.map((row) => row.size),
    ['M', 'L', 'XL'],
  );
  assert.deepEqual(
    result.comparisons[1].deltas.map((d) => d.label),
    ['+2cm', '+1cm', '相同', '相同'],
  );
  assert.equal(result.comparisons[0].deltas[0].label, '-2cm');
  assert.deepEqual(recommend(), result);
  const partial = recommend({ sizeChart: '尺码 胸围 衣长\nL 114 68' });
  assert.equal(partial.confidence, 'low');
  assert.deepEqual(partial.comparisons[0].missing_fields, ['shoulder', 'sleeve']);
});

test('preference changes targets without rewriting deltas and wash allowance changes the winner', () => {
  for (const [fitPreference, value] of Object.entries({
    slim: -1,
    fitted: 0,
    regular: 1.5,
    relaxed: 3.5,
    oversized: 6,
  })) {
    const result = recommend({ fitPreference });
    assert.equal(result.comparisons[0].target_offsets_cm.chest, value);
    assert.equal(result.comparisons[1].deltas[0].label, '+2cm');
  }
  assert.equal(recommend({ fitPreference: 'oversized' }).recommended_size, 'XL');
  const rows = [
    { size: 'M', chest: 112, length: 67 },
    { size: 'L', chest: 112, length: 69 },
  ];
  assert.equal(recommend({ sizeChart: rows }).recommended_size, 'M');
  const wash = recommend({ sizeChart: rows, product: { ...product, wash_notes: '洗后缩水约2cm' } });
  assert.equal(wash.recommended_size, 'L');
  assert.equal(wash.shrinkage_cm, 2);
  assert.throws(() => recommend({ fitPreference: 'fake' }), { code: 'invalid_fit_preference' });
});

test('empty or invalid charts request the merchant table and produce no measurements', () => {
  for (const raw of [
    null,
    undefined,
    '',
    [],
    '没有尺码表',
    'Size Chest\nM ?',
    [{ size: 'M', chest: -20 }],
  ]) {
    const chart = parseSizeChart(raw);
    assert.equal(chart.available, false);
    assert.equal(chart.fallback_prompt, fallback);
    assert.deepEqual(chart.rows, []);
    const result = recommend({ sizeChart: chart });
    assert.equal(result.recommended_size, null);
    assert.equal(result.confidence, 'insufficient_data');
    assert.equal(result.missing_chart_fallback, fallback);
    assert.deepEqual(result.comparisons, []);
    assert.equal(toSizeCardBlock(result).status, 'partial');
  }
});

test('body fallback uses category allowances before comparison and limits confidence', () => {
  const profile = { ...fitProfile, body_measurements: { chest_cm: 100, shoulder_cm: 47 } };
  const result = recommend({ category: 'top', fitProfile: profile });
  assert.equal(result.basis, 'body_plus_ease');
  assert.equal(result.reference_garment, null);
  assert.equal(result.ease_allowance_cm.chest, 6);
  assert.equal(result.comparisons[0].deltas[0].reference_cm, 106);
  assert.equal(result.confidence, 'medium');
  assert.match(result.explanation, /人体.*放松量/);
  const coat = recommend({ fitProfile: { body_measurements: { chest_cm: 100 } } });
  assert.equal(coat.confidence, 'low');
  assert.equal(coat.comparisons[0].deltas[0].reference_cm, 110);
  const weightOnly = recommend({ fitProfile: { body_measurements: { weight_kg: 55 } } });
  assert.equal(weightOnly.recommended_size, 'M');
  assert.equal(weightOnly.confidence, 'low');
});

test('fixed equal girth weights leave absent observations out without renormalizing', () => {
  const rows = [
    {size:'A',chest:108,waist:84,hip:102},
    {size:'B',chest:106,waist:86,hip:102},
    {size:'C',chest:106,waist:84,hip:104},
  ];
  const options = {category:'dress',sizeChart:rows,fitPreference:'fitted'};
  const profile = {body_measurements:{chest_cm:100,waist_cm:80,hip_cm:96}};
  const full = recommendSize({...options,fitProfile:profile});
  assert.deepEqual(full.comparisons.map(row => row.score),[0.8,0.8,0.8]);
  const missing = recommendSize({...options,fitProfile:{body_measurements:{chest_cm:100,waist_cm:80}}});
  assert.deepEqual(missing.comparisons.map(row => row.score),[0.8,0.8,0]);
  assert.equal(missing.recommended_size,'C');
  assert.equal(missing.base_target_cm.hipCm,undefined);
});

test('merchant height and weight outweigh measured girths without making a physically undersized recommendation', () => {
  const options = {category:'top',fitPreference:'fitted',fitProfile:{body_measurements:{height_cm:182,weight_kg:90,chest_cm:100}},
    sizeChart:{rows:[
      {size:'L',measurements:{chest:106},suggestedBody:{heightCm:[170,175],weightKg:[70,75]}},
      {size:'XL',measurements:{chest:112},suggestedBody:{heightCm:[180,185],weightKg:[85,95]}},
    ]}};
  const result = recommendSize(options);
  assert.equal(result.recommended_size,'XL');
  assert.equal(result.base_target_cm.chestCm,106);
  assert.equal(result.confidence,'low');
  const tooSmall = recommendSize({...options,sizeChart:{rows:[
    options.sizeChart.rows[0],{...options.sizeChart.rows[1],measurements:{chest:100}},
  ]}});
  assert.equal(tooSmall.recommended_size,'L');
});

test('missing body archive adjusts a sweatshirt reference for a shirt', () => {
  const profile = {body_measurements:{},reference_garments:[
    {id:'whim',name:'WHIM白色卫衣',category:'top',label_size:'XL',measurements:{chest:126,length:68,sleeve:63}},
  ]};
  const chart = {rows:[['M',104,71.5,61],['L',108,73,62],['XL',112,74.5,63],['2XL',116,76,64],['3XL',120,77.5,65]]
    .map(([size,chest,length,sleeve])=>({size,measurements:{chest,length,sleeve}}))};
  const product = {title:'350G重磅纯棉宽松衬衫',category:'top'};
  const noBody = recommendSize({fitProfile:profile,product,sizeChart:chart});
  assert.equal(noBody.recommended_size,'XL');
  assert.equal(noBody.confidence,'low');
  assert.deepEqual(noBody.base_target_cm,{chestCm:114,lengthCm:68,sleeveCm:63});
  assert.equal(noBody.comparisons[2].deltas[0].reference_cm,126);
  assert.match(noBody.explanation,/126→114/);
  const sameStyle = recommendSize({fitProfile:{...profile,reference_garments:[...profile.reference_garments,
    {name:'合身衬衫',category:'top',measurements:{chest:112,length:74.5,sleeve:63}}]},product,sizeChart:chart});
  assert.equal(sameStyle.recommended_size,'XL');
  assert.equal(sameStyle.reference_garment.name,'合身衬衫');
  const onlyLength = recommendSize({fitProfile:{reference_garments:[{name:'合身衬衫',category:'top',measurements:{length:74.5}}]},product,sizeChart:chart});
  assert.equal(onlyLength.recommended_size,'XL');
  assert.deepEqual(onlyLength.base_target_cm,{lengthCm:74.5});
  const withBody = recommendSize({fitProfile:{...profile,body_measurements:{height_cm:182,weight_kg:90}},product,sizeChart:chart});
  assert.equal(withBody.recommended_size,'XL');
  assert.equal(withBody.confidence,'low');
});

test('incomplete sleeves cannot favor the smallest shirt and mixed tee names trigger style adjustment', () => {
  const reference = {name:'长袖衬衫T恤',category:'top',label_size:'XL',measurements:{chest:130,length:73,shoulder:55.5,sleeve:64}};
  const fitProfile = {body_measurements:{},reference_garments:[reference]};
  const first = [['M',104,71.5,61],['L',108,73,62],['XL',112,74.5,63],['2XL',116,76,64],['3XL',120,77.5,65]]
    .map(([size,chest,length,sleeve]) => ({size,chest,length,sleeve}));
  const second = ['S','M','L','XL','2XL','3XL','4XL'].map((size,i) => ({
    size,chest:98+4*i,waist:92+4*i,length:73+i,shoulder:42.6+1.2*i,...(i===0?{sleeve:59.5}:{})
  }));
  const options = {fitProfile,category:'top',product:{title:'350G重磅纯棉宽松衬衫'}};
  const a = recommendSize({...options,sizeChart:first});
  const b = recommendSize({...options,product:{title:'啄木鸟男士长袖宽松衬衫'},sizeChart:second});
  assert.equal(a.recommended_size,'3XL');
  assert.equal(b.recommended_size,'4XL');
  assert.match(a.explanation,/款式不同/);
  assert.equal(a.base_target_cm.chestCm,134);
  assert.ok(b.comparisons[0].score > b.comparisons.at(-1).score);
  const missingSleeve = second.map(({sleeve,...row})=>row);
  assert.deepEqual(recommendSize({...options,sizeChart:missingSleeve}).comparisons.map(row=>row.score),
    recommendSize({...options,sizeChart:second}).comparisons.map(row=>row.score));
  const realShirt = recommendSize({...options,fitProfile:{reference_garments:[{...reference,name:'短袖衬衫'}]},sizeChart:first});
  assert.equal(realShirt.base_target_cm.chestCm,130);
  const explicitShirt = recommendSize({...options,fitProfile:{reference_garments:[{...reference,garment_kind:'shirt'}]},sizeChart:first});
  assert.equal(explicitShirt.base_target_cm.chestCm,130);
});

test('body scoring ignores a measurement present in only one candidate', () => {
  const options = {category:'top',fitPreference:'fitted',
    fitProfile:{body_measurements:{chest_cm:100,shoulder_cm:45}}};
  const rows = [{size:'S',chest:106,shoulder:70},{size:'M',chest:110}];
  const result = recommendSize({...options,sizeChart:rows});
  assert.equal(result.recommended_size,'S');
  assert.deepEqual(result.comparisons.map(row=>row.score),[0,1.6]);
  assert.deepEqual(recommendSize({...options,sizeChart:rows.map(({shoulder,...row})=>row)}).comparisons.map(row=>row.score),[0,1.6]);
});

test('estimated body targets exclude oversized references and retain feedback calibration', () => {
  const rows = [['M',104,71.5,61],['L',108,73,62],['XL',112,74.5,63],['2XL',116,76,64],['3XL',120,77.5,65]]
    .map(([size,chest,length,sleeve])=>({size,chest,length,sleeve}));
  const reference = {id:'whim',name:'WHIM白色卫衣',category:'top',label_size:'XL',measurements:{chest:126,length:68,sleeve:63}};
  const profile = {body_measurements:{height_cm:182,weight_kg:90},fit_preference:'regular',reference_garments:[reference]};
  const options = {category:'top',product:{title:'350G重磅纯棉宽松衬衫'},sizeChart:rows};
  const first = recommendSize({...options,fitProfile:profile});
  assert.equal(first.recommended_size,'XL');
  assert.equal(first.confidence,'low');
  assert.ok(first.base_target_cm.chestCm > 110 && first.base_target_cm.chestCm < 116);
  assert.ok(first.base_target_cm.lengthCm > 70 && first.base_target_cm.lengthCm < 76);
  assert.equal(first.base_target_cm.sleeveCm,undefined);
  const feedback = applyFitFeedback(profile,{id:'f',garment_or_product_id:'shirt',category:'top',fit_preference:'regular',size_label:'XL',
    tags:['just_right'],purchased_measurements_cm:{chestCm:112,lengthCm:74.5},base_target_cm:first.base_target_cm});
  const next = recommendSize({...options,fitProfile:feedback});
  assert.deepEqual(next.base_target_cm,first.base_target_cm);
  assert.equal(next.feedback_adjustments_cm.chestCm,-0.1);
  assert.equal(next.feedback_adjustments_cm.lengthCm,0.1);
  const autoOnly = recommendSize({...options,fitProfile:{...feedback,reference_garments:[]}});
  assert.equal(autoOnly.feedback_adjustments_cm.chestCm,-0.1);
  assert.equal(autoOnly.recommended_size,'XL');
  assert.equal(recommendSize({...options,fitProfile:{...profile,reference_garments:[]}}).recommended_size,'XL');
  const missing = applyFitFeedback(profile,{id:'old',garment_or_product_id:'old-shirt',category:'top',fit_preference:'regular',size_label:'XL',
    tags:['just_right'],purchased_measurements_cm:{chestCm:112}});
  const pending = completeFeedbackTargets(missing);
  assert.equal(pending.fit_feedback[0].base_target_cm?.chestCm,undefined);
  const completed = completeFeedbackTargets({...pending,body_measurements:{...profile.body_measurements,chest_cm:104}});
  assert.equal(completed.fit_feedback[0].base_target_cm.chestCm,111.5);
});

test('body estimates exclude undersized waists and never report a match if all are too small', () => {
  const options = {
    fitProfile: { body_measurements: { waist_cm: 80 } },
    category: 'bottom',
    fitPreference: 'slim',
  };
  const result = recommend({ ...options, sizeChart: 'Size Waist\nM 81\nL 85' });
  assert.equal(result.recommended_size, 'L');
  assert.equal(result.comparisons[0].deltas[0].reference_cm, 82);
  const none = recommend({ ...options, sizeChart: 'Size Waist\nM 81' });
  assert.equal(none.recommended_size, null);
  assert.match(none.explanation, /最低放松量/);
});

test('shoe recommendations reject undersized inner lengths and expose them in the size card', () => {
  const input = {
    product: { category: 'shoes', title: '乐福鞋' },
    fitProfile: { body_measurements: { foot_length_cm: 24.5 } },
    sizeChart: '尺码 鞋内长(cm)\n39 25.2\n40 26',
  };
  const result = recommendSize(input);
  assert.equal(result.recommended_size, '40');
  assert.equal(result.confidence, 'low');
  const card = toSizeCardBlock(result);
  assert.equal(card.data.size_matrix[0].foot_length_cm, 25.2);
  assert.equal(card.data.deltas[0].label_zh, '鞋内长');
  assert.equal(recommendSize({ ...input, sizeChart: '尺码 鞋内长(cm)\n39 25.2' }).recommended_size, null);
});

test('every row is compared, including S and partially populated rows', () => {
  const chart = parseSizeChart(
    'Size Chest Length Shoulder Sleeve\nS 108 65 46 58\nM 111 66 47 59\nL 114 68 48 60\nXL 116 69 49 61\nXXL 118',
  );
  const comparisons = compareSizesAgainstReference({ referenceGarment, sizeChart: chart });
  assert.deepEqual(
    comparisons.map((row) => row.expected_fit_feel),
    ['偏紧需谨慎', '修身贴合', '正常合身', '正常偏宽松', '宽松廓形'],
  );
  assert.equal(comparisons[4].matched_dimensions, 1);
});

test('fit feedback updates like-category targets gradually and is reversible', () => {
  const chart = 'Size Chest\nM 112\nL 114';
  const profile = { ...fitProfile, fit_preference: 'fitted' };
  const options = { fitProfile: profile, sizeChart: chart, category: 'coat' };
  assert.equal(recommend(options).recommended_size, 'M');
  const base = {
    category: 'coat', fit_preference: 'fitted', tags: ['too_tight', 'too_tight'], size_label: 'L',
    base_target_cm: { chestCm: 112 }, purchased_measurements_cm: { chestCm: 114 },
  };
  const once = applyFitFeedback(profile, { ...base, id: 'fb-1', garment_or_product_id: 'p1' });
  assert.equal(once.revision, profile.revision + 1);
  assert.deepEqual(once.fit_feedback[0].tags, ['too_tight']);
  assert.equal(recommend({...options,fitProfile:once}).feedback_adjustments_cm.chestCm, 0.1);
  const twice = applyFitFeedback(once, { ...base, id: 'fb-2', garment_or_product_id: 'p2' });
  const updated = recommend({...options,fitProfile:twice});
  assert.equal(updated.recommended_size,'M');
  assert.equal(updated.feedback_adjustments_cm.chestCm,0.3);
  const otherCategory = applyFitFeedback(twice, { ...base, id:'fb-3', garment_or_product_id:'p3', category:'bottom' });
  assert.equal(recommend({...options,fitProfile:otherCategory}).feedback_adjustments_cm.chestCm,0.3);
  const edited = applyFitFeedback(otherCategory, { ...base, feedback_id:'fb-2', garment_or_product_id:'p2', tags:['just_right'], purchased_measurements_cm:{chestCm:112} });
  assert.equal(edited.fit_feedback.length,3);
  assert.equal(recommend({...options,fitProfile:edited}).recommended_size,'M');
  const revoked=applyFitFeedback(edited,{feedback_id:'fb-1',garment_or_product_id:'p1',revoke:true,tags:[]});
  assert.equal(recommend({...options,fitProfile:revoked}).feedback_adjustments_cm.chestCm,undefined);
  assert.equal(revoked.fit_feedback.find(entry=>entry.id==='fb-1').status,'revoked');
  assert.equal(recommend({...options,fitProfile:validateFitProfile(twice)}).recommended_size,'M');
  assert.throws(() => applyFitFeedback(once, {tags:['bad']}), {code:'invalid_fit_feedback_tag'});
  for (const tag of FIT_FEEDBACK_TAGS) assert.equal(applyFitFeedback({}, { tags:[tag] }).revision,1);
});

test('Delayed feedback completion preserves prior values and excludes revoked records', () => {
  const original = applyFitFeedback({}, {
    id:'actual-xl',garment_or_product_id:'834599731618',size_label:'XL',category:'top',
    fit_preference:'fitted',tags:['just_right'],recorded_at:'2026-12-01T00:00:00Z',
  });
  const dimensions = applyFitFeedback(original, {
    feedback_id:'actual-xl',garment_or_product_id:'834599731618',size_label:'XL',category:'top',
    tags:['too_loose'],complete_missing:true,purchased_measurements_cm:{chestCm:86,lengthCm:66},
  });
  assert.deepEqual(dimensions.fit_feedback[0].tags,['just_right']);
  assert.equal(dimensions.fit_feedback[0].recorded_at,original.fit_feedback[0].recorded_at);
  const supplemented = completeFeedbackTargets({...dimensions,reference_garments:[
    {id:'sim-ref',name:'模拟参考衣',category:'top',measurements:{chest:84,length:66}},
  ]});
  assert.equal(supplemented.fit_feedback[0].base_target_cm.chestCm,84);
  const revoked = applyFitFeedback(supplemented,{feedback_id:'actual-xl',garment_or_product_id:'834599731618',revoke:true,tags:[]});
  const stale = applyFitFeedback(revoked,{feedback_id:'actual-xl',garment_or_product_id:'834599731618',size_label:'XL',category:'top',tags:['just_right'],complete_missing:true,purchased_measurements_cm:{chestCm:90}});
  assert.equal(stale.fit_feedback[0].status,'revoked');
  assert.equal(stale.fit_feedback[0].purchased_measurements_cm.chestCm,86);
});

test('SizeCard validates, cites the owned garment, and keeps structured rows and actionable feedback', () => {
  const result = recommend();
  const card = toSizeCardBlock(result);
  assert.deepEqual(validateGenerativeBlock(card), card);
  assert.equal(card.type, 'SizeCard');
  assert.equal(card.status, 'ready');
  assert.equal(card.evidence_refs[0].id, 'g1');
  assert.ok(FIT_CONFIDENCE_LEVELS.includes(card.data.confidence_pill.level));
  assert.equal(card.data.wash_notes, '冷水洗');
  assert.deepEqual(card.data.comparisons, result.comparisons);
  assert.equal(
    card.data.disclaimer,
    '尺码建议基于实测厘米对比；虚拟试穿图仅作视觉审美参考，不替代松紧度判断',
  );
  assert.deepEqual(
    card.actions.map((a) => a.id),
    ['submit_fit_feedback', 'add_to_fitting_room', 'open_product'],
  );
  assert.equal(card.actions[0].payload.size_label, 'L');
});
