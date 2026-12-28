import test from 'node:test';
import assert from 'node:assert/strict';
import { canSelect, fitsBody, planOutfit } from './wardrobe-fit.mjs';

const jeans = { name: '体验 · 直筒牛仔裤', category: 'bottom', id: 'jeans', image_asset_id: 'j' };
const wide = { name: '体验 · 灰褐长裤', category: 'bottom', id: 'wide', image_asset_id: 'w' };
const original = { source: 'wardrobe', ref_id: 'jeans', asset_id: 'j', locked: true };
test('sample limits are inclusive, dimension-specific and do not apply to ordinary uploads', () => {
  assert.ok(fitsBody(jeans, { waist_cm: 72, hip_cm: 98 }));
  assert.ok(!fitsBody(jeans, { hip_cm: 99 }));
  assert.ok(!fitsBody(jeans, { waist_cm: 73 }));
  assert.ok(fitsBody({ name: '直筒牛仔裤' }, { waist_cm: 76 }));
  assert.ok(fitsBody({ name: '体验 · 浅紫开衫' }, { shoulder_cm: 42 }));
  assert.ok(!fitsBody({ name: '体验 · 燕麦色西装' }, { shoulder_cm: 42 }));
  const max = { unit: 'cm', value: 72, measurement_type: 'body_circumference' };
  assert.ok(!fitsBody({ measurements: { max_waist: max } }, { waist_cm: 76 }));
  assert.ok(
    fitsBody(
      { measurements: { max_waist: { ...max, measurement_type: 'garment_half_width' } } },
      { waist_cm: 76 },
    ),
  );
  assert.ok(!canSelect({ ...wide, lifecycle_state: 'archived' }));
});
test('missing alternatives leave a gap without losing the original lock or changing other slots', () => {
  const coat = { source: 'product', ref_id: 'other', locked: true };
  const draft = { slots: { bottom: original, coat } };
  const missing = planOutfit(draft, [jeans, { ...wide, lifecycle_state: 'care' }], {
    waist_cm: 76,
  });
  assert.deepEqual(missing.slots, { coat });
  const gap = { slots: missing.slots, automatic_swaps: missing.swaps };
  assert.equal(planOutfit(gap, [jeans, wide], { waist_cm: 76 }).slots.bottom.ref_id, 'wide');
  assert.deepEqual(planOutfit(gap, [jeans, wide], { waist_cm: 68 }).slots, draft.slots);
});

test('profile can rerank automatic swaps, but never a manually chosen or locked alternative', () => {
  const draft = { slots: { bottom: original }, scene: 'meeting' };
  const light = { id: 'light', name: '亚麻轻薄阔腿裤', category: 'bottom', image_asset_id: 'l' };
  const suit = { id: 'suit', name: '羊毛西裤', category: 'bottom', image_asset_id: 's' };
  const waiting = { ...suit, id: 'waiting', name: '加厚羊毛西裤', lifecycle_state: 'care' };
  const items = [jeans, light, suit, waiting];
  const measurements = { waist_cm: 76 };
  const summer = { styling: { usual_temp_c: 30, body_focus: ['hips'] } };
  const winter = { styling: { usual_temp_c: 10 }, rerank: true };
  const initial = planOutfit(draft, items, measurements, summer);
  assert.equal(initial.slots.bottom.ref_id, light.id);
  const changed = { ...draft, slots: initial.slots, automatic_swaps: initial.swaps };
  const next = planOutfit(changed, items, measurements, winter);
  assert.equal(next.slots.bottom.ref_id, suit.id);
  assert.equal(
    planOutfit(draft, items, measurements, { preference: 'relaxed' }).slots.bottom.ref_id,
    light.id,
  );
  const locked = { ...changed, slots: { bottom: { ...initial.slots.bottom, locked: true } } };
  assert.deepEqual(planOutfit(locked, items, measurements, winter).slots, locked.slots);
  const manual = { ...changed, slots: next.slots };
  assert.deepEqual(
    planOutfit(manual, items, measurements, { ...summer, rerank: true }).slots,
    manual.slots,
  );
});
