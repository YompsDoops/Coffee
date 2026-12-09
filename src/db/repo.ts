import type { JournalDB } from './db';
import {
  SYNCED_TABLES, type Base, type Bean, type Drink, type ID, type OptionRecord, type Place, type Process,
  type RoastLevel, type Roaster,
} from './schema';
import { HOME_PLACE_ID } from './seeds';

export class ValidationError extends Error {
  field: string;
  constructor(field: string, message: string) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
  }
}

export type DrinkInput = Omit<Drink, keyof Base> & { id?: ID };
export type BeanInput = Omit<Bean, keyof Base | 'onHand'> & { id?: ID; onHand?: boolean };
export interface DrinkView extends Drink { beanName: string | null; roasterName: string | null; placeName: string }
export interface BeanView extends Bean { roasterName: string; avgRating: number | null; drinkCount: number; coverPhotoId: ID | null }
export interface BeanFilter { rebuyOnly?: boolean; roasterId?: ID; origin?: string; process?: Process; roastLevel?: RoastLevel }

export const newId = () => crypto.randomUUID();
const norm = (s: string) => s.trim().toLowerCase();

/** Build a full record from input, keeping createdAt/id when updating. */
function stamp<T extends Base>(existing: T | undefined, input: Omit<T, keyof Base> & { id?: ID }): T {
  const now = Date.now();
  return {
    ...input,
    id: existing?.id ?? input.id ?? newId(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    deletedAt: existing?.deletedAt ?? null,
  } as T;
}

export async function findOrCreateRoaster(db: JournalDB, name: string): Promise<Roaster> {
  const clean = name.trim();
  if (!clean) throw new ValidationError('name', 'Roaster name is required');
  const found = (await db.roasters.toArray()).find((r) => r.deletedAt === null && norm(r.name) === norm(clean));
  if (found) return found;
  const r = stamp<Roaster>(undefined, { name: clean });
  await db.roasters.add(r);
  return r;
}

export async function findOrCreatePlace(db: JournalDB, name: string, roasterId?: ID | null): Promise<Place> {
  const clean = name.trim();
  if (!clean) throw new ValidationError('name', 'Place name is required');
  const found = (await db.places.toArray()).find((p) => p.deletedAt === null && norm(p.name) === norm(clean));
  if (found) return found;
  const p = stamp<Place>(undefined, { kind: 'cafe', name: clean, roasterId: roasterId ?? null });
  await db.places.add(p);
  return p;
}

export async function saveBean(db: JournalDB, input: BeanInput): Promise<Bean> {
  if (!input.roasterId) throw new ValidationError('roasterId', 'Roaster is required');
  if (!input.name || !input.name.trim()) throw new ValidationError('name', 'Bean name is required');
  const existing = input.id ? await db.beans.get(input.id) : undefined;
  const onHand = input.onHand ?? existing?.onHand ?? false;
  const bean = stamp<Bean>(existing, { ...input, onHand, name: input.name.trim() });
  await db.beans.put(bean);
  return bean;
}

function validateDrink(input: DrinkInput): void {
  if (!input.drinkType || !input.drinkType.trim()) throw new ValidationError('drinkType', 'Drink type is required');
  const r = input.rating;
  if (typeof r !== 'number' || !Number.isFinite(r) || r < 0.5 || r > 5 || (r * 2) % 1 !== 0) {
    throw new ValidationError('rating', 'Rating must be 0.5 to 5 in 0.5 steps');
  }
  for (const key of ['acidity', 'sweetness', 'body', 'bitterness'] as const) {
    const v = input.sliders?.[key];
    if (v === null) continue;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 10) {
      throw new ValidationError(`sliders.${key}`, `${key} must be an integer 0-10 or null`);
    }
  }
}

export async function saveDrink(db: JournalDB, input: DrinkInput): Promise<Drink> {
  validateDrink(input);
  const existing = input.id ? await db.drinks.get(input.id) : undefined;
  const drink = stamp<Drink>(existing, input);
  await db.drinks.put(drink);
  return drink;
}

export async function deleteDrink(db: JournalDB, id: ID): Promise<void> {
  const d = await db.drinks.get(id);
  if (!d || d.deletedAt !== null) return;
  const now = Date.now();
  await db.drinks.put({ ...d, deletedAt: now, updatedAt: now });
}

export async function deleteBean(db: JournalDB, id: ID): Promise<number> {
  return db.transaction('rw', db.beans, db.drinks, db.roasters, async () => {
    const bean = await db.beans.get(id);
    if (!bean || bean.deletedAt !== null) return 0;
    const roaster = await db.roasters.get(bean.roasterId);
    const label = [roaster?.name, bean.name].filter(Boolean).join(' ');
    const now = Date.now();
    const drinks = (await db.drinks.where('beanId').equals(id).toArray()).filter((d) => d.deletedAt === null);
    for (const d of drinks) {
      await db.drinks.put({ ...d, beanId: null, unknownBeanLabel: label, updatedAt: now });
    }
    await db.beans.put({ ...bean, deletedAt: now, updatedAt: now });
    return drinks.length;
  });
}

export async function listDrinks(db: JournalDB, opts: { search?: string } = {}): Promise<DrinkView[]> {
  const [drinks, beans, roasters, places] = await Promise.all([
    db.drinks.toArray(), db.beans.toArray(), db.roasters.toArray(), db.places.toArray(),
  ]);
  const beanMap = new Map(beans.map((b) => [b.id, b]));
  const roasterMap = new Map(roasters.map((r) => [r.id, r]));
  const placeMap = new Map(places.map((p) => [p.id, p]));
  let views: DrinkView[] = drinks.filter((d) => d.deletedAt === null).map((d) => {
    const bean = d.beanId ? beanMap.get(d.beanId) : undefined;
    return {
      ...d,
      beanName: bean?.name ?? null,
      roasterName: bean ? roasterMap.get(bean.roasterId)?.name ?? null : null,
      placeName: placeMap.get(d.placeId)?.name ?? '',
    };
  });
  const q = opts.search ? norm(opts.search) : '';
  if (q) {
    views = views.filter((v) =>
      [v.beanName, v.roasterName, v.placeName, v.drinkType, ...v.flavourTags, v.notes, v.unknownBeanLabel]
        .some((s) => !!s && s.toLowerCase().includes(q)));
  }
  return views.sort((a, b) => b.at - a.at);
}

async function buildBeanViews(db: JournalDB): Promise<BeanView[]> {
  const [beans, roasters, drinks] = await Promise.all([db.beans.toArray(), db.roasters.toArray(), db.drinks.toArray()]);
  const roasterMap = new Map(roasters.map((r) => [r.id, r]));
  const byBean = new Map<ID, Drink[]>();
  for (const d of drinks) {
    if (d.deletedAt !== null || !d.beanId) continue;
    (byBean.get(d.beanId) ?? byBean.set(d.beanId, []).get(d.beanId)!).push(d);
  }
  return beans.filter((b) => b.deletedAt === null).map((b) => {
    const ds = byBean.get(b.id) ?? [];
    const avgRating = ds.length ? ds.reduce((s, d) => s + d.rating, 0) / ds.length : null;
    return {
      ...b,
      roasterName: roasterMap.get(b.roasterId)?.name ?? '',
      avgRating,
      drinkCount: ds.length,
      coverPhotoId: b.photoIds[0] ?? null,
    };
  });
}

export async function listBeans(db: JournalDB, filter: BeanFilter = {}): Promise<BeanView[]> {
  const views = await buildBeanViews(db);
  return views
    .filter((b) =>
      (!filter.rebuyOnly || b.wouldRebuy) &&
      (!filter.roasterId || b.roasterId === filter.roasterId) &&
      (!filter.origin || b.origin === filter.origin) &&
      (!filter.process || b.process === filter.process) &&
      (!filter.roastLevel || b.roastLevel === filter.roastLevel))
    .sort((a, b) => {
      if (a.avgRating === null && b.avgRating !== null) return 1;
      if (b.avgRating === null && a.avgRating !== null) return -1;
      if (a.avgRating !== null && b.avgRating !== null && a.avgRating !== b.avgRating) return b.avgRating - a.avgRating;
      return a.name.localeCompare(b.name);
    });
}

export async function getBeanDetail(
  db: JournalDB, id: ID,
): Promise<{ bean: BeanView; drinks: DrinkView[]; myTopTags: string[] } | null> {
  const bean = (await buildBeanViews(db)).find((b) => b.id === id);
  if (!bean) return null;
  const drinks = (await listDrinks(db)).filter((d) => d.beanId === id);
  const counts = new Map<string, number>();
  for (const d of drinks) for (const t of d.flavourTags) counts.set(t, (counts.get(t) ?? 0) + 1);
  const myTopTags = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([t]) => t);
  return { bean, drinks, myTopTags };
}

export async function lastUsedPlaceId(db: JournalDB): Promise<ID> {
  const [latest] = await listDrinks(db);
  if (latest) {
    const p = await db.places.get(latest.placeId);
    if (p && p.deletedAt === null) return p.id;
  }
  return HOME_PLACE_ID;
}

export async function listOptions(db: JournalDB, kind: OptionRecord['kind']): Promise<OptionRecord[]> {
  const all = await db.options.toArray();
  return all.filter((o) => o.kind === kind && o.deletedAt === null && !o.hidden).sort((a, b) => a.order - b.order);
}

export async function saveOption(
  db: JournalDB, input: Omit<OptionRecord, keyof Base> & { id?: ID },
): Promise<OptionRecord> {
  if (!input.value || !input.value.trim()) throw new ValidationError('value', 'Value is required');
  const existing = input.id ? await db.options.get(input.id) : undefined;
  const opt = stamp<OptionRecord>(existing, { ...input, value: input.value.trim() });
  await db.options.put(opt);
  return opt;
}

export async function pendingChangeCount(db: JournalDB, since: number): Promise<number> {
  let n = 0;
  for (const t of SYNCED_TABLES) n += await db.table(t).where('updatedAt').above(since).count();
  return n;
}
