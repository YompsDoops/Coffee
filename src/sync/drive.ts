import type { ID, Snapshot } from '../db/schema';

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const JSON_MIME = 'application/json';
const ROOT_NAME = 'Espresso Journal';
const PHOTOS_NAME = 'photos';
const JOURNAL = 'journal.json';
const BACKUP = 'journal.backup.json';

export class AuthExpiredError extends Error {
  constructor(message = 'Google access token expired') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

/** The SETUP.md step that turns on the Google Drive API (keep in step with SETUP.md). */
export const SETUP_DRIVE_API_STEP = '3.4';

export class DriveError extends Error {
  status: number;
  /** Drive's machine-readable reason, e.g. `accessNotConfigured`, `notFound`, `userRateLimitExceeded`. */
  reason?: string;
  constructor(status: number, message?: string, reason?: string) {
    super(message ?? `Drive request failed (${status})`);
    this.name = 'DriveError';
    this.status = status;
    this.reason = reason;
  }
}

/** Builds a DriveError from a failed response, reading Drive's JSON error body when there is one. */
async function driveErrorFrom(res: Response): Promise<DriveError> {
  let reason: string | undefined;
  let detail: string | undefined;
  try {
    const body = (await res.json()) as { error?: { message?: unknown; status?: unknown; errors?: { reason?: unknown }[] } };
    const r = body?.error?.errors?.[0]?.reason ?? body?.error?.status;
    if (typeof r === 'string' && r) reason = r;
    if (typeof body?.error?.message === 'string' && body.error.message) detail = body.error.message;
  } catch {
    // Not JSON (or no body): fall back to the status alone.
  }
  const notEnabled =
    res.status === 403 &&
    (reason === 'accessNotConfigured' || reason === 'SERVICE_DISABLED' || /has not been used|is disabled/i.test(detail ?? ''));
  if (notEnabled) {
    return new DriveError(
      res.status,
      `The Google Drive API isn't turned on for your Google Cloud project. Turn it on (see SETUP.md step ${SETUP_DRIVE_API_STEP}), wait a few minutes, then tap Sync now.`,
      reason,
    );
  }
  const message = `Drive request failed (${res.status}${reason ? `, ${reason}` : ''})${detail ? `: ${detail}` : ''}`;
  return new DriveError(res.status, message, reason);
}

/** One `journal.json` on Drive. */
export interface JournalFile { fileId: string; content: unknown }

export interface DriveApi {
  ensureFolders(cached?: { folderId?: string; photosFolderId?: string }): Promise<{ folderId: string; photosFolderId: string }>;
  /**
   * Every live `journal.json` in the folder, oldest first (empty when there is none). The cached id is
   * fetched by id, so a journal Drive search does not list yet (search lag) is still read; it is
   * dropped when it is trashed, gone or no longer in the folder. Callers merge them all and write to
   * the first (oldest), so every device converges on the same file.
   */
  readJournal(folderId: string, cachedFileId?: string | null): Promise<JournalFile[]>;
  writeJournal(folderId: string, content: Snapshot, existingFileId: string | null): Promise<string>;
  uploadPhoto(photosFolderId: string, photoId: ID, blob: Blob): Promise<string>;
  downloadPhoto(driveFileId: string): Promise<Blob>;
}

export function createDriveApi(getToken: () => string | null, fetchFn: typeof fetch = (...a) => fetch(...a)): DriveApi {
  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    const token = getToken();
    if (!token) throw new AuthExpiredError();
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    const res = await fetchFn(url, { ...init, headers });
    if (res.status === 401) throw new AuthExpiredError();
    if (!res.ok) throw await driveErrorFrom(res);
    return res;
  }

  type Listed = { id: string; createdTime?: string };

  /** All live matches, oldest first, so every device picks the same one when there are duplicates. */
  async function findAll(name: string, parentId?: string, mimeType?: string): Promise<Listed[]> {
    let q = `name='${name}'`;
    if (mimeType) q += ` and mimeType='${mimeType}'`;
    if (parentId) q += ` and '${parentId}' in parents`;
    q += ' and trashed=false';
    const params = new URLSearchParams({ q, fields: 'files(id,name,createdTime)', spaces: 'drive', orderBy: 'createdTime' });
    const res = await call(`${API}?${params}`);
    const data = (await res.json()) as { files?: Listed[] };
    return data.files ?? [];
  }

  /** The oldest live match. */
  async function find(name: string, parentId?: string, mimeType?: string): Promise<string | null> {
    return (await findAll(name, parentId, mimeType))[0]?.id ?? null;
  }

  /** Metadata of a file by id, or null when it is gone (404), trashed or not in `parentId`. */
  async function getLive(fileId: string, parentId: string): Promise<Listed | null> {
    const params = new URLSearchParams({ fields: 'id,trashed,parents,createdTime' });
    try {
      const res = await call(`${API}/${encodeURIComponent(fileId)}?${params}`);
      const f = (await res.json()) as Listed & { trashed?: boolean; parents?: string[] };
      if (f.trashed || !f.parents?.includes(parentId)) return null;
      return { id: f.id ?? fileId, createdTime: f.createdTime };
    } catch (e) {
      if (e instanceof DriveError && e.status === 404) return null;
      throw e;
    }
  }

  async function createFolder(name: string, parentId?: string): Promise<string> {
    const body: Record<string, unknown> = { name, mimeType: FOLDER_MIME };
    if (parentId) body.parents = [parentId];
    const res = await call(API, { method: 'POST', headers: { 'Content-Type': JSON_MIME }, body: JSON.stringify(body) });
    return ((await res.json()) as { id: string }).id;
  }

  async function createFile(name: string, mimeType: string, parentId: string, content: Blob | string): Promise<string> {
    const boundary = `ej-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    const meta = JSON.stringify({ name, mimeType, parents: [parentId] });
    const body = new Blob([
      `--${boundary}\r\nContent-Type: ${JSON_MIME}; charset=UTF-8\r\n\r\n${meta}\r\n`,
      `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
      content,
      `\r\n--${boundary}--`,
    ]);
    const res = await call(`${UPLOAD}?uploadType=multipart`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    return ((await res.json()) as { id: string }).id;
  }

  async function updateContent(fileId: string, mimeType: string, content: string): Promise<void> {
    await call(`${UPLOAD}/${fileId}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': mimeType }, body: content });
  }

  const download = (fileId: string) => call(`${API}/${fileId}?alt=media`);

  return {
    async ensureFolders(cached) {
      if (cached?.folderId && cached.photosFolderId) {
        return { folderId: cached.folderId, photosFolderId: cached.photosFolderId };
      }
      const folderId =
        cached?.folderId ?? (await find(ROOT_NAME, undefined, FOLDER_MIME)) ?? (await createFolder(ROOT_NAME));
      const photosFolderId = (await find(PHOTOS_NAME, folderId, FOLDER_MIME)) ?? (await createFolder(PHOTOS_NAME, folderId));
      return { folderId, photosFolderId };
    },

    async readJournal(folderId, cachedFileId) {
      // Search every time (another device may have created a duplicate that must be merged), and also
      // fetch the cached id directly, because a just-created file can be missing from search results.
      const listed = await findAll(JOURNAL, folderId);
      if (cachedFileId && !listed.some((f) => f.id === cachedFileId)) {
        const cached = await getLive(cachedFileId, folderId);
        if (cached) listed.push(cached);
      }
      // Oldest first; an unknown creation time sorts last, ties by id, so the choice is deterministic.
      const key = (f: Listed) => f.createdTime ?? '\uffff';
      listed.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const out: JournalFile[] = [];
      for (const f of listed) {
        const res = await download(f.id);
        out.push({ fileId: f.id, content: JSON.parse(await res.text()) as unknown });
      }
      return out;
    },

    async writeJournal(folderId, content, existingFileId) {
      const text = JSON.stringify(content);
      if (!existingFileId) return createFile(JOURNAL, JSON_MIME, folderId, text);
      const previous = await (await download(existingFileId)).text();
      const backupId = await find(BACKUP, folderId);
      if (backupId) await updateContent(backupId, JSON_MIME, previous);
      else await createFile(BACKUP, JSON_MIME, folderId, previous);
      await updateContent(existingFileId, JSON_MIME, text);
      return existingFileId;
    },

    uploadPhoto: (photosFolderId, photoId, blob) => createFile(`${photoId}.jpg`, 'image/jpeg', photosFolderId, blob),

    async downloadPhoto(driveFileId) {
      return (await download(driveFileId)).blob();
    },
  };
}
