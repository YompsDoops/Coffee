import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { JournalDB } from '../../db/db';
import { listCupboard } from '../../db/collections';
import { guideTitle } from '../../guide/guideText';
import { addBean, addDrink, daysAgo, testDb } from '../../test/journal';
import { BeanEdit } from './BeanEdit';
import { Cupboard } from './Cupboard';
import { GuideEntry } from './GuideEntry';
import { LogDrink } from './LogDrink';

let db: JournalDB;
beforeEach(async () => { db = await testDb('cupboard-test'); });
afterEach(() => vi.unstubAllGlobals());

function renderAt(path = '/cupboard') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/cupboard" element={<Cupboard db={db} />} />
        <Route path="/guide/:id" element={<GuideEntry db={db} />} />
        <Route path="/log" element={<LogDrink db={db} />} />
        <Route path="/beans/new" element={<BeanEdit db={db} />} />
        <Route path="/beans/:id" element={<p>bean page</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

const card = (name: string) => screen.getByRole('heading', { name }).closest('article') as HTMLElement;

describe('Cupboard', () => {
  it('cupboard shows best as and try for a bag', async () => {
    const geo = await addBean(db, { name: 'Geometry', roastDate: daysAgo(12), roasterNotes: 'chocolate, caramel' });
    await addDrink(db, { beanId: geo.id, drinkType: 'latte', rating: 4 });
    await addDrink(db, { beanId: geo.id, drinkType: 'latte', rating: 5 });
    await addDrink(db, { beanId: geo.id, drinkType: 'espresso', rating: 4 });
    await addBean(db, { name: 'Guji Hambela', roaster: 'Field Day Coffee' });
    await addBean(db, { name: 'Finished one', onHand: false });
    const items = await listCupboard(db);
    renderAt();

    await screen.findByRole('heading', { name: 'Geometry' });
    expect(screen.getByText('2 bags')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Finished one' })).not.toBeInTheDocument();

    const g = within(card('Geometry'));
    expect(g.getByText('Onyx Coffee Lab')).toBeInTheDocument();
    expect(g.getByText('Roasted 12 days ago')).toBeInTheDocument();
    expect(g.getByText('Latte')).toBeInTheDocument();
    expect(g.getByText('★ 4.5 · 2×')).toBeInTheDocument();
    const tryG = items.find((i) => i.id === geo.id)!.tryNext;
    expect(g.getByRole('link', { name: guideTitle(tryG.name) }))
      .toHaveAttribute('href', `/guide/${encodeURIComponent(tryG.id)}?bean=${geo.id}`);

    const u = within(card('Guji Hambela'));
    expect(u.getByText('Not tried yet')).toBeInTheDocument();
    expect(u.queryByText(/Roasted/)).not.toBeInTheDocument();
  });

  it('cupboard rebuy switch saves', async () => {
    const geo = await addBean(db, { name: 'Geometry' });
    renderAt();
    const sw = await screen.findByRole('switch', { name: 'Would rebuy Geometry' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    fireEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'));
    expect((await db.beans.get(geo.id))!.wouldRebuy).toBe(true);
  });

  it('finished removes bag from cupboard', async () => {
    const geo = await addBean(db, { name: 'Geometry' });
    renderAt();
    fireEvent.click(await screen.findByRole('button', { name: 'Finished Geometry' }));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Geometry' })).not.toBeInTheDocument());
    expect((await db.beans.get(geo.id))!.onHand).toBe(false);
    expect(screen.getByText('Nothing in the cupboard. Add the bags you have at home.')).toBeInTheDocument();
    const toast = screen.getByRole('status');
    expect(toast).toHaveTextContent('Geometry finished');
    fireEvent.click(within(toast).getByRole('button', { name: 'Undo' }));
    await screen.findByRole('heading', { name: 'Geometry' });
    expect((await db.beans.get(geo.id))!.onHand).toBe(true);
  });

  it('try opens guide entry and log this prefills', async () => {
    const geo = await addBean(db, { name: 'Geometry', roasterNotes: 'chocolate, caramel' });
    const [item] = await listCupboard(db);
    renderAt();
    fireEvent.click(await screen.findByRole('link', { name: guideTitle(item.tryNext.name) }));

    expect(await screen.findByRole('heading', { level: 1, name: guideTitle(item.tryNext.name) })).toBeInTheDocument();
    expect(screen.getByText(item.tryNext.description)).toBeInTheDocument();
    expect(screen.getByText('Why it suits Geometry')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual(expect.arrayContaining(item.tryNext.howTo));

    const logThis = screen.getByRole('link', { name: 'Log this with Geometry' });
    expect(logThis).toHaveAttribute('href', `/log?bean=${geo.id}&type=${encodeURIComponent(item.tryNext.name)}`);
    fireEvent.click(logThis);
    expect(await screen.findByRole('button', { name: 'Save to journal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: guideTitle(item.tryNext.name) })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('heading', { name: 'Geometry' })).toBeInTheDocument();
  });

  it('guide entry without a bean has no why box and says Log this', async () => {
    renderAt(`/guide/${encodeURIComponent('guide:espresso tonic')}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Espresso tonic' })).toBeInTheDocument();
    expect(screen.queryByText(/Why it suits/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Log this' })).toHaveAttribute('href', `/log?type=${encodeURIComponent('espresso tonic')}`);
  });

  it('add a bag saves a new bean in the cupboard', async () => {
    renderAt();
    fireEvent.click(await screen.findByRole('link', { name: 'Add a bag' }));
    fireEvent.change(await screen.findByRole('combobox', { name: 'Roaster' }), { target: { value: 'Onyx Coffee Lab' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Bean name' }), { target: { value: 'Monarch' } });
    expect(screen.getByRole('switch', { name: 'In my cupboard' })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Save bean' }));
    await screen.findByText('bean page');
    const beans = (await db.beans.toArray()).filter((b) => b.name === 'Monarch');
    expect(beans).toHaveLength(1);
    expect(beans[0].onHand).toBe(true);
  });
});
