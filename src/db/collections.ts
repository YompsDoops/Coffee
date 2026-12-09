import type { JournalDB } from './db';
import { suggestDrink, type GuideDrink } from '../guide/drinkGuide';
import type { SliderAvg } from '../profile/profile';
import { newId, listBeans, listDrinks, type BeanView } from './repo';
import type { Drink, Favourite, ID } from './schema';

export interface BestAs { drinkType: string; avg: number; n: number }
export interface CupboardItem extends BeanView { daysSinceRoast: number | null; bestAs: BestAs | null; tryNext: GuideDrink }
export interface PairStat { drinkType: string; beanId: ID; beanName: string; roasterName: string; avg: number; n: number }
export interface FavouriteView extends Favourite { stat: PairStat }

const SLIDERS = ['acidity', 'sweetness', 'body', 'bitterness'] as const;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const DAY = 86_400_000;

function groupByType(drinks: Drink[]): BestAs[] {
  const m = new Map<string, number[]>();
  for (const d of drinks) (m.get(d.drinkType) ?? m.set(d.drinkType, []).get(d.drinkType)!).push(d.rating);
  return [...m].map(([drinkType, rs]) => ({ drinkType, avg: mean(rs), n: rs.length }));
}

const byAvgNCount = (a: BestAs, b: BestAs) =>
  b.avg - a.avg || b.n - a.n || a.drinkType.localeCompare(b.drinkType);

/** The drink type these drinks rate best as (highest average, then most drinks), or null with no drinks. */
export const bestAs = (drinks: Drink[]): BestAs | null => groupByType(drinks).sort(byAvgNCount)[0] ?? null;

/** Mean of each taste slider over the drinks that set it (null when none did). */
export function sliderAvg(drinks: Drink[]): SliderAvg {
  const out = { acidity: null, sweetness: null, body: null, bitterness: null } as SliderAvg;
  for (const k of SLIDERS) {
    const vals = drinks.map((d) => d.sliders[k]).filter((v): v is number => typeof v === 'number');
    out[k] = vals.length ? mean(vals) : null;
  }
  return out;
}

function wholeDaysSince(roastDate: string | undefined, now: number): number | null {
  const m = roastDate && /^(\d{4})-(\d{2})-(\d{2})$/.exec(roastDate);
  if (!m) return null;
  const start = new Date(+m[1], +m[2] - 1, +m[3]);
  const today = new Date(now);
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  // Compare calendar days (UTC of local Y/M/D) so DST shifts do not skew the count.
  const days = Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate())
    - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / DAY);
  return days;
}

export async function listCupboard(db: JournalDB, now: number = Date.now()): Promise<CupboardItem[]> {
  const [beans, drinks] = await Promise.all([listBeans(db), db.drinks.toArray()]);
  const live = drinks.filter((d) => d.deletedAt === null && d.beanId);
  const items = beans.filter((b) => b.onHand).map((b) => {
    const ds = live.filter((d) => d.beanId === b.id);
    const lastAt = ds.reduce((m, d) => Math.max(m, d.at), -Number.MAX_VALUE);
    const tryNext = suggestDrink({ bean: b, myAvg: sliderAvg(ds), triedTypes: ds.map((d) => d.drinkType) });
    return { item: { ...b, daysSinceRoast: wholeDaysSince(b.roastDate, now), bestAs: bestAs(ds), tryNext } as CupboardItem, lastAt };
  });
  return items
    .sort((a, b) => b.lastAt - a.lastAt || a.item.name.localeCompare(b.item.name))
    .map((x) => x.item);
}

async function patchBean(db: JournalDB, beanId: ID, patch: { onHand: boolean } | { wouldRebuy: boolean }): Promise<void> {
  await db.transaction('rw', db.beans, async () => {
    const b = await db.beans.get(beanId);
    if (!b || b.deletedAt !== null) return;
    await db.beans.put({ ...b, ...patch, updatedAt: Date.now() });
  });
}

export const setOnHand = (db: JournalDB, beanId: ID, onHand: boolean) => patchBean(db, beanId, { onHand });
export const setWouldRebuy = (db: JournalDB, beanId: ID, v: boolean) => patchBean(db, beanId, { wouldRebuy: v });

export async function listBestBeans(db: JournalDB): Promise<BeanView[]> {
  return (await listBeans(db))
    .filter((b) => b.drinkCount > 0)
    .sort((a, b) => b.avgRating! - a.avgRating! || b.drinkCount - a.drinkCount || a.name.localeCompare(b.name));
}

export async function listPairs(db: JournalDB): Promise<PairStat[]> {
  const [beans, drinks] = await Promise.all([listBeans(db), listDrinks(db)]);
  const beanMap = new Map(beans.map((b) => [b.id, b]));
  const groups = new Map<string, Drink[]>();
  for (const d of drinks) {
    if (!d.beanId || !beanMap.has(d.beanId)) continue;
    const key = `${d.drinkType}\u0000${d.beanId}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(d);
  }
  return [...groups.values()].map((ds) => {
    const b = beanMap.get(ds[0].beanId!)!;
    return {
      drinkType: ds[0].drinkType, beanId: b.id, beanName: b.name, roasterName: b.roasterName,
      avg: mean(ds.map((d) => d.rating)), n: ds.length,
    };
  }).sort((a, b) => b.avg - a.avg || b.n - a.n || a.beanName.localeCompare(b.beanName) || a.drinkType.localeCompare(b.drinkType));
}

async function liveFavourites(db: JournalDB): Promise<Favourite[]> {
  const all = (await db.favourites.toArray()).filter((f) => f.deletedAt === null);
  return all.sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const pairKey = (f: Pick<Favourite, 'drinkType' | 'beanId'>) => `${f.drinkType}\u0000${f.beanId}`;

/**
 * The favourites the ranking shows, in its order: live ones whose bean is live, each (drinkType,
 * bean) once (the lowest rank wins when two devices added the same pair). listFavourites and
 * moveFavourite both use this, so a move's index always means the same row the owner sees.
 */
async function shownFavourites(db: JournalDB): Promise<Favourite[]> {
  const [favs, beans] = await Promise.all([liveFavourites(db), db.beans.toArray()]);
  const live = new Set(beans.filter((b) => b.deletedAt === null).map((b) => b.id));
  const seen = new Set<string>();
  return favs.filter((f) => {
    if (!live.has(f.beanId) || seen.has(pairKey(f))) return false;
    seen.add(pairKey(f));
    return true;
  });
}

/** Soft-deletes live favourites with the same pair as `f` but another id (hidden duplicates). */
async function dropDuplicatesOf(db: JournalDB, f: Favourite, now: number): Promise<void> {
  const dups = (await liveFavourites(db)).filter((x) => x.id !== f.id && pairKey(x) === pairKey(f));
  for (const d of dups) await db.favourites.put({ ...d, deletedAt: now, updatedAt: now });
}

export async function listFavourites(db: JournalDB): Promise<FavouriteView[]> {
  const [favs, pairs, beans] = await Promise.all([shownFavourites(db), listPairs(db), listBeans(db)]);
  const beanMap = new Map(beans.map((b) => [b.id, b]));
  const pairMap = new Map(pairs.map((p) => [`${p.drinkType}\u0000${p.beanId}`, p]));
  const out: FavouriteView[] = [];
  for (const f of favs) {
    const b = beanMap.get(f.beanId);
    if (!b) continue;
    const stat = pairMap.get(`${f.drinkType}\u0000${f.beanId}`)
      ?? { drinkType: f.drinkType, beanId: b.id, beanName: b.name, roasterName: b.roasterName, avg: 0, n: 0 };
    out.push({ ...f, stat });
  }
  return out;
}

export async function addFavourite(db: JournalDB, drinkType: string, beanId: ID): Promise<Favourite> {
  return db.transaction('rw', db.favourites, async () => {
    const favs = await liveFavourites(db);
    const existing = favs.find((f) => f.drinkType === drinkType && f.beanId === beanId);
    if (existing) return existing;
    const now = Date.now();
    const rank = favs.length ? favs[favs.length - 1].rank + 1 : 1;
    // Re-adding a removed favourite undeletes it rather than making a second record for the pair.
    const removed = (await db.favourites.toArray())
      .filter((f) => f.drinkType === drinkType && f.beanId === beanId)
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0];
    if (removed) {
      const back: Favourite = { ...removed, deletedAt: null, rank, updatedAt: Math.max(now, removed.updatedAt + 1) };
      await db.favourites.put(back);
      return back;
    }
    const fav: Favourite = { id: newId(), createdAt: now, updatedAt: now, deletedAt: null, drinkType, beanId, rank };
    await db.favourites.add(fav);
    return fav;
  });
}

export async function moveFavourite(db: JournalDB, id: ID, toIndex: number): Promise<void> {
  await db.transaction('rw', db.favourites, db.beans, async () => {
    const favs = await shownFavourites(db);
    const moving = favs.find((f) => f.id === id);
    if (!moving) return;
    const others = favs.filter((f) => f.id !== id);
    const i = Math.max(0, Math.min(toIndex, others.length));
    const prev = others[i - 1];
    const next = others[i];
    const now = Date.now();
    // A hidden duplicate of the pair (added on another device) could otherwise outrank the moved row.
    await dropDuplicatesOf(db, moving, now);
    let rank: number;
    if (prev && next) rank = (prev.rank + next.rank) / 2;
    else if (prev) rank = prev.rank + 1;
    else if (next) rank = next.rank - 1;
    else return;
    if (prev && next && !(rank > prev.rank && rank < next.rank)) {
      // Neighbours share a rank (two devices added favourites offline) or sit on adjacent floats:
      // no distinct midpoint, so renumber everyone shown 1..n in the new order.
      const ordered = [...others.slice(0, i), moving, ...others.slice(i)];
      for (const [k, f] of ordered.entries()) {
        if (f.rank !== k + 1 || f === moving) await db.favourites.put({ ...f, rank: k + 1, updatedAt: now });
      }
      return;
    }
    await db.favourites.put({ ...moving, rank, updatedAt: now });
  });
}

export async function removeFavourite(db: JournalDB, id: ID): Promise<void> {
  await db.transaction('rw', db.favourites, async () => {
    const f = await db.favourites.get(id);
    if (!f || f.deletedAt !== null) return;
    const now = Date.now();
    await db.favourites.put({ ...f, deletedAt: now, updatedAt: now });
    await dropDuplicatesOf(db, f, now); // otherwise a hidden duplicate would appear in its place
  });
}
