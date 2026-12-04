import { createRootRoute, Outlet, useNavigate, useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, EmptyState, ErrorState, ThemeProvider, Toaster } from '@fnb/ui-pos';

import { deviceStore } from '../features/device/device-store';
import { UpdatePrompt } from '../features/shell/update-prompt';
import { useStore } from '../lib/store';

function RootLayout() {
  const { t, i18n } = useTranslation('common');
  const device = useStore(deviceStore);

  useEffect(() => {
    // The brand name is configuration data (M1); until then the tab shows the app's role.
    document.title = t('app.pos');
  }, [t, i18n.language]);

  return (
    // A kitchen screen device wears the `kds` theme (03 section 5: dark by default, larger text).
    <ThemeProvider theme={device?.kind === 'kds' ? 'kds' : 'pos'}>
      <Outlet />
      <Toaster />
      <UpdatePrompt />
    </ThemeProvider>
  );
}

function NotFound() {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  return (
    <EmptyState
      title={t('app.notFound')}
      action={<Button onClick={() => void navigate({ to: '/' })}>{t('app.backHome')}</Button>}
    />
  );
}

/** Every route gets an error boundary: a crash in one screen never blanks the whole app. */
function RouteError() {
  const router = useRouter();
  return <ErrorState onRetry={() => void router.invalidate()} />;
}

export const Route = createRootRoute({
  component: RootLayout,
  notFoundComponent: NotFound,
  errorComponent: RouteError,
});
