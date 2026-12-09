import { computeProfile } from './profile';
import type { Bean, Drink, Roaster } from '../db/schema';

const base = { createdAt: 0, updatedAt: 0, deletedAt: null };
const roaster = (id: string, name = 'R'): Roaster => ({ ...base, id, name });
const bean = (id: string, o: Partial<Bean> = {}): Bean => ({
  ...base, id, roasterId: 'r1', name: 'B' + id, origin: 'Ethiopia', process: 'washed',
  roastLevel: 'light', roasterNotes: '', photoIds: [], wouldRebuy: true, ...o,
});
let n = 0;
const drink = (o: Partial<Drink> = {}): Drink => ({
  ...base, id: 'd' + n++, at: 0, placeId: 'p', drinkType: 'espresso', beanId: null,
  sliders: { acidity: null, sweetness: null, body: null, bitterness: null },
  flavourTags: [], notes: '', rating: 3, ...o,
});
const many = (k: number, o: Partial<Drink>) => Array.from({ length: k }, () => drink(o));

describe('computeProfile', () => {
  it('headline names roast, process and drink type', () => {
    const beans = [
      bean('a', { roastLevel: 'light', process: 'washed', origin: 'Kenya' }),
      bean('b', { roastLevel: 'dark', process: 'natural', origin: 'Brazil' }),
    ];
    const drinks = [
      ...many(3, { beanId: 'a', drinkType: 'espresso', rating: 5 }),
      ...many(3, { beanId: 'b', drinkType: 'latte', rating: 2 }),
    ];
    const p = computeProfile({ drinks, beans, roasters: [roaster('r1')] });
    expect(p.headline).toBe('You rate light roast, washed coffees highest — especially as espresso.');
  });

  it('groups below 3 drinks are hidden', () => {
    const beans = [bean('a', { origin: 'Kenya' }), bean('b', { origin: 'Brazil' })];
    const drinks = [...many(3, { beanId: 'a' }), ...many(2, { beanId: 'b' })];
    const p = computeProfile({ drinks, beans, roasters: [roaster('r1')] });
    expect(p.byAttribute.origin.map((g) => g.key)).toEqual(['Kenya']);
  });

  it('favourite averages ignore null sliders', () => {
    const s = (acidity: number | null) => ({ acidity, sweetness: null, body: null, bitterness: null });
    const p = computeProfile({
      drinks: [drink({ rating: 5, sliders: s(8) }), drink({ rating: 4, sliders: s(null) }), drink({ rating: 2, sliders: s(2) })],
      beans: [], roasters: [],
    });
    expect(p.favourite.acidity).toBe(8);
    expect(p.favourite.body).toBeNull();
    expect(p.overall.acidity).toBe(5);
  });

  it('sparse data yields empty state without NaN', () => {
    const beans = [bean('a', { process: 'unknown', roastLevel: 'unknown', origin: '' })];
    const p = computeProfile({ drinks: many(2, { beanId: 'a', rating: 4 }), beans, roasters: [roaster('r1')] });
    expect(p.enough).toBe(false);
    expect(p.headline).toBeNull();
    for (const list of Object.values(p.byAttribute)) expect(list).toEqual([]);
    expect(JSON.stringify(p)).not.toContain('NaN');
  });

  it('bagVsYou pairs roaster notes with my tags', () => {
    const beans = [bean('a', { roasterNotes: 'jasmine, peach' }), bean('b', { roasterNotes: 'x' }), bean('c', { roasterNotes: '' })];
    const drinks = [
      drink({ beanId: 'a', flavourTags: ['floral', 'citrus'] }),
      drink({ beanId: 'a', flavourTags: ['citrus'] }),
      drink({ beanId: 'c', flavourTags: ['nutty'] }),
    ];
    const p = computeProfile({ drinks, beans, roasters: [roaster('r1')] });
    expect(p.bagVsYou).toEqual([{ beanId: 'a', beanName: 'Ba', roasterNotes: 'jasmine, peach', myTags: ['citrus', 'floral'] }]);
  });
});
