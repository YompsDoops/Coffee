import { describe, expect, it } from 'vitest';
import { makeDb } from '../db/db';
import { ensureSeeds } from '../db/seeds';
import type { Bean } from '../db/schema';
import { DRINK_GUIDE, addGuideDrinkToTypes, findGuideDrink, suggestDrink } from './drinkGuide';

const bean: Bean = {
  id: 'b', createdAt: 0, updatedAt: 0, deletedAt: null, roasterId: 'r', name: 'B', origin: '', process: 'natural',
  roastLevel: 'medium', roasterNotes: 'milk chocolate, brown sugar', photoIds: [], wouldRebuy: false, onHand: true,
};
const avg = { acidity: null, sweetness: null, body: 7, bitterness: null };

describe('drink guide', () => {
  it('guide covers every seeded drink type and has >= 25 entries', async () => {
    const db = makeDb(`guide-${Date.now()}`);
    await ensureSeeds(db);
    expect(DRINK_GUIDE.length).toBeGreaterThanOrEqual(25);
    for (const o of await db.options.toArray()) {
      if (o.kind === 'drinkType' && o.value !== 'other') expect(findGuideDrink(o.value), o.value).toBeDefined();
    }
    expect(findGuideDrink('Cuban Cortadito')).toBeDefined();
    for (const d of DRINK_GUIDE) {
      expect(d.name).toBe(d.name.toLowerCase());
      expect(d.description.length).toBeLessThanOrEqual(90);
      expect(d.howTo.length).toBeGreaterThanOrEqual(2);
      expect(d.howTo.length).toBeLessThanOrEqual(4);
    }
    expect(new Set(DRINK_GUIDE.map((d) => d.name)).size).toBe(DRINK_GUIDE.length);
  });
  it('suggestDrink matches chocolatey medium roast to cuban cortadito', () => {
    expect(suggestDrink({ bean, myAvg: avg, triedTypes: [] }).name).toBe('cuban cortadito');
  });
  it('suggestDrink avoids tried drinks', () => {
    expect(suggestDrink({ bean, myAvg: avg, triedTypes: ['cuban cortadito'] }).name).not.toBe('cuban cortadito');
  });
  it('addGuideDrinkToTypes adds once with hasMilk', async () => {
    const db = makeDb(`guide-add-${Date.now()}`);
    await ensureSeeds(db);
    const g = findGuideDrink('cuban cortadito')!;
    const a = await addGuideDrinkToTypes(db, g);
    expect(a).toMatchObject({ id: 'guide:drinkType:cuban cortadito', kind: 'drinkType', hasMilk: true, hidden: false });
    const max = Math.max(...(await db.options.toArray()).filter((o) => o.kind === 'drinkType' && o.id !== a.id).map((o) => o.order));
    expect(a.order).toBe(max + 1);
    expect((await addGuideDrinkToTypes(db, g)).id).toBe(a.id);
    const latte = await addGuideDrinkToTypes(db, findGuideDrink('latte')!);
    expect(latte.id).toBe('seed:drinkType:latte');
    expect((await db.options.toArray()).filter((o) => o.kind === 'drinkType' && o.value === 'cuban cortadito')).toHaveLength(1);
  });
});
