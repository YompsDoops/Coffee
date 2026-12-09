import { describe, it, expect } from 'vitest';
import type { Drink, Snapshot } from '../db/schema';
import { mergeSnapshots, sameContent } from './merge';

const drink = (over: Partial<Drink> = {}): Drink => ({
  id: 'd1', createdAt: 1, updatedAt: 10, deletedAt: null, at: 5, placeId: 'home', drinkType: 'Espresso',
  beanId: null, sliders: { acidity: null, sweetness: null, body: null, bitterness: null },
  flavourTags: [], notes: '', rating: 3, ...over,
});
const snap = (drinks: Drink[], exportedAt = 1): Snapshot => ({
  schemaVersion: 1, exportedAt, roasters: [], places: [], beans: [], drinks, photos: [], options: [], favourites: [],
});

describe('merge', () => {
  it('merge: newer remote edit wins, newer local edit wins', () => {
    const older = drink({ updatedAt: 10, notes: 'old' });
    const newer = drink({ updatedAt: 20, notes: 'new' });
    expect(mergeSnapshots(snap([older]), snap([newer])).drinks[0].notes).toBe('new');
    expect(mergeSnapshots(snap([newer]), snap([older])).drinks[0].notes).toBe('new');
  });
  it('merge: tie keeps local', () => {
    const l = drink({ notes: 'local' });
    const r = drink({ notes: 'remote' });
    expect(mergeSnapshots(snap([l]), snap([r])).drinks[0].notes).toBe('local');
  });
  it('merge: remote soft delete propagates', () => {
    const r = drink({ updatedAt: 20, deletedAt: 20 });
    const m = mergeSnapshots(snap([drink()]), snap([r]));
    expect(m.drinks).toHaveLength(1);
    expect(m.drinks[0].deletedAt).toBe(20);
  });
  it('merge: null remote returns local', () => {
    const l = snap([drink()]);
    expect(mergeSnapshots(l, null)).toEqual(l);
  });
  it('merge: unions records present on one side only', () => {
    const m = mergeSnapshots(snap([drink({ id: 'a' })]), snap([drink({ id: 'b' })]));
    expect(m.drinks.map((d) => d.id).sort()).toEqual(['a', 'b']);
  });
  it('sameContent ignores exportedAt and order, detects differences', () => {
    const a = snap([drink({ id: 'a' }), drink({ id: 'b' })], 1);
    const b = snap([drink({ id: 'b' }), drink({ id: 'a' })], 999);
    expect(sameContent(a, b)).toBe(true);
    expect(sameContent(a, snap([drink({ id: 'a' }), drink({ id: 'b', notes: 'x' })]))).toBe(false);
    expect(sameContent(a, snap([drink({ id: 'a' })]))).toBe(false);
    expect(sameContent(a, { ...b, schemaVersion: 2 })).toBe(false);
  });
});
