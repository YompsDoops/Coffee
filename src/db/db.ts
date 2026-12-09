import Dexie, { type Table } from 'dexie';
import {
  SCHEMA_VERSION, type Bean, type Drink, type Favourite, type OptionRecord, type PhotoMeta, type Place, type Roaster,
} from './schema';

export interface MetaRow { key: string; value: unknown }
export interface PhotoBlob { id: string; blob: Blob }

export class JournalDB extends Dexie {
  roasters!: Table<Roaster, string>;
  places!: Table<Place, string>;
  beans!: Table<Bean, string>;
  drinks!: Table<Drink, string>;
  photos!: Table<PhotoMeta, string>;
  options!: Table<OptionRecord, string>;
  favourites!: Table<Favourite, string>;
  photoBlobs!: Table<PhotoBlob, string>;
  meta!: Table<MetaRow, string>;

  constructor(name = 'espresso-journal') {
    super(name);
    this.version(1).stores({
      roasters: 'id, updatedAt',
      places: 'id, updatedAt',
      beans: 'id, updatedAt, roasterId',
      drinks: 'id, updatedAt, at, beanId, placeId',
      photos: 'id, updatedAt',
      options: 'id, updatedAt',
      photoBlobs: 'id',
      meta: 'key',
    });
    this.version(2).stores({ favourites: 'id, updatedAt, beanId' }).upgrade((tx) =>
      // Backfill without touching updatedAt so the migration is not a pending change.
      tx.table('beans').toCollection().modify((b) => { if (b.onHand === undefined) b.onHand = false; }));
    this.on('populate', (tx) => {
      tx.table('meta').put({ key: 'schemaVersion', value: SCHEMA_VERSION });
    });
  }
}

export function makeDb(name?: string): JournalDB {
  return new JournalDB(name);
}

export const db = makeDb();
