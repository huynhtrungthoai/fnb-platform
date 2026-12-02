import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';

import { PermissionProvider } from '@fnb/ui-pos';

import { deviceStore } from '../features/device/device-store';
import { sessionStore } from '../features/session/session-store';
import { useStore } from '../lib/store';

function AppLayout() {
  const session = useStore(sessionStore);
  return (
    <PermissionProvider permissions={session?.permissions ?? []}>
      <Outlet />
    </PermissionProvider>
  );
}

/** Every working screen: needs a registered device and someone signed in on it. */
export const Route = createFileRoute('/_app')({
  beforeLoad: () => {
    if (!deviceStore.get()) {
      redirect({ to: '/register', throw: true });
    }
    if (!sessionStore.get()) {
      redirect({ to: '/lock', throw: true });
    }
  },
  component: AppLayout,
});
