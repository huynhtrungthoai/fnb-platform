import { createFileRoute, redirect } from '@tanstack/react-router';

import { deviceStore } from '../features/device/device-store';
import { sessionStore } from '../features/session/session-store';

/** Sends the device where it belongs: registration, the lock screen, or work. */
export const Route = createFileRoute('/')({
  beforeLoad: () => {
    if (!deviceStore.get()) {
      redirect({ to: '/register', throw: true });
    }
    if (!sessionStore.get()) {
      redirect({ to: '/lock', throw: true });
    }
    // A kitchen screen device opens on the board (M4-15); every other device sells, unless the
    // person may not take orders but works the kitchen (M7-09).
    const permissions = sessionStore.get()?.permissions ?? [];
    const isKitchenOnly =
      !permissions.includes('order.create') && permissions.includes('kitchen.view');
    redirect({
      to: deviceStore.get()?.kind === 'kds' || isKitchenOnly ? '/kitchen' : '/sale',
      throw: true,
    });
  },
});
