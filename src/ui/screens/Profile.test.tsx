import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb, type JournalDB } from '../../db/db';
import { findOrCreateRoaster, saveBean, saveDrink, type DrinkInput } from '../../db/repo';
import { ensureSeeds, HOME_PLACE_ID } from '../../db/seeds';
import { periodStart } from '../../profile/profile';
import { Profile } from './Profile';

let db: JournalDB;
beforeEach(async () => {
  db = makeDb(`profile-test-${crypto.randomUUID()}`);
  await ensureSeeds(db);
});

const day = 864e5;
const sliders = { acidity: 7, sweetness: 8, body: 5, bitterness: 2 };
const drink = (o: Partial<DrinkInput>) =>
  saveDrink(db, { at: Date.now(), placeId: HOME_PLACE_ID, drinkType: 'espresso', beanId: null, sliders,
    flavourTags: [], notes: '', rating: 4, ...o });

async function bean(name = 'Geometry', o: Partial<Parameters<typeof saveBean>[1]> = {}) {
  const r = await findOrCreateRoaster(db, 'Onyx Coffee Lab');
  return saveBean(db, { roasterId: r.id, name, origin: 'Ethiopia', process: 'washed', roastLevel: 'light',
    roasterNotes: '', photoIds: [], wouldRebuy: false, ...o });
}

const renderIt = () => render(<MemoryRouter><Profile db={db} /></MemoryRouter>);

describe('Profile', () => {
  it('shows empty state with count under 5', async () => {
    await drink({ rating: 4 });
    await drink({ rating: 5 });
    renderIt();
    expect(await screen.findByText('Rate at least 5 drinks and your tasting profile will start to appear. (2 so far)')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Your taste' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3 months' })).toBeInTheDocument();
  });

  it('shows headline and attribute lists with enough data', async () => {
    const b = await bean('Geometry', { roasterNotes: 'berry, chocolate and jasmine' });
    for (let i = 0; i < 6; i++) await drink({ beanId: b.id, rating: 4.5, at: Date.now() - i * 1000, flavourTags: ['berry'] });
    const decaf = await bean('Huila Decaf', { origin: 'Colombia', process: 'natural', roastLevel: 'medium' });
    for (let i = 0; i < 3; i++) await drink({ beanId: decaf.id, drinkType: 'americano', rating: 3, at: Date.now() - i * 1000 });
    const { container } = renderIt();
    await screen.findByText('Top flavour notes in your 4★+ drinks');
    expect(container.querySelector('.headline')).toHaveTextContent('You rate light roast, washed coffees highest — especially as espresso.');
    const em = container.querySelector('.headline em');
    expect(em).toHaveTextContent('light roast, washed');
    expect(screen.getByText('Top flavour notes in your 4★+ drinks')).toBeInTheDocument();
    expect(screen.getByText('What you rate highest')).toBeInTheDocument();
    const roast = screen.getByRole('heading', { name: 'Roast' }).closest('.group') as HTMLElement;
    expect(within(roast).getByText('Light')).toBeInTheDocument();
    expect(within(roast).getByText('6 drinks')).toBeInTheDocument();
    expect(within(roast).getByText('4.5')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Drink' })).toBeInTheDocument();
    const stats = container.querySelector('.stats') as HTMLElement;
    expect(stats).toHaveTextContent('9drinks');
    expect(stats).toHaveTextContent('2beans');
    expect(stats).toHaveTextContent('4.0avg rating');
    // bag vs you
    expect(screen.getByText('Bag says')).toBeInTheDocument();
    expect(screen.getByText('You tasted')).toBeInTheDocument();
    expect(screen.getByText('jasmine')).toBeInTheDocument();
  });

  it('radar chart has accessible title', async () => {
    for (let i = 0; i < 5; i++) await drink({ rating: 4.5, at: Date.now() - i * 1000 });
    renderIt();
    const img = await screen.findByRole('img', { name: /Taste shape: .*Everything.*Your 4★\+ drinks/ });
    expect(img).toBeInTheDocument();
  });

  it('period filter excludes older drinks', async () => {
    const now = Date.now();
    for (let i = 0; i < 4; i++) await drink({ at: now - i * 1000 });
    for (let i = 0; i < 2; i++) await drink({ at: periodStart('3m', now) - 10 * day - i * 1000 });
    renderIt();
    const all = screen.getByRole('button', { name: 'All time' });
    await screen.findByRole('img', { name: /Taste shape/ });
    expect(all).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '3 months' }));
    expect(await screen.findByText(/\(4 so far\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '3 months' })).toHaveAttribute('aria-pressed', 'true');
  });
});
