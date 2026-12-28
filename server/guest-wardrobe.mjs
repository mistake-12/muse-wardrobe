import { createHash, randomUUID } from 'node:crypto';
import { copyFile, link, mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const names = {
  oat: '燕麦色西装', navy: '深蓝色西装', trouser: '灰褐阔腿裤', bag: '棕色手提包',
  tee: '白色针织上装', jeans: '直筒牛仔裤', shoe: '棕色乐福鞋', scarf: '浅灰围巾',
  'red-knit': '红色针织衫', 'lilac-cardigan': '浅紫开衫',
  'mint-pants': '薄荷绿长裤', 'black-boots': '黑色短靴',
};
const looks = {
  daily: ['oat', 'tee', 'trouser', 'shoe', 'bag'],
  weekend: ['lilac-cardigan', 'tee', 'mint-pants', 'shoe', 'bag'],
  meeting: ['oat', 'red-knit', 'jeans', 'shoe', 'bag'],
};

// Only packaged public garment images are shared. Every asset, draft and
// garment has its own owner and identifier, never copied from another account.
export async function prepareGuestWardrobe(root, catalog = 'dist/assets/garments') {
  const library = join(root, '.catalog');
  await mkdir(library, { recursive: true });
  const { assets } = JSON.parse(await readFile(join(catalog, 'manifest.json'), 'utf8'));
  for (const a of assets) {
    if (!Object.hasOwn(names, a.id)) throw new Error('Unexpected sample');
    const bytes = await readFile(join(catalog, a.id + '.png'));
    if (createHash('sha256').update(bytes).digest('hex') !== a.sha256 || bytes.length !== a.bytes)
      throw new Error('Invalid sample media');
    await writeFile(join(library, a.sha256), bytes, { flag: 'wx', mode: 0o600 })
      .catch((err) => { if (err.code !== 'EEXIST') throw err; });
  }
  return async (db, owner) => {
    const entries = new Map(), files = [];
    try {
      for (const a of assets) {
        const ref = randomUUID(), asset = randomUUID();
        const from = join(library, a.sha256), file = join(root, asset);
        await link(from, file).catch((e) => {
          if (!['ENOTSUP', 'EXDEV', 'EPERM', 'EMLINK'].includes(e.code)) throw e;
          return copyFile(from, file);
        });
        files.push(file);
        await db.query(
          "INSERT INTO media_assets(id,owner_id,kind,object_key,mime,bytes,sha256,status) VALUES($1,$2,'garment',$3,'image/png',$4,$5,'ready')",
          [asset, owner, asset, a.bytes, a.sha256],
        );
        await db.query(
          "INSERT INTO garments(id,owner_id,name,category,garment_kind,image_asset_id,source) VALUES($1,$2,$3,$4,$5,$6,'upload')",
          [ref, owner, '体验 · ' + names[a.id], a.slot, a.garment_kind, asset],
        );
        entries.set(a.id, [a.slot, { source: 'wardrobe', ref_id: ref, asset_id: asset, locked: false }]);
      }
      for (const [scene, ids] of Object.entries(looks)) {
        const slots = Object.fromEntries(ids.map((id) => entries.get(id)));
        await db.query('UPDATE outfit_drafts SET slots=$1,revision=1 WHERE owner_id=$2 AND scene=$3',
          [slots, owner, scene]);
      }
    } catch (err) {
      await Promise.allSettled(files.map(file => unlink(file)));
      throw err;
    }
  };
}
