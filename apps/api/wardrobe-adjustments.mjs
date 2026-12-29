import { all, one, stableJSON } from '../../packages/db/index.mjs';
import { fail } from '../../packages/domain/index.mjs';
import { planOutfit } from '../../packages/domain/wardrobe-fit.mjs';

// All changes to availability and the affected drafts commit together.
// Serialize per owner, including concurrent changes to different garments.
export async function lockWardrobe(db, owner) {
  await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['wardrobe:' + owner]);
}

// One saved version may be confirmed via its wear date and again via feedback.
// Claim it once, in the same transaction as the counters. Saving alone does
// not count, and duplicate references in the snapshot count only once.
export async function countOutfitWear(db, owner, outfit, day, timezone) {
  const today = new Intl.DateTimeFormat('sv-SE', {
    timeZone: timezone, dateStyle: 'short',
  }).format(new Date());
  if (day && day > today) return;
  await lockWardrobe(db, owner);
  const claimed = await one(db,
    `UPDATE outfit_versions SET wear_counted=true
     WHERE id=$1 AND owner_id=$2 AND wear_counted=false RETURNING id`,
    [outfit.id, owner],
  );
  if (!claimed) return;
  const ids = new Set(Object.values(outfit.snapshot.slots ?? {})
    .filter(slot => slot?.source === 'wardrobe' && slot.ref_id)
    .map(slot => slot.ref_id));
  for (const id of ids) {
    await db.query(
      `UPDATE garments SET wear_count=wear_count+1, wear_since_care=wear_since_care+1,
         last_worn_at=CASE WHEN last_worn_at > $3 THEN last_worn_at ELSE $3 END,
         lifecycle_state='active',revision=revision+1,updated_at=now()
       WHERE owner_id=$1 AND id=$2 AND deleted_at IS NULL AND lifecycle_state IN ('active','idle')`,
      [owner, id, day && day < today ? day : new Date().toISOString()],
    );
  }
}

export function careTransition(item, request) {
  const { care_action: action, care_shop: shop, lifecycle_state: target } = request;
  const state = item.lifecycle_state;
  const previous = state === 'care' ? (item.care_progress ?? { stage: 'waiting' }) : null;
  const reject = () => fail(422, 'invalid_care_step', '养护进度已变化，请按当前进度操作。');
  if (shop && action !== 'send') reject();
  if (!action) {
    if (item.care_progress && target && target !== 'care') reject();
    return { state: target, progress: (target ?? state) === 'care' ? previous : null };
  }
  if (target || request.increment_wear_count || state === 'archived') reject();
  if (action === 'wait' && !previous)
    return { state: 'care', progress: { stage: 'waiting' }, note: '待洗，洗好并确认归柜后可穿。' };
  if (action === 'send' && shop && (!previous || previous.stage === 'waiting'))
    return {
      state: 'care',
      progress: { stage: 'sent', shop },
      note: '模拟送护中，取回后请检查衣物。',
    };
  if (action === 'collect' && previous?.stage === 'sent')
    return {
      state: 'care',
      progress: { ...previous, stage: 'returned' },
      note: '已取回，待确认归柜。',
    };
  if (action === 'return' && ['waiting', 'returned'].includes(previous?.stage))
    return { state: 'active', progress: null };
  reject();
}

export async function adjustDrafts(db, owner, { rerank = false } = {}) {
  const drafts = await all(
    db,
    'SELECT * FROM outfit_drafts WHERE owner_id=$1 ORDER BY scene FOR UPDATE',
    [owner],
  );
  const items = await all(
    db,
    'SELECT * FROM garments WHERE owner_id=$1 AND deleted_at IS NULL ORDER BY id',
    [owner],
  );
  const profile = await one(
    db,
    'SELECT body_measurements,fit_preference FROM fit_profiles WHERE owner_id=$1',
    [owner],
  );
  const style = await one(db, 'SELECT base_profile FROM style_profiles WHERE owner_id=$1', [owner]);
  for (const draft of drafts) {
    const { slots, swaps } = planOutfit(draft, items, profile?.body_measurements, {
      styling: style?.base_profile,
      preference: profile?.fit_preference,
      rerank,
    });
    if (
      stableJSON(slots) === stableJSON(draft.slots) &&
      stableJSON(swaps) === stableJSON(draft.automatic_swaps ?? {})
    )
      continue;
    await db.query(
      'UPDATE outfit_drafts SET slots=$3,automatic_swaps=$4,revision=revision+1,updated_at=now() WHERE id=$1 AND owner_id=$2',
      [draft.id, owner, slots, swaps],
    );
  }
}
