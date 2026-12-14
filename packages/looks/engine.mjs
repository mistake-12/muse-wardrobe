import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { fail } from '../domain/index.mjs';
import {
  assertDTO,
  validateLook,
  requireOwned,
} from '../domain/contracts-i0.mjs';

export const ownedSlot = (g) => ({
  kind: 'owned',
  garmentId: g.id,
  revision: g.revision,
});
export const candidateSlot = (p) => ({ kind: 'candidate', snapshotId: p.id });
export const itemId = (slot) => slot.garmentId ?? slot.snapshotId;
export function checkLook(context, look, parent) {
  const result = validateLook(look, { ...context, parent });
  const seen = new Set();
  for (const [key, slot] of Object.entries(look.slots)) {
    const id = itemId(slot);
    if (seen.has(id)) fail(422, 'duplicate_item', '同一单品不可占多个槽位');
    seen.add(id);
    if (slot.kind === 'candidate') {
      const p = context.snapshots.get(id);
      if (
        p.category !== key ||
        !['page', 'sku_verified'].includes(p.priceBasis)
      )
        fail(422, 'invalid_snapshot', '品类或参考价未经确认');
    }
  }
  return result;
}
export function createLook(context, input, parent) {
  assertDTO(parent ? 'revise_look' : 'compose_look', input);
  if (parent && input.baseVersion !== parent.id) conflict(parent);
  const look = {
    ...(parent ?? input),
    id: randomUUID(),
    owner: context.owner,
    lookId: parent?.lookId ?? randomUUID(),
    revision: (parent?.revision ?? 0) + 1,
    parentId: parent?.id ?? null,
    createdAt: new Date().toISOString(),
    slots: parent ? { ...parent.slots, ...input.patch } : input.slots,
    evidenceRefs: input.evidenceRefs,
  };
  return checkLook(context, structuredClone(look), parent);
}
export function conflict(head) {
  fail(
    409,
    'stale_version',
    '搭配已更新至 v' + head.revision + '，请同步最新版',
    { head, currentHead: head.id },
  );
}
export function compareLooks(context, looks) {
  const versions = looks.map((look) => {
    requireOwned(look, context.owner);
    let newSpendMinor = 0;
    for (const slot of Object.values(look.slots)) {
      if (slot.kind === 'candidate') {
        const p = requireOwned(
          context.snapshots.get(slot.snapshotId),
          context.owner,
        );
        if (
          !Number.isSafeInteger(p.priceMinor) ||
          p.currency !== looks[0].constraints.currency
        )
          fail(422, 'unknown_price', '无法比价');
        newSpendMinor += p.priceMinor;
      }
    }
    return { look, newSpendMinor };
  });
  const keys = [...new Set(looks.flatMap((l) => Object.keys(l.slots)))];
  const changed = keys.filter((k) =>
    looks.some((l) => !isDeepStrictEqual(l.slots[k], looks[0].slots[k])),
  );
  return {
    versions,
    changed,
    shared: keys.filter((k) => !changed.includes(k)),
    deltaMinor: versions.at(-1).newSpendMinor - versions[0].newSpendMinor,
  };
}
export function visualIndexMap(blocks) {
  const map = { products: [], outfits: [] };
  for (const b of blocks) {
    const group =
      b.type === 'ProductCard'
        ? map.products
        : b.type === 'OutfitCard'
          ? map.outfits
          : null;
    if (group)
      group.push({ visualIndex: group.length + 1, entityRef: b.entityRef });
  }
  return map;
}
export function resolveVisual(map, ordinal, kind) {
  const groups = kind ? [map[kind] ?? []] : [map.products, map.outfits];
  const matches = groups.flat().filter((x) => x.visualIndex === ordinal);
  return matches.length === 1 ? matches[0].entityRef : null;
}
export function analyzeWardrobe(
  ctx,
  { maxNewSpendMinor = 30000, days = [] } = {},
) {
  const valid = [...ctx.garments.values()].filter(
    (g) =>
      g.owner === ctx.owner && !g.deletedAt && g.availability === 'available',
  );
  const group = (k) => valid.filter((g) => g.category === k);
  const groups = ['top', 'bottom', 'shoes', 'coat'].map(group);
  const combos = (sets) =>
    sets.reduce(
      (acc, items) =>
        acc
          .flatMap((ids) => items.slice(0, 200).map((g) => [...ids, g.id]))
          .slice(0, 200),
      [[]],
    );
  const base = combos(groups);
  const additions = [...ctx.snapshots.values()]
    .filter(
      (p) =>
        p.owner === ctx.owner &&
        p.category === 'coat' &&
        p.currency === 'CNY' &&
        Number.isSafeInteger(p.priceMinor) &&
        p.priceMinor >= 0 &&
        p.priceMinor <= maxNewSpendMinor &&
        ['page', 'sku_verified'].includes(p.priceBasis),
    )
    .sort((a, b) => a.priceMinor - b.priceMinor);
  const plan = (items, existing = false) => {
    const ids = existing ? base : combos([...groups.slice(0, 3), items]);
    const count = groups
      .slice(0, 3)
      .reduce(
        (n, g) => n * g.length,
        existing ? groups[3].length : items.length,
      );
    return {
      newSpendMinor: items.reduce((sum, p) => sum + p.priceMinor, 0),
      added: existing ? 0 : count,
      combinations: ids,
      capped: count > ids.length,
    };
  };
  let remaining = maxNewSpendMinor;
  const budget = additions.filter((p) => {
    if (p.priceMinor > remaining) return false;
    remaining -= p.priceMinor;
    return true;
  });
  const capsule = groups.map((g, i) => g.slice(0, [3, 2, 1, 1][i]));
  const itinerary = Array.from({ length: 5 }, (_, i) => {
    const day = days[i] ?? {};
    const chosen = capsule
      .map(
        (items) =>
          items[(i + (day.occasion === 'meeting' ? 1 : 0)) % items.length],
      )
      .filter(Boolean);
    return {
      day: i + 1,
      ...day,
      itemIds: chosen.map((g) => g.id),
      layer: day.temperatureC >= 24 ? '外套随身备穿' : '叠穿外套',
    };
  });
  return {
    noBuy: plan([], true),
    one: plan(additions.slice(0, 1)),
    budget: plan(budget),
    itinerary,
    packingList: [...new Set(itinerary.flatMap((d) => d.itemIds))],
    missing: ['top', 'bottom', 'shoes', 'coat'].filter(
      (_, i) => !groups[i].length,
    ),
  };
}
