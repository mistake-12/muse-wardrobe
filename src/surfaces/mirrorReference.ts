import type { GarmentCategory, IkawnMirrorSetPayload } from '../types/muse2.ts';
import { describeMirror, fitLabels, selectedPhoto, wornPieces, type FitPiece, type FitSelection } from './fittingLook.ts';
import { fetchGarmentImage } from './ikawnAdapter.ts';

export class GarmentImageError extends Error {
  constructor(piece: FitPiece) {
    super('无法读取' + fitLabels[piece.slot] + '「' + piece.name.slice(0, 18) + '」的图片。请换一件或刷新后再试。');
  }
}

// The SDK accepts one reference. Group separate upper layers and put the
// lower half, shoes and accessories below, without overlapping or cropping.
type Box = [number, number, number, number];
function layout(pieces: FitPiece[]) {
  const boxes = new Map<GarmentCategory, Box>();
  const rows = [pieces.filter(p => p.slot === 'coat' || p.slot === 'top'),
    pieces.filter(p => p.slot !== 'coat' && p.slot !== 'top')].filter(row => row.length);
  const height = 1024 / rows.length;
  rows.forEach((row, i) => {
    const y = i * height;
    if (row.length === 3) {
      boxes.set('bottom', [0, y, 550, height]);
      boxes.set('bag', [550, y, 474, height / 2]);
      boxes.set('shoes', [550, y + height / 2, 474, height / 2]);
    } else {
      const width = 1024 / row.length;
      row.forEach((piece, j) => boxes.set(piece.slot, [j * width, y, width, height]));
    }
  });
  return boxes;
}

export async function mirrorPayload(
  selection: FitSelection, adjustment: string, signal: AbortSignal,
  photoUrl?: (assetId: string) => Promise<string>,
): Promise<IkawnMirrorSetPayload> {
  const pieces = wornPieces(selection);
  const meta = describeMirror(selection, adjustment);
  const photo = selectedPhoto(selection);
  if (photo) {
    try {
      // Refresh signed download links. Never substitute the person's input or a display placeholder.
      const url = photoUrl ? await photoUrl(photo.assetId) : photo.imageUrl;
      if (!url) throw new Error();
      const referenceImage = await fetchGarmentImage(url, signal);
      signal.throwIfAborted();
      if (referenceImage.size <= 10 * 1024 * 1024) return { ...meta, referenceImage };
      const bitmap = await createImageBitmap(referenceImage, { resizeWidth: 1024 });
      try {
        const image = document.createElement('canvas');
        image.width = bitmap.width;
        image.height = bitmap.height;
        image.getContext('2d')!.drawImage(bitmap, 0, 0);
        const reduced = await new Promise<Blob | null>(resolve => image.toBlob(resolve, 'image/jpeg', 0.93));
        if (!reduced || reduced.size > 10 * 1024 * 1024) throw new Error();
        return { ...meta, referenceImage: reduced };
      } finally { bitmap.close(); }
    } catch {
      signal.throwIfAborted();
      throw new Error('IKAWN_PHOTO_UNAVAILABLE');
    }
  }
  if (!pieces.length) throw new Error('IKAWN_NO_GARMENT');
  const boxes = layout(pieces);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('IKAWN_GARMENT_UNAVAILABLE');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  // Finish preparing every image before starting the camera or allocating a session.
  await Promise.all(pieces.map(async piece => {
    try {
      if (!piece.imageUrl) throw new GarmentImageError(piece);
      const data = await fetchGarmentImage(piece.imageUrl, signal);
      signal.throwIfAborted();
      const bitmap = await createImageBitmap(data);
      try {
        signal.throwIfAborted();
        const [x, y, w, h] = boxes.get(piece.slot)!;
        const scale = Math.min((w - 24) / bitmap.width, (h - 24) / bitmap.height);
        const width = bitmap.width * scale, height = bitmap.height * scale;
        ctx.drawImage(bitmap, x + (w - width) / 2, y + (h - height) / 2, width, height);
      } finally { bitmap.close(); }
    } catch {
      signal.throwIfAborted();
      throw new GarmentImageError(piece);
    }
  }));
  const referenceImage = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.94));
  signal.throwIfAborted();
  if (!referenceImage) throw new Error('IKAWN_GARMENT_UNAVAILABLE');
  return { ...meta, referenceImage };
}
