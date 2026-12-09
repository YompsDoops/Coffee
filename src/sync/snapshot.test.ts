import { describe, it, expect } from 'vitest';
import { makeDb } from '../db/db';
import { ensureSeeds } from '../db/seeds';
import { deleteDrink, saveBean, saveDrink, findOrCreateRoaster } from '../db/repo';
import { SYNCED_TABLES, type Snapshot } from '../db/schema';
import { InvalidSnapshotError, NewerSchemaError, applySnapshot, exportSnapshot, migrateSnapshot } from './snapshot';
import { sameContent } from './merge';

let n = 0;
const freshDb = () => makeDb(`snap-test-${n++}-${Date.now()}`);
const sliders = { acidity: 3, sweetness: null, body: 5, bitterness: null };

async function populate(db: ReturnType<typeof freshDb>) {
  await ensureSeeds(db);
  const roaster = await findOrCreateRoaster(db, 'Onyx');
  const bean = await saveBean(db, {
    roasterId: roaster.id, name: 'Geometry', origin: 'Ethiopia', process: 'washed', roastLevel: 'light',
    roasterNotes: '', photoIds: [], wouldRebuy: true,
  });
  const d1 = await saveDrink(db, { at: 1, placeId: 'home', drinkType: 'Espresso', beanId: bean.id, sliders, flavourTags: ['fruity'], notes: 'n', rating: 4.5 });
  const d2 = await saveDrink(db, { at: 2, placeId: 'home', drinkType: 'Latte', beanId: null, milk: 'oat', sliders, flavourTags: [], notes: '', rating: 3 });
  await deleteDrink(db, d2.id);
  return { d1, d2 };
}

describe('migrateSnapshot', () => {
  it('migrateSnapshot accepts v1 and round-trips exportSnapshot/applySnapshot', async () => {
    const a = freshDb();
    const { d2 } = await populate(a);
    const snap = await exportSnapshot(a, 123);
    expect(snap.exportedAt).toBe(123);
    expect(snap.drinks.find((d) => d.id === d2.id)?.deletedAt).not.toBeNull(); // soft-deleted included
    const migrated = migrateSnapshot(JSON.parse(JSON.stringify(snap)));
    expect(migrated).toEqual(snap);
    const b = freshDb();
    await applySnapshot(b, migrated);
    for (const t of SYNCED_TABLES) expect(await b[t].count()).toBe(snap[t].length);
    expect(sameContent(await exportSnapshot(b), snap)).toBe(true);
  });
  it('snapshot without favourites or onHand loads with defaults', () => {
    const bean = {
      id: 'b', createdAt: 1, updatedAt: 1, deletedAt: null, roasterId: 'r', name: 'B', origin: '', process: 'washed',
      roastLevel: 'light', roasterNotes: '', photoIds: [], wouldRebuy: false,
    };
    const m = migrateSnapshot({
      schemaVersion: 1, exportedAt: 1, roasters: [], places: [], beans: [bean], drinks: [], photos: [], options: [],
    });
    expect(m.favourites).toEqual([]);
    expect(m.beans[0].onHand).toBe(false);
  });
  it('onHand and favourites survive export, migrate and apply', async () => {
    const a = freshDb();
    await populate(a);
    const bean = (await a.beans.toArray())[0];
    await a.beans.put({ ...bean, onHand: true });
    await a.favourites.put({ id: 'f1', createdAt: 1, updatedAt: 1, deletedAt: null, drinkType: 'latte', beanId: bean.id, rank: 1 });
    const migrated = migrateSnapshot(JSON.parse(JSON.stringify(await exportSnapshot(a))));
    const b = freshDb();
    await applySnapshot(b, migrated);
    expect((await b.beans.get(bean.id))?.onHand).toBe(true);
    expect((await b.favourites.get('f1'))?.rank).toBe(1);
  });
  it('exportSnapshot never includes blobs or meta', async () => {
    const a = freshDb();
    await populate(a);
    await a.photoBlobs.put({ id: 'x', blob: new Blob(['x']) });
    const snap = await exportSnapshot(a);
    expect(Object.keys(snap).sort()).toEqual(['beans', 'drinks', 'exportedAt', 'favourites', 'options', 'photos', 'places', 'roasters', 'schemaVersion']);
  });
  it('migrateSnapshot rejects newer schema', () => {
    expect(() => migrateSnapshot({ schemaVersion: 2 })).toThrow(NewerSchemaError);
    expect(() => migrateSnapshot({ schemaVersion: 2, anything: 'unknown shape' })).toThrow(NewerSchemaError);
  });
  it('migrateSnapshot rejects wrong shape', () => {
    expect(() => migrateSnapshot({ foo: 1 })).toThrow(InvalidSnapshotError);
    expect(() => migrateSnapshot(null)).toThrow(InvalidSnapshotError);
    expect(() => migrateSnapshot('x')).toThrow(InvalidSnapshotError);
    expect(() => migrateSnapshot({ schemaVersion: 1 })).toThrow(InvalidSnapshotError);
    expect(() => migrateSnapshot({ schemaVersion: 1, exportedAt: 1, roasters: [{ id: 1 }], places: [], beans: [], drinks: [], photos: [], options: [] }))
      .toThrow(InvalidSnapshotError);
  });
});

describe('applySnapshot', () => {
  it('applySnapshot does not overwrite a newer local record', async () => {
    const db = freshDb();
    const { d1 } = await populate(db);
    const local = (await db.drinks.get(d1.id))!;
    const stale: Snapshot = { ...(await exportSnapshot(db)), drinks: [{ ...local, notes: 'stale', updatedAt: local.updatedAt - 1 }] };
    const equal: Snapshot = { ...stale, drinks: [{ ...local, notes: 'equal' }] };
    await applySnapshot(db, stale);
    await applySnapshot(db, equal);
    expect((await db.drinks.get(d1.id))!.notes).toBe('n');
    const newer: Snapshot = { ...stale, drinks: [{ ...local, notes: 'newer', updatedAt: local.updatedAt + 1 }] };
    await applySnapshot(db, newer);
    expect((await db.drinks.get(d1.id))!.notes).toBe('newer');
  });
});
