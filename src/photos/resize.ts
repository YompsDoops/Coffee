import type { JournalDB } from '../db/db';
import type { PhotoMeta } from '../db/schema';
import { newId } from '../db/repo';

export class PhotoError extends Error {}

export interface Decoder {
  decode(file: Blob): Promise<{
    width: number;
    height: number;
    draw(w: number, h: number, quality: number): Promise<Blob>;
    close?(): void;
  }>;
}

export const browserDecoder: Decoder = {
  async decode(file) {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    return {
      width: bmp.width,
      height: bmp.height,
      close: () => bmp.close(),
      async draw(w, h, quality) {
        if (typeof OffscreenCanvas !== 'undefined') {
          const canvas = new OffscreenCanvas(w, h);
          canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
          return canvas.convertToBlob({ type: 'image/jpeg', quality });
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
        return new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob returned null'))), 'image/jpeg', quality),
        );
      },
    };
  },
};

export function targetSize(w: number, h: number, maxEdge = 1200): { width: number; height: number } {
  const longest = Math.max(w, h);
  if (longest <= maxEdge) return { width: w, height: h };
  const s = maxEdge / longest;
  return { width: Math.round(w * s), height: Math.round(h * s) };
}

export async function resizeImage(
  file: Blob,
  decoder: Decoder = browserDecoder,
): Promise<{ blob: Blob; width: number; height: number }> {
  let img: Awaited<ReturnType<Decoder['decode']>> | undefined;
  try {
    img = await decoder.decode(file);
    const { width, height } = targetSize(img.width, img.height);
    let blob = await img.draw(width, height, 0.8);
    if (blob.size > 200_000) blob = await img.draw(width, height, 0.6);
    return { blob, width, height };
  } catch (e) {
    if (e instanceof PhotoError) throw e;
    throw new PhotoError(e instanceof Error ? e.message : String(e));
  } finally {
    img?.close?.();
  }
}

export async function savePhotoFromFile(db: JournalDB, file: Blob, decoder?: Decoder): Promise<PhotoMeta> {
  const { blob, width, height } = await resizeImage(file, decoder);
  const now = Date.now();
  const meta: PhotoMeta = {
    id: newId(), createdAt: now, updatedAt: now, deletedAt: null,
    driveFileId: null, width, height, bytes: blob.size,
  };
  await db.transaction('rw', db.photos, db.photoBlobs, async () => {
    await db.photos.add(meta);
    await db.photoBlobs.add({ id: meta.id, blob });
  });
  return meta;
}
