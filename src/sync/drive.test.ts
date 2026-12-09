import { AuthExpiredError, DriveError, createDriveApi } from './drive';
import type { Snapshot } from '../db/schema';

interface FakeFile {
  id: string; name: string; mimeType: string; parents: string[]; content: string;
  createdTime: string; trashed?: boolean; hiddenFromSearch?: boolean;
}
interface Req { method: string; url: string; auth: string | null }

const FOLDER = 'application/vnd.google-apps.folder';

/** Tiny in-memory Drive covering the URL shapes drive.ts uses. */
function fakeDrive(opts: { status?: number; errorBody?: unknown } = {}) {
  const files = new Map<string, FakeFile>();
  const reqs: Req[] = [];
  let n = 0;
  const created = () => new Date(1_700_000_000_000 + n * 1000).toISOString();
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  const fetchFn = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    const headers = new Headers(init.headers);
    reqs.push({ method, url: url.toString(), auth: headers.get('Authorization') });
    if (opts.status) return json(opts.errorBody ?? { error: 'x' }, opts.status);
    const body = init.body instanceof Blob ? await init.body.text() : typeof init.body === 'string' ? init.body : '';
    const isUpload = url.pathname.startsWith('/upload/');
    const m = url.pathname.match(/\/files\/([^/]+)$/);

    if (method === 'GET' && !m) {
      const q = url.searchParams.get('q') ?? '';
      const name = q.match(/name='([^']+)'/)?.[1];
      const mime = q.match(/mimeType='([^']+)'/)?.[1];
      const parent = q.match(/'([^']+)' in parents/)?.[1];
      const found = [...files.values()].filter(
        (f) => f.name === name && (!mime || f.mimeType === mime) && (!parent || f.parents.includes(parent))
          && !f.hiddenFromSearch && !(q.includes('trashed=false') && f.trashed),
      );
      // Real Drive gives no order guarantee without orderBy; this fake then returns newest first.
      const oldestFirst = url.searchParams.get('orderBy') === 'createdTime';
      found.sort((a, b) => (a.createdTime < b.createdTime ? 1 : -1) * (oldestFirst ? -1 : 1));
      return json({ files: found.map(({ id, name, createdTime }) => ({ id, name, createdTime })) });
    }
    if (method === 'GET' && m) {
      const f = files.get(m[1]);
      if (!f) return json({ error: { code: 404, message: 'File not found', errors: [{ reason: 'notFound' }] } }, 404);
      if (url.searchParams.get('alt') === 'media') return new Response(f.content);
      const { id, name, parents, createdTime } = f;
      return json({ id, name, parents, createdTime, trashed: !!f.trashed });
    }
    if (method === 'POST' && !isUpload) {
      const meta = JSON.parse(body);
      const f = { id: `f${++n}`, name: meta.name, mimeType: meta.mimeType, parents: meta.parents ?? [], content: '', createdTime: created() };
      files.set(f.id, f);
      return json({ id: f.id });
    }
    if (method === 'POST' && isUpload) {
      const boundary = /boundary=(.+)$/.exec(headers.get('Content-Type') ?? '')![1];
      const [, metaPart, mediaPart] = body.split(`--${boundary}`);
      const meta = JSON.parse(metaPart.split('\r\n\r\n')[1]);
      const content = mediaPart.split('\r\n\r\n')[1].replace(/\r\n$/, '');
      const f = { id: `f${++n}`, name: meta.name, mimeType: meta.mimeType, parents: meta.parents ?? [], content, createdTime: created() };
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

  /** Puts a file straight into the fake (as another device would), with an explicit creation time. */
  const add = (f: Omit<FakeFile, 'createdTime'> & { createdTime?: string }) => {
    files.set(f.id, { createdTime: created(), ...f });
    n++;
  };

  return { files, reqs, fetchFn, add };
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
    expect(await api.readJournal(folderId)).toEqual([]);
    const id = await api.writeJournal(folderId, snap('one'), null);
    expect(await api.readJournal(folderId)).toEqual([{ fileId: id, content: snap('one') }]);
    expect(await api.readJournal(folderId, id)).toEqual([{ fileId: id, content: snap('one') }]);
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

  it('every search asks for oldest first (orderBy=createdTime) and picks the oldest folder', async () => {
    const d = fakeDrive();
    d.add({ id: 'old', name: 'Espresso Journal', mimeType: FOLDER, parents: [], content: '', createdTime: '2026-01-01T00:00:00.000Z' });
    d.add({ id: 'new', name: 'Espresso Journal', mimeType: FOLDER, parents: [], content: '', createdTime: '2026-02-01T00:00:00.000Z' });
    d.add({ id: 'ph', name: 'photos', mimeType: FOLDER, parents: ['old'], content: '', createdTime: '2026-01-01T00:00:01.000Z' });
    const api = createDriveApi(() => 'T', d.fetchFn);
    expect(await api.ensureFolders()).toEqual({ folderId: 'old', photosFolderId: 'ph' });
    await api.readJournal('old');
    await api.writeJournal('old', snap('a'), null);
    await api.writeJournal('old', snap('b'), byName(d.files, 'journal.json')!.id);
    const searches = d.reqs.filter((r) => r.method === 'GET' && new URL(r.url).searchParams.has('q'));
    expect(searches.length).toBeGreaterThanOrEqual(4);
    for (const r of searches) expect(new URL(r.url).searchParams.get('orderBy')).toBe('createdTime');
  });

  it('readJournal returns every journal.json in the folder, oldest first', async () => {
    const d = fakeDrive();
    const api = createDriveApi(() => 'T', d.fetchFn);
    const { folderId } = await api.ensureFolders();
    d.add({ id: 'j-new', name: 'journal.json', mimeType: 'application/json', parents: [folderId], content: JSON.stringify(snap('new')), createdTime: '2026-03-01T00:00:00.000Z' });
    d.add({ id: 'j-old', name: 'journal.json', mimeType: 'application/json', parents: [folderId], content: JSON.stringify(snap('old')), createdTime: '2026-02-01T00:00:00.000Z' });
    expect(await api.readJournal(folderId)).toEqual([
      { fileId: 'j-old', content: snap('old') },
      { fileId: 'j-new', content: snap('new') },
    ]);
    // A cached id that is also found by search is not read twice.
    expect(await api.readJournal(folderId, 'j-new')).toHaveLength(2);
  });

  it('a cached journal id is read by id even when search does not list it yet (search lag)', async () => {
    const d = fakeDrive();
    const api = createDriveApi(() => 'T', d.fetchFn);
    const { folderId } = await api.ensureFolders();
    const id = await api.writeJournal(folderId, snap('fresh'), null);
    d.files.get(id)!.hiddenFromSearch = true;
    expect(await api.readJournal(folderId)).toEqual([]);
    expect(await api.readJournal(folderId, id)).toEqual([{ fileId: id, content: snap('fresh') }]);
  });

  it('a cached journal id that is trashed, gone or moved out of the folder is ignored', async () => {
    const d = fakeDrive();
    const api = createDriveApi(() => 'T', d.fetchFn);
    const { folderId } = await api.ensureFolders();
    const id = await api.writeJournal(folderId, snap('x'), null);
    d.files.get(id)!.trashed = true;
    expect(await api.readJournal(folderId, id)).toEqual([]);
    d.files.get(id)!.trashed = false;
    d.files.get(id)!.parents = ['elsewhere'];
    expect(await api.readJournal(folderId, id)).toEqual([]);
    expect(await api.readJournal(folderId, 'missing-id')).toEqual([]);
  });

  it('writeJournal keeps backing up into the oldest journal.backup.json', async () => {
    const d = fakeDrive();
    const api = createDriveApi(() => 'T', d.fetchFn);
    const { folderId } = await api.ensureFolders();
    const id = await api.writeJournal(folderId, snap('one'), null);
    d.add({ id: 'b-old', name: 'journal.backup.json', mimeType: 'application/json', parents: [folderId], content: '', createdTime: '2025-01-01T00:00:00.000Z' });
    d.add({ id: 'b-new', name: 'journal.backup.json', mimeType: 'application/json', parents: [folderId], content: '', createdTime: '2025-06-01T00:00:00.000Z' });
    await api.writeJournal(folderId, snap('two'), id);
    expect(JSON.parse(d.files.get('b-old')!.content)).toEqual(snap('one'));
    expect(d.files.get('b-new')!.content).toBe('');
    expect([...d.files.values()].filter((f) => f.name === 'journal.backup.json')).toHaveLength(2);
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

  it('DriveError carries the reason and message from Drive\'s JSON error body', async () => {
    const api = createDriveApi(() => 'T', fakeDrive({
      status: 403,
      errorBody: { error: { code: 403, message: 'Rate limit hit', errors: [{ reason: 'userRateLimitExceeded', message: 'Rate limit hit' }] } },
    }).fetchFn);
    await expect(api.readJournal('f')).rejects.toMatchObject({ status: 403, reason: 'userRateLimitExceeded', message: expect.stringContaining('Rate limit hit') });
  });

  it('a 403 "Drive API has not been used" becomes a plain-language message', async () => {
    const api = createDriveApi(() => 'T', fakeDrive({
      status: 403,
      errorBody: { error: { code: 403, message: 'Google Drive API has not been used in project 123 before or it is disabled.', errors: [{ reason: 'accessNotConfigured' }] } },
    }).fetchFn);
    const err = await api.ensureFolders().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DriveError);
    expect((err as DriveError).reason).toBe('accessNotConfigured');
    expect((err as DriveError).message).toMatch(/Google Drive API isn't turned on/);
    expect((err as DriveError).message).toMatch(/SETUP/);
  });

  it('a non-JSON error body still gives a DriveError', async () => {
    const fetchFn = (async () => new Response('<html>bad gateway</html>', { status: 502 })) as typeof fetch;
    const err = await createDriveApi(() => 'T', fetchFn).ensureFolders().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DriveError);
    expect((err as DriveError).status).toBe(502);
    expect((err as DriveError).reason).toBeUndefined();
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
