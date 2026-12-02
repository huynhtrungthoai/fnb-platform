import { createFileRoute, redirect } from '@tanstack/react-router';

import { deviceStore } from '../features/device/device-store';
import { LockPage } from '../features/session/lock-page';

export const Route = createFileRoute('/lock')({
  beforeLoad: () => {
    if (!deviceStore.get()) {
      redirect({ to: '/register', throw: true });
    }
  },
  component: LockPage,
});
