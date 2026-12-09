import { z } from 'zod';
import type { JournalDB } from '../db/db';
import { SCHEMA_VERSION, SYNCED_TABLES, type Snapshot } from '../db/schema';

export class NewerSchemaError extends Error {
  constructor(message = 'Data was written by a newer version of the app') {
    super(message);
    this.name = 'NewerSchemaError';
  }
}
export class InvalidSnapshotError extends Error {
  constructor(message = 'Data is not a valid journal snapshot') {
    super(message);
    this.name = 'InvalidSnapshotError';
  }
}

const ts = z.number().finite();
const base = { id: z.string().min(1), createdAt: ts, updatedAt: ts, deletedAt: ts.nullable() };
const slider = z.number().int().min(0).max(10).nullable();

// Records are loose objects: a field this version does not know (written by a newer app that did not
// bump SCHEMA_VERSION) is kept, not stripped, so syncing from an older phone never deletes it.
const roaster = z.looseObject({ ...base, name: z.string(), location: z.string().optional(), website: z.string().optional() });
const place = z.looseObject({
  ...base, kind: z.enum(['home', 'cafe']), name: z.string(), city: z.string().optional(),
  roasterId: z.string().nullable().optional(),
});
const bean = z.looseObject({
  ...base, roasterId: z.string(), name: z.string(), origin: z.string(),
  process: z.enum(['washed', 'natural', 'honey', 'anaerobic', 'other', 'unknown']),
  variety: z.string().optional(),
  roastLevel: z.enum(['light', 'medium-light', 'medium', 'medium-dark', 'dark', 'unknown']),
  roastDate: z.string().optional(), roasterNotes: z.string(), photoIds: z.array(z.string()),
  wouldRebuy: z.boolean(), onHand: z.boolean().default(false), whereToBuy: z.string().optional(), personalNotes: z.string().optional(),
});
const drink = z.looseObject({
  ...base, at: ts, placeId: z.string(), drinkType: z.string(), beanId: z.string().nullable(),
  unknownBeanLabel: z.string().optional(), milk: z.string().optional(),
  sliders: z.object({ acidity: slider, sweetness: slider, body: slider, bitterness: slider }),
  flavourTags: z.array(z.string()), notes: z.string(), rating: z.number().min(0.5).max(5),
  photoId: z.string().nullable().optional(),
});
const photo = z.looseObject({
  ...base, driveFileId: z.string().nullable(), width: ts, height: ts, bytes: ts,
});
const option = z.looseObject({
  ...base, kind: z.enum(['drinkType', 'flavourTag', 'milk']), value: z.string(),
  parent: z.string().optional(), hasMilk: z.boolean().optional(), hidden: z.boolean(), order: ts,
});
const favourite = z.looseObject({ ...base, drinkType: z.string(), beanId: z.string(), rank: ts });

export const snapshotSchema = z.object({
  schemaVersion: z.number().int(),
  exportedAt: ts,
  roasters: z.array(roaster),
  places: z.array(place),
  beans: z.array(bean),
  drinks: z.array(drink),
  photos: z.array(photo),
  options: z.array(option),
  favourites: z.array(favourite).default([]),
});

// ---- Compile-time guard: the zod output must match the TypeScript types exactly ----------------
// If a field is added, renamed, retyped or made optional in schema.ts but not here (or the other way
// round), one of the `Assert<...>` lines below stops `tsc -b` (and so `npm run build`) with an error.
// Loose objects add a `[k: string]: unknown` index signature; it is removed before comparing.
type NoIndex<T> = { [K in keyof T as string extends K ? never : number extends K ? never : symbol extends K ? never : K]: T[K] };
/** Same keys, same optionality, mutually assignable. Plain assignability alone misses a typo in an optional key. */
type Same<A, B> =
  [Exclude<keyof A, keyof B>, Exclude<keyof B, keyof A>] extends [never, never]
    ? [{ [K in keyof A as {} extends Pick<A, K> ? K : never]: 1 }, { [K in keyof B as {} extends Pick<B, K> ? K : never]: 1 }] extends
      [{ [K in keyof B as {} extends Pick<B, K> ? K : never]: 1 }, { [K in keyof A as {} extends Pick<A, K> ? K : never]: 1 }]
      ? [A] extends [B] ? ([B] extends [A] ? true : false) : false
      : false
    : false;
type Assert<T extends true> = T;
type Out = z.output<typeof snapshotSchema>;
type Row<K extends keyof Out> = Out[K] extends (infer R)[] ? NoIndex<R> : never;
type SnapshotRows = { [K in (typeof SYNCED_TABLES)[number]]: Snapshot[K][number] };
export type SnapshotSchemaChecks = [
  Assert<Same<Row<'roasters'>, SnapshotRows['roasters']>>,
  Assert<Same<Row<'places'>, SnapshotRows['places']>>,
  Assert<Same<Row<'beans'>, SnapshotRows['beans']>>,
  Assert<Same<Row<'drinks'>, SnapshotRows['drinks']>>,
  Assert<Same<Row<'drinks'>['sliders'], SnapshotRows['drinks']['sliders']>>,
  Assert<Same<Row<'photos'>, SnapshotRows['photos']>>,
  Assert<Same<Row<'options'>, SnapshotRows['options']>>,
  Assert<Same<Row<'favourites'>, SnapshotRows['favourites']>>,
  Assert<Same<{ [K in keyof Out]: 1 }, { [K in keyof Snapshot]: 1 }>>,
  Assert<Same<Pick<Out, 'schemaVersion' | 'exportedAt'>, Pick<Snapshot, 'schemaVersion' | 'exportedAt'>>>,
];

/** Upgrade steps keyed by the version they upgrade FROM. v1 is current, so none yet. */
const migrations: Record<number, (s: Record<string, unknown>) => Record<string, unknown>> = {};

export function migrateSnapshot(raw: unknown): Snapshot {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new InvalidSnapshotError();
  let obj = raw as Record<string, unknown>;
  const v = obj.schemaVersion;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) throw new InvalidSnapshotError('Missing schemaVersion');
  if (v > SCHEMA_VERSION) throw new NewerSchemaError();
  for (let cur = v; cur < SCHEMA_VERSION; cur++) {
    const step = migrations[cur];
    if (!step) throw new InvalidSnapshotError(`No migration from schema ${cur}`);
    obj = { ...step(obj), schemaVersion: cur + 1 };
  }
  const parsed = snapshotSchema.safeParse(obj);
  if (!parsed.success) throw new InvalidSnapshotError(parsed.error.issues[0]?.message);
  const snapshot: Snapshot = parsed.data; // no cast: checked field by field by SnapshotSchemaChecks
  return snapshot;
}

export async function exportSnapshot(db: JournalDB, now: number = Date.now()): Promise<Snapshot> {
  return db.transaction('r', SYNCED_TABLES.map((t) => db[t]), async () => {
    const [roasters, places, beans, drinks, photos, options, favourites] = await Promise.all(
      SYNCED_TABLES.map((t) => db[t].toArray()),
    );
    return { schemaVersion: SCHEMA_VERSION, exportedAt: now, roasters, places, beans, drinks, photos, options, favourites } as Snapshot;
  });
}

/** Writes a record only when absent locally or strictly newer than the local copy. */
export async function applySnapshot(db: JournalDB, s: Snapshot): Promise<void> {
  await db.transaction('rw', SYNCED_TABLES.map((t) => db[t]), async () => {
    for (const t of SYNCED_TABLES) {
      const table = db[t] as unknown as {
        bulkGet(ids: string[]): Promise<({ updatedAt: number } | undefined)[]>;
        bulkPut(rows: unknown[]): Promise<unknown>;
      };
      const incoming = s[t] as { id: string; updatedAt: number }[];
      const locals = await table.bulkGet(incoming.map((r) => r.id));
      const toWrite = incoming.filter((r, i) => !locals[i] || r.updatedAt > locals[i]!.updatedAt);
      if (toWrite.length) await table.bulkPut(toWrite);
    }
  });
}
