import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JournalDB } from '../../db/db';
import { addFavourite, listFavourites } from '../../db/collections';
import type { Bean } from '../../db/schema';
import { addBean, addDrink, testDb } from '../../test/journal';
import { HallOfFame } from './HallOfFame';

let db: JournalDB;
beforeEach(async () => { db = await testDb('fame-test'); });
afterEach(() => vi.unstubAllGlobals());

function renderFame() {
  return render(
    <MemoryRouter initialEntries={['/fame']}>
      <Routes>
        <Route path="/fame" element={<HallOfFame db={db} />} />
        <Route path="/beans/:id" element={<p>bean page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const ranking = () => screen.getByRole('list', { name: 'My ranking' });
const rankedTitles = () => within(ranking()).getAllByRole('listitem').map((li) => li.querySelector('.t')!.textContent + ' ' + li.querySelector('.m')!.textContent);

async function threeFavourites() {
  const a = await addBean(db, { name: 'Geometry' });
  const b = await addBean(db, { name: 'Gesha' });
  for (const [bean, type] of [[a, 'latte'], [b, 'espresso'], [a, 'cortado']] as [Bean, string][]) {
    await addDrink(db, { beanId: bean.id, drinkType: type, rating: 4.5 });
    await addFavourite(db, type, bean.id);
  }
  return { a, b };
}

describe('HallOfFame', () => {
  it('hall of fame move up reorders my ranking', async () => {
    await threeFavourites();
    renderFame();
    await screen.findByRole('list', { name: 'My ranking' });
    expect(rankedTitles()).toEqual(['Latte with Geometry', 'Espresso with Gesha', 'Cortado with Geometry']);

    fireEvent.click(screen.getByRole('button', { name: 'Move Cortado with Geometry' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move up' }));
    await waitFor(() => expect(rankedTitles()).toEqual(['Latte with Geometry', 'Cortado with Geometry', 'Espresso with Gesha']));
    expect((await listFavourites(db)).map((f) => f.drinkType)).toEqual(['latte', 'cortado', 'espresso']);

    // the arrow keys on the focused handle move it too
    fireEvent.keyDown(screen.getByRole('button', { name: 'Move Cortado with Geometry' }), { key: 'ArrowUp' });
    await waitFor(() => expect(rankedTitles()[0]).toBe('Cortado with Geometry'));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Move Latte with Geometry' }), { key: 'ArrowDown' });
    await waitFor(() => expect(rankedTitles()).toEqual(['Cortado with Geometry', 'Espresso with Gesha', 'Latte with Geometry']));
  });

  it('dragging the handle moves a favourite and saves once on drop', async () => {
    await threeFavourites();
    renderFame();
    await screen.findByRole('list', { name: 'My ranking' });
    // jsdom has no layout: rows are 60px tall, stacked from y=0
    const rows = within(ranking()).getAllByRole('listitem');
    rows.forEach((li, i) => {
      li.getBoundingClientRect = () => ({ top: i * 60, height: 60, bottom: i * 60 + 60, left: 0, right: 360, width: 360, x: 0, y: i * 60, toJSON: () => ({}) });
    });
    const put = vi.spyOn(db.favourites, 'put');
    const handle = screen.getByRole('button', { name: 'Move Latte with Geometry' });
    fireEvent.pointerDown(handle, { pointerId: 1, clientY: 30, button: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientY: 100 });
    // once the row changes slot the browser may deliver the rest of the gesture elsewhere
    fireEvent.pointerMove(document.body, { pointerId: 1, clientY: 170 });
    expect(rankedTitles()).toEqual(['Espresso with Gesha', 'Cortado with Geometry', 'Latte with Geometry']);
    expect(within(ranking()).getAllByRole('listitem')[2]).toHaveClass('drag');
    expect(put).not.toHaveBeenCalled();
    fireEvent.pointerUp(document.body, { pointerId: 1, clientY: 170 });
    await waitFor(async () => expect((await listFavourites(db)).map((f) => f.drinkType)).toEqual(['espresso', 'cortado', 'latte']));
    expect(put).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: 'Move up' })).not.toBeInTheDocument();
    // the browser may send no click after a captured drag: the next tap must still open the buttons
    const again = screen.getByRole('button', { name: 'Move Latte with Geometry' });
    fireEvent.pointerDown(again, { pointerId: 2, clientY: 150, button: 0 });
    fireEvent.pointerUp(again, { pointerId: 2, clientY: 150 });
    fireEvent.click(again);
    expect(screen.getByRole('button', { name: 'Move up' })).toBeInTheDocument();
  });

  it('remove takes a favourite out of the ranking', async () => {
    await threeFavourites();
    renderFame();
    fireEvent.click(await screen.findByRole('button', { name: 'Move Espresso with Gesha' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(rankedTitles()).toEqual(['Latte with Geometry', 'Cortado with Geometry']));
  });

  it('add favourite only offers logged pairs', async () => {
    const a = await addBean(db, { name: 'Geometry' });
    const b = await addBean(db, { name: 'Gesha' });
    await addBean(db, { name: 'Never drunk' });
    await addDrink(db, { beanId: a.id, drinkType: 'latte', rating: 5 });
    await addDrink(db, { beanId: a.id, drinkType: 'espresso', rating: 4 });
    await addDrink(db, { beanId: b.id, drinkType: 'latte', rating: 3 });
    await addDrink(db, { beanId: null, drinkType: 'mocha', rating: 5, unknownBeanLabel: 'House' });
    await addFavourite(db, 'latte', a.id);
    renderFame();

    fireEvent.click(await screen.findByRole('button', { name: 'Add a favourite' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add a favourite' });
    const options = within(dialog).getAllByRole('button').filter((el) => el.classList.contains('pick'));
    expect(options.map((o) => o.querySelector('.t')!.textContent + ' ' + o.querySelector('.m')!.textContent))
      .toEqual(['Espresso with Geometry', 'Latte with Gesha']);
    fireEvent.click(options[1]);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(rankedTitles()).toEqual(['Latte with Geometry', 'Latte with Gesha']));
  });

  it('best beans ranked by score', async () => {
    const beans: Record<string, Bean> = {};
    for (const [name, rebuy] of [['Geometry', true], ['Gesha', false], ['Guji', false], ['Decaf', false], ['Unrated', false]] as const) {
      beans[name] = await addBean(db, { name, wouldRebuy: rebuy, roaster: name === 'Decaf' ? 'Field Day Coffee' : 'Onyx Coffee Lab' });
    }
    for (const [name, ratings] of [['Geometry', [4.5, 5]], ['Gesha', [4]], ['Guji', [4.5, 4.5, 4]], ['Decaf', [3, 3.5]]] as const) {
      for (const rating of ratings) await addDrink(db, { beanId: beans[name].id, rating });
    }
    renderFame();
    const podium = await screen.findByRole('list', { name: 'Top three beans' });
    const pods = within(podium).getAllByRole('link');
    expect(pods.map((p) => p.querySelector('h3')!.textContent)).toEqual(['Geometry', 'Guji', 'Gesha']);
    expect(pods[0]).toHaveTextContent('4.8 · 2 drinks');
    expect(within(pods[0]).getByText('Rebuy')).toBeInTheDocument();
    expect(within(pods[1]).queryByText('Rebuy')).not.toBeInTheDocument();
    expect(pods[0]).toHaveAttribute('href', `/beans/${beans.Geometry.id}`);

    const rest = within(screen.getByRole('list', { name: 'More beans' })).getAllByRole('link');
    expect(rest).toHaveLength(1);
    expect(rest[0]).toHaveTextContent('4');
    expect(rest[0]).toHaveTextContent('Decaf');
    expect(rest[0]).toHaveTextContent('Field Day Coffee · 2 drinks');
    expect(rest[0]).toHaveTextContent('3.3');
    expect(screen.queryByText('Unrated')).not.toBeInTheDocument();
  });

  it('shows the empty states', async () => {
    renderFame();
    expect(await screen.findByText("Rank the drinks you can't stop thinking about.")).toBeInTheDocument();
    expect(screen.getByText('Rate a few drinks and your best beans appear here.')).toBeInTheDocument();
  });
});
