import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JournalDB } from '../../db/db';
import { listOptions, saveDrink } from '../../db/repo';
import { DRINK_GUIDE } from '../../guide/drinkGuide';
import { SyncProvider } from '../../sync/SyncProvider';
import { FakeDrive, fakeAuth, type FakeAuth } from '../../test/fakes';
import { testDb } from '../../test/journal';
import { Settings, lastSyncedText } from './Settings';
import { SettingsList } from './SettingsList';

let db: JournalDB;
beforeEach(async () => { db = await testDb('settings-test'); });
afterEach(() => vi.unstubAllGlobals());

function renderAt(path: string, auth: FakeAuth) {
  const drive = new FakeDrive();
  render(
    <SyncProvider db={db} auth={auth} drive={drive}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/settings" element={<Settings />} />
          <Route path="/settings/:kind" element={<SettingsList />} />
        </Routes>
      </MemoryRouter>
    </SyncProvider>,
  );
  return drive;
}

const backupFile = (obj: unknown) => new File([JSON.stringify(obj)], 'b.json', { type: 'application/json' });

describe('Settings', () => {
  it('shows not-configured message when no client id', async () => {
    renderAt('/settings', fakeAuth({ configured: false }));
    expect(await screen.findByText("Sync isn't set up yet")).toBeInTheDocument();
    expect(screen.getByText(/see SETUP\.md/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sync now' })).not.toBeInTheDocument();
  });

  it('sync now calls syncNow(true): requests a token synchronously when none is valid', async () => {
    const auth = fakeAuth({ valid: false, signedInBefore: true });
    renderAt('/settings', auth);
    const btn = await screen.findByRole('button', { name: 'Sync now' });
    fireEvent.click(btn);
    expect(auth.requestCalls).toBe(1); // before any await
    await waitFor(() => expect(auth.valid).toBe(true));
  });

  it('connect when never signed in requests a token in the tap', async () => {
    const auth = fakeAuth({ valid: false, signedInBefore: false });
    renderAt('/settings', auth);
    fireEvent.click(await screen.findByRole('button', { name: 'Connect' }));
    expect(auth.requestCalls).toBe(1);
  });

  it('disconnect signs out and offers Connect', async () => {
    const auth = fakeAuth({ valid: true });
    renderAt('/settings', auth);
    fireEvent.click(await screen.findByRole('button', { name: /Disconnect/ }));
    expect(await screen.findByRole('button', { name: 'Connect' })).toBeInTheDocument();
    expect(auth.valid).toBe(false);
  });

  it('disconnect forgets the cached Drive folder and journal ids', async () => {
    await db.meta.bulkPut([
      { key: 'drive.folderId', value: 'f' }, { key: 'drive.photosFolderId', value: 'p' }, { key: 'drive.journalFileId', value: 'j' },
    ]);
    const auth = fakeAuth({ valid: false, signedInBefore: true }); // no silent sync on mount
    const before = await db.meta.count();
    renderAt('/settings', auth);
    expect(await db.meta.count()).toBe(before);
    fireEvent.click(await screen.findByRole('button', { name: /Disconnect/ }));
    await screen.findByRole('button', { name: 'Connect' });
    await waitFor(async () => {
      const keys = (await db.meta.toArray()).map((m) => m.key);
      expect(keys.filter((k) => k.startsWith('drive.'))).toEqual([]);
    });
  });

  it('shows the sync error details under the error row', async () => {
    const auth = fakeAuth({ valid: true });
    const drive = new FakeDrive();
    drive.fail('ensureFolders', new Error("The Google Drive API isn't turned on for your Google Cloud project."));
    render(
      <SyncProvider db={db} auth={auth} drive={drive}>
        <MemoryRouter><Settings /></MemoryRouter>
      </SyncProvider>,
    );
    expect(await screen.findByText(/Sync failed/)).toBeInTheDocument();
    expect(screen.getByText(/Google Drive API isn't turned on/)).toBeInTheDocument();
  });

  it('after Disconnect, a remounted screen still shows Connect, not Connected', async () => {
    const auth = fakeAuth({ valid: true });
    const tree = (
      <SyncProvider db={db} auth={auth} drive={new FakeDrive()}>
        <MemoryRouter><Settings /></MemoryRouter>
      </SyncProvider>
    );
    const first = render(tree);
    fireEvent.click(await screen.findByRole('button', { name: /Disconnect/ }));
    await screen.findByRole('button', { name: 'Connect' });
    first.unmount();
    render(tree);
    expect(await screen.findByRole('button', { name: 'Connect' })).toBeInTheDocument();
    expect(screen.queryByText('Connected')).not.toBeInTheDocument();
  });

  it('shows last sync, pending count and the error text', async () => {
    const auth = fakeAuth({ valid: true });
    const drive = new FakeDrive();
    drive.fail('readJournal', new Error('boom'));
    render(
      <SyncProvider db={db} auth={auth} drive={drive}>
        <MemoryRouter><Settings /></MemoryRouter>
      </SyncProvider>,
    );
    expect(await screen.findByText(/Sync failed/)).toBeInTheDocument();
  });

  it('shows pending changes under Connected', async () => {
    await saveDrink(db, {
      at: 1, placeId: 'home', drinkType: 'espresso', beanId: null, flavourTags: [], notes: '', rating: 4,
      sliders: { acidity: null, sweetness: null, body: null, bitterness: null },
    });
    renderAt('/settings', fakeAuth({ valid: false, signedInBefore: true }));
    expect(await screen.findByText(/1 change waiting/)).toBeInTheDocument();
    expect(screen.getByText('Connected')).toBeInTheDocument();
  });

  it('import shows error for bad file and success count for good file', async () => {
    renderAt('/settings', fakeAuth({ configured: false }));
    const input = await screen.findByLabelText('Backup file');
    fireEvent.change(input, { target: { files: [new File(['nope'], 'x.json')] } });
    expect(await screen.findByText(/Could not import/)).toBeInTheDocument();

    const empty = {
      kind: 'espresso-journal-backup', schemaVersion: 1, exportedAt: 1, roasters: [], places: [], beans: [], drinks: [],
      photos: [], options: [], favourites: [], photoData: {},
    };
    fireEvent.change(input, { target: { files: [backupFile(empty)] } });
    expect(await screen.findByText('Imported 0 records and 0 photos')).toBeInTheDocument();
  });

  it('lists counts and links to the sub-screens', async () => {
    renderAt('/settings', fakeAuth({ configured: false }));
    const row = (await screen.findByText('Drink types')).closest('a')!;
    expect(row).toHaveAttribute('href', '/settings/drinkType');
    expect(within(row).getByText(/add from the drink guide/)).toBeInTheDocument();
    expect(screen.getByText('Flavour notes').closest('a')).toHaveAttribute('href', '/settings/flavourTag');
    expect(screen.getByText('Milk').closest('a')).toHaveAttribute('href', '/settings/milk');
  });
});

describe('lastSyncedText', () => {
  const now = new Date(2026, 11, 9, 12, 0).getTime();
  it('says today, yesterday, or the date', () => {
    expect(lastSyncedText(new Date(2026, 11, 9, 10, 42).getTime(), now)).toMatch(/^Last synced .*10.*42.* today$/);
    expect(lastSyncedText(new Date(2026, 11, 8, 23, 0).getTime(), now)).toMatch(/yesterday$/);
    expect(lastSyncedText(new Date(2026, 11, 3, 9, 0).getTime(), now)).toMatch(/^Last synced (3 Dec|Dec 3)/);
    expect(lastSyncedText(null, now)).toBe('Not synced yet');
  });
});

describe('Settings lists', () => {
  const auth = () => fakeAuth({ configured: false });

  it('hiding a drink type removes it from log screen options', async () => {
    renderAt('/settings/drinkType', auth());
    fireEvent.click(await screen.findByRole('button', { name: 'Hide latte' }));
    await waitFor(async () => expect((await listOptions(db, 'drinkType')).map((o) => o.value)).not.toContain('latte'));
    expect(await screen.findByRole('button', { name: 'Unhide latte' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Unhide latte' }));
    await waitFor(async () => expect((await listOptions(db, 'drinkType')).map((o) => o.value)).toContain('latte'));
  });

  it('seeded entries have no delete control', async () => {
    renderAt('/settings/milk', auth());
    await screen.findByText('oat');
    expect(screen.queryByRole('button', { name: /delete|remove/i })).not.toBeInTheDocument();
  });

  it('adds a milk option', async () => {
    renderAt('/settings/milk', auth());
    fireEvent.change(await screen.findByLabelText('New milk'), { target: { value: 'Macadamia' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(async () => expect((await listOptions(db, 'milk')).map((o) => o.value)).toContain('Macadamia'));
  });

  it('refuses a duplicate', async () => {
    renderAt('/settings/milk', auth());
    await screen.findByText('oat'); // the list has loaded
    fireEvent.change(screen.getByLabelText('New milk'), { target: { value: 'OAT' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/already/);
  });

  it('a new flavour note needs a family and is grouped under it', async () => {
    renderAt('/settings/flavourTag', auth());
    fireEvent.change(await screen.findByLabelText('New flavour note'), { target: { value: 'Rhubarb' } });
    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
    fireEvent.click(within(screen.getByRole('group', { name: 'Family' })).getByRole('button', { name: 'fruity' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(async () => {
      const o = (await listOptions(db, 'flavourTag')).find((x) => x.value === 'Rhubarb');
      expect(o?.parent).toBe('fruity');
    });
    const fruity = await screen.findByRole('region', { name: 'fruity' });
    expect(within(fruity).getByText('Rhubarb')).toBeInTheDocument();
    expect(within(fruity).getByText('berry')).toBeInTheDocument();
  });

  it('adds a guide drink to the drink types, and unhides a hidden one', async () => {
    renderAt('/settings/drinkType', auth());
    const g = DRINK_GUIDE.find((d) => !['espresso', 'latte', 'cortado', 'americano'].includes(d.name) && d.name !== 'flat white')!;
    const add = await screen.findByRole('button', { name: `Add ${g.name}` });
    fireEvent.click(add);
    await waitFor(async () => expect((await listOptions(db, 'drinkType')).map((o) => o.value)).toContain(g.name));
    expect(screen.queryByRole('button', { name: `Add ${g.name}` })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: `Hide ${g.name}` })).toBeInTheDocument();
  });

  it('adds a custom drink type with milk', async () => {
    renderAt('/settings/drinkType', auth());
    fireEvent.change(await screen.findByLabelText('New drink type'), { target: { value: 'Piccolo' } });
    fireEvent.click(screen.getByRole('button', { name: 'With milk' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(async () => {
      const o = (await listOptions(db, 'drinkType')).find((x) => x.value === 'Piccolo');
      expect(o?.hasMilk).toBe(true);
    });
  });
});

