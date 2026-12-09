import { act, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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

  it('exposes no drive and never syncs when not configured', async () => {
    const db = freshDb();
    const drive = new FakeDrive();
    const auth = fakeAuth({ configured: false, valid: false });
    render(<SyncProvider db={db} auth={auth} drive={drive}><Probe /></SyncProvider>);
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|null|false|none'));
    expect(auth.preloadCalls).toBe(0);
    expect(drive.calls.ensureFolders).toBe(0);
  });
});
