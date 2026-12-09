import { createContext, useContext } from 'react';

export const UPDATE_COPY = 'New version available — ';

export interface AppUpdate {
  /** A new version of the app has been downloaded and is waiting. */
  waiting: boolean;
  /** Activate the waiting version and reload. */
  apply(): void;
}

const NONE: AppUpdate = { waiting: false, apply: () => undefined };

export const AppUpdateContext = createContext<AppUpdate>(NONE);
export const useAppUpdate = () => useContext(AppUpdateContext);

/** "New version available — Reload": a cream toast above the bottom bar, shown while an update is waiting. */
export function UpdateToast() {
  const { waiting, apply } = useAppUpdate();
  if (!waiting) return null;
  return (
    <div className="toast toast--update on" role="status">
      {UPDATE_COPY}
      <button type="button" onClick={apply}>Reload</button>
    </div>
  );
}
