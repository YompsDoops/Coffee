import type { JournalDB } from './db';
import type { OptionRecord, Place } from './schema';

export const HOME_PLACE_ID = 'home';

const DRINK_TYPES: [string, boolean][] = [
  ['espresso', false], ['ristretto', false], ['lungo', false], ['macchiato', true], ['cortado', true],
  ['gibraltar', true], ['flat white', true], ['cappuccino', true], ['latte', true],
  ['americano', false], ['long black', false], ['other', false],
];
const MILKS = ['whole', 'semi-skimmed', 'oat', 'almond', 'soy', 'other'];
export const FLAVOURS: Record<string, string[]> = {
  fruity: ['berry', 'citrus', 'stone fruit', 'tropical', 'dried fruit', 'apple/pear', 'grape'],
  floral: ['jasmine', 'rose', 'tea-like'],
  sweet: ['caramel', 'honey', 'brown sugar', 'vanilla', 'maple'],
  'nutty/cocoa': ['chocolate', 'dark chocolate', 'cocoa', 'hazelnut', 'almond', 'peanut'],
  spices: ['cinnamon', 'clove', 'pepper'],
  roasted: ['toasty', 'smoky', 'cereal'],
  'green/vegetal': ['herbal', 'grassy'],
  'sour/fermented': ['winey', 'boozy', 'fermented', 'sour'],
  other: ['savoury', 'earthy'],
};

function seedOptions(): OptionRecord[] {
  const mk = (kind: OptionRecord['kind'], value: string, order: number, extra: Partial<OptionRecord> = {}): OptionRecord => ({
    id: `seed:${kind}:${value}`, createdAt: 0, updatedAt: 0, deletedAt: null,
    kind, value, hidden: false, order, ...extra,
  });
  const out: OptionRecord[] = [];
  DRINK_TYPES.forEach(([v, milk], i) => out.push(mk('drinkType', v, i, milk ? { hasMilk: true } : {})));
  MILKS.forEach((v, i) => out.push(mk('milk', v, i)));
  let n = 0;
  for (const [parent, values] of Object.entries(FLAVOURS)) {
    for (const v of values) out.push(mk('flavourTag', v, n++, { parent }));
  }
  return out;
}

export async function ensureSeeds(db: JournalDB): Promise<void> {
  const home: Place = {
    id: HOME_PLACE_ID, createdAt: 0, updatedAt: 0, deletedAt: null, kind: 'home', name: 'Home',
  };
  await db.transaction('rw', db.options, db.places, async () => {
    const existing = new Set(await db.options.toCollection().primaryKeys());
    const missing = seedOptions().filter((o) => !existing.has(o.id));
    if (missing.length) await db.options.bulkAdd(missing);
    if (!(await db.places.get(HOME_PLACE_ID))) await db.places.add(home);
  });
}
