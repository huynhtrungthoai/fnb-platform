import { createFileRoute, Outlet, redirect } from '@tanstack/react-router';

import { useRealtimeConnection } from '@fnb/api-client';
import { PermissionProvider } from '@fnb/ui-pos';

import { deviceStore } from '../features/device/device-store';
import { sessionStore } from '../features/session/session-store';
import { networkStore } from '../lib/network';
import { useStore } from '../lib/store';

function AppLayout() {
  const session = useStore(sessionStore);
  const device = useStore(deviceStore);
  const network = useStore(networkStore);
  // The socket needs an online staff session (an offline unlock has no token): kitchen and
  // counter screens hear their events through it (M4-09, 04 "Realtime").
  useRealtimeConnection(
    session && !session.isOffline && network === 'online' ? (device?.branchId ?? null) : null,
  );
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
