import type { GarmentCategory, MuseGarment, MuseOutfit, MuseProduct, OutfitItem } from '../types/muse2.ts';
import type { TryonResult } from '../api/client.ts';

export const fitSlots = ['coat', 'top', 'bottom', 'shoes', 'bag'] as const;
export const fitLabels = {
  coat: '外套', top: '内搭', bottom: '下装', shoes: '鞋履', bag: '配饰',
} as const;
export type FitPiece = Pick<OutfitItem, 'slot' | 'refId' | 'name' | 'imageUrl' | 'source'>;
export interface FitLook extends Pick<MuseOutfit, 'id' | 'title'> {
  items: FitPiece[];
  photo?: { assetId: string; imageUrl?: string; singleSlot?: GarmentCategory };
}
export interface FitSelection {
  look: FitLook;
  scope: 'outfit' | 'single';
  slot: GarmentCategory;
}

export function closetPiece(g: MuseGarment): FitPiece {
  return { slot: g.category, refId: g.id, source: 'owned', name: g.name.replace(/^体验\s*·\s*/, ''), imageUrl: g.imageUrl };
}

export function productPiece(p: MuseProduct): FitPiece {
  return { slot: p.category ?? 'coat', refId: p.id, source: 'candidate_product', name: p.title, imageUrl: p.imageUrls[0] };
}

export function closetLook(id: string, title: string, slots: Partial<Record<GarmentCategory, string>>, closet: Map<string, MuseGarment>): FitLook {
  const items = fitSlots.flatMap(slot => {
    const g = closet.get(slots[slot] ?? '');
    return g && g.category === slot && g.lifecycleState !== 'archived' ? [closetPiece(g)] : [];
  });
  return { id, title, items };
}

export function lookKey(look: FitLook): string {
  return JSON.stringify(fitSlots.map(slot => look.items.find(item => item.slot === slot)?.refId ?? null));
}

// Use the immutable result snapshot, even if the user has subsequently edited today's draft.
export function resultLook(result: TryonResult, closet: Map<string, MuseGarment>): FitLook | null {
  const asset = result.result_asset;
  if (asset.kind !== 'tryon_result' || asset.status !== 'ready') return null;
  const singleSlot = result.mode === 'single' ? result.target_slot ?? undefined : undefined;
  if (result.mode === 'single' && !singleSlot) return null;
  const items = fitSlots.flatMap(slot => {
    const ref = result.slots[slot];
    if (!ref) return [];
    const g = closet.get(ref.ref_id);
    return [g ? closetPiece(g) : { slot, refId: ref.ref_id, name: fitLabels[slot],
      source: ref.source === 'product' ? 'candidate_product' as const : 'owned' as const }];
  });
  return {
    id: asset.id, title: singleSlot ? '照片试穿 · ' + fitLabels[singleSlot] : '照片试穿 · 整套',
    items, photo: { assetId: asset.id, imageUrl: asset.download_url, singleSlot },
  };
}

export function selectedPhoto({ look, scope, slot }: FitSelection) {
  const photo = look.photo;
  if (!photo) return;
  if (scope === 'single' ? photo.singleSlot === slot : !photo.singleSlot) return photo;
}

export function optionKey(look: FitLook) {
  return look.photo ? 'result:' + look.photo.assetId : lookKey(look);
}

// Resolve live wardrobe URLs first. A missing picture must never silently become another garment.
export function fittingLooks(sources: FitLook[], pieces: FitPiece[]): FitLook[] {
  const byId = new Map(pieces.map(p => [p.refId, p]));
  const seen = new Set<string>();
  const options: FitLook[] = [];
  for (const source of sources) {
    const items: FitPiece[] = [];
    for (const item of source.items) {
      if (!item.refId || !fitSlots.includes(item.slot) || items.some(p => p.slot === item.slot)) continue;
      const match = byId.get(item.refId);
      items.push({
        ...item,
        name: (match?.name || item.name || fitLabels[item.slot]).replace(/^体验\s*·\s*/, ''),
        imageUrl: match?.imageUrl || item.imageUrl,
      });
    }
    const look = { id: source.id, title: source.title, photo: source.photo, items };
    const key = optionKey(look);
    if (!items.length || seen.has(key)) continue;
    seen.add(key);
    options.push(look);
  }
  return options;
}

export function selectLook(look: FitLook, singleSlot = look.photo?.singleSlot): FitSelection {
  const selected = look.items.find(item => item.slot === singleSlot);
  return { look, slot: selected?.slot ?? look.items.find(p => p.slot === 'coat')?.slot ?? look.items[0]?.slot ?? 'top',
    scope: selected ? 'single' : 'outfit' };
}

export function replacePiece(previous: FitSelection, piece: FitPiece): FitSelection {
  const { look } = previous;
  const items = look.items.some(p => p.slot === piece.slot)
    ? look.items.map(p => p.slot === piece.slot ? piece : p)
    : [...look.items, piece];
  const changed = look.items.find(p => p.slot === piece.slot)?.refId !== piece.refId;
  return { ...previous, look: changed ? { ...look, items, photo: undefined } : look, slot: piece.slot };
}

export function wornPieces(selection: FitSelection) {
  const { look, scope, slot } = selection;
  return scope === 'outfit' ? look.items : look.items.filter(p => p.slot === slot);
}

export function describeMirror(selection: FitSelection, adjustment = '') {
  const pieces = wornPieces(selection);
  const one = pieces.length === 1;
  const layers = pieces.some(p => p.slot === 'coat') && pieces.some(p => p.slot === 'top');
  const names = pieces.map(p => fitLabels[p.slot] + '：' + p.name.slice(0, 22)).join('，');
  const photo = selectedPhoto(selection);
  if (photo) {
    const target = photo.singleSlot ? '只替换' + fitLabels[photo.singleSlot] + '，保留其余衣物' : '换上照片中人物穿的整套衣物，保留叠穿层次和配饰';
    return {
      slot: photo.singleSlot ?? 'full_outfit' as const,
      itemId: photo.assetId,
      prompt: '以参考图的服饰为准，' + target + '。保持摄像头中人物的脸、发型、体型、动作、光线和背景不变，不要复制参考图的人物。' + adjustment.trim().slice(0, 80),
    };
  }
  const focus = one
    ? '只替换参考图中的' + names + '，保持其他衣物不变。' + (pieces[0].slot === 'top' ? '若有外套，保留外套并露出内搭。' : '')
    : '穿上参考图中的整套搭配，' + names + '。' + (layers ? '外套敞开叠穿，露出里面的上衣。' : '');
  return {
    slot: one ? pieces[0].slot : 'full_outfit' as const,
    itemId: one ? pieces[0].refId : selection.look.id,
    prompt: focus + '保持人物、脸、体型、动作、光线和背景不变。' + adjustment.trim().slice(0, 80),
  };
}
