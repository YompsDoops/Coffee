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

export class DriveError extends Error {
  status: number;
  constructor(status: number, message?: string) {
    super(message ?? `Drive request failed (${status})`);
    this.name = 'DriveError';
    this.status = status;
  }
}

export interface DriveApi {
  ensureFolders(cached?: { folderId?: string; photosFolderId?: string }): Promise<{ folderId: string; photosFolderId: string }>;
  readJournal(folderId: string): Promise<{ fileId: string; content: unknown } | null>;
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
    if (!res.ok) throw new DriveError(res.status);
    return res;
  }

  async function find(name: string, parentId?: string, mimeType?: string): Promise<string | null> {
    let q = `name='${name}'`;
    if (mimeType) q += ` and mimeType='${mimeType}'`;
    if (parentId) q += ` and '${parentId}' in parents`;
    q += ' and trashed=false';
    const params = new URLSearchParams({ q, fields: 'files(id,name)', spaces: 'drive' });
    const res = await call(`${API}?${params}`);
    const data = (await res.json()) as { files?: { id: string }[] };
    return data.files?.[0]?.id ?? null;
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

    async readJournal(folderId) {
      const fileId = await find(JOURNAL, folderId);
      if (!fileId) return null;
      const res = await download(fileId);
      return { fileId, content: JSON.parse(await res.text()) as unknown };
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
