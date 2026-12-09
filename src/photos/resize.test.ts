import { describe, it, expect, vi } from 'vitest';
import { makeDb } from '../db/db';
import { PhotoError, resizeImage, savePhotoFromFile, targetSize, type Decoder } from './resize';

const blobOf = (n: number) => new Blob([new Uint8Array(n)], { type: 'image/jpeg' });
const fakeDecoder = (w: number, h: number, sizes: Record<number, number> = {}): Decoder & { draw: ReturnType<typeof vi.fn> } => {
  const draw = vi.fn(async (_w: number, _h: number, q: number) => blobOf(sizes[q] ?? 1000));
  return { draw, decode: async () => ({ width: w, height: h, draw }) } as never;
};
let n = 0;
const freshDb = () => makeDb(`photo-test-${n++}-${Date.now()}`);

describe('targetSize', () => {
  it('keeps aspect ratio', () => {
    expect(targetSize(4000, 3000)).toEqual({ width: 1200, height: 900 });
    expect(targetSize(3000, 4000)).toEqual({ width: 900, height: 1200 });
    expect(targetSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe('resizeImage', () => {
  it('retries at lower quality when over 200KB', async () => {
    const d = fakeDecoder(4000, 3000, { 0.8: 300_000, 0.6: 150_000 });
    const r = await resizeImage(blobOf(10), d);
    expect(r.blob.size).toBe(150_000);
    expect(d.draw.mock.calls.map((c) => c[2])).toEqual([0.8, 0.6]);
  });
  it('closes the decoded image', async () => {
    const close = vi.fn();
    const d: Decoder = { decode: async () => ({ width: 10, height: 10, draw: async () => blobOf(5), close }) };
    await resizeImage(blobOf(1), d);
    expect(close).toHaveBeenCalledTimes(1);
  });
  it('rejects undecodable file with PhotoError', async () => {
    const d: Decoder = { decode: async () => { throw new Error('bad'); } };
    await expect(resizeImage(blobOf(10), d)).rejects.toBeInstanceOf(PhotoError);
  });
});

describe('savePhotoFromFile', () => {
  it('resizes large image under 1200px', async () => {
    const db = freshDb();
    const d = fakeDecoder(4032, 3024);
    const add = vi.spyOn(db.photoBlobs, 'add');
    const meta = await savePhotoFromFile(db, blobOf(10), d);
    const drawn = await d.draw.mock.results[0].value;
    expect(add).toHaveBeenCalledTimes(1);
    expect(add.mock.calls[0][0]).toEqual({ id: meta.id, blob: drawn });
    expect(add.mock.calls[0][0].blob).toBe(drawn);
    expect(meta).toMatchObject({ width: 1200, height: 900, driveFileId: null, bytes: 1000, deletedAt: null });
    expect(await db.photos.get(meta.id)).toEqual(meta);
    expect((await db.photoBlobs.get(meta.id))?.id).toBe(meta.id);
  });
  it('writes nothing when decoding fails', async () => {
    const db = freshDb();
    const d: Decoder = { decode: async () => { throw new Error('bad'); } };
    await expect(savePhotoFromFile(db, blobOf(10), d)).rejects.toBeInstanceOf(PhotoError);
    expect(await db.photos.count()).toBe(0);
    expect(await db.photoBlobs.count()).toBe(0);
  });
});
