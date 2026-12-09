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
  const [found, setFound] = useState<{ id: ID; blob: Blob } | null>(null);
  /** Photo id whose local blob is known to be missing. */
  const [missingId, setMissingId] = useState<ID | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const currentId = useRef(photoId);
  currentId.current = photoId;
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  // 1. Local blob. Does not depend on the token, so local photos keep their URL when it changes.
  useEffect(() => {
    setFound(null);
    setMissingId(null);
    if (!photoId) return;
    let cancelled = false;
    db.photoBlobs.get(photoId).then(
      (row) => {
        if (cancelled) return;
        if (row) setFound({ id: photoId, blob: row.blob });
        else setMissingId(photoId);
      },
      () => undefined, // unreadable: show the placeholder
    );
    return () => {
      cancelled = true;
    };
  }, [photoId, db]);

  // 2. Missing locally: fetch from Drive once per photo per mount, when a token is valid.
  useEffect(() => {
    if (!photoId || missingId !== photoId || !canDownload || !drive) return;
    if (attempted.current.has(photoId)) return;
    attempted.current.add(photoId);
    // Not cancelled when the token flips mid-download (there is no second attempt); the result is
    // only dropped if the hook has moved on to another photo or unmounted.
    downloadToLocal(db, drive, photoId).then(
      (blob) => {
        if (blob && live.current && currentId.current === photoId) setFound({ id: photoId, blob });
      },
      () => undefined,
    );
  }, [photoId, missingId, canDownload, drive, db]);

  // 3. Object URL for the current blob, revoked when it changes or on unmount.
  const blob = found && found.id === photoId ? found.blob : null;
  useEffect(() => {
    if (!blob) {
      setUrl(null);
      return;
    }
    const created = URL.createObjectURL(blob);
    setUrl(created);
    return () => URL.revokeObjectURL(created);
  }, [blob]);

  return url;
}
