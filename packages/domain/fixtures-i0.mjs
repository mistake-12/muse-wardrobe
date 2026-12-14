export const U1 = '00000000-0000-4000-8000-000000000001',
  U2 = '00000000-0000-4000-8000-000000000002';
export function syntheticCatalog() {
  const garments = new Map(
    [
      ['g-black', 'bottom', 3],
      ['g-white', 'top', 1],
      ['g-shoes', 'shoes', 1],
      ['g-grey', 'coat', 1],
    ].map(([id, category, revision]) => [
      id,
      { id, category, revision, owner: U1, availability: 'available' },
    ]),
  );
  const snapshots = new Map(
    [
      ['p-oat-289', 28900],
      ['p-navy-219', 21900],
    ].map(([id, priceMinor]) => [
      id,
      { id, owner: U1, priceMinor, currency: 'CNY' },
    ]),
  );
  const [first, second] = [...snapshots.keys()].map((snapshotId, i) => ({
    id: 'lv-' + (i + 1),
    lookId: 'look-A',
    owner: U1,
    parentId: i ? 'lv-1' : null,
    revision: i + 1,
    scene: 'meeting',
    constraints: { maxNewSpendMinor: 30000, currency: 'CNY' },
    lockedSlots: ['bottom'],
    slots: {
      bottom: { kind: 'owned', garmentId: 'g-black', revision: 3 },
      coat: { kind: 'candidate', snapshotId },
    },
    evidenceRefs: [snapshotId],
    createdAt: '2026-12-15T00:00:00Z',
  }));
  return { owner: U1, garments, snapshots, first, second };
}
