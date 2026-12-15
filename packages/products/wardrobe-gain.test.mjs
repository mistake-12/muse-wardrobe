import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateWardrobeGain,
  compareProducts,
  extractProductSizeInfo,
} from './wardrobe-gain.mjs';
const product = {
  id: 'coat',
  title: '黑色夹克',
  price_fen: 12349,
  material: '棉',
  style_id: 'city',
};
const closet = [
  '衬衫',
  '卫衣',
  '毛衣',
  'T恤',
  '长裤',
  '半裙',
  '牛仔裤',
  '球鞋',
  '乐福鞋',
].map((name, i) => ({ name, id: 'g' + i, color: '白' }));
test('gain counts are backed by unique wearable combinations with at most one garment per slot', () => {
  const gain = calculateWardrobeGain(product, [...closet, closet[0]]);
  assert.deepEqual(gain.by_category, { bottom: 3, top: 4, shoes: 2 });
  assert.equal(
    gain.headline,
    '可与现有 3 条下装、4 件上衣、2 双鞋组合 → 8 套可行新穿搭',
  );
  assert.equal(gain.matched_garment_count, 9);
  assert.equal(gain.unlocked_outfit_count, 8);
  assert.equal(
    new Set(gain.combinations.map((c) => c.garment_ids.join())).size,
    8,
  );
  for (const c of gain.combinations) {
    assert.ok(c.title.includes('夹克') && c.scene && c.rationale);
    assert.match(c.garment_ids.join(), /^g[0-3],g[4-6],g[7-8]$/);
  }
  assert.ok(gain.compatibility_score >= 0 && gain.compatibility_score <= 100);
});
test('duplicates provide a warning and cannot be worn with the new item; archived and care do not count', () => {
  const wardrobe = [
    { id: 'same', category: 'coat', color: '黑色' },
    ...['archived', 'care'].flatMap((lifecycle_state) => [
      { id: lifecycle_state, category: 'bag', lifecycle_state },
      { id: 'dup' + lifecycle_state, name: '黑色夹克', lifecycle_state },
    ]),
    ...closet,
  ];
  const gain = calculateWardrobeGain(product, wardrobe);
  assert.deepEqual(gain.duplicate_garment_ids, ['same']);
  assert.ok(gain.duplicate_warning);
  assert.equal(gain.by_category.bag, undefined);
  assert.ok(!gain.matched_garment_ids.includes('same'));
  assert.ok(!gain.combinations.some((c) => c.garment_ids.includes('same')));
  assert.match(compareProducts([product], wardrobe)[0].lumi_verdict, /相似/);
});
test('color, style and fabric affect compatibility and incomplete looks never inflate gain', () => {
  const base = {
    category: 'top',
    id: 'a',
    style_id: 'city',
    material: '羊绒',
    color: '红',
  };
  const coat = { ...product, color: '红', material: '羊绒' };
  const good = calculateWardrobeGain(coat, [base]);
  const poor = calculateWardrobeGain(coat, [
    { ...base, color: '绿', style_id: 'sport', material: '亚麻' },
  ]);
  assert.ok(good.compatibility_score > poor.compatibility_score);
  assert.equal(good.unlocked_outfit_count, 0);
  assert.deepEqual(good.missing_categories, ['bottom']);
});
test('comparisons round integer cents once; missing price or no outfit has no unit value', () => {
  const [a, b] = compareProducts(
    [product, { ...product, id: 'other', price_fen: null }],
    closet,
    { maxCombinations: 3 },
  );
  assert.equal(a.unlocked_outfit_count, 3);
  assert.equal(a.value_per_outfit_fen, 4116);
  assert.ok(a.occasion_versatility > 0);
  assert.match(a.lumi_verdict, /41.16/);
  assert.equal(b.value_per_outfit_fen, null);
  assert.equal(compareProducts([product])[0].value_per_outfit_fen, null);
  assert.throws(() => compareProducts([{ ...product, price_fen: 1.5 }]));
});
test('size handoff keeps chart and size labels, excludes unrelated options and untrusted images', () => {
  const chart = { text: '胸围 cm', tables: [{ S: 98, M: 102 }] };
  const info = extractProductSizeInfo({
    data: {
      item: {
        sizeChart: chart,
        detailImages: ['//img.alicdn.com/a.jpg', 'https://evil.example/b'],
      },
      skuBase: {
        props: [
          { name: '颜色', values: ['黑'] },
          { name: '尺码', values: [{ name: 'S' }, 'M', 'M'] },
        ],
      },
    },
  });
  assert.equal(info.size_chart_text, chart.text);
  assert.deepEqual(info.size_chart_tables, chart.tables);
  assert.deepEqual(info.sku_size_labels, ['S', 'M']);
  assert.deepEqual(info.detail_images, ['https://img.alicdn.com/a.jpg']);
});
