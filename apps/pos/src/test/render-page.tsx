import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { ApiProvider, createQueryClient } from '@fnb/api-client';
import { createI18n } from '@fnb/i18n';
import { PermissionProvider, ThemeProvider, Toaster } from '@fnb/ui-pos';

import { createFakeApi } from './fake-api';

import type { FakeHandler } from './fake-api';
import type { PermissionCode } from '@fnb/contract';
import type { RouteComponent } from '@tanstack/react-router';

/** Paths screens navigate to; each renders a marker so tests can see where they went. */
const OTHER_PATHS = [
  '/lock',
  '/sale',
  '/payment',
  '/paid/$id',
  '/orders',
  '/shift',
  '/sync',
  '/printers',
  '/pickup',
  '/kitchen',
  '/kitchen/history',
];

/**
 * Renders a screen inside a memory router with i18n (Vietnamese), the POS theme, toasts and
 * the given permissions. Resolves once the first screen is on the page.
 */
export async function renderPage(
  Page: RouteComponent,
  options: { path?: string; permissions?: readonly PermissionCode[]; api?: FakeHandler } = {},
) {
  const i18n = createI18n({ locale: 'vi', plugins: [initReactI18next] });
  const path = options.path ?? '/page';
  const rootRoute = createRootRoute({ component: Outlet });
  const routes = [
    createRoute({ getParentRoute: () => rootRoute, path, component: Page }),
    ...OTHER_PATHS.filter((other) => other !== path).map((other) =>
      createRoute({
        getParentRoute: () => rootRoute,
        path: other,
        component: () => <p>{`route:${other}`}</p>,
      }),
    ),
  ];
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const { api } = createFakeApi(options.api ?? (() => null));
  render(
    <ApiProvider client={api} queryClient={createQueryClient()}>
      <I18nextProvider i18n={i18n}>
        <ThemeProvider theme="pos">
          <PermissionProvider permissions={options.permissions ?? []}>
            <RouterProvider router={router} />
          </PermissionProvider>
          <Toaster />
        </ThemeProvider>
      </I18nextProvider>
    </ApiProvider>,
  );
  await screen.findByRole('main', {}, { timeout: 3000 }).catch(() => undefined);
  return { i18n, router };
}
