import { describe, it, expect, vi } from 'vitest';
import { makeDb } from '../db/db';
import { saveDrink } from '../db/repo';
import { ensureSeeds } from '../db/seeds';
import { SYNCED_TABLES, type PhotoMeta } from '../db/schema';
import { InvalidSnapshotError, NewerSchemaError, exportSnapshot } from './snapshot';
import { buildBackup, importBackup, type BlobConverters } from './backupFile';

let n = 0;
const freshDb = () => makeDb(`backup-test-${n++}-${Date.now()}`);
const sliders = { acidity: null, sweetness: null, body: null, bitterness: null };
const meta = (id: string, over: Partial<PhotoMeta> = {}): PhotoMeta => ({
  id, createdAt: 1, updatedAt: 1, deletedAt: null, driveFileId: null, width: 1, height: 1, bytes: 1, ...over,
});
// Fake-indexeddb + jsdom loses Blob content, so blob <-> data URL conversion is injected.
const conv = (): BlobConverters & { toDataUrl: ReturnType<typeof vi.fn>; fromDataUrl: ReturnType<typeof vi.fn> } => ({
  toDataUrl: vi.fn(async () => 'data:image/jpeg;base64,AAEC'),
  fromDataUrl: vi.fn((u: string) => new Blob([u], { type: 'image/jpeg' })),
});
const file = (o: unknown) => new Blob([typeof o === 'string' ? o : JSON.stringify(o)]);

async function seedA() {
  const a = freshDb();
  await ensureSeeds(a);
  await saveDrink(a, { at: 1, placeId: 'home', drinkType: 'Espresso', beanId: null, sliders, flavourTags: [], notes: '', rating: 4 });
  await a.photos.bulkPut([meta('p1'), meta('p2', { deletedAt: 5 }), meta('p3')]);
  await a.photoBlobs.bulkPut([{ id: 'p1', blob: new Blob(['1']) }, { id: 'p2', blob: new Blob(['2']) }]);
  return a;
}
const counts = async (db: ReturnType<typeof freshDb>) =>
  Promise.all([...SYNCED_TABLES.map((t) => db[t].count()), db.photoBlobs.count()]);

describe('backup file', () => {
  it('buildBackup includes data URLs only for non-deleted photos with a local blob', async () => {
    const a = await seedA();
    const c = conv();
    const b = await buildBackup(a, c);
    expect(b.kind).toBe('espresso-journal-backup');
    expect(Object.keys(b.photoData)).toEqual(['p1']);
    expect(b.photoData.p1).toMatch(/^data:/);
    expect(b.photos.map((p) => p.id).sort()).toEqual(['p1', 'p2', 'p3']);
  });

  it('importBackup merges records and photos', async () => {
    const a = await seedA();
    const backup = await buildBackup(a, conv());
    const b = freshDb();
    const c = conv();
    const r = await importBackup(b, file(backup), c);
    const sa = await exportSnapshot(a);
    const sb = await exportSnapshot(b);
    expect(sb.drinks).toEqual(sa.drinks);
    expect(sb.photos.length).toBe(3);
    expect(await b.photoBlobs.get('p1')).toBeTruthy();
    expect(await b.photoBlobs.get('p2')).toBeUndefined();
    expect(c.fromDataUrl).toHaveBeenCalledWith('data:image/jpeg;base64,AAEC');
    const total = SYNCED_TABLES.reduce((s, t) => s + sa[t].length, 0);
    expect(r).toEqual({ records: total, photos: 1 });
  });

  it('importBackup does not overwrite existing blobs and never replaces local data', async () => {
    const a = await seedA();
    const backup = await buildBackup(a, conv());
    const b = freshDb();
    const mine = new Blob(['mine']);
    await b.photoBlobs.put({ id: 'p1', blob: mine });
    const own = await saveDrink(b, { at: 9, placeId: 'home', drinkType: 'Latte', beanId: null, sliders, flavourTags: [], notes: '', rating: 2 });
    const r = await importBackup(b, file(backup), conv());
    expect(r.photos).toBe(0);
    expect(await b.drinks.get(own.id)).toBeTruthy();
    expect((await b.drinks.count())).toBe(2);
  });

  it('importBackup rejects malformed file and leaves db unchanged', async () => {
    const a = await seedA();
    const good = await buildBackup(a, conv());
    const b = freshDb();
    await ensureSeeds(b);
    const before = await counts(b);
    const { kind: _k, ...noKind } = good;
    void _k;
    await expect(importBackup(b, file('not json'), conv())).rejects.toBeInstanceOf(InvalidSnapshotError);
    await expect(importBackup(b, file(noKind), conv())).rejects.toBeInstanceOf(InvalidSnapshotError);
    await expect(importBackup(b, file({ ...good, kind: 'other' }), conv())).rejects.toBeInstanceOf(InvalidSnapshotError);
    await expect(importBackup(b, file({ ...good, drinks: [{ id: 1 }] }), conv())).rejects.toBeInstanceOf(InvalidSnapshotError);
    await expect(importBackup(b, file({ ...good, photoData: { p1: 'not-a-data-url' } }), conv())).rejects.toBeInstanceOf(InvalidSnapshotError);
    await expect(importBackup(b, file({ ...good, photoData: undefined }), conv())).rejects.toBeInstanceOf(InvalidSnapshotError);
    await expect(importBackup(b, file({ ...good, schemaVersion: 2 }), conv())).rejects.toBeInstanceOf(NewerSchemaError);
    expect(await counts(b)).toEqual(before);
  });
});
