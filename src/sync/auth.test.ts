import { createGoogleAuth, DRIVE_SCOPE, type GisLike } from './auth';

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, String(v)); },
  };
}

function fakeGis(expiresIn = 3600) {
  const calls = { prompts: [] as (string | undefined)[], scope: '', revoked: [] as string[] };
  const gis: GisLike = {
    accounts: {
      oauth2: {
        initTokenClient: (cfg) => {
          calls.scope = cfg.scope;
          return {
            requestAccessToken: (o) => {
              calls.prompts.push(o?.prompt);
              cfg.callback({ access_token: 'tok', expires_in: expiresIn });
            },
          };
        },
        revoke: (t, done) => { calls.revoked.push(t); done?.(); },
      },
    },
  };
  return { gis, calls };
}

describe('google auth', () => {
  it('hasValidToken is false inside the 60 s expiry window', async () => {
    const { gis } = fakeGis(3600);
    let t = 1_000_000;
    const auth = createGoogleAuth('cid', { loadGis: async () => gis, storage: memStorage(), now: () => t });
    await auth.requestToken();
    expect(auth.getToken()).toBe('tok');
    t += 3600_000 - 61_000;
    expect(auth.hasValidToken()).toBe(true);
    t = 1_000_000 + 3600_000 - 59_000;
    expect(auth.hasValidToken()).toBe(false);
  });

  it('is unconfigured when client id is missing', async () => {
    const auth = createGoogleAuth(undefined, { storage: memStorage() });
    expect(auth.configured).toBe(false);
    expect(auth.hasValidToken()).toBe(false);
    await expect(auth.requestToken()).rejects.toThrow(/not configured/i);
  });

  it('uses consent first, then empty prompt; requests drive.file scope', async () => {
    const { gis, calls } = fakeGis();
    const auth = createGoogleAuth('cid', { loadGis: async () => gis, storage: memStorage(), now: () => 0 });
    expect(auth.signedInBefore()).toBe(false);
    await auth.requestToken();
    await auth.requestToken();
    expect(calls.prompts).toEqual(['consent', '']);
    expect(calls.scope).toBe(DRIVE_SCOPE);
    expect(auth.signedInBefore()).toBe(true);
  });

  it('rehydrates from storage and signOut revokes and clears but keeps signedInBefore', async () => {
    const storage = memStorage();
    const { gis, calls } = fakeGis();
    const a1 = createGoogleAuth('cid', { loadGis: async () => gis, storage, now: () => 0 });
    await a1.requestToken();
    const a2 = createGoogleAuth('cid', { loadGis: async () => gis, storage, now: () => 0 });
    expect(a2.hasValidToken()).toBe(true);
    await a2.signOut();
    expect(calls.revoked).toEqual(['tok']);
    expect(a2.getToken()).toBeNull();
    expect(storage.getItem('ej.auth')).toBeNull();
    expect(a2.signedInBefore()).toBe(true);
  });

  it('rejects when GIS reports an error', async () => {
    const gis: GisLike = {
      accounts: { oauth2: {
        initTokenClient: (cfg) => ({ requestAccessToken: () => cfg.callback({ error: 'access_denied' }) }),
        revoke: () => {},
      } },
    };
    const auth = createGoogleAuth('cid', { loadGis: async () => gis, storage: memStorage() });
    await expect(auth.requestToken()).rejects.toThrow(/access_denied/);
  });
});
