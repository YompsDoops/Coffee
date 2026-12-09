import { beforeEach, describe, expect, it } from 'vitest';
import { makeDb, type JournalDB } from './db';
import { ensureSeeds, HOME_PLACE_ID } from './seeds';
import {
  ValidationError, deleteBean, deleteDrink, findOrCreatePlace, findOrCreateRoaster, getBeanDetail,
  lastUsedPlaceId, listBeans, listDrinks, listOptions, pendingChangeCount, saveBean, saveDrink,
  type DrinkInput, type BeanInput,
} from './repo';

let db: JournalDB;
beforeEach(async () => {
  db = makeDb(crypto.randomUUID());
  await ensureSeeds(db);
});

const nullSliders = { acidity: null, sweetness: null, body: null, bitterness: null };
const drink = (o: Partial<DrinkInput> = {}): DrinkInput => ({
  at: 1000, placeId: HOME_PLACE_ID, drinkType: 'espresso', beanId: null,
  sliders: nullSliders, flavourTags: [], notes: '', rating: 4, ...o,
});
const bean = (roasterId: string, o: Partial<BeanInput> = {}): BeanInput => ({
  roasterId, name: 'Geometry', origin: 'Ethiopia', process: 'washed', roastLevel: 'light',
  roasterNotes: '', photoIds: [], wouldRebuy: false, ...o,
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('repo', () => {
  it('ensureSeeds is idempotent', async () => {
    await ensureSeeds(db);
    const types = await listOptions(db, 'drinkType');
    expect(types).toHaveLength(12);
    expect(types[0].value).toBe('espresso');
    expect((await db.places.get('home'))?.name).toBe('Home');
  });

  it('saveDrink requires drinkType and valid rating', async () => {
    for (const rating of [0, 5.5, 3.3]) {
      await expect(saveDrink(db, drink({ rating }))).rejects.toMatchObject({ field: 'rating' });
    }
    await expect(saveDrink(db, drink({ drinkType: '' }))).rejects.toBeInstanceOf(ValidationError);
    await expect(saveDrink(db, drink({ drinkType: '' }))).rejects.toMatchObject({ field: 'drinkType' });
    expect((await saveDrink(db, drink({ rating: 4.5 }))).rating).toBe(4.5);
  });

  it('saveDrink rejects slider outside 0-10 or non-integer', async () => {
    await expect(saveDrink(db, drink({ sliders: { ...nullSliders, acidity: 11 } }))).rejects.toBeInstanceOf(ValidationError);
    await expect(saveDrink(db, drink({ sliders: { ...nullSliders, acidity: 2.5 } }))).rejects.toBeInstanceOf(ValidationError);
    await expect(saveDrink(db, drink())).resolves.toBeTruthy();
  });

  it('saveDrink update keeps createdAt and bumps updatedAt', async () => {
    const a = await saveDrink(db, drink());
    await sleep(5);
    const b = await saveDrink(db, drink({ id: a.id, rating: 5 }));
    expect(b.createdAt).toBe(a.createdAt);
    expect(b.updatedAt).toBeGreaterThan(a.updatedAt);
    expect(b.rating).toBe(5);
  });

  it('findOrCreateRoaster matches case-insensitively', async () => {
    const a = await findOrCreateRoaster(db, 'Onyx');
    const b = await findOrCreateRoaster(db, ' onyx ');
    expect(b.id).toBe(a.id);
  });

  it('listDrinks returns newest first and excludes deleted', async () => {
    const a = await saveDrink(db, drink({ at: 1 }));
    const b = await saveDrink(db, drink({ at: 3 }));
    const c = await saveDrink(db, drink({ at: 2 }));
    await deleteDrink(db, c.id);
    expect((await listDrinks(db)).map((d) => d.id)).toEqual([b.id, a.id]);
  });

  it('listDrinks search matches bean, roaster, place, tag and notes', async () => {
    const r = await findOrCreateRoaster(db, 'Onyx');
    const bn = await saveBean(db, bean(r.id));
    await saveDrink(db, drink({ beanId: bn.id, flavourTags: ['berry'], notes: 'tastes like jam' }));
    await saveDrink(db, drink({ notes: 'plain' }));
    for (const q of ['onyx', 'jam', 'berry', 'GEOMETRY', 'home', 'espresso']) {
      expect((await listDrinks(db, { search: q })).length).toBeGreaterThanOrEqual(1);
    }
    expect(await listDrinks(db, { search: 'onyx' })).toHaveLength(1);
    expect(await listDrinks(db, { search: 'jam' })).toHaveLength(1);
    expect(await listDrinks(db, { search: 'zzz' })).toHaveLength(0);
  });

  it('listBeans computes avgRating and filters rebuyOnly', async () => {
    const r = await findOrCreateRoaster(db, 'Onyx');
    const a = await saveBean(db, bean(r.id, { name: 'A', wouldRebuy: true }));
    const b = await saveBean(db, bean(r.id, { name: 'B', wouldRebuy: true }));
    await saveBean(db, bean(r.id, { name: 'C', wouldRebuy: false }));
    await saveDrink(db, drink({ beanId: a.id, rating: 4 }));
    await saveDrink(db, drink({ beanId: a.id, rating: 5 }));
    await saveDrink(db, drink({ beanId: b.id, rating: 3 }));
    const all = await listBeans(db);
    const av = all.find((x) => x.id === a.id)!;
    expect(av.avgRating).toBe(4.5);
    expect(av.drinkCount).toBe(2);
    expect(all.map((x) => x.name)).toEqual(['A', 'B', 'C']);
    const rebuy = await listBeans(db, { rebuyOnly: true });
    expect(rebuy.map((x) => x.name)).toEqual(['A', 'B']);
  });

  it('deleteBean re-points its drinks to unknown with label', async () => {
    const r = await findOrCreateRoaster(db, 'Onyx');
    const bn = await saveBean(db, bean(r.id));
    const d = await saveDrink(db, drink({ beanId: bn.id }));
    expect(await deleteBean(db, bn.id)).toBe(1);
    const after = await db.drinks.get(d.id);
    expect(after?.beanId).toBeNull();
    expect(after?.unknownBeanLabel).toBe('Onyx Geometry');
    expect((await db.beans.get(bn.id))?.deletedAt).not.toBeNull();
  });

  it('getBeanDetail myTopTags orders by frequency', async () => {
    const r = await findOrCreateRoaster(db, 'Onyx');
    const bn = await saveBean(db, bean(r.id));
    await saveDrink(db, drink({ beanId: bn.id, flavourTags: ['chocolate', 'berry'] }));
    await saveDrink(db, drink({ beanId: bn.id, flavourTags: ['berry'] }));
    const det = await getBeanDetail(db, bn.id);
    expect(det?.myTopTags).toEqual(['berry', 'chocolate']);
    expect(det?.drinks).toHaveLength(2);
    expect(await getBeanDetail(db, 'nope')).toBeNull();
  });

  it('lastUsedPlaceId defaults to home', async () => {
    expect(await lastUsedPlaceId(db)).toBe('home');
    const p = await findOrCreatePlace(db, 'Cafe X');
    await saveDrink(db, drink({ placeId: p.id, at: 5 }));
    expect(await lastUsedPlaceId(db)).toBe(p.id);
  });

  it('pendingChangeCount counts records updated after since', async () => {
    expect(await pendingChangeCount(db, 0)).toBe(0);
    const t = Date.now();
    await sleep(5);
    const d = await saveDrink(db, drink());
    expect(await pendingChangeCount(db, t)).toBe(1);
    await deleteDrink(db, d.id);
    expect(await pendingChangeCount(db, t)).toBe(1);
  });
});
