import type { ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { AppUpdateContext, UpdateToast } from './update';

/** Registers the service worker and tells the app when a new version is waiting. Used only by main.tsx. */
export function AppUpdateProvider({ children }: { children: ReactNode }) {
  const {
    needRefresh: [waiting],
    updateServiceWorker,
  } = useRegisterSW({
    // Look for a new version now and then while the app stays open.
    onRegisteredSW(_url, registration) {
      if (registration) setInterval(() => void registration.update(), 60 * 60 * 1000);
    },
  });
  return (
    <AppUpdateContext.Provider value={{ waiting, apply: () => void updateServiceWorker(true) }}>
      {children}
      <UpdateToast />
    </AppUpdateContext.Provider>
  );
}
