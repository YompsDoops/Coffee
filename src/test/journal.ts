// Test-only helpers for screens that read beans and drinks. Not imported by app code.
import { vi } from 'vitest';
import { makeDb, type JournalDB } from '../db/db';
import { findOrCreateRoaster, saveBean, saveDrink, type BeanInput, type DrinkInput } from '../db/repo';
import type { Bean, Drink } from '../db/schema';
import { ensureSeeds, HOME_PLACE_ID } from '../db/seeds';

/** A fresh seeded database, with object URLs stubbed (call vi.unstubAllGlobals after each test). */
export async function testDb(prefix: string): Promise<JournalDB> {
  const db = makeDb(`${prefix}-${crypto.randomUUID()}`);
  await ensureSeeds(db);
  let i = 0;
  vi.stubGlobal('URL', Object.assign(URL, {
    createObjectURL: vi.fn(() => `blob:test-${i++}`),
    revokeObjectURL: vi.fn(),
  }));
  return db;
}

export async function addBean(
  db: JournalDB, o: Partial<BeanInput> & { name: string; roaster?: string },
): Promise<Bean> {
  const { roaster = 'Onyx Coffee Lab', ...rest } = o;
  const r = await findOrCreateRoaster(db, roaster);
  return saveBean(db, {
    roasterId: r.id, origin: '', process: 'washed', roastLevel: 'medium', roasterNotes: '', photoIds: [],
    wouldRebuy: false, onHand: true, ...rest,
  });
}

const NO_SLIDERS = { acidity: null, sweetness: null, body: null, bitterness: null };
let clock = Date.now() - 1e8;

/** A drink at Home, each one a little later than the last. */
export function addDrink(db: JournalDB, o: Partial<DrinkInput>): Promise<Drink> {
  return saveDrink(db, {
    at: clock += 60_000, placeId: HOME_PLACE_ID, drinkType: 'espresso', beanId: null, sliders: NO_SLIDERS,
    flavourTags: [], notes: '', rating: 4, ...o,
  });
}

/** YYYY-MM-DD for `days` days before today (local time). */
export function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
