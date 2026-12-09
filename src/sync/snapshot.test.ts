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

/** Every field of every table set, optional ones included (keep in step with schema.ts). */
function fullSnapshot(): Snapshot {
  const b = (id: string) => ({ id, createdAt: 10, updatedAt: 20, deletedAt: null });
  return {
    schemaVersion: 1,
    exportedAt: 99,
    roasters: [{ ...b('r1'), name: 'Onyx', location: 'Rogers, AR', website: 'https://onyx.example' }],
    places: [
      { ...b('p1'), kind: 'cafe', name: 'Prufrock', city: 'London', roasterId: 'r1' },
      { ...b('p2'), deletedAt: 30, kind: 'home', name: 'Home', city: 'Leeds', roasterId: null },
    ],
    beans: [{
      ...b('b1'), roasterId: 'r1', name: 'Geometry', origin: 'Ethiopia', process: 'anaerobic', variety: 'Heirloom',
      roastLevel: 'medium-light', roastDate: '2026-11-30', roasterNotes: 'jasmine', photoIds: ['ph1'], wouldRebuy: true,
      onHand: true, whereToBuy: 'onyx.example/shop', personalNotes: 'lovely as a flat white',
    }],
    drinks: [
      {
        ...b('d1'), at: 1234, placeId: 'p1', drinkType: 'Flat white', beanId: 'b1', unknownBeanLabel: 'house blend',
        milk: 'oat', sliders: { acidity: 3, sweetness: 7, body: 6, bitterness: 0 }, flavourTags: ['berry', 'cocoa'],
        notes: 'great', rating: 4.5, photoId: 'ph1',
      },
      {
        ...b('d2'), at: 1235, placeId: 'p2', drinkType: 'Espresso', beanId: null, unknownBeanLabel: 'mystery',
        milk: 'none', sliders: { acidity: null, sweetness: null, body: null, bitterness: null }, flavourTags: [],
        notes: '', rating: 0.5, photoId: null,
      },
    ],
    photos: [{ ...b('ph1'), driveFileId: 'drive-1', width: 1200, height: 900, bytes: 180_000 }],
    options: [{ ...b('o1'), kind: 'flavourTag', value: 'berry', parent: 'Fruity', hasMilk: false, hidden: true, order: 3 }],
    favourites: [{ ...b('f1'), drinkType: 'Flat white', beanId: 'b1', rank: 2 }],
  };
}

describe('full-field round trip', () => {
  it('every field of every table survives JSON → migrateSnapshot → applySnapshot → exportSnapshot', async () => {
    const fixture = fullSnapshot();
    const migrated = migrateSnapshot(JSON.parse(JSON.stringify(fixture)));
    expect(migrated).toEqual(fixture);
    const db = freshDb();
    await applySnapshot(db, migrated);
    expect(await exportSnapshot(db, 99)).toEqual(fixture);
  });

  it('the fixture really sets every optional field (guards the guard)', () => {
    const f = fullSnapshot();
    const some = <T,>(rows: T[], k: keyof T) => rows.some((r) => r[k] !== undefined && r[k] !== null);
    for (const k of ['location', 'website'] as const) expect(some(f.roasters, k)).toBe(true);
    for (const k of ['city', 'roasterId'] as const) expect(some(f.places, k)).toBe(true);
    for (const k of ['variety', 'roastDate', 'whereToBuy', 'personalNotes'] as const) expect(some(f.beans, k)).toBe(true);
    for (const k of ['unknownBeanLabel', 'milk', 'photoId'] as const) expect(some(f.drinks, k)).toBe(true);
    for (const k of ['parent', 'hasMilk'] as const) expect(some(f.options, k)).toBe(true);
  });

  it('unknown record fields (from a newer app on the same schema) pass through instead of being stripped', async () => {
    const fixture = fullSnapshot() as unknown as Record<string, Record<string, unknown>[]>;
    for (const t of SYNCED_TABLES) fixture[t] = fixture[t].map((r) => ({ ...r, futureField: { x: 1 } }));
    const migrated = migrateSnapshot(JSON.parse(JSON.stringify(fixture)));
    for (const t of SYNCED_TABLES) {
      for (const r of migrated[t]) expect((r as unknown as Record<string, unknown>).futureField).toEqual({ x: 1 });
    }
    const db = freshDb();
    await applySnapshot(db, migrated);
    expect(await exportSnapshot(db, 99)).toEqual(fixture);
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
