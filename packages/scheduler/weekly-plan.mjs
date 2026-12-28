import { all } from '../db/index.mjs';
import { styles, inspirationInput } from '../inspiration/domain.mjs';
import { garmentSignals } from '../products/garment-signals.mjs';
import { wardrobeGaps, labels } from './shared.mjs';

export function chooseWeeklyGap(owned, date, saved, topics) {
  const month = new Date(date).getUTCMonth();
  const i = Math.floor(((month + 1) % 12) / 3);
  const season = ['冬季', '春季', '夏季', '秋季'][i];
  const tag = ['winter', 'spring', 'summer', 'autumn'][i];
  const gaps = wardrobeGaps(owned).filter(
    (g) =>
      new Set(owned.filter((o) => o.category !== g.category).map((o) => o.id))
        .size >= 2,
  );
  const scores = new Map(gaps.map((g) => [g.category, 0]));
  const hints = new Map();
  function add(note, weight) {
    if (!note || typeof note !== 'object') return;
    const slots = new Set();
    for (const item of [
      note,
      ...(Array.isArray(note.hotspots) ? note.hotspots : []),
    ]) {
      if (!item || typeof item !== 'object') continue;
      const slot =
        item.category ??
        item.slot ??
        garmentSignals({ title: String(item.title ?? item.name ?? '') }).slot;
      if (scores.has(slot)) slots.add(slot);
    }
    for (const slot of slots) {
      scores.set(slot, scores.get(slot) + weight);
      const style = styles.find(
        (s) =>
          s.id === note.style_id ||
          s.name === note.style_tag ||
          s.name === note.style_label,
      );
      if (style && !hints.has(slot)) hints.set(slot, style.name);
    }
  }
  for (const item of saved) add(item, 3);
  for (const note of topics) {
    const tags = [note?.season, note?.seasons, note?.title].join(' ');
    if (note?.seasonal || tags.includes(season[0]) || tags.includes(tag))
      add(note, 1);
  }
  const gap = gaps.sort(
    (a, b) => scores.get(b.category) - scores.get(a.category),
  )[0];
  if (!gap) return null;
  return {
    category: gap.category,
    keyword: [season, hints.get(gap.category), labels[gap.category]]
      .filter(Boolean)
      .join(' '),
  };
}
export async function weeklyPlan(db, owner, owned, date) {
  const saved = await all(
    db,
    "SELECT snapshot FROM saved_items WHERE owner_id=$1 AND bucket IN ('inspiration','wishlist_product') ORDER BY created_at DESC LIMIT 100",
    [owner],
  );
  const keys = styles.map(
    (s) =>
      inspirationInput({ action: 'search', style_id: s.id }, owner).cache_key,
  );
  const topics = await all(
    db,
    'SELECT data FROM inspiration_cache WHERE cache_key=ANY($1::text[]) AND (expires_at IS NULL OR expires_at>now()) ORDER BY updated_at DESC',
    [keys],
  );
  return chooseWeeklyGap(
    owned,
    date,
    saved.map((s) => s.snapshot),
    topics.flatMap((t) => (Array.isArray(t.data?.data) ? t.data.data : [])),
  );
}
