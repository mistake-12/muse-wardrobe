import { routeTool } from '../qoder/tool-registry.mjs';
import { all, one } from '../db/index.mjs';
import { assertDTO, requireOwned } from '../domain/contracts-i0.mjs';
import { fail, iso } from '../domain/index.mjs';
import {
  createLook,
  compareLooks,
  analyzeWardrobe,
  conflict,
} from './engine.mjs';

export function sampleCatalog(owner) {
  const garments = [
    ['g-black', 'bottom', '黑色高腰宽腿西裤', 3],
    ['g-cream-knit', 'top', '米白细罗纹针织衫', 1],
    ['g-grey-jacket', 'coat', '中灰利落短夹克', 1],
    ['g-black-loafers', 'shoes', '黑色软皮乐福鞋', 1],
  ].map(([id, category, name, revision]) => ({
    id,
    category,
    name,
    revision,
    owner,
    availability: 'available',
  }));
  const products = [
    ['p-oat-289', '燕麦色短款毛呢外套', 28900],
    ['p-navy-219', '藏蓝色通勤利落短夹克', 21900],
    ['p-coat-359', '焦糖色过膝长大衣', 35900],
  ].map(([id, name, priceMinor]) => ({
    id,
    name,
    priceMinor,
    category: 'coat',
    priceBasis: 'page',
    currency: 'CNY',
    owner,
    sourceRef: 'sample:' + id,
    fetchedAt: '2026-12-15T00:00:00Z',
  }));
  return { garments, products };
}
export async function catalog(db, owner, sample = false) {
  const rows = sample
    ? sampleCatalog(owner).garments
    : await all(
        db,
        'SELECT id,owner_id AS owner,name,category,revision,color,availability FROM garments WHERE owner_id=$1 AND deleted_at IS NULL ORDER BY created_at,id FOR SHARE',
        [owner],
      );
  const data = await all(
    db,
    "SELECT id,data FROM a_snapshots WHERE owner_id=$1 AND COALESCE((data->>'sample')::boolean,false)=$2",
    [owner, sample],
  );
  return {
    owner,
    garments: new Map(rows.map((g) => [g.id, g])),
    snapshots: new Map(
      data.map(({ id, data }) => [id, { ...data, id, owner }]),
    ),
  };
}
export async function putSnapshot(db, owner, p, sample = false) {
  const data = sample ? { ...p, sample: true } : p;
  await db.query(
    'INSERT INTO a_snapshots(owner_id,id,data) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
    [owner, p.id, data],
  );
}
export async function getLook(db, owner, id, head = false) {
  const row = await one(
    db,
    'SELECT * FROM look_versions WHERE owner_id=$1 AND ' +
      (head ? 'look_id' : 'id') +
      '::text=$2 ORDER BY revision DESC LIMIT 1',
    [owner, id],
  );
  if (!row) fail(404, 'not_found', '搭配不存在');
  return {
    owner,
    id: row.id,
    parentId: row.parent_id,
    lookId: row.look_id,
    scene: row.scene,
    slots: row.slots,
    revision: row.revision,
    constraints: row.constraints,
    lockedSlots: row.locked_slots,
    evidenceRefs: row.evidence_refs,
    createdAt: iso(row.created_at),
  };
}
// Call inside the caller’s transaction. Re-read after the advisory lock at READ COMMITTED.
export async function executeLook(db, ctx, name, input) {
  if (routeTool(name) !== 'looks') throw new TypeError('unsupported tool');
  assertDTO(name, input);
  const owner = ctx.owner;
  let data;
  if (name === 'analyze_wardrobe') data = analyzeWardrobe(ctx, input);
  else if (name === 'compare_outfits')
    data = compareLooks(
      ctx,
      await Promise.all(input.versions.map((id) => getLook(db, owner, id))),
    );
  else {
    let parent;
    if (name === 'revise_look') {
      parent = await getLook(db, owner, input.baseVersion);
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1,1))', [
        owner + parent.lookId,
      ]);
      const head = await getLook(db, owner, parent.lookId, true);
      if (head.id !== parent.id) conflict(head);
    }
    data = createLook(ctx, input, parent);
    const l = requireOwned(data.look, owner);
    await db.query(
      'INSERT INTO look_versions(id,owner_id,look_id,revision,parent_id,scene,constraints,locked_slots,slots,evidence_refs,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [
        l.id,
        owner,
        l.lookId,
        l.revision,
        l.parentId,
        l.scene,
        l.constraints,
        l.lockedSlots,
        l.slots,
        l.evidenceRefs,
        l.createdAt,
      ],
    );
  }
  return assertDTO('ToolResult', {
    status: 'ok',
    data,
    refs: data.look ? [data.look.id] : (input.versions ?? []),
    evidence: input.evidenceRefs ?? [],
    freshness: null,
    warnings: [],
  });
}
