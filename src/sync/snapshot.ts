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

const roaster = z.object({ ...base, name: z.string(), location: z.string().optional(), website: z.string().optional() });
const place = z.object({
  ...base, kind: z.enum(['home', 'cafe']), name: z.string(), city: z.string().optional(),
  roasterId: z.string().nullable().optional(),
});
const bean = z.object({
  ...base, roasterId: z.string(), name: z.string(), origin: z.string(),
  process: z.enum(['washed', 'natural', 'honey', 'anaerobic', 'other', 'unknown']),
  variety: z.string().optional(),
  roastLevel: z.enum(['light', 'medium-light', 'medium', 'medium-dark', 'dark', 'unknown']),
  roastDate: z.string().optional(), roasterNotes: z.string(), photoIds: z.array(z.string()),
  wouldRebuy: z.boolean(), onHand: z.boolean().default(false), whereToBuy: z.string().optional(), personalNotes: z.string().optional(),
});
const drink = z.object({
  ...base, at: ts, placeId: z.string(), drinkType: z.string(), beanId: z.string().nullable(),
  unknownBeanLabel: z.string().optional(), milk: z.string().optional(),
  sliders: z.object({ acidity: slider, sweetness: slider, body: slider, bitterness: slider }),
  flavourTags: z.array(z.string()), notes: z.string(), rating: z.number().min(0.5).max(5),
  photoId: z.string().nullable().optional(),
});
const photo = z.object({
  ...base, driveFileId: z.string().nullable(), width: ts, height: ts, bytes: ts,
});
const option = z.object({
  ...base, kind: z.enum(['drinkType', 'flavourTag', 'milk']), value: z.string(),
  parent: z.string().optional(), hasMilk: z.boolean().optional(), hidden: z.boolean(), order: ts,
});

const favourite = z.object({ ...base, drinkType: z.string(), beanId: z.string(), rank: ts });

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
}) as unknown as z.ZodType<Snapshot>;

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
  return parsed.data;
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
