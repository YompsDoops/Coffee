import { describe, expect, it, vi } from 'vitest';
import { requestPersistentStorage } from './persist';

const nav = (storage: unknown) => ({ storage }) as unknown as Pick<Navigator, 'storage'>;

describe('requestPersistentStorage', () => {
  it('asks for persistence and returns the answer', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    expect(await requestPersistentStorage(nav({ persist, persisted: vi.fn().mockResolvedValue(false) }))).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('does not ask again when already persisted', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    expect(await requestPersistentStorage(nav({ persist, persisted: vi.fn().mockResolvedValue(true) }))).toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });

  it('never throws: unsupported, rejecting or throwing APIs give null', async () => {
    expect(await requestPersistentStorage(nav(undefined))).toBeNull();
    expect(await requestPersistentStorage(nav({}))).toBeNull();
    expect(await requestPersistentStorage(undefined)).toBeNull();
    expect(await requestPersistentStorage(nav({ persist: vi.fn().mockRejectedValue(new Error('no')) }))).toBeNull();
    expect(await requestPersistentStorage(nav({ persist: () => { throw new Error('sync'); } }))).toBeNull();
  });
});
