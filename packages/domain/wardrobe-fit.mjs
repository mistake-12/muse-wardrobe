import { cutScore, stylingRules } from './personal-style.mjs';

// Only the bundled garments have illustrative limits. Never infer a user's
// waist limit from names such as "jeans", or from a flat garment width.
const samples = {
  直筒牛仔裤: { waist_cm: 72, hip_cm: 98 },
  灰褐长裤: { waist_cm: 82, hip_cm: 106 },
  灰褐阔腿裤: { waist_cm: 82, hip_cm: 106 },
  薄荷绿长裤: { waist_cm: 88, hip_cm: 112 },
  燕麦色西装: { shoulder_cm: 41 },
  浅紫开衫: { shoulder_cm: 48 },
};
export function sampleName(item) {
  return item?.name?.startsWith('体验 · ') ? item.name.slice(5) : '';
}
export function fitLimits(item) {
  const name = sampleName(item);
  const limits = Object.hasOwn(samples, name) ? { ...samples[name] } : {};
  for (const key of ['waist', 'hip', 'shoulder']) {
    const m = item?.measurements?.['max_' + key];
    if (
      m?.unit === 'cm' &&
      Number.isFinite(m.value) &&
      m.value > 0 &&
      m.measurement_type === (key === 'shoulder' ? 'length' : 'body_circumference')
    )
      limits[key + '_cm'] = m.value;
  }
  return limits;
}
export function fitsBody(item, body = {}) {
  return Object.entries(fitLimits(item)).every(
    ([field, max]) => body?.[field] == null || body[field] <= max,
  );
}
export function canSelect(item, body) {
  return (
    !!item &&
    !item.deleted_at &&
    ['active', 'idle'].includes(item.lifecycle_state ?? 'active') &&
    fitsBody(item, body)
  );
}

const priority = [
  '白色针织上装',
  '红色针织衫',
  '直筒牛仔裤',
  '灰褐阔腿裤',
  '灰褐长裤',
  '薄荷绿长裤',
  '浅紫开衫',
  '燕麦色西装',
  '深蓝色西装',
];
function rank(item) {
  const n = priority.indexOf(sampleName(item));
  return (n < 0 ? 100 : n) + (item.lifecycle_state === 'idle' ? 200 : 0);
}

// Retain a displaced piece only while the user has not changed the replacement.
export function preferredSlots(draft) {
  return Object.fromEntries(
    Object.entries(draft.automatic_swaps ?? {})
      .filter(([slot, swap]) => {
        const now = draft.slots[slot];
        return !now?.locked && (now?.ref_id ?? null) === swap.assigned;
      })
      .map(([slot, swap]) => [slot, swap.original]),
  );
}

export function planOutfit(draft, items, body, { styling = {}, preference, rerank = false } = {}) {
  const slots = { ...draft.slots };
  const preferred = draft.preferred_slots || preferredSlots(draft);
  // Explicit scenes win over the usual occasion. Never purchase a replacement.
  const scene = draft.scene === 'daily' ? (styling.default_scene ?? draft.scene) : draft.scene;
  const rules = stylingRules(styling, scene);
  const score = (item) => rules.score(item) + cutScore(item, preference);
  const byId = new Map(items.map((g) => [g.id, g]));
  const swaps = {};
  for (const [slot, original] of Object.entries({ ...slots, ...preferred })) {
    if (original.source !== 'wardrobe') continue;
    const prior = byId.get(original.ref_id);
    if (!prior || prior.category !== slot) continue;
    if (canSelect(prior, body)) {
      slots[slot] = { ...original, asset_id: prior.image_asset_id };
      continue;
    }
    const current = byId.get(slots[slot]?.ref_id);
    const fallback =
      !rerank && canSelect(current, body) && current.category === slot
        ? current
        : items
            .filter((g) => g.category === slot && canSelect(g, body))
            .sort(
              (a, b) => score(b) - score(a) || rank(a) - rank(b) || a.id.localeCompare(b.id),
            )[0];
    if (fallback) {
      slots[slot] = {
        source: 'wardrobe',
        ref_id: fallback.id,
        asset_id: fallback.image_asset_id,
        locked: false,
      };
    } else {
      delete slots[slot];
    }
    swaps[slot] = { original, assigned: fallback?.id ?? null };
  }
  return { slots, swaps };
}
