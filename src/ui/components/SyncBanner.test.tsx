import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { makeDb, type JournalDB } from '../../db/db';
import { saveDrink } from '../../db/repo';
import { SyncProvider, useSync } from '../../sync/SyncProvider';
import { FakeDrive, fakeAuth, type FakeAuth } from '../../test/fakes';
import { AuthExpiredError } from '../../sync/drive';
import { AppUpdateContext } from '../../pwa/update';
import { SyncBanner } from './SyncBanner';

let n = 0;
const freshDb = () => makeDb(`banner-test-${n++}-${Date.now()}`);
const sliders = { acidity: null, sweetness: null, body: null, bitterness: null };
const addDrink = (db: JournalDB) =>
  saveDrink(db, { at: 1, placeId: 'home', drinkType: 'espresso', beanId: null, sliders, flavourTags: [], notes: '', rating: 4 });

function Probe() {
  const s = useSync();
  return <span data-testid="probe">{`${s.pending}|${s.lastResult?.status ?? 'null'}`}</span>;
}

function setup(db: JournalDB, auth: FakeAuth, drive = new FakeDrive()) {
  render(
    <SyncProvider db={db} auth={auth} drive={drive}>
      <SyncBanner />
      <Probe />
    </SyncProvider>,
  );
  return drive;
}

describe('SyncBanner', () => {
  it('shows "Tap to sync · 2 unsynced" when token expired', async () => {
    const db = freshDb();
    await addDrink(db);
    await addDrink(db);
    setup(db, fakeAuth({ valid: false, signedInBefore: true }));
    const btn = await screen.findByRole('button', { name: 'Tap to sync · 2 unsynced' });
    expect(btn.closest('[role="status"]')).not.toBeNull();
  });

  it('asks to back up when never signed in', async () => {
    const db = freshDb();
    await addDrink(db);
    setup(db, fakeAuth({ valid: false, signedInBefore: false }));
    expect(await screen.findByRole('button', { name: 'Back up to Google Drive · 1 unsynced' })).toBeInTheDocument();
  });

  it('hidden when nothing pending', async () => {
    const db = freshDb();
    setup(db, fakeAuth({ valid: false }));
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|null'));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('hidden when not configured', async () => {
    const db = freshDb();
    await addDrink(db);
    setup(db, fakeAuth({ configured: false, valid: false }));
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent(/^1\|/));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('tap calls syncNow(true)', async () => {
    const db = freshDb();
    await addDrink(db);
    await addDrink(db);
    const auth = fakeAuth({ valid: false, signedInBefore: true });
    const drive = setup(db, auth);
    const btn = await screen.findByRole('button', { name: /tap to sync/i });
    act(() => {
      fireEvent.click(btn);
      // the token request must happen synchronously inside the tap (popup allowed by the user gesture)
      expect(auth.requestCalls).toBe(1);
    });
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|ok'));
    expect(drive.journalSnapshot().drinks).toHaveLength(2);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('closing the sign-in popup returns needs-auth and keeps the banner', async () => {
    const db = freshDb();
    await addDrink(db);
    const auth = fakeAuth({ valid: false, signedInBefore: true });
    auth.rejectWith = new Error('popup_closed');
    const drive = setup(db, auth);
    fireEvent.click(await screen.findByRole('button', { name: /tap to sync/i }));
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('1|needs-auth'));
    expect(drive.calls.ensureFolders).toBe(0);
    expect(screen.getByRole('button', { name: 'Tap to sync · 1 unsynced' })).toBeInTheDocument();
  });

  it('shows retry copy after an error and retries on tap', async () => {
    const db = freshDb();
    await addDrink(db);
    const auth = fakeAuth({ valid: true });
    const drive = new FakeDrive();
    drive.fail('writeJournal', new Error('boom'));
    setup(db, auth, drive);
    // mount sync (token valid) fails
    const retry = await screen.findByRole('button', { name: 'Sync failed — tap to retry' });
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|ok'));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('shows the newer-version message', async () => {
    const db = freshDb();
    await addDrink(db);
    const drive = new FakeDrive();
    drive.journal = { fileId: 'j', content: { schemaVersion: 2 } };
    setup(db, fakeAuth({ valid: true }), drive);
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Your journal was updated by a newer version of this app. Close and reopen the app to update.',
    );
    expect(screen.queryByRole('button')).toBeNull(); // nothing to tap until the new version is downloaded
    expect(drive.calls.writeJournal).toBe(0);
  });

  it('applies a waiting app update when tapped on the newer-version message', async () => {
    const db = freshDb();
    await addDrink(db);
    const drive = new FakeDrive();
    drive.journal = { fileId: 'j', content: { schemaVersion: 2 } };
    const apply = vi.fn();
    render(
      <AppUpdateContext.Provider value={{ waiting: true, apply }}>
        <SyncProvider db={db} auth={fakeAuth({ valid: true })} drive={drive}>
          <SyncBanner />
        </SyncProvider>
      </AppUpdateContext.Provider>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Tap to update/ }));
    expect(apply).toHaveBeenCalledOnce();
    expect(drive.calls.writeJournal).toBe(0);
  });

  it('syncs silently on mount when the token is valid and preloads auth', async () => {
    const db = freshDb();
    await addDrink(db);
    const auth = fakeAuth({ valid: true });
    const drive = setup(db, auth);
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|ok'));
    expect(auth.preloadCalls).toBe(1);
    expect(auth.requestCalls).toBe(0);
    expect(drive.calls.writeJournal).toBe(1);
  });

  it('offers tap to sync when Drive rejects a token that looked valid', async () => {
    const db = freshDb();
    await addDrink(db);
    const auth = fakeAuth({ valid: true, signedInBefore: true });
    const drive = new FakeDrive();
    drive.fail('ensureFolders', new AuthExpiredError());
    setup(db, auth, drive);
    const btn = await screen.findByRole('button', { name: 'Tap to sync · 1 unsynced' });
    fireEvent.click(btn);
    expect(auth.requestCalls).toBe(1);
    await waitFor(() => expect(screen.getByTestId('probe')).toHaveTextContent('0|ok'));
  });
});
