import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { previewSlots, fetchProductReference } from '../../apps/api/tryon-selection.mjs';
import { tryonRequest } from '../../src/api/viewModels.ts';

const owner = randomUUID();
const garment = { id: randomUUID(), category: 'top', image_asset_id: randomUUID(), lifecycle_state: 'active' };
const product = { id: 'taobao:7654321', image_urls: ['https://img.alicdn.com/example.jpg'], category: 'coat', title: '加厚风衣' };
const look = [
  { slot: 'coat', source: 'candidate_product', refId: product.id },
  { slot: 'top', source: 'owned', refId: garment.id },
];
const draft = { id: randomUUID(), revision: 7, slots: {} };
const mixed = tryonRequest(draft, 'person', 'outfit', undefined, look);
const media = {
  async put(asset, bytes) {
    assert.equal(bytes.toString(), 'coat');
    return { bytes, mime: 'image/jpeg', sha256: 'fixture' };
  },
};
const writes = [];
const db = {
  async query(sql, args) {
    if (sql.includes('FROM product_snapshots')) {
      return { rows: args[0] === owner && args[1] === product.id ? [{ data: product }] : [] };
    }
    if (sql.startsWith('SELECT * FROM garments')) return { rows: [garment] };
    if (sql.includes('FROM fit_profiles')) return { rows: [] };
    if (sql.includes('FROM media_assets')) return { rows: [{ kind: 'garment', status: 'ready' }] };
    if (sql.includes('INSERT INTO media_assets')) {
      assert.match(sql, /interval '24 hours'/);
      writes.push(args);
      return { rows: [] };
    }
    throw Error('Unexpected mutation or query: ' + sql);
  },
};

test('a shopping photo uses the selected product and wardrobe pieces without editing the daily draft', async () => {
  assert.deepEqual(mixed.preview_items, [
    { slot: 'coat', source: 'product', ref_id: product.id },
    { slot: 'top', source: 'wardrobe', ref_id: garment.id },
  ]);
  const pending = [];
  const resolved = await previewSlots(db, owner, mixed.preview_items, media, pending, async (url, opts) => {
    assert.equal(url, product.image_urls[0]);
    assert.equal(opts.redirect, 'error');
    return new Response('coat');
  });
  assert.deepEqual(draft.slots, {});
  assert.equal(writes.length, 1);
  assert.equal(resolved.slots.coat.asset_id, pending[0].id);
  assert.equal(resolved.slots.coat.source, 'product');
  assert.equal(resolved.slots.top.asset_id, garment.image_asset_id);
  assert.equal(resolved.names.coat, '加厚风衣');
  assert.deepEqual(tryonRequest(draft, 'person', 'single', 'coat', look).preview_items, [mixed.preview_items[0]]);
});

test('a shopper cannot use another account’s product, change its slot or supply a URL', async () => {
  const coat = mixed.preview_items[0];
  await assert.rejects(previewSlots(db, 'other', [coat], media, []), /商品已失效/);
  await assert.rejects(previewSlots(db, owner, [{ ...coat, slot: 'top' }], media, []), /部位不匹配/);
  await assert.rejects(previewSlots(db, owner, [coat, coat], media, []), /每个部位/);
  let fetched = false;
  await assert.rejects(fetchProductReference(['https://img.alicdn.com.example.org/a.jpg'], () => { fetched = true; }), /未能读取/);
  assert.equal(fetched, false);
});
