import assert from 'node:assert/strict';
import test from 'node:test';
import {
  closetLook, closetPiece, describeMirror, fittingLooks, lookKey, productPiece, replacePiece,
  resultLook, selectedPhoto, selectLook, wornPieces,
} from './fittingLook.ts';
import { mirrorPayload } from './mirrorReference.ts';

const closet = new Map([
  ['coat', 'navy', '深蓝色西装'], ['top', 'red', '红针织'], ['top', 'tee', '白T恤'],
  ['bottom', 'jeans', '牛仔裤'], ['shoes', 'shoe', '乐福鞋'], ['bag', 'scarf', '围巾'],
].map(([category, id, name]) => [id, { category, id, name, imageUrl: '/garments/' + id }]));
const refs = { coat: 'navy', top: 'red', bottom: 'jeans', shoes: 'shoe', bag: 'scarf' };
const result = {
  kind: 'tryon_result', mode: 'outfit', result_asset: { id: 'generated', kind: 'tryon_result', status: 'ready', download_url: '/expired' },
  person_asset_id: 'private-input', slots: Object.fromEntries(Object.entries(refs).map(([slot, ref_id]) => [slot, { ref_id }])),
};
const selection = selectLook(resultLook(result, closet));
const signal = new AbortController().signal;

test('Photo to mirror uses the authenticated result bytes, never the source portrait or the current draft', async () => {
  const requested = [];
  const payload = await mirrorPayload(selection, '', signal, async id => {
    requested.push(id);
    return 'data:image/png;base64,iVBORw0KGgo=';
  });
  assert.deepEqual(requested, ['generated']);
  assert.equal(payload.slot, 'full_outfit');
  assert.equal(payload.referenceImage.type, 'image/png');
  assert.equal(Buffer.from(await payload.referenceImage.arrayBuffer()).toString('base64'), 'iVBORw0KGgo=');
  assert.equal(payload.referenceImageUrl, undefined);
  assert.match(payload.prompt, /整套/);
  assert.doesNotMatch(JSON.stringify(payload), /private-input|expired/);
  const daily = closetLook('d', '今日', { ...refs, top: 'tee' }, closet);
  assert.notEqual(lookKey(daily), lookKey(selection.look));
  assert.equal(selection.look.items.find(p => p.slot === 'top').refId, 'red');
});

test('Replacing an inner top preserves four other items and invalidates the old full-outfit photo', () => {
  const next = replacePiece(selection, closetPiece(closet.get('tee')));
  assert.equal(selectedPhoto(next), undefined);
  assert.equal(wornPieces(next).length, 5);
  assert.deepEqual(wornPieces(next).filter(p => p.slot !== 'top'), wornPieces(selection).filter(p => p.slot !== 'top'));
  assert.equal(selectedPhoto(selection).assetId, 'generated');
  const full = describeMirror(next);
  assert.equal(full.slot, 'full_outfit');
  assert.match(full.prompt, /白T恤/);
  assert.match(full.prompt, /深蓝色西装/);
  assert.doesNotMatch(full.prompt, /红针织/);
  const single = { ...next, scope: 'single' };
  assert.deepEqual(wornPieces(single).map(p => p.refId), ['tee']);
  assert.equal(describeMirror(single).slot, 'top');
  assert.match(describeMirror(single).prompt, /保留外套/);
  assert.equal(lookKey(selectLook(selection.look).look), lookKey(selection.look));
});

test('Changing a full outfit swaps all pieces and keeps separate photos for the same garment selection', () => {
  const base = closetLook('d', '日常', refs, closet);
  const other = closetLook('x', '周末', { top: 'tee', bottom: 'jeans' }, closet);
  const second = resultLook({ ...result, result_asset: { ...result.result_asset, id: 'other-result' } }, closet);
  const list = fittingLooks([selection.look, base, { ...base, id: 'duplicate' }, second, other], [...closet.values()].map(closetPiece));
  assert.deepEqual(list.map(l => l.id), ['generated', 'd', 'other-result', 'x']);
  assert.deepEqual(wornPieces(selectLook(other)).map(item => item.refId), ['tee', 'jeans']);
  assert.equal(selectedPhoto(selectLook(other)), undefined);
  const product = productPiece({ id: 'external', title: '新内搭', category: 'top', imageUrls: ['/shirt'] });
  assert.equal(replacePiece(selection, product).look.items.find(i => i.slot === 'top').imageUrl, '/shirt');
});

test('A single-item result is used only in its original scope and slot', () => {
  const actual = resultLook({ ...result, mode: 'single', target_slot: 'top', slots: { top: result.slots.top } }, closet);
  const selected = selectLook(actual);
  assert.equal(selected.scope, 'single');
  assert.equal(selectedPhoto(selected).assetId, 'generated');
  assert.equal(describeMirror(selected).slot, 'top');
  assert.equal(selectedPhoto({ ...selected, scope: 'outfit' }), undefined);
  assert.equal(selectedPhoto({ ...selected, slot: 'coat' }), undefined);
});

test('Deleted, private or unreadable results never send a different image instead', async () => {
  for (const bad of [{ status: 'deleted' }, { status: 'deleting' }, { kind: 'person' }, { kind: 'garment' }]) {
    assert.equal(resultLook({ ...result, result_asset: { ...result.result_asset, ...bad } }, closet), null);
  }
  await assert.rejects(mirrorPayload(selection, '', signal, async () => { throw new Error('expired'); }), /IKAWN_PHOTO_UNAVAILABLE/);
  await assert.rejects(mirrorPayload(selection, '', signal, async () => 'data:text/plain,absent'), /IKAWN_PHOTO_UNAVAILABLE/);
  await assert.rejects(mirrorPayload(selection, '', AbortSignal.abort(), async () => 'data:image/png;base64,iVBORw0KGgo='), { name: 'AbortError' });
});
