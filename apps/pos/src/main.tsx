import { createRouter, RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';

import { ApiProvider } from '@fnb/api-client';

import { loadDevice } from './features/device/device-store';
import { loadPrinters } from './features/printing/printer-store';
import { printQueue } from './features/printing/printing';
import { loadActiveDraft, persistActiveDraft } from './features/sale/draft-store';
import { adoptShiftFromSnapshot, loadShift } from './features/shift/shift-store';
import { loadSnapshot } from './features/sync/snapshot-store';
import { syncEngine } from './features/sync/sync-engine';
import { api, queryClient } from './lib/api';
import { i18n } from './lib/i18n';
import { watchBrowserNetwork } from './lib/network';
import { routeTree } from './route-tree.gen';

import './styles.css';

const router = createRouter({ routeTree });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root is missing from index.html');
}

// The registration and the offline snapshot are read before the first screen, so the routes can
// decide between registration, the lock screen and work without flashing.
const [, snapshot] = await Promise.all([
  loadDevice(),
  loadSnapshot(),
  loadActiveDraft(),
  loadShift(),
  loadPrinters(),
]);
void printQueue.recover();
await adoptShiftFromSnapshot(snapshot);
persistActiveDraft();
watchBrowserNetwork();
syncEngine.start();

createRoot(rootElement).render(
  <StrictMode>
    <I18nextProvider i18n={i18n}>
      <ApiProvider client={api} queryClient={queryClient}>
        <RouterProvider router={router} />
      </ApiProvider>
    </I18nextProvider>
  </StrictMode>,
);
