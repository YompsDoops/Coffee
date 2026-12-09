import { AuthExpiredError, DriveError, createDriveApi } from './drive';
import type { Snapshot } from '../db/schema';

interface FakeFile { id: string; name: string; mimeType: string; parents: string[]; content: string }
interface Req { method: string; url: string; auth: string | null }

const FOLDER = 'application/vnd.google-apps.folder';

/** Tiny in-memory Drive covering the URL shapes drive.ts uses. */
function fakeDrive(opts: { status?: number } = {}) {
  const files = new Map<string, FakeFile>();
  const reqs: Req[] = [];
  let n = 0;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const fetchFn = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const headers = new Headers(init.headers);
    reqs.push({ method, url: url.toString(), auth: headers.get('Authorization') });
    if (opts.status) return json({ error: 'x' }, opts.status);
    const body = init.body instanceof Blob ? await init.body.text() : typeof init.body === 'string' ? init.body : '';
    const isUpload = url.pathname.startsWith('/upload/');
    const m = url.pathname.match(/\/files\/([^/]+)$/);

    if (method === 'GET' && !m) {
      const q = url.searchParams.get('q') ?? '';
      const name = q.match(/name='([^']+)'/)?.[1];
      const mime = q.match(/mimeType='([^']+)'/)?.[1];
      const parent = q.match(/'([^']+)' in parents/)?.[1];
      const found = [...files.values()].filter(
        (f) => f.name === name && (!mime || f.mimeType === mime) && (!parent || f.parents.includes(parent)),
      );
      return json({ files: found.map(({ id, name }) => ({ id, name })) });
    }
    if (method === 'GET' && m) {
      const f = files.get(m[1]);
      return f ? new Response(f.content) : json({}, 404);
    }
    if (method === 'POST' && !isUpload) {
      const meta = JSON.parse(body);
      const f = { id: `f${++n}`, name: meta.name, mimeType: meta.mimeType, parents: meta.parents ?? [], content: '' };
      files.set(f.id, f);
      return json({ id: f.id });
    }
    if (method === 'POST' && isUpload) {
      const boundary = /boundary=(.+)$/.exec(headers.get('Content-Type') ?? '')![1];
      const [, metaPart, mediaPart] = body.split(`--${boundary}`);
      const meta = JSON.parse(metaPart.split('\r\n\r\n')[1]);
      const content = mediaPart.split('\r\n\r\n')[1].replace(/\r\n$/, '');
      const f = { id: `f${++n}`, name: meta.name, mimeType: meta.mimeType, parents: meta.parents ?? [], content };
      files.set(f.id, f);
      return json({ id: f.id });
    }
    if (method === 'PATCH' && isUpload && m) {
      const f = files.get(m[1]);
      if (!f) return json({}, 404);
      f.content = body;
      return json({ id: f.id });
    }
    return json({}, 400);
  }) as typeof fetch;

  return { files, reqs, fetchFn };
}

const snap = (tag: string) => ({ schemaVersion: 1, tag }) as unknown as Snapshot;
const byName = (files: Map<string, FakeFile>, name: string) => [...files.values()].find((f) => f.name === name);

describe('drive client', () => {
  it('ensureFolders creates folder and photos subfolder once', async () => {
    const d = fakeDrive();
    const api = createDriveApi(() => 'T', d.fetchFn);
    const a = await api.ensureFolders();
    const creates = () => d.reqs.filter((r) => r.method === 'POST').length;
    expect(creates()).toBe(2);
    expect(byName(d.files, 'Espresso Journal')).toMatchObject({ mimeType: FOLDER, parents: [] });
    expect(byName(d.files, 'photos')).toMatchObject({ mimeType: FOLDER, parents: [a.folderId] });
    const b = await api.ensureFolders();
    expect(creates()).toBe(2);
    expect(b).toEqual(a);
  });

  it('ensureFolders trusts cached ids without any request', async () => {
    const d = fakeDrive();
    const api = createDriveApi(() => 'T', d.fetchFn);
    expect(await api.ensureFolders({ folderId: 'a', photosFolderId: 'b' })).toEqual({ folderId: 'a', photosFolderId: 'b' });
    expect(d.reqs).toHaveLength(0);
  });

  it('readJournal returns null when absent, content when present', async () => {
    const d = fakeDrive();
    const api = createDriveApi(() => 'T', d.fetchFn);
    const { folderId } = await api.ensureFolders();
    expect(await api.readJournal(folderId)).toBeNull();
    const id = await api.writeJournal(folderId, snap('one'), null);
    expect(await api.readJournal(folderId)).toEqual({ fileId: id, content: snap('one') });
  });

  it('writeJournal backs up previous content before overwrite', async () => {
    const d = fakeDrive();
    const api = createDriveApi(() => 'T', d.fetchFn);
    const { folderId } = await api.ensureFolders();
    const id = await api.writeJournal(folderId, snap('old'), null);
    d.reqs.length = 0;
    expect(await api.writeJournal(folderId, snap('new'), id)).toBe(id);

    const writes = d.reqs.filter((r) => r.method !== 'GET' || r.url.includes('alt=media'));
    const backupIdx = writes.findIndex((r) => r.method === 'POST');
    const patchIdx = writes.findIndex((r) => r.method === 'PATCH');
    expect(backupIdx).toBeGreaterThanOrEqual(0);
    expect(patchIdx).toBeGreaterThan(backupIdx);
    expect(JSON.parse(byName(d.files, 'journal.backup.json')!.content)).toEqual(snap('old'));
    expect(JSON.parse(byName(d.files, 'journal.json')!.content)).toEqual(snap('new'));

    // second overwrite updates the existing backup instead of creating another
    await api.writeJournal(folderId, snap('newer'), id);
    expect([...d.files.values()].filter((f) => f.name === 'journal.backup.json')).toHaveLength(1);
    expect(JSON.parse(byName(d.files, 'journal.backup.json')!.content)).toEqual(snap('new'));
  });

  it('uploads and downloads photos', async () => {
    const d = fakeDrive();
    const api = createDriveApi(() => 'T', d.fetchFn);
    const { photosFolderId } = await api.ensureFolders();
    const id = await api.uploadPhoto(photosFolderId, 'p1', new Blob(['jpegdata'], { type: 'image/jpeg' }));
    expect(d.files.get(id)).toMatchObject({ name: 'p1.jpg', mimeType: 'image/jpeg', parents: [photosFolderId] });
    expect(await (await api.downloadPhoto(id)).text()).toBe('jpegdata');
  });

  it('401 raises AuthExpiredError; other failures raise DriveError with status', async () => {
    const api401 = createDriveApi(() => 'T', fakeDrive({ status: 401 }).fetchFn);
    await expect(api401.readJournal('f')).rejects.toBeInstanceOf(AuthExpiredError);
    const api404 = createDriveApi(() => 'T', fakeDrive({ status: 404 }).fetchFn);
    await expect(api404.readJournal('f')).rejects.toMatchObject({ status: 404 });
    await expect(api404.readJournal('f')).rejects.toBeInstanceOf(DriveError);
  });

  it('every request sends Bearer token; no token means AuthExpiredError without fetching', async () => {
    const d = fakeDrive();
    const api = createDriveApi(() => 'abc', d.fetchFn);
    const { folderId } = await api.ensureFolders();
    await api.writeJournal(folderId, snap('x'), null);
    expect(d.reqs.length).toBeGreaterThan(0);
    expect(d.reqs.every((r) => r.auth === 'Bearer abc')).toBe(true);

    const d2 = fakeDrive();
    await expect(createDriveApi(() => null, d2.fetchFn).ensureFolders()).rejects.toBeInstanceOf(AuthExpiredError);
    expect(d2.reqs).toHaveLength(0);
  });
});
