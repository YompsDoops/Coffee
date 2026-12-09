import type { JournalDB } from '../db/db';
import { SYNCED_TABLES, type ID, type Snapshot } from '../db/schema';
import { mergeSnapshots } from './merge';
import { InvalidSnapshotError, applySnapshot, exportSnapshot, migrateSnapshot } from './snapshot';

export interface BackupFile extends Snapshot {
  kind: 'espresso-journal-backup';
  photoData: Record<ID, string /* data URL */>;
}

/** Injectable blob <-> data URL conversion (fake-indexeddb + jsdom cannot round-trip Blob content in tests). */
export interface BlobConverters {
  toDataUrl(blob: Blob): Promise<string>;
  fromDataUrl(url: string): Blob;
}

const DATA_URL = /^data:([^,;]*)((?:;[^,;]*)*),/;

export const blobToDataUrl = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error('Could not read photo'));
    r.readAsDataURL(blob);
  });

export function dataUrlToBlob(url: string): Blob {
  const m = DATA_URL.exec(url);
  if (!m) throw new InvalidSnapshotError('Photo data is not a data URL');
  const payload = url.slice(m[0].length);
  const type = m[1] || 'application/octet-stream';
  if (/;base64/i.test(m[2])) {
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type });
  }
  return new Blob([decodeURIComponent(payload)], { type });
}

const defaultConverters: BlobConverters = { toDataUrl: blobToDataUrl, fromDataUrl: dataUrlToBlob };

const readText = (file: Blob): Promise<string> =>
  typeof file.text === 'function'
    ? file.text()
    : new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(r.error);
        r.readAsText(file);
      });

export async function buildBackup(db: JournalDB, conv: BlobConverters = defaultConverters): Promise<BackupFile> {
  const snap = await exportSnapshot(db);
  const photoData: Record<ID, string> = {};
  for (const p of snap.photos) {
    if (p.deletedAt !== null) continue;
    const row = await db.photoBlobs.get(p.id);
    if (row) photoData[p.id] = await conv.toDataUrl(row.blob);
  }
  return { kind: 'espresso-journal-backup', ...snap, photoData };
}

export async function downloadBackup(db: JournalDB): Promise<void> {
  const backup = await buildBackup(db);
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }));
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const a = document.createElement('a');
  a.href = url;
  a.download = `espresso-journal-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Merges a backup file into the db; never replaces local data. Validates everything before writing. */
export async function importBackup(
  db: JournalDB,
  file: Blob,
  conv: BlobConverters = defaultConverters,
): Promise<{ records: number; photos: number }> {
  let raw: unknown;
  try {
    raw = JSON.parse(await readText(file));
  } catch {
    throw new InvalidSnapshotError('File is not valid JSON');
  }
  if (typeof raw !== 'object' || raw === null || (raw as { kind?: unknown }).kind !== 'espresso-journal-backup') {
    throw new InvalidSnapshotError('Not an Espresso Journal backup file');
  }
  const incoming = migrateSnapshot(raw);
  const photoData = (raw as { photoData?: unknown }).photoData;
  if (typeof photoData !== 'object' || photoData === null || Array.isArray(photoData)) {
    throw new InvalidSnapshotError('Backup has no photoData');
  }
  const blobs: [ID, Blob][] = [];
  for (const [id, url] of Object.entries(photoData)) {
    if (typeof url !== 'string' || !DATA_URL.test(url)) throw new InvalidSnapshotError(`Photo ${id} is not a data URL`);
    blobs.push([id, conv.fromDataUrl(url)]);
  }

  let written = 0;
  await db.transaction('rw', [...SYNCED_TABLES.map((t) => db[t]), db.photoBlobs], async () => {
    const merged = mergeSnapshots(await exportSnapshot(db), incoming);
    await applySnapshot(db, merged);
    for (const [id, blob] of blobs) {
      if (!(await db.photoBlobs.get(id))) {
        await db.photoBlobs.put({ id, blob });
        written++;
      }
    }
  });
  return { records: SYNCED_TABLES.reduce((s, t) => s + incoming[t].length, 0), photos: written };
}
