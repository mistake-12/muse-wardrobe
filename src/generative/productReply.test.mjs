import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLumiReplyEnvelope } from './utils.ts';
import { mergeReplyProducts, splitProductText, productPageUrl, outfitPieces } from './productReply.ts';

const boot = '123456789012';

test('ID-only wardrobe combinations render actual pieces and never guess a photo from a name', () => {
  const items = new Map([
    ['b', { name: '体验 · 直筒牛仔裤', category: 'bottom', imageUrl: 'jeans.png' }],
    ['a', { name: '白色针织', category: 'top', imageUrl: 'knit.png' }],
  ]);
  const pieces = outfitPieces({ garmentIds: ['b', 'a', 'deleted'] }, items);
  assert.deepEqual(pieces.map(({name, src}) => [name,src]),
    [['白色针织','knit.png'], ['直筒牛仔裤','jeans.png'], ['衣橱单品',undefined]]);
  assert.equal(outfitPieces({ garmentNames: ['旧款'], garmentImages: ['archive.png'] }, items)[0].src, 'archive.png');
});
const shoe = '123456789013';
const image = (id) => 'https://img.alicdn.com/imgextra/' + id + '.jpg';

test('shopping buttons open the exact matching item and strip tracking parameters', () => {
  const p = { platform: 'taobao', id: 'taobao:' + boot, externalId: boot };
  for (const host of ['item.taobao.com', 'item.m.taobao.com', 'detail.tmall.com', 'detail.tmall.hk']) {
    const url = 'https://' + host + '/item.htm?id=' + boot;
    assert.equal(productPageUrl({ ...p, url: url + '&spm=123#abc' }), url);
  }
});

test('no Taobao button for missing, mismatched, redirected or untrusted links', () => {
  const p = { platform: 'taobao', id: 'taobao:' + boot, externalId: boot };
  const item = 'https://item.taobao.com/item.htm?id=';
  for (const url of [undefined, '', 'javascript:alert(0)', item + shoe, item + boot + '&id=' + shoe,
    'https://item.taobao.com.evil.example/item.htm?id=' + boot, 'https://item.taobao.com/redirect?id=' + boot,
    'https://foo@item.taobao.com/item.htm?id=' + boot, 'http://item.taobao.com/item.htm?id=' + boot]) {
    assert.equal(productPageUrl({ ...p, url }), '');
  }
  assert.equal(productPageUrl({ ...p, externalId: shoe, url: item + boot }), '');
  assert.equal(productPageUrl({ ...p, id: 'taobao:' + shoe, url: item + boot }), '');
});

function product(id, overrides = {}) {
  return {
    kind: 'card', type: 'ProductCard',
    data: { product: {
      id: 'taobao:' + id, external_id: id, title: '黑色短靴',
      price_basis: 'promotion', price_fen: 20990, image_urls: [image(id)],
      wardrobe_gain: { unlocked_outfit_count: 8, matched_garment_count: 10 },
      ...overrides,
    } },
  };
}

function collect(...blocks) {
  const parsed = parseLumiReplyEnvelope({ schema_version: 1, blocks });
  return mergeReplyProducts(parsed.blocks);
}

test('a search snapshot and a detail response keep both prices and wardrobe actions in either order', () => {
  const search = product(boot);
  const detail = product(boot, {
    price_basis: 'page', price_fen: 21622, wardrobe_gain: null,
    image_urls: [image(boot), 'https://img.alicdn.com/alt.jpg', 'https://tracker.example/1.jpg'],
  });
  for (const order of [[search, detail], [detail, search]]) {
    const cards = collect(...order);
    assert.equal(cards.size, 1);
    const card = cards.get('taobao:' + boot);
    assert.equal(card.pagePriceFen, 21622);
    assert.equal(card.data.product.priceFen, 20990);
    assert.equal(card.data.product.wardrobeGain.unlockedOutfitCount, 8);
    assert.equal(card.data.product.owned, false);
    assert.deepEqual(card.data.product.imageUrls, [image(boot), 'https://img.alicdn.com/alt.jpg']);
  }
});

test('Lumi inline products follow explicit IDs, not search order or text prices', () => {
  const cards = collect(product(boot), product(shoe, {price_fen: 23990}), product('123456789014'));
  const markdown = [
    '两双短靴。', '',
    '**商品卡 1 ｜雪地靴**（taobao:' + shoe + '）',
    '- 参考价：**¥248.56**', '- 取舍：干得慢', '',
    '### 商品卡 2 | 短靴 (taobao:' + boot + ')', '',
    '以结算页为准。',
  ].join('\n');
  const sections = splitProductText(markdown, 'a', cards);
  assert.deepEqual(sections.map((s) => s.kind), ['text', 'inline_product', 'inline_product', 'text']);
  assert.equal(sections[1].heading.title, '雪地靴');
  assert.match(sections[1].heading.notes, /干得慢/);
  assert.equal(sections[1].card.data.product.priceFen, 23990);
  assert.equal(sections[1].card.pagePriceFen, undefined);
  assert.equal(sections[1].card.data.product.imageUrls[0], image(shoe));
  assert.equal(sections[2].card.data.product.id, 'taobao:' + boot);
  assert.equal(sections[3].text, '以结算页为准。');
  assert.deepEqual([...cards.keys()], ['taobao:123456789014']);
});

test('plain text, unverified IDs and code fences never manufacture or consume products', () => {
  const cards = collect(product(boot, { price_fen: null, image_urls: [] }));
  const text = [
    '商品卡 1 ｜没有对应商品（taobao:' + shoe + '）',
    '~~~', '商品卡 2 ｜短靴（taobao:' + boot + '）', '~~~',
    '还可以比较 taobao:' + boot + '。',
  ].join('\n');
  assert.deepEqual(splitProductText(text, 't', cards), [{kind: 'text', key: 't', text}]);
  assert.equal(cards.size, 1);
  assert.equal(cards.get('taobao:' + boot).data.product.priceFen, null);
  assert.deepEqual(cards.get('taobao:' + boot).data.product.imageUrls, []);
});

test('matching never borrows images from an unrelated product, or renders the same ID twice', () => {
  const cards = collect(product(boot, {image_urls: []}), product(shoe));
  const line = '商品卡 1 ｜短靴（taobao:' + boot + '）';
  const result = splitProductText([line, line].join('\n'), 'ref', cards);
  assert.deepEqual(result.map((s) => s.kind), ['inline_product','text']);
  assert.deepEqual(result[0].card.data.product.imageUrls, []);
  assert.equal(cards.size, 1);
  const conflict = collect(product(boot, {external_id: shoe}));
  assert.equal(splitProductText(line, 'bad', conflict)[0].kind, 'text');
});
