import { useAppUpdate } from '../../pwa/update';
import { useSync } from '../../sync/SyncProvider';

export const NEWER_SCHEMA_COPY = 'Your journal was updated by a newer version of this app. Reload to update.';
export const ERROR_COPY = 'Sync failed — tap to retry';

/** A message as a bold lead and the rest, e.g. "**Tap to sync** · 2 unsynced". */
type Message = { lead: string; rest: string };

/** Unobtrusive sync banner (shown on the Journal). Never blocks navigation; hidden when there is nothing to say. */
export function SyncBanner() {
  const { auth, pending, lastResult, canSilentSync, syncNow } = useSync();
  const update = useAppUpdate();
  if (!auth.configured) return null;

  let message: Message | null = null;
  let tappable = false;
  if (lastResult?.status === 'newer-schema') {
    message = { lead: NEWER_SCHEMA_COPY, rest: '' };
    // When the new version has already been downloaded, tapping the banner switches to it.
    tappable = update.waiting;
  } else if (lastResult?.status === 'error') {
    message = { lead: 'Sync failed', rest: ' — tap to retry' };
    tappable = true;
  } else if (pending > 0 && !canSilentSync) {
    message = {
      lead: auth.signedInBefore() ? 'Tap to sync' : 'Back up to Google Drive',
      rest: ` · ${pending} unsynced`,
    };
    tappable = true;
  }
  if (!message) return null;

  const body = (
    <>
      <span>
        <b>{message.lead}</b>
        {message.rest}
      </span>
      <i aria-hidden="true" />
    </>
  );
  return (
    <div className="sync-banner" role="status">
      {tappable ? (
        // A real button so the tap is a user gesture and the Google popup is allowed.
        <button type="button" className="sync" onClick={() => (lastResult?.status === 'newer-schema' ? update.apply() : void syncNow(true))}>
          {body}
        </button>
      ) : (
        <div className="sync">{body}</div>
      )}
    </div>
  );
}
