import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { makeDb, type JournalDB } from '../db/db';
import { saveDrink } from '../db/repo';
import { FakeDrive, fakeAuth } from '../test/fakes';
import { SyncProvider, WRITE_DEBOUNCE_MS, useSync } from './SyncProvider';

let n = 0;
const freshDb = () => makeDb(`provider-test-${n++}-${Date.now()}`);
const sliders = { acidity: null, sweetness: null, body: null, bitterness: null };
const addDrink = (db: JournalDB) =>
  saveDrink(db, { at: 1, placeId: 'home', drinkType: 'espresso', beanId: null, sliders, flavourTags: [], notes: '', rating: 4 });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function Probe() {
  const s = useSync();
  return <span data-testid="probe">{`${s.pending}|${s.lastResult?.status ?? 'null'}|${s.canSilentSync}|${s.drive ? 'drive' : 'none'}`}</span>;
}

describe('SyncProvider', () => {
  it('syncs 3 s after the last local write when the token is valid', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const { unmount } = render(<SyncProvider db={db} auth={fakeAuth({ valid: true })} drive={drive}><Probe /></SyncProvider>);
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|ok|true|drive'));
    const writesAfterMount = drive.calls.writeJournal;

    await act(async () => {
      await addDrink(db);
    });
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent(/^1\|/));
    await act(() => wait(WRITE_DEBOUNCE_MS - 1000));
    expect(drive.calls.writeJournal).toBe(writesAfterMount); // still debouncing
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|ok'), { timeout: 3000 });
    expect(drive.calls.writeJournal).toBe(writesAfterMount + 1);
    unmount();
  }, 10_000);

  it('does not sync after writes when the token is invalid, and clears timers on unmount', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const { unmount } = render(<SyncProvider db={db} auth={fakeAuth({ valid: false })} drive={drive}><Probe /></SyncProvider>);
    await act(async () => {
      await addDrink(db);
    });
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('1|null|false|drive'));
    unmount();
    await wait(WRITE_DEBOUNCE_MS + 200);
    expect(drive.calls.ensureFolders).toBe(0);
  }, 10_000);

  it('syncs when the device comes back online', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const auth = fakeAuth({ valid: false });
    render(<SyncProvider db={db} auth={auth} drive={drive}><Probe /></SyncProvider>);
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|null|false'));
    expect(drive.calls.ensureFolders).toBe(0);
    auth.valid = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|ok|true'));
    expect(drive.calls.ensureFolders).toBe(1);
  });

  it('syncs when the app comes back to the foreground, but only when it can sync silently', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const auth = fakeAuth({ valid: false });
    let state: DocumentVisibilityState = 'hidden';
    const spy = vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state);
    const show = async (v: DocumentVisibilityState) => {
      state = v;
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
    };
    try {
      render(<SyncProvider db={db} auth={auth} drive={drive}><Probe /></SyncProvider>);
      await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|null|false'));
      await show('visible'); // no valid token: nothing happens
      expect(drive.calls.ensureFolders).toBe(0);
      auth.valid = true;
      await show('hidden'); // going to the background does not sync
      expect(drive.calls.ensureFolders).toBe(0);
      await show('visible');
      await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|ok|true'));
      expect(drive.calls.ensureFolders).toBe(1);
    } finally {
      spy.mockRestore();
    }
  });

  it('exposes no drive and never syncs when not configured', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const auth = fakeAuth({ configured: false, valid: false });
    render(<SyncProvider db={db} auth={auth} drive={drive}><Probe /></SyncProvider>);
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|null|false|none'));
    expect(auth.preloadCalls).toBe(0);
    expect(drive.calls.ensureFolders).toBe(0);
  });

  it('an edit whose debounce fires while a sync is in flight is synced by a follow-up run', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const d = await addDrink(db);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    drive.hooks.writeJournal = async () => {
      drive.hooks.writeJournal = undefined;
      // Same record edited after the export: pending stays at 1 before and after this run.
      await saveDrink(db, { ...d, notes: 'edited during sync' });
      await gate; // hold the write until the edit's debounce has fired and joined this run
    };
    render(<SyncProvider db={db} auth={fakeAuth({ valid: true })} drive={drive}><Probe /></SyncProvider>);
    await waitFor(() => expect(drive.calls.writeJournal).toBe(1));
    await act(() => wait(WRITE_DEBOUNCE_MS + 300)); // debounce fires while the write is held
    expect(drive.calls.readJournal).toBe(1); // it joined the in-flight run
    release();
    await waitFor(() => expect(drive.journalSnapshot().drinks[0].notes).toBe('edited during sync'), { timeout: 2000 });
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|ok'));
  }, 15_000);
});
