import { stylingRules } from '../packages/domain/personal-style.mjs';
import type { MuseGarment, MuseOutfit, StylingPreferences } from './types/muse2.ts';
import type { Outfit, Slot } from './data.ts';
import { emptyOutfit, slots } from './api/viewModels.ts';

export function stylingWire(p: StylingPreferences) {
  return {
    default_scene: p.defaultScene,
    body_focus: p.bodyFocus?.length ? p.bodyFocus : undefined,
    city: p.city?.trim() || undefined,
    climate: p.climate,
    usual_temp_c: p.usualTempC,
    thermal_preference: p.thermalPreference,
    budget_max_fen: p.budgetMaxFen,
  };
}

export const hasStyling = (p: StylingPreferences) =>
  Object.values(stylingWire(p)).some((value) => value != null);

export function parseStylingNumbers(temp: string, yuan: string) {
  const usualTempC = temp.trim() === '' ? undefined : Number(temp);
  if (usualTempC != null && (!Number.isInteger(usualTempC) || Math.abs(usualTempC) > 60))
    throw new Error('请填写 −60 至 60 之间的整数气温。');
  const amount = yuan.trim();
  if (amount && (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) > 1000000))
    throw new Error('请填写 0 至 100 万元的预算，最多保留两位小数。');
  const budgetMaxFen = amount ? Math.round(Number(amount) * 100) : undefined;
  return { usualTempC, budgetMaxFen };
}

export function demoStyling(p: StylingPreferences, wardrobe: MuseGarment[]) {
  const rules = stylingRules(stylingWire(p));
  const ranked = wardrobe
    .filter((g) => ['active', 'idle'].includes(g.lifecycleState))
    .filter((g) => g.category !== 'coat' || !rules.cool || rules.warm)
    .map((g) => ({
      g,
      score: rules.score({ ...g, garment_kind: g.garmentKind, fit_notes: g.fitNotes }),
    }))
    .sort((a, b) => b.score - a.score);
  return slots.flatMap((slot) => ranked.find(({ g }) => g.category === slot)?.g ?? []);
}

// Never silently turn an unavailable, demo or product item into a draft slot.
export function ownedPieces(look: MuseOutfit | undefined, wardrobe: MuseGarment[]) {
  const selected: MuseGarment[] = [];
  for (const item of look?.items ?? []) {
    const garment = wardrobe.find(
      (g) =>
        item.source === 'owned' &&
        item.refId === g.id &&
        g.category === item.slot &&
        !g.outsideFitRange &&
        ['active', 'idle'].includes(g.lifecycleState),
    );
    if (!garment || selected.some((g) => g.category === item.slot)) return [];
    selected.push(garment);
  }
  return selected;
}

export function stylingOutfit(selected: MuseGarment[], current: Outfit, locks: Slot[]) {
  const next = emptyOutfit();
  for (const g of selected) next[g.category] = g.id;
  for (const slot of locks) next[slot] = current[slot];
  return next;
}
