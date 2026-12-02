import { createFileRoute, redirect } from '@tanstack/react-router';

import { deviceStore } from '../features/device/device-store';
import { RegisterPage } from '../features/device/register-page';

export const Route = createFileRoute('/register')({
  beforeLoad: () => {
    if (deviceStore.get()) {
      redirect({ to: '/lock', throw: true });
    }
  },
  component: RegisterPage,
});
