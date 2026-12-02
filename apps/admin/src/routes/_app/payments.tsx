import { createFileRoute } from '@tanstack/react-router';

import { PaymentMethodsPage } from '../../features/payment-methods/payment-methods-page';
import { PermissionGate } from '../../shared-components/permission-gate';

function PaymentsRoute() {
  return (
    <PermissionGate permission="payment.manage_methods">
      <PaymentMethodsPage />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/payments')({
  component: PaymentsRoute,
});
