import { describe, expect, it } from 'vitest';
import { computeProfile, periodStart } from './profile';
import type { Bean, Drink, Roaster } from '../db/schema';

const base = { createdAt: 0, updatedAt: 0, deletedAt: null };
const roaster = (id: string, name = 'R'): Roaster => ({ ...base, id, name });
const bean = (id: string, o: Partial<Bean> = {}): Bean => ({
  ...base, id, roasterId: 'r1', name: 'B' + id, origin: 'Ethiopia', process: 'washed',
  roastLevel: 'light', roasterNotes: '', photoIds: [], wouldRebuy: true, onHand: false, ...o,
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
  it('keeps a group exactly at the 0.3 threshold despite float error', () => {
    const drinks = [
      ...many(3, { drinkType: 'espresso', rating: 4 }),
      ...[4, 4, 4, 4, 3, 3, 3].map((rating) => drink({ drinkType: 'latte', rating })),
    ];
    const p = computeProfile({ drinks, beans: [], roasters: [] });
    expect(4 - 3.7).toBeLessThan(0.3);
    expect(p.headline).toBe('You enjoy coffee most as espresso.');
  });

  it('ignores deleted drinks, beans and roasters', () => {
    const beans = [bean('a', { roasterNotes: 'n' }), bean('b', { deletedAt: 1, roasterNotes: 'n' })];
    const drinks = [
      ...many(3, { beanId: 'a', flavourTags: ['x'] }),
      drink({ beanId: 'a', deletedAt: 1, flavourTags: ['y'], rating: 5 }),
      drink({ beanId: 'b', flavourTags: ['z'] }),
    ];
    const roasters = [{ ...roaster('r1', 'Live') }, { ...roaster('r2', 'Gone'), deletedAt: 1 }];
    const p = computeProfile({ drinks, beans, roasters });
    expect(p.ratedCount).toBe(4);
    expect(p.bagVsYou.map((b) => b.beanId)).toEqual(['a']);
    expect(p.bagVsYou[0].myTags).toEqual(['x']);
    expect(p.byAttribute.roaster.map((g) => g.key)).toEqual(['Live']);
  });

  it('topTags orders by count then tag, only counts rating >= 4, caps at 5', () => {
    const drinks = [
      drink({ rating: 5, flavourTags: ['b', 'a', 'c', 'd', 'e', 'f'] }),
      drink({ rating: 4, flavourTags: ['b'] }),
      drink({ rating: 3, flavourTags: ['f', 'f2'] }),
    ];
    const p = computeProfile({ drinks, beans: [], roasters: [] });
    expect(p.topTags).toEqual([
      { tag: 'b', count: 2 }, { tag: 'a', count: 1 }, { tag: 'c', count: 1 },
      { tag: 'd', count: 1 }, { tag: 'e', count: 1 },
    ]);
  });

  it('!enough suppresses the headline even with a strong group', () => {
    const drinks = [...many(3, { drinkType: 'espresso', rating: 5 }), drink({ drinkType: 'latte', rating: 1 })];
    const p = computeProfile({ drinks, beans: [], roasters: [] });
    expect(p.enough).toBe(false);
    expect(p.byAttribute.drinkType[0].key).toBe('espresso');
    expect(p.headline).toBeNull();
  });
});

describe('periodStart', () => {
  it('periodStart 3m and all', () => {
    const now = new Date(2026, 11, 9, 14, 30).getTime();
    expect(periodStart('3m', now)).toBe(new Date(2026, 8, 9, 14, 30).getTime());
    expect(periodStart('1y', now)).toBe(new Date(2025, 11, 9, 14, 30).getTime());
    expect(periodStart('all', now)).toBe(-Infinity);
  });
});
