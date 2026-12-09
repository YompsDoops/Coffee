import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeDb, type JournalDB } from '../db/db';
import { newId, pendingChangeCount, saveDrink } from '../db/repo';
import type { PhotoMeta } from '../db/schema';
import { FakeDrive, fakeAuth } from '../test/fakes';
import { AuthExpiredError, DriveError } from './drive';
import { META_KEYS, forgetDriveLocation, getLastSyncAt, runSync } from './syncEngine';
import { exportSnapshot } from './snapshot';

let n = 0;
const freshDb = () => makeDb(`sync-test-${n++}-${Date.now()}`);
const sliders = { acidity: 3, sweetness: null, body: 5, bitterness: null };
const drinkInput = (notes = 'n') => ({
  at: 1, placeId: 'home', drinkType: 'espresso', beanId: null, sliders, flavourTags: ['berry'], notes, rating: 4,
});

let clock = 1_700_000_000_000;
/** Moves the (Date-only) fake clock forward so updatedAt comparisons are deterministic. */
const tick = (ms = 1000): void => {
  vi.setSystemTime((clock += ms));
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(clock);
});
afterEach(() => {
  vi.useRealTimers();
});

async function addPhoto(db: JournalDB, withBlob = true, extra: Partial<PhotoMeta> = {}): Promise<PhotoMeta> {
  const now = Date.now();
  const meta: PhotoMeta = {
    id: newId(), createdAt: now, updatedAt: now, deletedAt: null, driveFileId: null, width: 10, height: 10, bytes: 1, ...extra,
  };
  await db.photos.add(meta);
  if (withBlob) await db.photoBlobs.add({ id: meta.id, blob: new Blob(['jpeg-bytes'], { type: 'image/jpeg' }) });
  return meta;
}

const sync = (db: JournalDB, drive: FakeDrive, auth = fakeAuth(), extra: { online?: () => boolean } = {}) =>
  runSync({ db, drive, auth, online: () => true, ...extra });

describe('runSync', () => {
  it('first sync uploads local data and photos', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const photo = await addPhoto(db);
    const noBlob = await addPhoto(db, false); // never had the blob on this device: skipped
    const deleted = await addPhoto(db, true, { deletedAt: Date.now() }); // deleted: skipped
    const drink = await saveDrink(db, { ...drinkInput(), photoId: photo.id });
    tick();
    drive.hooks.uploadPhoto = () => tick(); // time passes during the upload (R5: start is taken after it)
    drive.hooks.readJournal = () => tick();

    const res = await sync(db, drive);

    expect(res).toEqual({ status: 'ok', at: clock });
    expect(drive.calls.uploadPhoto).toBe(1);
    const local = await db.photos.get(photo.id);
    expect(local?.driveFileId).toMatch(/^photo-/);
    expect(drive.files.has(local!.driveFileId!)).toBe(true);
    expect((await db.photos.get(noBlob.id))?.driveFileId).toBeNull();
    expect((await db.photos.get(deleted.id))?.driveFileId).toBeNull();

    const remote = drive.journalSnapshot();
    expect(remote.drinks.map((d) => d.id)).toEqual([drink.id]);
    expect(remote.photos.find((p) => p.id === photo.id)?.driveFileId).toBe(local!.driveFileId);

    const lastSyncAt = await getLastSyncAt(db);
    expect(lastSyncAt).toBe(clock - 1); // R7
    expect((await db.meta.get(META_KEYS.folderId))?.value).toBe('folder-1');
    expect((await db.meta.get(META_KEYS.photosFolderId))?.value).toBe('photos-1');
    expect((await db.meta.get(META_KEYS.journalFileId))?.value).toBe(drive.journal!.fileId);

    // With the frozen clock the photo's driveFileId bump shares start's millisecond, so R7 keeps it
    // pending; it is already in the journal, so the follow-up sync writes nothing and clears it.
    tick();
    const writes = drive.calls.writeJournal;
    expect((await sync(db, drive)).status).toBe('ok');
    expect(drive.calls.writeJournal).toBe(writes);
    expect(await pendingChangeCount(db, (await getLastSyncAt(db))!)).toBe(0);
  });

  it('sync pulls remote edits from another device', async () => {
    const a = freshDb();
    const b = freshDb();
    const drive = new FakeDrive();
    const d = await saveDrink(a, drinkInput('from A'));
    tick();
    expect((await sync(a, drive)).status).toBe('ok');
    tick();
    expect((await sync(b, drive)).status).toBe('ok');
    expect((await b.drinks.get(d.id))?.notes).toBe('from A');

    tick();
    await saveDrink(b, { ...drinkInput('edited on B'), id: d.id });
    tick();
    expect((await sync(b, drive)).status).toBe('ok');
    tick();
    expect((await sync(a, drive)).status).toBe('ok');
    expect((await a.drinks.get(d.id))?.notes).toBe('edited on B');
    expect(await pendingChangeCount(a, (await getLastSyncAt(a))!)).toBe(0);
  });

  it('interrupted sync keeps pending changes and recovers', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const d = await saveDrink(db, drinkInput());
    tick();
    drive.fail('writeJournal', new Error('network down'));

    const res = await sync(db, drive);
    expect(res.status).toBe('error');
    expect(await getLastSyncAt(db)).toBeNull();
    expect(await db.drinks.get(d.id)).toBeTruthy();
    expect(await pendingChangeCount(db, 0)).toBe(1);
    expect(drive.journal).toBeNull();

    tick();
    expect((await sync(db, drive)).status).toBe('ok');
    expect(drive.journalSnapshot().drinks.map((x) => x.id)).toEqual([d.id]);
  });

  it('expired token mid-sync returns needs-auth without advancing lastSyncAt', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    await saveDrink(db, drinkInput());
    tick();
    expect((await sync(db, drive)).status).toBe('ok');
    const before = await getLastSyncAt(db);
    tick();
    await saveDrink(db, drinkInput('second'));
    tick();
    drive.fail('readJournal', new AuthExpiredError());

    expect(await sync(db, drive)).toEqual({ status: 'needs-auth' });
    expect(await getLastSyncAt(db)).toBe(before);
    expect(await pendingChangeCount(db, before!)).toBe(1);
    expect(drive.calls.writeJournal).toBe(1);
  });

  it('newer remote schema aborts without writing', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    drive.journal = { fileId: 'j1', content: { schemaVersion: 2, whatever: true } };
    await saveDrink(db, drinkInput());
    tick();

    expect(await sync(db, drive)).toEqual({ status: 'newer-schema' });
    expect(drive.calls.writeJournal).toBe(0);
    expect(await getLastSyncAt(db)).toBeNull();
    expect(await db.drinks.count()).toBe(1);
  });

  it('unreadable remote journal is never overwritten', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    drive.journal = { fileId: 'j1', content: { schemaVersion: 1, drinks: 'garbage' } };
    await saveDrink(db, drinkInput());
    tick();

    const res = await sync(db, drive);
    expect(res.status).toBe('error');
    expect(res.status === 'error' && res.message).toBeTruthy();
    expect(drive.calls.writeJournal).toBe(0);
    expect(drive.journal.content).toEqual({ schemaVersion: 1, drinks: 'garbage' });
    expect(await getLastSyncAt(db)).toBeNull();
  });

  it('edits made during sync stay pending', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const d = await saveDrink(db, drinkInput('original'));
    tick();
    drive.hooks.writeJournal = async () => {
      drive.hooks.writeJournal = undefined;
      const cur = (await db.drinks.get(d.id))!;
      await db.drinks.put({ ...cur, notes: 'edited mid-sync', updatedAt: Date.now() + 1 });
    };

    const res = await sync(db, drive);
    expect(res.status).toBe('ok');
    const lastSyncAt = (await getLastSyncAt(db))!;
    expect(await pendingChangeCount(db, lastSyncAt)).toBe(1);
    expect((await db.drinks.get(d.id))?.notes).toBe('edited mid-sync');
    expect(drive.journalSnapshot().drinks[0].notes).toBe('original');

    tick();
    expect((await sync(db, drive)).status).toBe('ok');
    expect(drive.journalSnapshot().drinks[0].notes).toBe('edited mid-sync');
  });

  it('concurrent calls share one run', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    await saveDrink(db, drinkInput());
    tick();
    const auth = fakeAuth();
    const [r1, r2] = await Promise.all([sync(db, drive, auth), sync(db, drive, auth)]);
    expect(r1).toEqual(r2);
    expect(r1.status).toBe('ok');
    expect(drive.calls.readJournal).toBe(1);
    expect(drive.calls.writeJournal).toBe(1);

    // a later call starts a fresh run
    tick();
    await sync(db, drive, auth);
    expect(drive.calls.readJournal).toBe(2);
  });

  it('skips writing when remote already matches', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    await saveDrink(db, drinkInput());
    tick();
    await sync(db, drive);
    tick();
    const res = await sync(db, drive);
    expect(res).toEqual({ status: 'ok', at: clock });
    expect(drive.calls.writeJournal).toBe(1);
    expect(await getLastSyncAt(db)).toBe(clock - 1);
  });

  it('a 404 clears cached drive ids so the next sync re-discovers them', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    await saveDrink(db, drinkInput());
    tick();
    expect((await sync(db, drive)).status).toBe('ok');
    expect(drive.ensureFoldersArgs[0]).toEqual({});

    tick();
    await sync(db, drive);
    expect(drive.ensureFoldersArgs[1]).toEqual({ folderId: 'folder-1', photosFolderId: 'photos-1' });

    // folder was deleted on Drive; ensureFolders returns the stale cached ids
    tick();
    const before = await getLastSyncAt(db);
    drive.fail('readJournal', new DriveError(404));
    expect((await sync(db, drive)).status).toBe('error');
    expect(await getLastSyncAt(db)).toBe(before);
    expect(await db.meta.get(META_KEYS.folderId)).toBeUndefined();
    expect(await db.meta.get(META_KEYS.photosFolderId)).toBeUndefined();
    expect(await db.meta.get(META_KEYS.journalFileId)).toBeUndefined();

    tick();
    expect((await sync(db, drive)).status).toBe('ok');
    expect(drive.ensureFoldersArgs[3]).toEqual({});
  });

  it('returns not-configured, offline and needs-auth before touching drive', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    expect(await sync(db, drive, fakeAuth({ configured: false }))).toEqual({ status: 'not-configured' });
    expect(await sync(db, drive, fakeAuth(), { online: () => false })).toEqual({ status: 'offline' });
    expect(await sync(db, drive, fakeAuth({ valid: false }))).toEqual({ status: 'needs-auth' });
    expect(drive.calls.ensureFolders).toBe(0);
  });

  it('a failed photo upload aborts the sync without writing the journal', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const photo = await addPhoto(db);
    tick();
    drive.fail('uploadPhoto', new DriveError(500));
    expect((await sync(db, drive)).status).toBe('error');
    expect(drive.calls.writeJournal).toBe(0);
    expect((await db.photos.get(photo.id))?.driveFileId).toBeNull();
    tick();
    expect((await sync(db, drive)).status).toBe('ok');
    expect((await db.photos.get(photo.id))?.driveFileId).toBeTruthy();
  });

  it('R7: an edit stamped in the same millisecond as start stays pending', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const d = await saveDrink(db, drinkInput('original'));
    tick();
    drive.hooks.writeJournal = async () => {
      drive.hooks.writeJournal = undefined;
      await saveDrink(db, { ...drinkInput('same ms'), id: d.id }); // Date is frozen: updatedAt === start
    };
    expect((await sync(db, drive)).status).toBe('ok');
    expect(await pendingChangeCount(db, (await getLastSyncAt(db))!)).toBe(1);
  });

  it('a journal that vanished while ids are cached (folder trashed) is an error, never a fresh write', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    await saveDrink(db, drinkInput());
    tick();
    expect((await sync(db, drive)).status).toBe('ok');
    const before = await getLastSyncAt(db);
    const writes = drive.calls.writeJournal;

    // Folder trashed: cached folder id still "works" but the journal is no longer found.
    const trashed = drive.journal;
    drive.journal = null;
    tick();
    await saveDrink(db, drinkInput('later'));
    tick();
    const res = await sync(db, drive);
    expect(res.status).toBe('error');
    expect(drive.calls.writeJournal).toBe(writes);
    expect(drive.journal).toBeNull();
    expect(await getLastSyncAt(db)).toBe(before);
    expect(await db.meta.get(META_KEYS.folderId)).toBeUndefined();
    expect(await db.meta.get(META_KEYS.photosFolderId)).toBeUndefined();
    expect(await db.meta.get(META_KEYS.journalFileId)).toBeUndefined();

    // Next sync re-discovers folders from scratch and succeeds.
    drive.folderId = 'folder-2';
    tick();
    expect((await sync(db, drive)).status).toBe('ok');
    expect(drive.ensureFoldersArgs.at(-1)).toEqual({});
    expect(drive.journalSnapshot().drinks).toHaveLength(2);
    expect(trashed).not.toBeNull();
  });

  it('a vanished journal is detected before any photo is uploaded into the (trashed) folder', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    await saveDrink(db, drinkInput());
    tick();
    expect((await sync(db, drive)).status).toBe('ok');
    drive.journal = null; // folder trashed
    tick();
    const photo = await addPhoto(db);
    tick();
    expect((await sync(db, drive)).status).toBe('error');
    expect(drive.calls.uploadPhoto).toBe(0);
    expect((await db.photos.get(photo.id))?.driveFileId).toBeNull();
  });

  it('passes the cached journal id to readJournal', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    await saveDrink(db, drinkInput());
    tick();
    await sync(db, drive);
    tick();
    await sync(db, drive);
    expect(drive.readJournalArgs[0].cachedFileId).toBeUndefined();
    expect(drive.readJournalArgs[1]).toEqual({ folderId: 'folder-1', cachedFileId: drive.journal!.fileId });
  });

  it('two journal.json files are merged and the result is written to the oldest', async () => {
    const a = freshDb();
    const b = freshDb();
    const drive = new FakeDrive();
    const da = await saveDrink(a, drinkInput('from A'));
    const db2 = await saveDrink(b, drinkInput('from B'));
    tick();
    drive.journal = { fileId: 'j-old', content: await exportSnapshot(a) };
    drive.duplicates = [{ fileId: 'j-new', content: await exportSnapshot(b) }];

    const c = freshDb();
    expect((await sync(c, drive)).status).toBe('ok');
    expect((await c.drinks.get(da.id))?.notes).toBe('from A');
    expect((await c.drinks.get(db2.id))?.notes).toBe('from B');
    expect(drive.journal!.fileId).toBe('j-old');
    expect(drive.journalSnapshot().drinks.map((d) => d.id).sort()).toEqual([da.id, db2.id].sort());
    expect((await c.meta.get(META_KEYS.journalFileId))?.value).toBe('j-old');
    // The duplicate is left alone on Drive (never deleted).
    expect(drive.duplicates).toHaveLength(1);

    // Once the oldest holds everything, nothing more is written.
    tick();
    const writes = drive.calls.writeJournal;
    expect((await sync(c, drive)).status).toBe('ok');
    expect(drive.calls.writeJournal).toBe(writes);
  });

  it('forgetDriveLocation clears every cached drive.* key but keeps photo driveFileIds', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const photo = await addPhoto(db);
    tick();
    expect((await sync(db, drive)).status).toBe('ok');
    await db.meta.put({ key: 'drive.somethingElse', value: 'x' });
    await forgetDriveLocation(db);
    const keys = (await db.meta.toArray()).map((m) => m.key);
    expect(keys.filter((k) => k.startsWith('drive.'))).toEqual([]);
    expect(keys).toContain(META_KEYS.lastSyncAt);
    expect((await db.photos.get(photo.id))?.driveFileId).toMatch(/^photo-/);
  });

  it('a network TypeError mid-sync is offline, not error', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    await saveDrink(db, drinkInput());
    tick();
    drive.fail('readJournal', new TypeError('Failed to fetch'));
    expect(await sync(db, drive)).toEqual({ status: 'offline' });
    expect(await getLastSyncAt(db)).toBeNull();
    drive.fail('readJournal', new TypeError('x is not a function'));
    expect((await sync(db, drive)).status).toBe('error'); // genuine bugs still surface
  });
});
