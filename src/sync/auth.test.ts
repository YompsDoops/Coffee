import { afterEach, vi } from 'vitest';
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

  it('rehydrates from storage and signOut revokes and clears the token and signedInBefore, also for a fresh Auth', async () => {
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
    expect(a2.signedInBefore()).toBe(false);
    const a3 = createGoogleAuth('cid', { loadGis: async () => gis, storage, now: () => 0 });
    expect(a3.signedInBefore()).toBe(false);
    expect(a3.hasValidToken()).toBe(false);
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

  it('with GIS preloaded, requestToken calls requestAccessToken synchronously', async () => {
    const { gis, calls } = fakeGis();
    let loads = 0;
    const auth = createGoogleAuth('cid', { loadGis: async () => { loads++; return gis; }, storage: memStorage(), now: () => 0 });
    await auth.preload();
    expect(loads).toBe(1);
    const p = auth.requestToken();
    // no await between the call and the popup request
    expect(calls.prompts).toEqual(['consent']);
    await p;
    expect(auth.hasValidToken()).toBe(true);
    expect(loads).toBe(1);
  });

  it('preload is a no-op when not configured', async () => {
    let loads = 0;
    const auth = createGoogleAuth(undefined, { loadGis: async () => { loads++; throw new Error('x'); }, storage: memStorage() });
    await expect(auth.preload()).resolves.toBeUndefined();
    expect(loads).toBe(0);
  });

  it('rejects when the popup is closed', async () => {
    const gis: GisLike = {
      accounts: { oauth2: {
        initTokenClient: (cfg) => ({ requestAccessToken: () => cfg.error_callback?.({ type: 'popup_closed' }) }),
        revoke: () => {},
      } },
    };
    const auth = createGoogleAuth('cid', { loadGis: async () => gis, storage: memStorage() });
    await auth.preload();
    await expect(auth.requestToken()).rejects.toThrow(/popup_closed/);
  });

  it('signOut clears the revoke fallback timer', async () => {
    const { gis } = fakeGis();
    const auth = createGoogleAuth('cid', { loadGis: async () => gis, storage: memStorage(), now: () => 0 });
    await auth.requestToken();
    vi.useFakeTimers();
    try {
      await auth.signOut();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('default GIS loader', () => {
  const w = window as unknown as { google?: GisLike };
  const scripts = () => [...document.head.querySelectorAll('script[src="https://accounts.google.com/gsi/client"]')];
  afterEach(() => {
    delete w.google;
    scripts().forEach((s) => s.remove());
  });

  it('retries after a script that loads without the oauth2 API', async () => {
    const auth = createGoogleAuth('cid', { storage: memStorage(), now: () => 0 });
    const first = auth.preload();
    expect(scripts()).toHaveLength(1);
    scripts()[0].dispatchEvent(new Event('load'));
    await expect(first).rejects.toThrow(/failed to load/i);

    const second = auth.preload();
    expect(scripts()).toHaveLength(2); // a fresh attempt, not the cached rejection
    w.google = fakeGis().gis;
    scripts()[1].dispatchEvent(new Event('load'));
    await expect(second).resolves.toBeUndefined();
  });
});
