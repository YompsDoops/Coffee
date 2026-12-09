import type { JournalDB } from '../db/db';
import type { Snapshot } from '../db/schema';
import type { Auth } from './auth';
import { AuthExpiredError, DriveError, type DriveApi } from './drive';
import { mergeSnapshots, sameContent } from './merge';
import { InvalidSnapshotError, NewerSchemaError, applySnapshot, exportSnapshot, migrateSnapshot } from './snapshot';

export type SyncResult =
  | { status: 'ok'; at: number }
  | { status: 'needs-auth' }
  | { status: 'offline' }
  | { status: 'newer-schema' }
  | { status: 'error'; message: string }
  | { status: 'not-configured' };

export interface SyncDeps {
  db: JournalDB;
  drive: DriveApi;
  auth: Auth;
  now?: () => number;
  online?: () => boolean;
}

export const META_KEYS = {
  lastSyncAt: 'lastSyncAt',
  folderId: 'drive.folderId',
  photosFolderId: 'drive.photosFolderId',
  journalFileId: 'drive.journalFileId',
} as const;

const DRIVE_ID_KEYS = [META_KEYS.folderId, META_KEYS.photosFolderId, META_KEYS.journalFileId];

async function getMetaString(db: JournalDB, key: string): Promise<string | undefined> {
  const v = (await db.meta.get(key))?.value;
  return typeof v === 'string' && v ? v : undefined;
}

export async function getLastSyncAt(db: JournalDB): Promise<number | null> {
  const v = (await db.meta.get(META_KEYS.lastSyncAt))?.value;
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

const inFlight = new WeakMap<JournalDB, Promise<SyncResult>>();

/** Single-flight per db: concurrent calls for the same db share one run. */
export function runSync(deps: SyncDeps): Promise<SyncResult> {
  const running = inFlight.get(deps.db);
  if (running) return running;
  const run = doSync(deps).finally(() => {
    if (inFlight.get(deps.db) === run) inFlight.delete(deps.db);
  });
  inFlight.set(deps.db, run);
  return run;
}

async function doSync({
  db, drive, auth, now = Date.now, online = () => navigator.onLine,
}: SyncDeps): Promise<SyncResult> {
  if (!auth.configured) return { status: 'not-configured' };
  if (!online()) return { status: 'offline' };
  if (!auth.hasValidToken()) return { status: 'needs-auth' };

  try {
    // Folders (ids cached in meta).
    const cached = {
      folderId: await getMetaString(db, META_KEYS.folderId),
      photosFolderId: await getMetaString(db, META_KEYS.photosFolderId),
    };
    const { folderId, photosFolderId } = await drive.ensureFolders(cached);
    if (folderId !== cached.folderId || photosFolderId !== cached.photosFolderId) {
      await db.meta.bulkPut([
        { key: META_KEYS.folderId, value: folderId },
        { key: META_KEYS.photosFolderId, value: photosFolderId },
      ]);
    }

    // Remote journal(s). Anything we cannot read is never overwritten. This runs before the photo
    // upload so nothing is uploaded into a folder whose journal has vanished (trashed).
    const knownJournalId = await getMetaString(db, META_KEYS.journalFileId);
    const files = await drive.readJournal(folderId, knownJournalId);
    if (files.length === 0 && knownJournalId) {
      // We synced a journal here before and it is gone: most likely the folder was trashed (a cached
      // folder id stays valid in Trash). Never start a fresh journal there; re-discover next time.
      await clearDriveIds(db);
      return { status: 'error', message: 'The journal on Google Drive was moved or deleted; its folder will be looked up again on the next sync.' };
    }
    // More than one journal.json (two devices created one during search lag): merge them all (LWW is
    // commutative) and write the result to the oldest, which every device picks. Duplicates are left
    // on Drive untouched.
    const remotes = files.map((f) => migrateSnapshot(f.content));
    const remote: Snapshot | null = remotes.length
      ? remotes.slice(1).reduce((acc, s) => mergeSnapshots(acc, s), remotes[0])
      : null;

    await uploadPendingPhotos(db, drive, photosFolderId, now);

    // R5: start is taken right before the export, so photo-upload bumps above are included and
    // anything edited after the export stays pending.
    const start = now();
    const merged = mergeSnapshots(await exportSnapshot(db, start), remote);
    await applySnapshot(db, merged);

    let journalFileId = files[0]?.fileId ?? null;
    if (!remote || !sameContent(merged, remotes[0])) {
      journalFileId = await drive.writeJournal(folderId, merged, journalFileId);
    }
    // R7: start - 1 so an edit stamped in the same millisecond as start (after the export) stays pending.
    await db.meta.bulkPut([
      { key: META_KEYS.journalFileId, value: journalFileId },
      { key: META_KEYS.lastSyncAt, value: start - 1 },
    ]);
    return { status: 'ok', at: start };
  } catch (e) {
    if (e instanceof AuthExpiredError) return { status: 'needs-auth' };
    if (e instanceof NewerSchemaError) return { status: 'newer-schema' };
    if (isNetworkError(e, online)) return { status: 'offline' };
    if (e instanceof DriveError && e.status === 404) await clearDriveIds(db);
    const message =
      e instanceof InvalidSnapshotError
        ? `The journal on Google Drive could not be read (${e.message}). It was left untouched.`
        : e instanceof Error ? e.message : String(e);
    return { status: 'error', message };
  }
}

async function clearDriveIds(db: JournalDB): Promise<void> {
  await db.meta.bulkDelete(DRIVE_ID_KEYS).catch(() => undefined);
}

/**
 * Forgets every cached Drive location (`drive.*` meta keys), e.g. on Disconnect, so connecting a
 * different Google account starts clean. Photos keep their driveFileId.
 */
export async function forgetDriveLocation(db: JournalDB): Promise<void> {
  const keys = (await db.meta.toArray()).map((m) => m.key).filter((k) => k.startsWith('drive.'));
  await db.meta.bulkDelete([...new Set([...DRIVE_ID_KEYS, ...keys])]);
}

/** fetch rejects with a TypeError when the network fails ("Failed to fetch", "Load failed", ...). */
function isNetworkError(e: unknown, online: () => boolean): boolean {
  if (!(e instanceof TypeError)) return false;
  return !online() || /fetch|network|load failed/i.test(e.message);
}

/** Uploads blobs of live photos that have no Drive file yet; skips metas without a local blob. */
async function uploadPendingPhotos(db: JournalDB, drive: DriveApi, photosFolderId: string, now: () => number) {
  const todo = await db.photos.filter((p) => p.deletedAt === null && p.driveFileId === null).toArray();
  for (const meta of todo) {
    const row = await db.photoBlobs.get(meta.id);
    if (!row) continue;
    const driveFileId = await drive.uploadPhoto(photosFolderId, meta.id, row.blob);
    await db.transaction('rw', db.photos, async () => {
      const cur = await db.photos.get(meta.id);
      if (!cur || cur.driveFileId !== null) return;
      await db.photos.put({ ...cur, driveFileId, updatedAt: Math.max(now(), cur.updatedAt + 1) });
    });
  }
}
