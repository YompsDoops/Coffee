import { describe, expect, it } from 'vitest';
import { makeDb } from './db';
import { ensureSeeds } from './seeds';
import { deleteBean, findOrCreateRoaster, saveBean, saveDrink, type BeanInput } from './repo';
import {
  addFavourite, listBestBeans, listCupboard, listFavourites, listPairs, moveFavourite, removeFavourite,
  setOnHand, setWouldRebuy,
} from './collections';

let n = 0;
async function setup() {
  const db = makeDb(`coll-${n++}-${Date.now()}`);
  await ensureSeeds(db);
  const r = await findOrCreateRoaster(db, 'Onyx');
  const mk = (name: string, o: Partial<BeanInput> = {}) => saveBean(db, {
    roasterId: r.id, name, origin: '', process: 'washed', roastLevel: 'light', roasterNotes: '', photoIds: [],
    wouldRebuy: false, ...o,
  });
  const sliders = { acidity: null, sweetness: null, body: null, bitterness: null };
  let at = 1;
  const drink = (beanId: string | null, drinkType: string, rating: number) =>
    saveDrink(db, { at: at++, placeId: 'home', drinkType, beanId, sliders, flavourTags: [], notes: '', rating });
  return { db, mk, drink };
}

describe('cupboard', () => {
  it('saveBean defaults onHand false; setOnHand puts bean in cupboard', async () => {
    const { db, mk } = await setup();
    const b = await mk('A');
    expect(b.onHand).toBe(false);
    expect(await listCupboard(db)).toEqual([]);
    await setOnHand(db, b.id, true);
    expect((await listCupboard(db)).map((x) => x.id)).toEqual([b.id]);
    expect((await saveBean(db, { ...b, onHand: undefined, name: 'A2' })).onHand).toBe(true); // omitted keeps stored value
  });
  it('setOnHand and setWouldRebuy bump updatedAt and ignore missing or deleted beans', async () => {
    const { db, mk } = await setup();
    const b = await mk('A');
    await new Promise((r) => setTimeout(r, 5));
    await setWouldRebuy(db, b.id, true);
    const after = (await db.beans.get(b.id))!;
    expect(after.wouldRebuy).toBe(true);
    expect(after.updatedAt).toBeGreaterThan(b.updatedAt);
    await deleteBean(db, b.id);
    const del = (await db.beans.get(b.id))!;
    await setOnHand(db, b.id, true);
    await setOnHand(db, 'missing', true);
    expect(await db.beans.get(b.id)).toEqual(del);
    expect(await db.beans.get('missing')).toBeUndefined();
  });
  it('cupboard item for an untouched bean', async () => {
    const { db, mk } = await setup();
    await mk('A', { onHand: true });
    const [item] = await listCupboard(db);
    expect(item.bestAs).toBeNull();
    expect(item.daysSinceRoast).toBeNull();
    expect(item.tryNext).toBeDefined();
  });
  it('bestAs picks highest-rated drink type', async () => {
    const { db, mk, drink } = await setup();
    const b = await mk('A', { onHand: true });
    await drink(b.id, 'latte', 5);
    await drink(b.id, 'latte', 4);
    await drink(b.id, 'espresso', 4);
    expect((await listCupboard(db))[0].bestAs).toEqual({ drinkType: 'latte', avg: 4.5, n: 2 });
  });
  it('daysSinceRoast counts whole days', async () => {
    const { db, mk } = await setup();
    await mk('A', { onHand: true, roastDate: '2026-12-01' });
    const now = new Date(2026, 11, 13, 10, 0).getTime();
    expect((await listCupboard(db, now))[0].daysSinceRoast).toBe(12);
  });
  it('cupboard orders by most recent drink, then name', async () => {
    const { db, mk, drink } = await setup();
    const a = await mk('A', { onHand: true });
    const b = await mk('B', { onHand: true });
    await mk('C', { onHand: true });
    await mk('Off');
    await drink(b.id, 'latte', 3);
    await drink(a.id, 'latte', 3);
    expect((await listCupboard(db)).map((x) => x.name)).toEqual(['A', 'B', 'C']);
  });
});

describe('best beans and pairs', () => {
  it('listBestBeans ranks by score then count', async () => {
    const { db, mk, drink } = await setup();
    const a = await mk('A');
    const b = await mk('B');
    await mk('C');
    await drink(b.id, 'latte', 4.5);
    await drink(a.id, 'latte', 4);
    await drink(a.id, 'latte', 5);
    expect((await listBestBeans(db)).map((x) => x.name)).toEqual(['A', 'B']);
  });
  it('listPairs groups logged drink and bean pairs by average', async () => {
    const { db, mk, drink } = await setup();
    const a = await mk('A');
    await drink(a.id, 'latte', 3);
    await drink(a.id, 'latte', 4);
    await drink(a.id, 'espresso', 5);
    await drink(null, 'latte', 5);
    const pairs = await listPairs(db);
    expect(pairs.map((p) => [p.drinkType, p.avg, p.n])).toEqual([['espresso', 5, 1], ['latte', 3.5, 2]]);
    expect(pairs[0]).toMatchObject({ beanName: 'A', roasterName: 'Onyx' });
  });
});

describe('favourites', () => {
  it('favourites: add, reorder, remove', async () => {
    const { db, mk, drink } = await setup();
    const a = await mk('A'); const b = await mk('B'); const c = await mk('C');
    for (const x of [a, b, c]) await drink(x.id, 'latte', 4);
    const f1 = await addFavourite(db, 'latte', a.id);
    const f2 = await addFavourite(db, 'latte', b.id);
    const f3 = await addFavourite(db, 'latte', c.id);
    expect((await addFavourite(db, 'latte', a.id)).id).toBe(f1.id);
    expect((await listFavourites(db))[0].stat).toMatchObject({ avg: 4, n: 1 });
    const before = new Map((await db.favourites.toArray()).map((f) => [f.id, f.updatedAt]));
    await new Promise((r) => setTimeout(r, 5));
    await moveFavourite(db, f3.id, 0);
    expect((await listFavourites(db)).map((f) => f.id)).toEqual([f3.id, f1.id, f2.id]);
    const changed = (await db.favourites.toArray()).filter((f) => f.updatedAt !== before.get(f.id));
    expect(changed.map((f) => f.id)).toEqual([f3.id]);
    await moveFavourite(db, f3.id, 1);
    expect((await listFavourites(db)).map((f) => f.id)).toEqual([f1, f3, f2].map((f) => f.id));
    await moveFavourite(db, f1.id, 99);
    expect((await listFavourites(db)).map((f) => f.id)).toEqual([f3.id, f2.id, f1.id]);
    await removeFavourite(db, f2.id);
    expect((await listFavourites(db)).map((f) => f.id)).toEqual([f3.id, f1.id]);
  });
  it('favourites hide deleted beans and keep stable order on equal ranks', async () => {
    const { db, mk } = await setup();
    const a = await mk('A'); const b = await mk('B');
    const row = (id: string, beanId: string) => ({ id, createdAt: 1, updatedAt: 1, deletedAt: null, drinkType: 'latte', beanId, rank: 1 });
    await db.favourites.bulkPut([row('f-b', b.id), row('f-a', a.id)]);
    expect((await listFavourites(db)).map((f) => f.id)).toEqual(['f-a', 'f-b']);
    await deleteBean(db, a.id);
    expect((await listFavourites(db)).map((f) => f.id)).toEqual(['f-b']);
  });
  it('moveFavourite between equal-rank neighbours renumbers and lands at the target index', async () => {
    const { db, mk } = await setup();
    const a = await mk('A'); const b = await mk('B'); const c = await mk('C');
    // Two devices each added a favourite offline: both got rank 1.
    const row = (id: string, beanId: string, rank: number) =>
      ({ id, createdAt: 1, updatedAt: 1, deletedAt: null, drinkType: 'latte', beanId, rank });
    await db.favourites.bulkPut([row('f-a', a.id, 1), row('f-b', b.id, 1), row('f-c', c.id, 2)]);
    await moveFavourite(db, 'f-c', 1);
    expect((await listFavourites(db)).map((f) => f.id)).toEqual(['f-a', 'f-c', 'f-b']);
    expect((await listFavourites(db)).map((f) => f.rank)).toEqual([1, 2, 3]);
    await moveFavourite(db, 'f-b', 0);
    expect((await listFavourites(db)).map((f) => f.id)).toEqual(['f-b', 'f-a', 'f-c']);
  });
  it('moveFavourite indexes the list listFavourites shows (favourites of deleted beans are skipped)', async () => {
    const { db, mk, drink } = await setup();
    const a = await mk('A'); const b = await mk('B'); const c = await mk('C');
    for (const x of [a, b, c]) await drink(x.id, 'latte', 4);
    const f1 = await addFavourite(db, 'latte', a.id);
    await addFavourite(db, 'latte', b.id);
    const f3 = await addFavourite(db, 'latte', c.id);
    await deleteBean(db, b.id);
    expect((await listFavourites(db)).map((f) => f.id)).toEqual([f1.id, f3.id]);
    // the hidden favourite sits between the two shown: moving the first to the end must not land before it
    await moveFavourite(db, f1.id, 1);
    expect((await listFavourites(db)).map((f) => f.id)).toEqual([f3.id, f1.id]);
    await moveFavourite(db, f3.id, 1);
    expect((await listFavourites(db)).map((f) => f.id)).toEqual([f1.id, f3.id]);
    await moveFavourite(db, f3.id, 0);
    expect((await listFavourites(db)).map((f) => f.id)).toEqual([f3.id, f1.id]);
  });
  describe('the same (drinkType, bean) added on two devices', () => {
    const row = (id: string, beanId: string, rank: number, drinkType = 'latte') =>
      ({ id, createdAt: 1, updatedAt: 1, deletedAt: null, drinkType, beanId, rank });

    it('shows once, at the lowest rank', async () => {
      const { db, mk } = await setup();
      const a = await mk('A'); const b = await mk('B');
      await db.favourites.bulkPut([row('f-a1', a.id, 1), row('f-b', b.id, 2), row('f-a2', a.id, 3), row('f-a-esp', a.id, 4, 'espresso')]);
      expect((await listFavourites(db)).map((f) => f.id)).toEqual(['f-a1', 'f-b', 'f-a-esp']);
    });

    it('moving or removing the shown one never brings its duplicate back into view', async () => {
      const { db, mk } = await setup();
      const a = await mk('A'); const b = await mk('B'); const c = await mk('C');
      await db.favourites.bulkPut([row('f-a1', a.id, 1), row('f-b', b.id, 2), row('f-a2', a.id, 3), row('f-c', c.id, 4)]);
      await moveFavourite(db, 'f-a1', 2); // to the end of the shown list [a, b, c]
      expect((await listFavourites(db)).map((f) => f.id)).toEqual(['f-b', 'f-c', 'f-a1']);
      await moveFavourite(db, 'f-b', 2);
      expect((await listFavourites(db)).map((f) => f.id)).toEqual(['f-c', 'f-a1', 'f-b']);
      await removeFavourite(db, 'f-a1');
      expect((await listFavourites(db)).map((f) => f.id)).toEqual(['f-c', 'f-b']);
    });

    it('removing the shown one also removes a hidden duplicate', async () => {
      const { db, mk } = await setup();
      const a = await mk('A');
      await db.favourites.bulkPut([row('f-a1', a.id, 1), row('f-a2', a.id, 2)]);
      await removeFavourite(db, 'f-a1');
      expect(await listFavourites(db)).toEqual([]);
    });

    it('addFavourite reuses a deleted match instead of creating a new record', async () => {
      const { db, mk } = await setup();
      const a = await mk('A'); const b = await mk('B');
      const f1 = await addFavourite(db, 'latte', a.id);
      await addFavourite(db, 'latte', b.id);
      await removeFavourite(db, f1.id);
      const again = await addFavourite(db, 'latte', a.id);
      expect(again.id).toBe(f1.id);
      expect(again.deletedAt).toBeNull();
      expect(await db.favourites.count()).toBe(2);
      expect((await listFavourites(db)).map((f) => f.id)).toEqual([expect.any(String), f1.id]); // re-added at the end
    });
  });
});
