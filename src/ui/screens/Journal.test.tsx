import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeDb, type JournalDB } from '../../db/db';
import { findOrCreatePlace, findOrCreateRoaster, saveBean, saveDrink, type DrinkInput } from '../../db/repo';
import { ensureSeeds, HOME_PLACE_ID } from '../../db/seeds';
import type { Auth } from '../../sync/auth';
import { SyncProvider } from '../../sync/SyncProvider';
import { fakeAuth } from '../../test/fakes';
import { Journal } from './Journal';

let db: JournalDB;
beforeEach(async () => {
  db = makeDb(`journal-test-${crypto.randomUUID()}`);
  await ensureSeeds(db);
  let i = 0;
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: vi.fn(() => `blob:test-${i++}`),
    revokeObjectURL: vi.fn(),
  }));
});
afterEach(() => vi.unstubAllGlobals());

const sliders = { acidity: null, sweetness: null, body: null, bitterness: null };
const drink = (o: Partial<DrinkInput>) =>
  saveDrink(db, { at: Date.now(), placeId: HOME_PLACE_ID, drinkType: 'espresso', beanId: null, sliders,
    flavourTags: [], notes: '', rating: 4, ...o });

/** A local time `daysAgo` days before today at hh:mm. */
const at = (daysAgo: number, hh: number, mm: number) => {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hh, mm, 0, 0);
  return d.getTime();
};
const weekday = (t: number) => new Date(t).toLocaleDateString('en-GB', { weekday: 'long' });
const dayMonth = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

function LogProbe() {
  return <p>editing {useParams().id}</p>;
}

function renderJournal(auth: Auth = fakeAuth({ configured: false, valid: false })) {
  return render(
    <SyncProvider db={db} auth={auth}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<Journal />} />
          <Route path="/log/:id" element={<LogProbe />} />
        </Routes>
      </MemoryRouter>
    </SyncProvider>,
  );
}

const headings = (c: HTMLElement) => [...c.querySelectorAll('.dayh')].map((h) => h.textContent);
const entryTypes = (c: HTMLElement) => [...c.querySelectorAll('.page .t')].map((t) => t.textContent);

async function seedDiary() {
  const onyx = await findOrCreateRoaster(db, 'Onyx Coffee Lab');
  const northline = await findOrCreateRoaster(db, 'Northline Roasters');
  const cafe = await findOrCreatePlace(db, 'Northline Roasters', northline.id);
  const fern = await findOrCreatePlace(db, 'Little Fern');
  const geo = await saveBean(db, {
    roasterId: onyx.id, name: 'Geometry', origin: 'Ethiopia', process: 'washed', roastLevel: 'light',
    roasterNotes: '', photoIds: [], wouldRebuy: true,
  });
  const gesha = await saveBean(db, {
    roasterId: northline.id, name: 'La Palma Gesha', origin: 'Colombia', process: 'washed', roastLevel: 'light',
    roasterNotes: '', photoIds: [], wouldRebuy: true,
  });
  await db.photoBlobs.put({ id: 'cup1', blob: new Blob(['x'], { type: 'image/jpeg' }) });
  const latte = await drink({
    at: at(0, 7, 48), drinkType: 'latte', beanId: geo.id, rating: 4.5, photoId: 'cup1',
    notes: 'Like a chocolate-covered strawberry.', flavourTags: ['berry', 'chocolate', 'jasmine', 'caramel'],
  });
  await drink({ at: at(0, 12, 30), drinkType: 'espresso', beanId: gesha.id, placeId: cafe.id, rating: 5 });
  await drink({ at: at(1, 8, 5), drinkType: 'flat white', beanId: geo.id, rating: 4, flavourTags: ['caramel'] });
  await drink({
    at: at(3, 11, 5), drinkType: 'latte', placeId: fern.id, unknownBeanLabel: 'House espresso', rating: 3.5,
    notes: "Fine. Wouldn't go back for it.",
  });
  await drink({ at: at(4, 19, 40), drinkType: 'americano', rating: 3 });
  return { latte };
}

describe('Journal', () => {
  it('Journal: shows empty state', async () => {
    const { container } = renderJournal();
    expect(await screen.findByText(/No drinks yet/)).toHaveTextContent('No drinks yet. Had something great? Log it.');
    expect(container.querySelector('.page')).toBeNull();
    expect(screen.getByRole('link', { name: /log a drink/i })).toHaveAttribute('href', '/log');
  });

  it('Journal: lists drinks newest first grouped by day', async () => {
    const { latte } = await seedDiary();
    const { container } = renderJournal();
    await waitFor(() => expect(container.querySelectorAll('.page')).toHaveLength(5));

    expect(entryTypes(container)).toEqual(['Espresso', 'Latte', 'Flat white', 'Latte', 'Americano']);
    expect(headings(container)).toEqual([
      `${weekday(at(0, 9, 0))}${dayMonth(at(0, 9, 0))} · Today`,
      `${weekday(at(1, 9, 0))}${dayMonth(at(1, 9, 0))} · Yesterday`,
      `${weekday(at(3, 9, 0))}${dayMonth(at(3, 9, 0))}`,
      `${weekday(at(4, 9, 0))}${dayMonth(at(4, 9, 0))}`,
    ]);

    const [espresso, todayLatte, flatWhite, houseLatte, americano] = [...container.querySelectorAll('.page')] as HTMLElement[];
    // time + place, rating
    expect(espresso.querySelector('.top')).toHaveTextContent('12:30 · Northline Roasters');
    expect(espresso.querySelector('.top')).toHaveTextContent('5');
    expect(todayLatte.querySelector('.top')).toHaveTextContent('7:48 · Home');
    expect(todayLatte.querySelector('.top')).toHaveTextContent('4.5');
    expect(americano.querySelector('.top')).toHaveTextContent('19:40 · Home');
    // bean + roaster, roaster hidden when it is the place
    expect(todayLatte.querySelector('.b')).toHaveTextContent('Geometry · Onyx Coffee Lab');
    expect(espresso.querySelector('.b')).toHaveTextContent(/^La Palma Gesha$/);
    expect(houseLatte.querySelector('.b')).toHaveTextContent(/^House espresso$/);
    expect(americano.querySelector('.b')).toHaveTextContent(/^Unknown bean$/);
    // bean covers: generated print for known beans, a "?" for unknown
    expect(todayLatte.querySelector('.thumb svg.art')).not.toBeNull();
    expect(americano.querySelector('.thumb.none')).toHaveTextContent('?');
    // up to 3 tags
    expect([...todayLatte.querySelectorAll('.tag')].map((t) => t.textContent)).toEqual(['berry', 'chocolate', 'jasmine']);
    expect(flatWhite.querySelectorAll('.tag')).toHaveLength(1);
    expect(espresso.querySelector('.tags')).toBeNull();
    // drink photo only when photoId is set
    await waitFor(() => expect(todayLatte.querySelector('.photo img')).toHaveAttribute('src', expect.stringMatching(/^blob:/)));
    expect(espresso.querySelector('.photo')).toBeNull();

    // tap → edit
    fireEvent.click(todayLatte);
    expect(await screen.findByText(`editing ${latte.id}`)).toBeInTheDocument();
  });

  it('Journal: shows notes in handwriting class only when present', async () => {
    await seedDiary();
    await drink({ at: at(0, 6, 0), notes: '   ' });
    const { container } = renderJournal();
    await waitFor(() => expect(container.querySelectorAll('.page')).toHaveLength(6));
    const hand = [...container.querySelectorAll('.hand')].map((h) => h.textContent);
    expect(hand).toEqual(['Like a chocolate-covered strawberry.', "Fine. Wouldn't go back for it."]);
    for (const page of container.querySelectorAll('.page')) {
      const n = page.querySelectorAll('.hand').length;
      expect(n).toBeLessThanOrEqual(1);
    }
  });

  it('Journal: search filters list', async () => {
    await seedDiary();
    const { container } = renderJournal();
    await waitFor(() => expect(container.querySelectorAll('.page')).toHaveLength(5));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'gesha' } });
    await waitFor(() => expect(entryTypes(container)).toEqual(['Espresso']));
    expect(headings(container)).toHaveLength(1);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: 'zzz' } });
    expect(await screen.findByText('Nothing matches “zzz”.')).toBeInTheDocument();
    expect(screen.queryByText(/No drinks yet/)).toBeNull();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search' }), { target: { value: '' } });
    await waitFor(() => expect(container.querySelectorAll('.page')).toHaveLength(5));
  });

  it('shows the month and drink count in the top bar', async () => {
    await seedDiary();
    renderJournal();
    expect(await screen.findByText('5 drinks')).toBeInTheDocument();
    expect(screen.getByText(new Date().toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }))).toBeInTheDocument();
  });

  it('shows the sync banner under the search box', async () => {
    await drink({ at: at(0, 8, 0) });
    await drink({ at: at(0, 9, 0) });
    const { container } = renderJournal(fakeAuth({ configured: true, valid: false, signedInBefore: true }));
    const btn = await screen.findByRole('button', { name: 'Tap to sync · 2 unsynced' });
    const search = container.querySelector('.search')!;
    expect(search.compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(container.querySelector('.journal-list')!).queryByRole('button')).toBeNull();
  });
});
