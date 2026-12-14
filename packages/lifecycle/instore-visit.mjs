import { ref, requireFit as check } from '../fit/charts.mjs';

export function createStoreVisits() {
  const visits = new Map();
  function record(
    owner,
    {
      snapshotId,
      store,
      photoRef,
      tagRef,
      styleCode,
      tagStyleCode,
      priceMinor,
      tagPriceMinor,
      sizeLabel,
      movement,
      tightness,
      comfort,
    },
  ) {
    check(photoRef || tagRef);
    if (photoRef) ref(photoRef);
    if (tagRef) ref(tagRef);
    for (const price of [priceMinor, tagPriceMinor])
      check(price == null || (Number.isSafeInteger(price) && price >= 0));
    const verify = (manual, tag) =>
      manual == null || tag == null
        ? 'unverified'
        : manual === tag
          ? 'matched'
          : 'mismatch';
    const entry = structuredClone({
      snapshotId: ref(snapshotId),
      kind: 'candidate',
      store,
      photoRef,
      tagRef,
      styleCode,
      tagStyleCode,
      priceMinor: priceMinor ?? null,
      tagPriceMinor,
      currency: 'CNY',
      sizeLabel,
      movement,
      tightness,
      comfort,
      styleCheck: verify(styleCode, tagStyleCode),
      priceCheck: verify(priceMinor, tagPriceMinor),
    });
    const k = JSON.stringify([ref(owner), snapshotId]);
    check(!visits.has(k), 'SNAPSHOT_EXISTS', 409);
    visits.set(k, entry);
    return structuredClone(entry);
  }
  function find(owner, snapshotId) {
    const visit = visits.get(JSON.stringify([ref(owner), ref(snapshotId)]));
    check(visit, 'NOT_FOUND', 404);
    return structuredClone(visit);
  }
  return {
    record,
    compare(owner, ids) {
      check(ids.length >= 2);
      return { type: 'ComparisonCard', items: ids.map((i) => find(owner, i)) };
    },
    preview(owner, snapshotId, owned) {
      const item = find(owner, snapshotId);
      check(
        owned.every(
          (g) =>
            g.owner === owner &&
            g.availability === 'available' &&
            g.kind !== 'candidate',
        ),
        'UNAVAILABLE',
      );
      return {
        previewOnly: true,
        items: [
          { kind: item.kind, snapshotId },
          ...owned.map((g) => ({ kind: 'owned', garmentId: ref(g.id) })),
        ],
      };
    },
  };
}

export class Shortlist {
  #items = new Map();
  list(owner) {
    return [...(this.#items.get(ref(owner)) ?? [])];
  }
  update(owner, action, snapshotId, priority) {
    const items = this.list(owner);
    const i = items.indexOf(ref(snapshotId));
    check(
      ['add', 'remove', 'prioritize'].includes(action),
      'INVALID_SHORTLIST_ACTION',
    );
    if (action === 'add' && i < 0) items.push(snapshotId);
    if (action === 'remove' && i >= 0) items.splice(i, 1);
    if (action === 'prioritize') {
      check(
        i >= 0 &&
          Number.isInteger(priority) &&
          priority >= 1 &&
          priority <= items.length,
      );
      items.splice(i, 1);
      items.splice(priority - 1, 0, snapshotId);
    }
    this.#items.set(owner, items);
    return this.list(owner);
  }
}
