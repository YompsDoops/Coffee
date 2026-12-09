import { useEffect, useRef, useState } from 'react';
import { db as defaultDb, type JournalDB } from '../db/db';
import type { ID } from '../db/schema';
import type { DriveApi } from '../sync/drive';
import { useOptionalSync } from '../sync/SyncProvider';

/** In-flight Drive downloads by photo id, so concurrent hooks share one request. */
const downloads = new Map<ID, Promise<Blob | null>>();

function downloadToLocal(db: JournalDB, drive: DriveApi, photoId: ID): Promise<Blob | null> {
  const running = downloads.get(photoId);
  if (running) return running;
  const p = (async () => {
    const meta = await db.photos.get(photoId);
    if (!meta?.driveFileId || meta.deletedAt !== null) return null;
    const blob = await drive.downloadPhoto(meta.driveFileId);
    await db.photoBlobs.put({ id: photoId, blob });
    return blob;
  })().finally(() => downloads.delete(photoId));
  downloads.set(photoId, p);
  return p;
}

/**
 * Object URL for a photo. Uses the local blob; when it is missing and the photo is on Drive,
 * downloads it (at most once per photo per mount, while a Google token is valid) and keeps it locally.
 * Works without a SyncProvider (local only).
 */
export function usePhotoUrl(photoId: ID | null | undefined): string | null {
  const sync = useOptionalSync();
  const db = sync?.db ?? defaultDb;
  const drive = sync?.drive ?? null;
  const auth = sync?.auth ?? null;
  const canDownload = !!drive && !!auth && auth.hasValidToken();
  const attempted = useRef(new Set<ID>());
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    setUrl(null);
    if (!photoId) return;
    let cancelled = false;
    let created: string | null = null;
    (async () => {
      let blob = (await db.photoBlobs.get(photoId))?.blob ?? null;
      if (!blob && canDownload && drive && !attempted.current.has(photoId)) {
        attempted.current.add(photoId);
        blob = await downloadToLocal(db, drive, photoId);
      }
      if (cancelled || !blob) return;
      created = URL.createObjectURL(blob);
      setUrl(created);
    })().catch(() => {
      /* missing photo: show the placeholder */
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [photoId, db, drive, canDownload]);
  return url;
}
