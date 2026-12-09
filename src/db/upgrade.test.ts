import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { makeDb } from './db';

describe('Dexie v2 upgrade', () => {
  it('backfills onHand false on legacy beans without touching updatedAt', async () => {
    const name = `upgrade-${Date.now()}`;
    const v1 = new Dexie(name);
    v1.version(1).stores({
      roasters: 'id, updatedAt', places: 'id, updatedAt', beans: 'id, updatedAt, roasterId',
      drinks: 'id, updatedAt, at, beanId, placeId', photos: 'id, updatedAt', options: 'id, updatedAt',
      photoBlobs: 'id', meta: 'key',
    });
    await v1.table('beans').put({
      id: 'b', createdAt: 1, updatedAt: 7, deletedAt: null, roasterId: 'r', name: 'Old', origin: '',
      process: 'washed', roastLevel: 'light', roasterNotes: '', photoIds: [], wouldRebuy: false,
    });
    v1.close();
    const db = makeDb(name);
    const bean = await db.beans.get('b');
    expect(bean?.onHand).toBe(false);
    expect(bean?.updatedAt).toBe(7);
  });
});
