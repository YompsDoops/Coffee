import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JournalDB } from '../../db/db';
import type { Decoder } from '../../photos/resize';
import { addBean, addDrink, testDb } from '../../test/journal';
import { BeanDetail } from './BeanDetail';
import { BeanEdit } from './BeanEdit';

let db: JournalDB;
beforeEach(async () => { db = await testDb('bean-test'); });
afterEach(() => vi.unstubAllGlobals());

const okDecoder: Decoder = {
  decode: async () => ({ width: 800, height: 1000, draw: async () => new Blob(['jpeg'], { type: 'image/jpeg' }) }),
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={['/cupboard', path]} initialIndex={1}>
      <Routes>
        <Route path="/cupboard" element={<p>cupboard page</p>} />
        <Route path="/beans/:id" element={<BeanDetail db={db} decoder={okDecoder} />} />
        <Route path="/beans/:id/edit" element={<BeanEdit db={db} decoder={okDecoder} />} />
        <Route path="/log/:id" element={<p>drink page</p>} />
        <Route path="/guide/:id" element={<p>guide page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function geometry() {
  return addBean(db, {
    name: 'Geometry', origin: 'Ethiopia & Colombia', process: 'washed', roastLevel: 'medium-light',
    roastDate: '2025-11-27', roasterNotes: 'berry, chocolate, jasmine', whereToBuy: 'https://onyxcoffeelab.com/geometry',
    wouldRebuy: true,
  });
}

describe('BeanDetail', () => {
  it('shows the bean page', async () => {
    const geo = await geometry();
    const d1 = await addDrink(db, { beanId: geo.id, drinkType: 'latte', rating: 4.5, flavourTags: ['berry', 'stone fruit'],
      sliders: { acidity: 6, sweetness: 8, body: 6, bitterness: 2 } });
    await addDrink(db, { beanId: geo.id, drinkType: 'espresso', rating: 4, flavourTags: ['berry'],
      sliders: { acidity: 7, sweetness: 7, body: null, bitterness: 3 } });
    renderAt(`/beans/${geo.id}`);

    expect(await screen.findByRole('heading', { level: 1, name: 'Geometry' })).toBeInTheDocument();
    expect(screen.getByText('Onyx Coffee Lab')).toBeInTheDocument();
    expect(screen.getByText('Ethiopia & Colombia')).toBeInTheDocument();
    expect(screen.getByText('Medium-light')).toBeInTheDocument();
    expect(screen.getByText('27 Nov 2025')).toBeInTheDocument();
    expect(screen.getByText('No photo yet, so it gets a print. Add one and it becomes the cover.')).toBeInTheDocument();
    const buy = screen.getByRole('link', { name: /Where to buy/ });
    expect(buy).toHaveAttribute('href', 'https://onyxcoffeelab.com/geometry');
    expect(buy).toHaveAttribute('target', '_blank');
    expect(buy).toHaveTextContent('onyxcoffeelab.com');
    expect(screen.getByRole('heading', { name: 'Roaster’s notes' }).parentElement).toHaveTextContent('berrychocolatejasmine');
    expect(screen.getByRole('heading', { name: 'Your notes' }).parentElement).toHaveTextContent('berrystone fruit');
    expect(screen.getByText('2 drinks · 4.3 avg')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /acidity 6\.5, sweetness 7\.5, body 6, bitterness 2\.5/ })).toBeInTheDocument();
    const drinks = within(screen.getByRole('list', { name: 'Drinks with this bean' })).getAllByRole('link');
    expect(drinks.map((a) => a.querySelector('.t')!.textContent)).toEqual(['Espresso', 'Latte']);
    fireEvent.click(drinks[1]);
    await screen.findByText('drink page');
    expect(d1.id).toBeTruthy();
  });

  it('bean detail in-my-cupboard switch', async () => {
    const geo = await geometry();
    renderAt(`/beans/${geo.id}`);
    const sw = await screen.findByRole('switch', { name: 'In my cupboard' });
    expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(sw).toHaveTextContent('You have a bag at home');
    fireEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'false'));
    expect(sw).toHaveTextContent('Not at home right now');
    expect((await db.beans.get(geo.id))!.onHand).toBe(false);
    fireEvent.click(screen.getByRole('switch', { name: 'Would rebuy' }));
    await waitFor(async () => expect((await db.beans.get(geo.id))!.wouldRebuy).toBe(false));
  });

  it('delete bean keeps drinks as unknown', async () => {
    const geo = await geometry();
    const d1 = await addDrink(db, { beanId: geo.id, drinkType: 'latte' });
    const d2 = await addDrink(db, { beanId: geo.id, drinkType: 'espresso' });
    renderAt(`/beans/${geo.id}`);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete bean' }));
    expect(screen.getByText("Delete this bean? Its 2 drinks will be kept as 'unknown bean'.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    await screen.findByText('cupboard page');
    expect((await db.beans.get(geo.id))!.deletedAt).not.toBeNull();
    for (const d of [d1, d2]) {
      const after = (await db.drinks.get(d.id))!;
      expect(after.beanId).toBeNull();
      expect(after.unknownBeanLabel).toBe('Onyx Coffee Lab Geometry');
      expect(after.deletedAt).toBeNull();
    }
  });

  it('adds a bag photo from the bean page and it becomes the cover', async () => {
    const geo = await geometry();
    renderAt(`/beans/${geo.id}`);
    const input = await screen.findByLabelText('Add a bag photo');
    fireEvent.change(input, { target: { files: [new File(['x'], 'bag.jpg', { type: 'image/jpeg' })] } });
    await waitFor(async () => expect((await db.beans.get(geo.id))!.photoIds).toHaveLength(1));
    expect(await screen.findByText('1 bag photo · the first is the cover')).toBeInTheDocument();
  });

  it('says so when the bean is not in the journal', async () => {
    renderAt('/beans/nope');
    expect(await screen.findByText(/That bean is not in your journal/)).toBeInTheDocument();
  });
});

describe('BeanEdit', () => {
  it('edits every field and saves', async () => {
    const geo = await geometry();
    renderAt(`/beans/${geo.id}/edit`);
    const name = await screen.findByRole('textbox', { name: 'Bean name' });
    expect(name).toHaveValue('Geometry');
    expect(screen.getByRole('combobox', { name: 'Roaster' })).toHaveValue('Onyx Coffee Lab');
    fireEvent.change(screen.getByRole('combobox', { name: 'Roaster' }), { target: { value: 'Northline Roasters' } });
    fireEvent.change(name, { target: { value: 'Geometry Blend' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Origin' }), { target: { value: 'Colombia' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Variety' }), { target: { value: 'Caturra' } });
    fireEvent.click(screen.getByRole('button', { name: 'Natural' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    fireEvent.change(screen.getByLabelText('Roast date'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Roaster’s notes' }), { target: { value: 'cocoa, plum' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Where to buy' }), { target: { value: 'northline.example' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Your notes' }), { target: { value: 'Great as a flat white' } });
    fireEvent.click(screen.getByRole('switch', { name: 'In my cupboard' }));
    fireEvent.click(screen.getByRole('switch', { name: 'Would rebuy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save bean' }));
    await screen.findByRole('heading', { level: 1, name: 'Geometry Blend' });

    const saved = (await db.beans.get(geo.id))!;
    const roaster = await db.roasters.get(saved.roasterId);
    expect(roaster!.name).toBe('Northline Roasters');
    expect(saved).toMatchObject({
      name: 'Geometry Blend', origin: 'Colombia', variety: 'Caturra', process: 'natural', roastLevel: 'dark',
      roastDate: '2026-12-01', roasterNotes: 'cocoa, plum', whereToBuy: 'northline.example',
      personalNotes: 'Great as a flat white', onHand: false, wouldRebuy: false,
    });
  });

  it('adds, reorders and removes bag photos; the first is the cover', async () => {
    const geo = await geometry();
    await db.photoBlobs.put({ id: 'ph-old', blob: new Blob(['x'], { type: 'image/jpeg' }) });
    await db.beans.update(geo.id, { photoIds: ['ph-old'] });
    renderAt(`/beans/${geo.id}/edit`);
    const add = await screen.findByLabelText('Add a bag photo');
    fireEvent.change(add, { target: { files: [new File(['x'], 'new.jpg', { type: 'image/jpeg' })] } });
    const second = await screen.findByRole('button', { name: 'Make cover: bag photo 2' });
    fireEvent.click(second);
    expect(screen.queryByRole('button', { name: 'Make cover: bag photo 1' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove bag photo 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save bean' }));
    await screen.findByRole('heading', { level: 1, name: 'Geometry' });
    const ids = (await db.beans.get(geo.id))!.photoIds;
    expect(ids).toHaveLength(1);
    expect(ids[0]).not.toBe('ph-old');
    expect(await db.photoBlobs.get(ids[0])).toBeTruthy();
  });

  it('needs a roaster and a name', async () => {
    const geo = await geometry();
    renderAt(`/beans/${geo.id}/edit`);
    fireEvent.change(await screen.findByRole('textbox', { name: 'Bean name' }), { target: { value: '  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save bean' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Add the roaster and the bean name.');
    expect((await db.beans.get(geo.id))!.name).toBe('Geometry');
  });

  it('retry after a failed save reuses the bag photos already saved', async () => {
    const geo = await geometry();
    renderAt(`/beans/${geo.id}/edit`);
    const add = await screen.findByLabelText('Add a bag photo');
    fireEvent.change(add, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    fireEvent.change(add, { target: { files: [new File(['y'], 'b.jpg', { type: 'image/jpeg' })] } });
    const put = vi.spyOn(db.beans, 'put').mockRejectedValueOnce(new Error('disk full'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Save bean' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't save");
    expect(await db.photos.count()).toBe(2);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Save bean' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Save bean' }));
    await screen.findByRole('heading', { level: 1, name: 'Geometry' });
    expect(put).toHaveBeenCalledTimes(2);
    expect(await db.photos.count()).toBe(2);
    const ids = (await db.beans.get(geo.id))!.photoIds;
    expect(ids).toHaveLength(2);
    expect((await db.photos.toArray()).map((p) => p.id).sort()).toEqual([...ids].sort());
  });
});
