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
  /** MUST be called from a user gesture. */
  requestToken(): Promise<void>;
  /** Revokes the token (best effort) and clears stored credentials. */
  signOut(): Promise<void>;
  signedInBefore(): boolean;
}

let gisPromise: Promise<GisLike> | null = null;

function defaultLoadGis(): Promise<GisLike> {
  const w = window as unknown as { google?: GisLike };
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google);
  gisPromise ??= new Promise<GisLike>((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () => (w.google ? resolve(w.google) : reject(new Error('Google Identity Services failed to load')));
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
  const loadGis = deps.loadGis ?? defaultLoadGis;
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

  return {
    configured,
    signedInBefore,
    hasValidToken: () => !!state && now() < state.expiresAt - EXPIRY_MARGIN_MS,
    getToken: () => state?.token ?? null,

    async requestToken() {
      if (!configured) throw new Error('Google sync is not configured (missing client ID).');
      const gis = await loadGis();
      const prompt = signedInBefore() ? '' : 'consent';
      await new Promise<void>((resolve, reject) => {
        const client = gis.accounts.oauth2.initTokenClient({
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
    },

    async signOut() {
      const token = state?.token;
      state = null;
      try {
        storage?.removeItem(AUTH_KEY);
      } catch {
        /* ignore */
      }
      if (!token || !configured) return;
      try {
        const gis = await loadGis();
        await new Promise<void>((resolve) => {
          gis.accounts.oauth2.revoke(token, () => resolve());
          setTimeout(resolve, 3000);
        });
      } catch {
        /* best effort */
      }
    },
  };
}
