import type { JournalDB } from '../db/db';
import type { Bean, OptionRecord, Process, RoastLevel, Sliders } from '../db/schema';
import { FLAVOURS } from '../db/seeds';
import type { SliderAvg } from '../profile/profile';

export type Leaning = Partial<Record<keyof Sliders, 'high' | 'low'>>;
export interface GuideDrink {
  id: string;
  name: string;
  description: string;
  howTo: string[];
  hasMilk: boolean;
  suits: { roast: RoastLevel[]; process: Process[]; families: string[]; leaning: Leaning };
}

const LIGHT: RoastLevel[] = ['light', 'medium-light'];
const MID: RoastLevel[] = ['medium-light', 'medium', 'medium-dark'];
const MEDDARK: RoastLevel[] = ['medium', 'medium-dark', 'dark'];
const DARK: RoastLevel[] = ['medium-dark', 'dark'];
const ANY_ROAST: RoastLevel[] = ['light', 'medium-light', 'medium', 'medium-dark', 'dark'];
const CLEAN: Process[] = ['washed', 'honey'];
const FRUITY: Process[] = ['natural', 'anaerobic', 'honey'];
const ALL_PROC: Process[] = ['washed', 'natural', 'honey', 'anaerobic'];

function g(
  name: string, hasMilk: boolean, description: string, howTo: string[],
  roast: RoastLevel[], process: Process[], families: string[], leaning: Leaning = {},
): GuideDrink {
  return { id: `guide:${name}`, name, description, howTo, hasMilk, suits: { roast, process, families, leaning } };
}

export const DRINK_GUIDE: GuideDrink[] = [
  g('espresso', false, 'A short, concentrated shot with a layer of crema.',
    ['Dose about 18 g and grind fine.', 'Pull roughly 36 g in 25 to 30 seconds.', 'Sip it straight, then taste again as it cools.'],
    ANY_ROAST, ALL_PROC, ['fruity', 'sweet', 'nutty/cocoa'], { sweetness: 'high' }),
  g('ristretto', false, 'A shorter, sweeter and denser shot than espresso.',
    ['Use the same dose as espresso.', 'Stop the shot at about 1:1 to 1:1.5 in 15 to 20 seconds.', 'Drink it quickly while it is warm.'],
    MID, CLEAN, ['sweet'], { body: 'high', bitterness: 'low' }),
  g('lungo', false, 'A longer shot with more water, lighter and a little bitter.',
    ['Dose as for espresso.', 'Run about 1:3, roughly 54 g in 35 to 45 seconds.', 'Best with coarser, brighter beans.'],
    LIGHT, CLEAN, ['floral', 'fruity'], { acidity: 'high' }),
  g('macchiato', true, 'Espresso marked with a spoonful of milk foam.',
    ['Pull a single or double shot.', 'Spoon a little steamed milk foam on top.', 'Drink it without stirring.'],
    MID, CLEAN, ['nutty/cocoa', 'sweet'], { body: 'high' }),
  g('cortado', true, 'Equal parts espresso and warm milk to soften the acidity.',
    ['Pull a double shot into a small glass.', 'Add an equal amount of lightly steamed milk.', 'Keep the foam thin.'],
    MID, CLEAN, ['sweet', 'nutty/cocoa', 'fruity'], { acidity: 'high' }),
  g('gibraltar', true, 'A cortado served in a Gibraltar glass, popular in San Francisco.',
    ['Pull a double shot into a small tumbler.', 'Top with about 60 ml of steamed milk.', 'Serve straight away, no foam art.'],
    MID, CLEAN, ['sweet', 'fruity'], { acidity: 'high' }),
  g('flat white', true, 'Espresso with thin, velvety microfoam milk.',
    ['Pull a double shot into a 160 ml cup.', 'Steam milk to a glossy, thin microfoam.', 'Pour to meet the crema and finish with a dot.'],
    ['medium-light', 'medium'], ['washed', 'honey', 'natural'], ['sweet', 'nutty/cocoa', 'fruity'], { sweetness: 'high' }),
  g('cappuccino', true, 'Espresso with equal parts steamed milk and airy foam.',
    ['Pull a double shot.', 'Steam milk with thick, airy foam.', 'Pour to fill a 150 to 180 ml cup.'],
    MEDDARK, ['washed', 'natural'], ['nutty/cocoa', 'spices'], { body: 'high' }),
  g('latte', true, 'Espresso with plenty of steamed milk and a light foam top.',
    ['Pull a double shot into a tall glass.', 'Steam milk to a light, silky foam.', 'Pour the milk over the shot.'],
    ['medium', 'medium-dark'], ['washed', 'honey'], ['sweet', 'nutty/cocoa'], { bitterness: 'low' }),
  g('americano', false, 'Espresso topped up with hot water, long and mellow.',
    ['Pull a double shot.', 'Add 120 to 180 ml of hot water.', 'Pour the water first to keep the crema.'],
    ANY_ROAST, ['washed', 'honey', 'natural'], ['nutty/cocoa', 'roasted'], { body: 'low' }),
  g('long black', false, 'Hot water in the cup first, then a double shot poured on top.',
    ['Fill a cup with about 120 ml of hot water.', 'Pull a double shot directly on top.', 'This keeps the crema intact.'],
    LIGHT, CLEAN, ['fruity', 'floral'], { acidity: 'high' }),
  g('cuban cortadito', true, 'A sweet cortado with sugar whipped into the first drops of shot.',
    ['Whip 1 tsp sugar with the first few drops of espresso.', 'Pull the shot on top and stir into a pale foam.', 'Add a splash of hot milk.'],
    MEDDARK, ['natural', 'washed', 'honey'], ['nutty/cocoa', 'sweet'], { body: 'high' }),
  g('café con leche', true, 'Strong espresso mixed with an equal amount of scalded milk.',
    ['Scald milk without letting it boil.', 'Pull a strong double shot.', 'Combine half and half, sweetened if you like.'],
    DARK, ['washed', 'natural'], ['nutty/cocoa', 'roasted'], { body: 'high' }),
  g('piccolo', true, 'A ristretto in a small glass topped with a little steamed milk.',
    ['Pull a ristretto into a small glass.', 'Top with about 40 ml of steamed milk.', 'Sip slowly.'],
    MID, ['washed', 'honey'], ['sweet', 'fruity'], { sweetness: 'high' }),
  g('red eye', false, 'Drip coffee with a shot of espresso added for extra kick.',
    ['Brew a cup of filter coffee.', 'Pull a single shot of espresso.', 'Pour the shot into the cup and stir.'],
    DARK, ['washed', 'natural'], ['roasted', 'nutty/cocoa'], { body: 'high' }),
  g('affogato', false, 'A hot shot poured over vanilla ice cream, a dessert drink.',
    ['Put a scoop of vanilla ice cream in a glass.', 'Pull a hot double shot.', 'Pour over the ice cream and eat at once.'],
    MEDDARK, ['natural', 'washed', 'honey'], ['sweet', 'nutty/cocoa'], { bitterness: 'high' }),
  g('espresso tonic', false, 'Espresso poured over tonic water and ice, bright and bittersweet.',
    ['Fill a glass with ice and 100 ml of tonic.', 'Pull a double shot.', 'Pour it slowly over the tonic.'],
    LIGHT, FRUITY, ['fruity', 'floral', 'sour/fermented'], { acidity: 'high' }),
  g('iced latte', true, 'A latte served over ice, creamy and refreshing.',
    ['Fill a glass with ice and cold milk.', 'Pull a double shot.', 'Pour the shot over the milk.'],
    MID, ['washed', 'honey', 'natural'], ['sweet', 'nutty/cocoa'], { bitterness: 'low' }),
  g('iced americano', false, 'Espresso over cold water and ice.',
    ['Fill a glass with ice and 150 ml of cold water.', 'Pull a double shot.', 'Pour over the ice and stir.'],
    ['light', 'medium-light', 'medium'], ['washed', 'natural'], ['fruity', 'sweet'], { acidity: 'high' }),
  g('vietnamese-style', true, 'Espresso over sweetened condensed milk, rich and sweet.',
    ['Add 1 to 2 tbsp condensed milk to a glass.', 'Pull a double shot of a dark roast on top.', 'Stir and add ice if you like.'],
    DARK, ['natural', 'washed'], ['nutty/cocoa', 'roasted', 'sweet'], { body: 'high', bitterness: 'high' }),
  g('doppio', false, 'A double shot of espresso, the standard cafe measure.',
    ['Dose about 18 g.', 'Pull roughly 36 g in 25 to 30 seconds.', 'Drink at once.'],
    ANY_ROAST, ALL_PROC, ['fruity', 'sweet'], { body: 'high' }),
  g('espresso romano', false, 'A shot served with a twist of lemon peel for a bright edge.',
    ['Pull a single shot.', 'Rub a lemon twist around the cup rim.', 'Serve with the peel on the saucer.'],
    DARK, ['washed', 'natural'], ['roasted', 'nutty/cocoa'], { bitterness: 'high' }),
  g('mocha', true, 'A latte with chocolate sauce or cocoa mixed in.',
    ['Stir 1 to 2 tbsp chocolate sauce into a double shot.', 'Add steamed milk.', 'Top with foam or cream.'],
    DARK, ['natural', 'washed'], ['nutty/cocoa', 'roasted'], { body: 'high' }),
  g('breve', true, 'A latte made with half-and-half instead of milk, very rich.',
    ['Pull a double shot.', 'Steam half-and-half gently.', 'Pour over the shot.'],
    MEDDARK, ['washed', 'honey'], ['nutty/cocoa', 'sweet'], { body: 'high' }),
  g('cold brew tonic', false, 'Cold brew or iced shot over tonic with a slice of citrus.',
    ['Fill a glass with ice and tonic.', 'Pour cold brew or a cooled shot on top.', 'Garnish with orange or lemon.'],
    LIGHT, FRUITY, ['fruity', 'floral'], { acidity: 'high' }),
  g('spanish latte', true, 'A latte sweetened with condensed milk, creamy and sweet.',
    ['Add 1 tbsp condensed milk to a glass.', 'Pull a double shot and stir.', 'Top with steamed milk.'],
    MEDDARK, ['washed', 'natural'], ['sweet', 'nutty/cocoa'], { sweetness: 'high' }),
  g('dirty chai', true, 'A chai latte with a shot of espresso added.',
    ['Steam milk with chai concentrate.', 'Pull a single or double shot.', 'Pour the chai milk over the shot.'],
    DARK, ['washed', 'natural'], ['spices', 'roasted'], { body: 'high' }),
];

export function findGuideDrink(name: string): GuideDrink | undefined {
  const n = name.trim().toLowerCase();
  return DRINK_GUIDE.find((d) => d.name === n);
}

const HIGH = 6;
const LOW = 4;

/** The roaster's-notes words that put a bean in `family` (the family name itself or its sub-tags). */
export function familyMatches(family: string, notes: string): string[] {
  const n = notes.toLowerCase();
  const hits = [family, ...(FLAVOURS[family] ?? [])].filter((t) => n.includes(t.toLowerCase()));
  // "dark chocolate" also contains "chocolate": keep the longer word only.
  return hits.filter((t) => !hits.some((o) => o !== t && o.includes(t)));
}

export interface SuitSignals {
  roast: boolean;
  process: boolean;
  /** Per matched flavour family, the words in the roaster's notes that matched it. */
  families: { family: string; words: string[] }[];
  /** Leanings the owner's averages meet, with the average. */
  leanings: { key: keyof Sliders; dir: 'high' | 'low'; value: number }[];
}

/** What makes `d` suit this bean: the signals `suggestDrink` scores. */
export function suitSignals(d: GuideDrink, input: { bean: Bean; myAvg: SliderAvg }): SuitSignals {
  const { bean, myAvg } = input;
  const leanings: SuitSignals['leanings'] = [];
  for (const [key, dir] of Object.entries(d.suits.leaning) as [keyof Sliders, 'high' | 'low'][]) {
    const value = myAvg[key];
    if (value !== null && (dir === 'high' ? value >= HIGH : value <= LOW)) leanings.push({ key, dir, value });
  }
  return {
    roast: d.suits.roast.includes(bean.roastLevel),
    process: d.suits.process.includes(bean.process),
    families: d.suits.families
      .map((family) => ({ family, words: familyMatches(family, bean.roasterNotes) }))
      .filter((f) => f.words.length > 0),
    leanings,
  };
}

export function suggestDrink(input: { bean: Bean; myAvg: SliderAvg; triedTypes: string[] }): GuideDrink {
  const tried = new Set(input.triedTypes.map((t) => t.trim().toLowerCase()));
  let best = DRINK_GUIDE[0];
  let bestScore = -Infinity;
  for (const d of DRINK_GUIDE) {
    const s = suitSignals(d, input);
    let score = (s.roast ? 2 : 0) + (s.process ? 1 : 0) + s.families.length + s.leanings.length;
    if (tried.has(d.name)) score -= 5;
    if (score > bestScore) { best = d; bestScore = score; }
  }
  return best;
}

export async function addGuideDrinkToTypes(db: JournalDB, g: GuideDrink): Promise<OptionRecord> {
  return db.transaction('rw', db.options, async () => {
    const all = await db.options.toArray();
    const types = all.filter((o) => o.kind === 'drinkType' && o.deletedAt === null);
    const existing = types.find((o) => o.value.trim().toLowerCase() === g.name.toLowerCase());
    if (existing) return existing;
    const now = Date.now();
    const rec: OptionRecord = {
      id: `guide:drinkType:${g.name}`, createdAt: now, updatedAt: now, deletedAt: null,
      kind: 'drinkType', value: g.name, hasMilk: g.hasMilk, hidden: false,
      order: types.reduce((m, o) => Math.max(m, o.order), -1) + 1,
    };
    await db.options.put(rec);
    return rec;
  });
}
