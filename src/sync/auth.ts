export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

const AUTH_KEY = 'ej.auth';
const SIGNED_IN_KEY = 'ej.auth.signedInBefore';
const EXPIRY_MARGIN_MS = 60_000;
const GIS_SRC = 'https://accounts.google.com/gsi/client';

interface TokenResponse { access_token?: string; expires_in?: number | string; error?: string; error_description?: string }

/** Minimal structural view of the Google Identity Services global we use. */
export interface GisLike {
  accounts: {
    oauth2: {
      initTokenClient(cfg: {
        client_id: string;
        scope: string;
        callback: (r: TokenResponse) => void;
        error_callback?: (e: { type?: string; message?: string }) => void;
      }): { requestAccessToken(overrides?: { prompt?: string }): void };
      revoke(token: string, done?: () => void): void;
    };
  };
}

export interface Auth {
  configured: boolean;
  hasValidToken(): boolean;
  getToken(): string | null;
  /**
   * Loads Google Identity Services without requesting a token, so a later requestToken() can open
   * the popup synchronously inside the user's tap. No-op when not configured.
   */
  preload(): Promise<void>;
  /**
   * MUST be called from a user gesture. When GIS is already loaded (see preload), the popup is
   * requested synchronously within this call, before any await.
   */
  requestToken(): Promise<void>;
  /** Revokes the token (best effort) and clears stored credentials, including signedInBefore. */
  signOut(): Promise<void>;
  signedInBefore(): boolean;
}

let gisPromise: Promise<GisLike> | null = null;

function loadedGis(): GisLike | null {
  const w = window as unknown as { google?: GisLike };
  return w.google?.accounts?.oauth2 ? w.google : null;
}

function defaultLoadGis(): Promise<GisLike> {
  const ready = loadedGis();
  if (ready) return Promise.resolve(ready);
  gisPromise ??= new Promise<GisLike>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () => {
      const gis = loadedGis();
      if (gis) {
        resolve(gis);
        return;
      }
      gisPromise = null; // allow a retry
      reject(new Error('Google Identity Services failed to load'));
    };
    s.onerror = () => {
      gisPromise = null;
      reject(new Error('Could not load Google Identity Services'));
    };
    document.head.appendChild(s);
  });
  return gisPromise;
}

export function createGoogleAuth(
  clientId: string | undefined,
  deps: { loadGis?: () => Promise<GisLike>; storage?: Storage; now?: () => number } = {},
): Auth {
  const load = deps.loadGis ?? defaultLoadGis;
  // GIS instance once loaded; lets requestToken open the popup without awaiting anything first.
  let gis: GisLike | null = deps.loadGis ? null : loadedGis();
  const loadGis = async (): Promise<GisLike> => (gis ??= await load());
  const now = deps.now ?? (() => Date.now());
  const storage: Storage | null = deps.storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
  const configured = !!clientId;

  let state: { token: string; expiresAt: number } | null = null;
  if (configured) {
    try {
      const raw = storage?.getItem(AUTH_KEY);
      if (raw) {
        const p = JSON.parse(raw);
        if (typeof p?.token === 'string' && typeof p?.expiresAt === 'number') state = p;
      }
    } catch {
      state = null;
    }
  }

  const signedInBefore = () => storage?.getItem(SIGNED_IN_KEY) === '1';

  function requestWith(g: GisLike): Promise<void> {
    const prompt = signedInBefore() ? '' : 'consent';
    return new Promise<void>((resolve, reject) => {
      const client = g.accounts.oauth2.initTokenClient({
        client_id: clientId!,
        scope: DRIVE_SCOPE,
        callback: (r) => {
          if (r.error || !r.access_token) {
            reject(new Error(r.error_description || r.error || 'Google sign-in failed'));
            return;
          }
          state = { token: r.access_token, expiresAt: now() + Number(r.expires_in ?? 3600) * 1000 };
          try {
            storage?.setItem(AUTH_KEY, JSON.stringify(state));
            storage?.setItem(SIGNED_IN_KEY, '1');
          } catch {
            /* storage unavailable; token stays in memory */
          }
          resolve();
        },
        error_callback: (e) => reject(new Error(e?.message || e?.type || 'Google sign-in failed')),
      });
      client.requestAccessToken({ prompt });
    });
  }

  return {
    configured,
    signedInBefore,
    hasValidToken: () => !!state && now() < state.expiresAt - EXPIRY_MARGIN_MS,
    getToken: () => state?.token ?? null,

    preload() {
      if (!configured) return Promise.resolve();
      return loadGis().then(() => undefined);
    },

    requestToken() {
      if (!configured) return Promise.reject(new Error('Google sync is not configured (missing client ID).'));
      const ready = gis ?? (deps.loadGis ? null : loadedGis());
      // Already loaded: request synchronously so the popup counts as part of the user's tap.
      if (ready) return requestWith(ready);
      return loadGis().then(requestWith);
    },

    async signOut() {
      const token = state?.token;
      state = null;
      try {
        storage?.removeItem(AUTH_KEY);
        storage?.removeItem(SIGNED_IN_KEY); // a later Connect asks for consent again
      } catch {
        /* ignore */
      }
      if (!token || !configured) return;
      try {
        const g = await loadGis();
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 3000);
          g.accounts.oauth2.revoke(token, () => {
            clearTimeout(timer);
            resolve();
          });
        });
      } catch {
        /* best effort */
      }
    },
  };
}
