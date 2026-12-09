import { useSync } from '../../sync/SyncProvider';

export const NEWER_SCHEMA_COPY = 'Your journal was updated by a newer version of this app. Reload to update.';
export const ERROR_COPY = 'Sync failed — tap to retry';

/** Unobtrusive sync banner. Never blocks navigation; hidden when there is nothing to say. */
export function SyncBanner() {
  const { auth, pending, lastResult, canSilentSync, syncNow } = useSync();
  if (!auth.configured) return null;

  let message: string | null = null;
  let tappable = false;
  if (lastResult?.status === 'newer-schema') {
    message = NEWER_SCHEMA_COPY;
  } else if (lastResult?.status === 'error') {
    message = ERROR_COPY;
    tappable = true;
  } else if (pending > 0 && !canSilentSync) {
    message = auth.signedInBefore()
      ? `Tap to sync · ${pending} unsynced`
      : `Back up to Google Drive · ${pending} unsynced`;
    tappable = true;
  }
  if (!message) return null;

  return (
    <div className="sync-banner" role="status">
      {tappable ? (
        // A real button so the tap is a user gesture and the Google popup is allowed.
        <button type="button" className="sync-banner__button" onClick={() => void syncNow(true)}>
          {message}
        </button>
      ) : (
        message
      )}
    </div>
  );
}
