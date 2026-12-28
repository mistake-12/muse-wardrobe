import { one } from './index.mjs';
import { fitsBody } from '../domain/wardrobe-fit.mjs';
import { cutScore } from '../domain/personal-style.mjs';

// Keep dimensions and cut preference private. The derived fields are only
// used during local ranking and are omitted from serialized garments.
export async function markFitExclusions(db, owner, garments) {
  if (!garments.length) return garments;
  const row = await one(
    db,
    'SELECT body_measurements,fit_preference FROM fit_profiles WHERE owner_id=$1',
    [owner],
  );
  for (const item of garments) {
    if (!fitsBody(item, row?.body_measurements))
      Object.defineProperty(item, 'fit_excluded', { value: true });
    const bonus = cutScore(item, row?.fit_preference);
    if (bonus) Object.defineProperty(item, 'cut_score', { value: bonus });
  }
  return garments;
}
