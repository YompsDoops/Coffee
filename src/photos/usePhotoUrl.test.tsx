import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeDb } from '../db/db';
import type { PhotoMeta } from '../db/schema';
import { SyncProvider } from '../sync/SyncProvider';
import { FakeDrive, fakeAuth } from '../test/fakes';
import { usePhotoUrl } from './usePhotoUrl';

let n = 0;
const freshDb = () => makeDb(`photo-url-test-${n++}-${Date.now()}`);

beforeEach(() => {
  let i = 0;
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: vi.fn(() => `blob:test-${i++}`),
    revokeObjectURL: vi.fn(),
  }));
});
afterEach(() => vi.unstubAllGlobals());

async function seedRemotePhoto(db: ReturnType<typeof freshDb>, drive: FakeDrive) {
  const meta: PhotoMeta = {
    id: 'p1', createdAt: 1, updatedAt: 1, deletedAt: null, driveFileId: 'drive-p1', width: 1, height: 1, bytes: 3,
  };
  await db.photos.add(meta);
  drive.files.set('drive-p1', new Blob(['abc'], { type: 'image/jpeg' }));
}

describe('usePhotoUrl', () => {
  it('usePhotoUrl downloads missing blob from drive once', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    await seedRemotePhoto(db, drive);
    const auth = fakeAuth({ valid: true });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <SyncProvider db={db} auth={auth} drive={drive}>{children}</SyncProvider>
    );
    const a = renderHook(() => usePhotoUrl('p1'), { wrapper });
    const b = renderHook(() => usePhotoUrl('p1'), { wrapper });
    await waitFor(() => expect(a.result.current).toMatch(/^blob:/));
    await waitFor(() => expect(b.result.current).toMatch(/^blob:/));
    expect(drive.calls.downloadPhoto).toBe(1);
    expect(await db.photoBlobs.get('p1')).toBeTruthy();

    a.rerender();
    const c = renderHook(() => usePhotoUrl('p1'), { wrapper });
    await waitFor(() => expect(c.result.current).toMatch(/^blob:/));
    expect(drive.calls.downloadPhoto).toBe(1); // now served from the local blob
  });

  it('does not download without a valid token', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    await seedRemotePhoto(db, drive);
    const wrapper = ({ children }: { children: ReactNode }) => (
      <SyncProvider db={db} auth={fakeAuth({ valid: false })} drive={drive}>{children}</SyncProvider>
    );
    const { result } = renderHook(() => usePhotoUrl('p1'), { wrapper });
    await new Promise((r) => setTimeout(r, 50));
    expect(result.current).toBeNull();
    expect(drive.calls.downloadPhoto).toBe(0);
  });

  it('works without a SyncProvider (local only)', async () => {
    const { result } = renderHook(() => usePhotoUrl('missing'));
    await new Promise((r) => setTimeout(r, 20));
    expect(result.current).toBeNull();
  });

  it('keeps the URL of a local photo when token validity changes', async () => {
    const db = freshDb();
    await db.photoBlobs.put({ id: 'local1', blob: new Blob(['x'], { type: 'image/jpeg' }) });
    const auth = fakeAuth({ valid: false });
    const drive = new FakeDrive();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <SyncProvider db={db} auth={auth} drive={drive}>{children}</SyncProvider>
    );
    const { result, rerender } = renderHook(() => usePhotoUrl('local1'), { wrapper });
    await waitFor(() => expect(result.current).toMatch(/^blob:/));
    const first = result.current;
    auth.valid = true;
    rerender();
    await new Promise((r) => setTimeout(r, 30));
    expect(result.current).toBe(first);
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    expect(drive.calls.downloadPhoto).toBe(0);
  });

  it('downloads once the token becomes valid', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    await seedRemotePhoto(db, drive);
    const auth = fakeAuth({ valid: false });
    const wrapper = ({ children }: { children: ReactNode }) => (
      <SyncProvider db={db} auth={auth} drive={drive}>{children}</SyncProvider>
    );
    const { result, rerender } = renderHook(() => usePhotoUrl('p1'), { wrapper });
    await new Promise((r) => setTimeout(r, 30));
    expect(result.current).toBeNull();
    auth.valid = true;
    rerender();
    await waitFor(() => expect(result.current).toMatch(/^blob:/));
    expect(drive.calls.downloadPhoto).toBe(1);
  });
});
