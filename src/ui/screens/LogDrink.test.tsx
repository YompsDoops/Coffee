import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeDb, type JournalDB } from '../../db/db';
import {
  findOrCreatePlace, findOrCreateRoaster, listDrinks, listOptions, saveBean, saveDrink, type DrinkInput,
} from '../../db/repo';
import { ensureSeeds, HOME_PLACE_ID } from '../../db/seeds';
import type { Decoder } from '../../photos/resize';
import { LogDrink } from './LogDrink';

let db: JournalDB;
beforeEach(async () => {
  db = makeDb(`log-test-${crypto.randomUUID()}`);
  await ensureSeeds(db);
  let i = 0;
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: vi.fn(() => `blob:test-${i++}`),
    revokeObjectURL: vi.fn(),
  }));
});
afterEach(() => vi.unstubAllGlobals());

const noSliders = { acidity: null, sweetness: null, body: null, bitterness: null };
const drink = (o: Partial<DrinkInput>) =>
  saveDrink(db, { at: Date.now(), placeId: HOME_PLACE_ID, drinkType: 'espresso', beanId: null, sliders: noSliders,
    flavourTags: [], notes: '', rating: 4, ...o });

async function geometry() {
  const onyx = await findOrCreateRoaster(db, 'Onyx Coffee Lab');
  return saveBean(db, {
    roasterId: onyx.id, name: 'Geometry', origin: 'Ethiopia', process: 'washed', roastLevel: 'light',
    roasterNotes: 'berry, chocolate, jasmine', photoIds: [], wouldRebuy: true,
  });
}

function renderLog(path = '/log', props: { decoder?: Decoder } = {}) {
  return render(
    <MemoryRouter initialEntries={['/', path]} initialIndex={1}>
      <Routes>
        <Route path="/" element={<p>journal home</p>} />
        <Route path="/log" element={<LogDrink db={db} {...props} />} />
        <Route path="/log/:id" element={<LogDrink db={db} {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

const saveButton = () => screen.findByRole('button', { name: 'Save to journal' });
const chip = (name: string) => screen.getByRole('button', { name });
const rate = (v: number) => fireEvent.click(screen.getByRole('radio', { name: `${v} stars` }));
const slide = (name: string, v: number) => fireEvent.change(screen.getByRole('slider', { name }), { target: { value: String(v) } });

async function save() {
  fireEvent.click(await saveButton());
  await screen.findByText('journal home');
}

async function pickPlace(name: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Change place' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Place' }), { target: { value: name } });
  fireEvent.click(screen.getByRole('option', { name: `+ Add “${name}”` }));
}

async function newBean(roaster: string, name: string) {
  fireEvent.click(screen.getByRole('button', { name: 'Change bean' }));
  fireEvent.click(screen.getByRole('option', { name: '+ New bean' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Roaster' }), { target: { value: roaster } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Bean name' }), { target: { value: name } });
}

describe('LogDrink', () => {
  it('save disabled until drink type and rating chosen', async () => {
    renderLog();
    const btn = await saveButton();
    expect(screen.getByRole('heading', { name: 'New drink' })).toBeInTheDocument();
    expect(btn).toBeDisabled();
    fireEvent.click(chip('Espresso'));
    expect(chip('Espresso')).toHaveAttribute('aria-pressed', 'true');
    expect(btn).toBeDisabled();
    rate(4);
    expect(btn).toBeEnabled();
  });

  it('logs a cortado at a new cafe with a new bean', async () => {
    renderLog();
    await saveButton();
    fireEvent.click(chip('Cortado'));
    await pickPlace('Onyx Coffee Lab');
    expect(screen.getByText('Onyx Coffee Lab')).toBeInTheDocument();
    await newBean('Onyx', 'Geometry');
    slide('Acidity', 6);
    fireEvent.click(screen.getByRole('button', { name: 'fruity' }));
    fireEvent.click(screen.getByRole('button', { name: 'berry' }));
    expect(screen.getByRole('button', { name: 'berry' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.change(screen.getByRole('textbox', { name: 'Notes' }), { target: { value: '  Jammy, like strawberry jam. ' } });
    rate(4.5);
    await save();

    const drinks = await listDrinks(db);
    expect(drinks).toHaveLength(1);
    const d = drinks[0];
    expect(d).toMatchObject({
      drinkType: 'cortado', placeName: 'Onyx Coffee Lab', beanName: 'Geometry', roasterName: 'Onyx',
      sliders: { acidity: 6, sweetness: null, body: null, bitterness: null },
      flavourTags: ['berry'], notes: 'Jammy, like strawberry jam.', rating: 4.5,
    });
    const place = await db.places.get(d.placeId);
    expect(place?.kind).toBe('cafe');
    const bean = await db.beans.get(d.beanId!);
    expect(bean).toMatchObject({
      origin: '', process: 'unknown', roastLevel: 'unknown', roasterNotes: '', wouldRebuy: false, photoIds: [],
    });
  });

  it('milk field shown only for milk drinks', async () => {
    renderLog();
    await saveButton();
    fireEvent.click(chip('Espresso'));
    expect(screen.queryByRole('group', { name: 'Milk' })).toBeNull();
    fireEvent.click(chip('Latte'));
    const milk = screen.getByRole('group', { name: 'Milk' });
    fireEvent.click(within(milk).getByRole('button', { name: 'Oat' }));
    rate(4);
    await save();
    expect((await listDrinks(db))[0]).toMatchObject({ drinkType: 'latte', milk: 'oat' });
  });

  it('milk is not saved when the final drink type has no milk', async () => {
    renderLog();
    await saveButton();
    fireEvent.click(chip('Latte'));
    fireEvent.click(chip('Oat'));
    fireEvent.click(chip('Espresso'));
    rate(3);
    await save();
    expect((await listDrinks(db))[0].milk).toBeUndefined();
  });

  it('unknown bean saves with label', async () => {
    renderLog();
    await saveButton();
    fireEvent.click(chip('Espresso'));
    fireEvent.click(screen.getByRole('button', { name: 'Change bean' }));
    fireEvent.click(screen.getByRole('option', { name: 'Unknown bean' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Bean label' }), { target: { value: 'house espresso' } });
    rate(3.5);
    await save();
    expect((await listDrinks(db))[0]).toMatchObject({ beanId: null, unknownBeanLabel: 'house espresso' });
  });

  it('picks an existing bean from the picker', async () => {
    const geo = await geometry();
    renderLog();
    await saveButton();
    fireEvent.click(chip('Espresso'));
    fireEvent.click(screen.getByRole('button', { name: 'Change bean' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Bean' }), { target: { value: 'geo' } });
    fireEvent.click(screen.getByRole('option', { name: 'Geometry · Onyx Coffee Lab' }));
    expect(screen.getByRole('heading', { name: 'Geometry' })).toBeInTheDocument();
    expect(screen.getByText('chocolate')).toBeInTheDocument(); // roaster's notes as tags
    rate(4);
    await save();
    expect((await listDrinks(db))[0].beanId).toBe(geo.id);
  });

  it('untouched sliders save as null; tapping a name clears it', async () => {
    renderLog();
    await saveButton();
    fireEvent.click(chip('Espresso'));
    expect(within(screen.getByTestId('slider-body')).getByText('–')).toBeInTheDocument();
    slide('Body', 5);
    expect(within(screen.getByTestId('slider-body')).getByText('5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear body' }));
    expect(within(screen.getByTestId('slider-body')).getByText('–')).toBeInTheDocument();
    rate(4);
    await save();
    expect((await listDrinks(db))[0].sliders).toEqual(noSliders);
  });

  it('radar follows the sliders', async () => {
    renderLog();
    await saveButton();
    const table = screen.getByRole('table', { name: /taste/i });
    expect(within(table).getByRole('row', { name: /acidity/i })).toHaveTextContent('–');
    slide('Acidity', 7);
    expect(within(table).getByRole('row', { name: /acidity/i })).toHaveTextContent('7');
  });

  it('photo failure still saves drink and shows message', async () => {
    const failing: Decoder = { decode: async () => { throw new Error('not an image'); } };
    renderLog('/log', { decoder: failing });
    await saveButton();
    fireEvent.click(chip('Espresso'));
    const file = new File(['x'], 'cup.jpg', { type: 'image/jpeg' });
    fireEvent.change(screen.getByLabelText('Add a photo'), { target: { files: [file] } });
    expect(await screen.findByRole('img', { name: 'Your photo of the drink' })).toBeInTheDocument();
    rate(4);
    fireEvent.click(await saveButton());
    expect(await screen.findByText("Couldn't read that photo — saved without it.")).toBeInTheDocument();
    const drinks = await listDrinks(db);
    expect(drinks).toHaveLength(1);
    expect(drinks[0].photoId ?? null).toBeNull();
    expect(await db.photos.count()).toBe(0);
  });

  it('saves a drink photo when it can be read', async () => {
    const ok: Decoder = {
      decode: async () => ({ width: 10, height: 10, draw: async () => new Blob(['j'], { type: 'image/jpeg' }) }),
    };
    renderLog('/log', { decoder: ok });
    await saveButton();
    fireEvent.click(chip('Espresso'));
    fireEvent.change(screen.getByLabelText('Add a photo'), { target: { files: [new File(['x'], 'c.jpg')] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Remove photo' }));
    expect(screen.queryByRole('img', { name: 'Your photo of the drink' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Add a photo'), { target: { files: [new File(['x'], 'c.jpg')] } });
    rate(4);
    await save();
    const [d] = await listDrinks(db);
    expect(d.photoId).toBeTruthy();
    expect(await db.photos.get(d.photoId!)).toBeTruthy();
  });

  it('edit loads existing drink and delete removes it', async () => {
    const cafe = await findOrCreatePlace(db, 'Little Fern');
    const d = await drink({
      drinkType: 'latte', milk: 'oat', placeId: cafe.id, rating: 3.5, notes: 'silky',
      sliders: { ...noSliders, acidity: 4 }, flavourTags: ['caramel'], at: new Date(2026, 11, 1, 8, 42).getTime(),
    });
    const { unmount } = renderLog(`/log/${d.id}`);
    expect(await screen.findByRole('heading', { name: 'Edit drink' })).toBeInTheDocument();
    await waitFor(() => expect(chip('Latte')).toHaveAttribute('aria-pressed', 'true'));
    expect(chip('Oat')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('Little Fern')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue('silky');
    expect(screen.getByRole('slider', { name: 'Acidity' })).toHaveValue('4');
    expect(screen.getByRole('button', { name: 'caramel' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('radio', { name: '3.5 stars' })).toBeChecked();
    rate(4);
    await save();
    const after = await listDrinks(db);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ id: d.id, rating: 4, at: d.at, notes: 'silky', milk: 'oat', placeId: cafe.id });
    unmount();

    renderLog(`/log/${d.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete drink' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    await screen.findByText('journal home');
    expect(await listDrinks(db)).toHaveLength(0);
  });

  it('new drink has no delete; a missing drink says so', async () => {
    const { unmount } = renderLog();
    await saveButton();
    expect(screen.queryByRole('button', { name: 'Delete drink' })).toBeNull();
    unmount();
    renderLog('/log/nope');
    expect(await screen.findByText('That drink is not in your journal.')).toBeInTheDocument();
  });

  it('defaults to the last place and drink type used', async () => {
    const cafe = await findOrCreatePlace(db, 'Little Fern');
    await drink({ drinkType: 'flat white', placeId: cafe.id, at: Date.now() - 1000 });
    renderLog();
    await saveButton();
    await waitFor(() => expect(chip('Flat white')).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByText('Little Fern')).toBeInTheDocument();
    expect(screen.getByText('Café · last used')).toBeInTheDocument();
  });

  it('prefill from guide selects bean and drink type', async () => {
    const geo = await geometry();
    await drink({ drinkType: 'espresso' });
    const { unmount } = renderLog(`/log?bean=${geo.id}&type=gibraltar`);
    await saveButton();
    await waitFor(() => expect(chip('Gibraltar')).toHaveAttribute('aria-pressed', 'true'));
    expect(chip('Espresso')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('heading', { name: 'Geometry' })).toBeInTheDocument();
    unmount();

    // A guide drink that is not yet one of the owner's drink types is added on save.
    renderLog(`/log?bean=${geo.id}&type=${encodeURIComponent('cuban cortadito')}`);
    await saveButton();
    await waitFor(() => expect(chip('Cuban cortadito')).toHaveAttribute('aria-pressed', 'true'));
    expect(screen.getByRole('group', { name: 'Milk' })).toBeInTheDocument(); // guide says it has milk
    rate(4.5);
    await save();
    const types = (await listOptions(db, 'drinkType')).map((o) => o.value);
    expect(types).toContain('cuban cortadito');
    const latest = (await listDrinks(db))[0];
    expect(latest).toMatchObject({ drinkType: 'cuban cortadito', beanId: geo.id });
  });

  it('new bean logged at home goes in the cupboard; at a cafe it does not', async () => {
    const { unmount } = renderLog();
    await saveButton();
    expect(screen.getByText('Home')).toBeInTheDocument();
    fireEvent.click(chip('Espresso'));
    await newBean('Onyx', 'Geometry');
    rate(4);
    await save();
    unmount();

    renderLog();
    await saveButton();
    await pickPlace('Little Fern');
    await newBean('Onyx', 'Monarch');
    rate(4);
    await save();

    const beans = await db.beans.toArray();
    expect(beans.find((b) => b.name === 'Geometry')?.onHand).toBe(true);
    expect(beans.find((b) => b.name === 'Monarch')?.onHand).toBe(false);
    expect(await db.roasters.count()).toBe(1); // "Onyx" reused, not duplicated
  });

  it('new bean needs a roaster and a name', async () => {
    renderLog();
    await saveButton();
    fireEvent.click(chip('Espresso'));
    fireEvent.click(screen.getByRole('button', { name: 'Change bean' }));
    fireEvent.click(screen.getByRole('option', { name: '+ New bean' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Bean name' }), { target: { value: 'Geometry' } });
    rate(4);
    fireEvent.click(await saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Add the roaster');
    expect(await listDrinks(db)).toHaveLength(0);
  });

  it('adds a custom flavour tag', async () => {
    renderLog();
    await saveButton();
    fireEvent.click(chip('Espresso'));
    fireEvent.click(screen.getByRole('button', { name: '+ Add' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'New flavour' }), { target: { value: 'Rhubarb' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add flavour' }));
    expect(await screen.findByRole('button', { name: 'Rhubarb' })).toHaveAttribute('aria-pressed', 'true');
    rate(4);
    await save();
    expect((await listDrinks(db))[0].flavourTags).toEqual(['Rhubarb']);
    const opts = await listOptions(db, 'flavourTag');
    expect(opts.find((o) => o.value === 'Rhubarb')).toMatchObject({ parent: 'other', hidden: false });
  });

  it('close goes back to the previous screen', async () => {
    vi.stubGlobal('confirm', vi.fn(() => { throw new Error('should not ask'); }));
    renderLog();
    await saveButton();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('journal home')).toBeInTheDocument();
    expect(await listDrinks(db)).toHaveLength(0);
  });

  it('retry after a failed save reuses the bean and photos already created', async () => {
    const ok: Decoder = {
      decode: async () => ({ width: 10, height: 10, draw: async () => new Blob(['j'], { type: 'image/jpeg' }) }),
    };
    renderLog('/log', { decoder: ok });
    await saveButton();
    fireEvent.click(chip('Espresso'));
    await newBean('Onyx', 'Geometry');
    fireEvent.change(screen.getByLabelText('Bag photo'), { target: { files: [new File(['b'], 'bag.jpg')] } });
    fireEvent.change(screen.getByLabelText('Add a photo'), { target: { files: [new File(['x'], 'cup.jpg')] } });
    rate(4);
    const put = vi.spyOn(db.drinks, 'put').mockRejectedValueOnce(new Error('disk full'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fireEvent.click(await saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save");
    expect(await db.beans.count()).toBe(1);
    expect(await db.photos.count()).toBe(2);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Save to journal' })).toBeEnabled());
    await save();
    expect(put).toHaveBeenCalledTimes(2);
    expect(await db.beans.count()).toBe(1);
    expect(await db.photos.count()).toBe(2);
    const [d] = await listDrinks(db);
    const bean = (await db.beans.toArray())[0];
    expect(d.beanId).toBe(bean.id);
    expect(bean.photoIds).toHaveLength(1);
    expect(d.photoId).toBeTruthy();
    expect(d.photoId).not.toBe(bean.photoIds[0]);
  });

  it('close with nothing entered leaves at once; with changes it asks first', async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    renderLog();
    await saveButton();
    fireEvent.click(chip('Espresso'));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(confirm).toHaveBeenCalledWith('Discard this drink?');
    expect(screen.getByRole('heading', { name: 'New drink' })).toBeInTheDocument();
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('journal home')).toBeInTheDocument();
    expect(await listDrinks(db)).toHaveLength(0);
  });

  it('close on an unchanged edit does not ask', async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('confirm', confirm);
    const d = await drink({ notes: 'kept' });
    renderLog(`/log/${d.id}`);
    await saveButton();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(await screen.findByText('journal home')).toBeInTheDocument();
    expect(confirm).not.toHaveBeenCalled();
  });
});
