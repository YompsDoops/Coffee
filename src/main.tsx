import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { requestPersistentStorage } from './db/persist';
import { AppUpdateProvider } from './pwa/AppUpdateProvider';

// Keep IndexedDB from being evicted under storage pressure (best effort; never blocks the UI).
void requestPersistentStorage();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppUpdateProvider>
      <App />
    </AppUpdateProvider>
  </StrictMode>,
);
