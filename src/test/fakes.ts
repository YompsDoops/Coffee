// Test-only fakes for Drive and Auth. Not imported by app code.
import type { ID, Snapshot } from '../db/schema';
import type { Auth } from '../sync/auth';
import { DriveError, type DriveApi } from '../sync/drive';

type Method = keyof DriveApi;

/** In-memory Drive with failure injection and call counters. */
export class FakeDrive implements DriveApi {
  folderId = 'folder-1';
  photosFolderId = 'photos-1';
  /** The oldest journal.json (the one written to). */
  journal: { fileId: string; content: unknown } | null = null;
  /** Newer duplicate journal.json files in the same folder (e.g. made by another device during search lag). */
  duplicates: { fileId: string; content: unknown }[] = [];
  readJournalArgs: { folderId: string; cachedFileId: string | null | undefined }[] = [];
  backup: unknown = null;
  files = new Map<string, Blob>();
  calls: Record<Method, number> = { ensureFolders: 0, readJournal: 0, writeJournal: 0, uploadPhoto: 0, downloadPhoto: 0 };
  ensureFoldersArgs: ({ folderId?: string; photosFolderId?: string } | undefined)[] = [];
  /** Errors to throw on the next call(s) of a method (consumed in order). */
  failures: Partial<Record<Method, Error[]>> = {};
  /** Optional hooks run at the start of a method (after counting, before failure injection). */
  hooks: Partial<Record<Method, () => Promise<void> | void>> = {};
  private seq = 0;

  fail(method: Method, err: Error, times = 1): void {
    const list = (this.failures[method] ??= []);
    for (let i = 0; i < times; i++) list.push(err);
  }

  private async enter(method: Method): Promise<void> {
    this.calls[method]++;
    await this.hooks[method]?.();
    const err = this.failures[method]?.shift();
    if (err) throw err;
  }

  async ensureFolders(cached?: { folderId?: string; photosFolderId?: string }) {
    this.ensureFoldersArgs.push(cached ? { ...cached } : undefined);
    await this.enter('ensureFolders');
    return { folderId: this.folderId, photosFolderId: this.photosFolderId };
  }

  async readJournal(folderId: string, cachedFileId?: string | null) {
    this.readJournalArgs.push({ folderId, cachedFileId });
    await this.enter('readJournal');
    if (folderId !== this.folderId) throw new DriveError(404);
    const all = [...(this.journal ? [this.journal] : []), ...this.duplicates];
    return all.map((f) => ({ fileId: f.fileId, content: JSON.parse(JSON.stringify(f.content)) as unknown }));
  }

  async writeJournal(folderId: string, content: Snapshot, existingFileId: string | null) {
    await this.enter('writeJournal');
    if (folderId !== this.folderId) throw new DriveError(404);
    if (existingFileId !== (this.journal?.fileId ?? null)) {
      throw new Error(`writeJournal fileId mismatch: got ${existingFileId}, have ${this.journal?.fileId ?? null}`);
    }
    if (this.journal) this.backup = this.journal.content;
    const fileId = this.journal?.fileId ?? `journal-${++this.seq}`;
    this.journal = { fileId, content: JSON.parse(JSON.stringify(content)) };
    return fileId;
  }

  async uploadPhoto(photosFolderId: string, photoId: ID, blob: Blob) {
    await this.enter('uploadPhoto');
    if (photosFolderId !== this.photosFolderId) throw new DriveError(404);
    const id = `photo-${photoId}-${++this.seq}`;
    this.files.set(id, blob);
    return id;
  }

  async downloadPhoto(driveFileId: string) {
    await this.enter('downloadPhoto');
    const b = this.files.get(driveFileId);
    if (!b) throw new DriveError(404);
    return b;
  }

  journalSnapshot(): Snapshot {
    if (!this.journal) throw new Error('no journal on fake drive');
    return this.journal.content as Snapshot;
  }
}

export interface FakeAuth extends Auth {
  valid: boolean;
  signedIn: boolean;
  requestCalls: number;
  preloadCalls: number;
  /** When set, requestToken rejects with this error (e.g. popup closed). */
  rejectWith: Error | null;
}

export function fakeAuth(opts: { configured?: boolean; valid?: boolean; signedInBefore?: boolean } = {}): FakeAuth {
  const a: FakeAuth = {
    configured: opts.configured ?? true,
    valid: opts.valid ?? true,
    signedIn: opts.signedInBefore ?? true,
    requestCalls: 0,
    preloadCalls: 0,
    rejectWith: null,
    hasValidToken: () => a.configured && a.valid,
    getToken: () => (a.valid ? 'tok' : null),
    signedInBefore: () => a.signedIn,
    preload: async () => {
      a.preloadCalls++;
    },
    requestToken: () => {
      a.requestCalls++;
      if (a.rejectWith) return Promise.reject(a.rejectWith);
      a.valid = true;
      a.signedIn = true;
      return Promise.resolve();
    },
    signOut: async () => {
      a.valid = false;
      a.signedIn = false;
    },
  };
  return a;
}
