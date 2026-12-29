import { randomUUID } from 'node:crypto';
import { one } from '../../packages/db/index.mjs';
import { fail, owned, validateSlots } from '../../packages/domain/index.mjs';
import { productImage } from '../../packages/products/domain.mjs';

// A shopping preview is a task input only. It never writes a garment or a daily draft.
export async function fetchProductReference(images, fetchImage = fetch) {
  const urls = [...new Set((images ?? []).map(productImage).filter(Boolean))];
  const max = 10 * 1024 * 1024;
  for (const url of urls.slice(0, 3)) {
    try {
      const res = await fetchImage(url, {
        redirect: 'error',
        signal: AbortSignal.timeout(6000),
        headers: { Accept: 'image/jpeg,image/png,image/webp' },
      });
      if (!res.ok || !res.body || Number(res.headers.get('content-length')) > max) {
        await res.body?.cancel();
        continue;
      }
      let length = 0;
      const chunks = [];
      for await (const part of res.body) {
        length += part.byteLength;
        if (length > max) throw new Error('Too large');
        chunks.push(part);
      }
      if (length) return Buffer.concat(chunks);
    } catch {
      // Some listings have a missing cover. Only retry images for this same item.
    }
  }
  fail(422, 'product_image_missing', '未能读取这件商品的试穿图片，请换一件或稍后再试。');
}

export async function previewSlots(db, owner, items, media, pending, fetchImage) {
  const wardrobe = {};
  const products = [];
  const seen = new Set();
  for (const { slot, source, ref_id } of items) {
    if (seen.has(slot)) fail(422, 'duplicate_slot', '每个部位只能试穿一件。');
    seen.add(slot);
    if (source === 'wardrobe') {
      const g = await owned(db, 'garments', ref_id, owner);
      wardrobe[slot] = { source, ref_id, asset_id: g.image_asset_id, locked: false };
    } else {
      const row = await one(db,
        `SELECT data FROM product_snapshots WHERE owner_id=$1 AND platform='taobao'
         AND (data->>'id'=$2 OR external_id=$2 OR id=$2) ORDER BY updated_at DESC LIMIT 1`,
        [owner, ref_id]);
      if (!row || row.data.category !== slot)
        fail(422, 'invalid_product_reference', '商品已失效或部位不匹配，请重新选商品。');
      products.push({ slot, ref_id, data: row.data });
    }
  }
  await validateSlots(db, wardrobe, owner);
  const slots = { ...wardrobe };
  const names = {};
  for (const { slot, ref_id, data } of products) {
    const image = await fetchProductReference(data.image_urls, fetchImage);
    const id = randomUUID();
    const asset = { id, object_key: id };
    pending.push(asset);
    const clean = await media.put(asset, image);
    await db.query(
      `INSERT INTO media_assets(id,owner_id,kind,object_key,mime,bytes,sha256,status,expires_at)
       VALUES($1::uuid,$2,'garment',$1::text,$3,$4,$5,'ready',now()+interval '24 hours')`,
      [id, owner, clean.mime, clean.bytes.length, clean.sha256],
    );
    slots[slot] = { source: 'product', ref_id, asset_id: id, locked: false };
    names[slot] = data.title;
  }
  return { slots, names };
}
