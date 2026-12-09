import { fireEvent, render, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeDb, type JournalDB } from '../../db/db';
import type { Bean } from '../../db/schema';
import { SyncProvider } from '../../sync/SyncProvider';
import { fakeAuth } from '../../test/fakes';
import { BeanCover } from './BeanCover';

let n = 0;
const freshDb = () => makeDb(`cover-test-${n++}-${Date.now()}`);

beforeEach(() => {
  let i = 0;
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: vi.fn(() => `blob:test-${i++}`),
    revokeObjectURL: vi.fn(),
  }));
});
afterEach(() => vi.unstubAllGlobals());

const bean = (o: Partial<Bean> = {}): Bean => ({
  id: 'b1', createdAt: 1, updatedAt: 1, deletedAt: null, roasterId: 'r1', name: 'Geometry', origin: 'Ethiopia',
  process: 'washed', roastLevel: 'light', roasterNotes: '', photoIds: [], wouldRebuy: false, onHand: true, ...o,
});

const wrap = (db: JournalDB) => ({ children }: { children: ReactNode }) => (
  <SyncProvider db={db} auth={fakeAuth({ configured: false, valid: false })}>{children}</SyncProvider>
);

describe('BeanCover', () => {
  it('BeanCover: shows generated print without photos and photo when present', async () => {
    const db = freshDb();
    await db.photoBlobs.put({ id: 'p1', blob: new Blob(['x'], { type: 'image/jpeg' }) });
    const Wrapper = wrap(db);

    const none = render(<Wrapper><BeanCover bean={bean()} size="sm" /></Wrapper>);
    expect(none.container.querySelector('svg.art')).not.toBeNull();
    expect(none.container.querySelector('img')).toBeNull();
    none.unmount();

    const withPhoto = render(<Wrapper><BeanCover bean={bean({ photoIds: ['p1', 'p2'] })} size="sm" /></Wrapper>);
    // the print shows while the photo loads
    expect(withPhoto.container.querySelector('svg.art')).not.toBeNull();
    await waitFor(() => expect(withPhoto.container.querySelector('img')).toHaveAttribute('src', 'blob:test-0'));
    expect(withPhoto.container.querySelector('svg.art')).toBeNull();
  });

  it('falls back to the print when the photo is missing or fails to load', async () => {
    const db = freshDb();
    await db.photoBlobs.put({ id: 'p1', blob: new Blob(['x'], { type: 'image/jpeg' }) });
    const Wrapper = wrap(db);
    const missing = render(<Wrapper><BeanCover bean={bean({ photoIds: ['nope'] })} size="sm" /></Wrapper>);
    await new Promise((r) => setTimeout(r, 30));
    expect(missing.container.querySelector('img')).toBeNull();
    expect(missing.container.querySelector('svg.art')).not.toBeNull();
    missing.unmount();

    const broken = render(<Wrapper><BeanCover bean={bean({ photoIds: ['p1'] })} size="sm" /></Wrapper>);
    const img = await waitFor(() => {
      const el = broken.container.querySelector('img');
      expect(el).not.toBeNull();
      return el!;
    });
    fireEvent.error(img);
    expect(broken.container.querySelector('img')).toBeNull();
    expect(broken.container.querySelector('svg.art')).not.toBeNull();
  });
});
