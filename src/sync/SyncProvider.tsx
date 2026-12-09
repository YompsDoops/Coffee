import { useLiveQuery } from 'dexie-react-hooks';
import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type JSX, type ReactNode,
} from 'react';
import { db as defaultDb, type JournalDB } from '../db/db';
import { pendingChangeCount } from '../db/repo';
import { SYNCED_TABLES } from '../db/schema';
import { createGoogleAuth, type Auth } from './auth';
import { createDriveApi, type DriveApi } from './drive';
import { getLastSyncAt, runSync, type SyncResult } from './syncEngine';

export interface SyncState {
  lastResult: SyncResult | null;
  lastSyncAt: number | null;
  pending: number;
  syncing: boolean;
  canSilentSync: boolean;
  syncNow(fromUserGesture: boolean): Promise<SyncResult>;
  /** The Drive client in use, or null when sync is not configured. */
  drive: DriveApi | null;
  /** The auth in use (for Connect / Disconnect and the photo download fallback). */
  auth: Auth;
  /** The database being synced. */
  db: JournalDB;
}

/** Debounce after the last local write before a silent sync. */
export const WRITE_DEBOUNCE_MS = 3000;

const SyncContext = createContext<SyncState | null>(null);

export function useSync(): SyncState {
  const s = useContext(SyncContext);
  if (!s) throw new Error('useSync must be used inside <SyncProvider>');
  return s;
}

/** Like useSync, but returns null outside a provider (for hooks that work without sync). */
export function useOptionalSync(): SyncState | null {
  return useContext(SyncContext);
}

/** Local state that drives the banner and triggers; re-evaluated by Dexie on every relevant write. */
async function readLocalSyncState(db: JournalDB) {
  const lastSyncAt = await getLastSyncAt(db);
  const pending = await pendingChangeCount(db, lastSyncAt ?? 0);
  // Highest updatedAt across synced tables: changes on every local write, so it can debounce on it.
  let latestWrite = 0;
  for (const t of SYNCED_TABLES) {
    const last = (await db.table(t).orderBy('updatedAt').last()) as { updatedAt: number } | undefined;
    if (last && last.updatedAt > latestWrite) latestWrite = last.updatedAt;
  }
  return { lastSyncAt, pending, latestWrite };
}

export function SyncProvider(props: { children: ReactNode; auth?: Auth; drive?: DriveApi; db?: JournalDB }): JSX.Element {
  const db = props.db ?? defaultDb;
  const [auth] = useState<Auth>(() => props.auth ?? createGoogleAuth(import.meta.env.VITE_GOOGLE_CLIENT_ID));
  const [driveApi] = useState<DriveApi>(() => props.drive ?? createDriveApi(() => auth.getToken()));
  const drive = auth.configured ? driveApi : null;

  const local = useLiveQuery(() => readLocalSyncState(db), [db]);
  const [lastResult, setLastResult] = useState<SyncResult | null>(null);
  const [syncing, setSyncing] = useState(false);
  const mounted = useRef(true);
  const lastStatus = useRef<SyncResult['status'] | null>(null);
  // Runs this provider is awaiting, and whether a trigger joined one of them. A joined run may have
  // exported before the change that caused the trigger, so one follow-up run is made afterwards.
  const inFlight = useRef(0);
  const followUp = useRef(false);
  const silentSyncRef = useRef<() => void>(() => undefined);

  const syncNow = useCallback(
    async (fromUserGesture: boolean): Promise<SyncResult> => {
      const finish = (r: SyncResult) => {
        lastStatus.current = r.status;
        if (mounted.current) setLastResult(r);
        return r;
      };
      if (!auth.configured) return finish({ status: 'not-configured' });
      // Also re-auth when Drive rejected a token that still looked valid locally (revoked / 401).
      if (fromUserGesture && (!auth.hasValidToken() || lastStatus.current === 'needs-auth')) {
        // Called synchronously from the tap handler: nothing is awaited before requestToken (R6).
        try {
          await auth.requestToken();
        } catch {
          return finish({ status: 'needs-auth' }); // includes the user closing the popup
        }
      }
      if (inFlight.current > 0) followUp.current = true;
      inFlight.current++;
      setSyncing(true);
      try {
        return finish(await runSync({ db, drive: driveApi, auth }));
      } finally {
        inFlight.current--;
        if (inFlight.current === 0) {
          if (mounted.current) setSyncing(false);
          if (followUp.current) {
            followUp.current = false;
            if (mounted.current && lastStatus.current === 'ok') silentSyncRef.current();
          }
        }
      }
    },
    [auth, driveApi, db],
  );

  const silentSync = useCallback(() => {
    if (auth.configured && auth.hasValidToken() && lastStatus.current !== 'needs-auth') void syncNow(false);
  }, [auth, syncNow]);
  silentSyncRef.current = silentSync;

  // Mount: preload GIS (so a later tap can open the popup synchronously) and sync if we can.
  useEffect(() => {
    mounted.current = true;
    if (auth.configured) auth.preload().catch(() => undefined);
    silentSync();
    return () => {
      mounted.current = false;
    };
  }, [auth, silentSync]);

  // Reconnect: retry the GIS preload (it fails when the app opened offline), then sync if we can.
  useEffect(() => {
    const onOnline = () => {
      if (auth.configured) auth.preload().catch(() => undefined);
      silentSync();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [auth, silentSync]);

  // Back to the foreground (an installed PWA resumes without re-mounting): sync if we can, unless a
  // run is already going.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible' && inFlight.current === 0) silentSync();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [silentSync]);

  // After local writes: debounce, then sync if anything is pending.
  const pending = local?.pending ?? 0;
  const latestWrite = local?.latestWrite;
  useEffect(() => {
    if (latestWrite === undefined || pending === 0) return;
    const timer = setTimeout(silentSync, WRITE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [pending, latestWrite, silentSync]);

  // Not memoised: canSilentSync depends on the clock (token expiry), so recompute on every render.
  const state: SyncState = {
    lastResult,
    lastSyncAt: local?.lastSyncAt ?? null,
    pending,
    syncing,
    canSilentSync: auth.configured && auth.hasValidToken() && lastResult?.status !== 'needs-auth',
    syncNow,
    drive,
    auth,
    db,
  };

  return <SyncContext.Provider value={state}>{props.children}</SyncContext.Provider>;
}
