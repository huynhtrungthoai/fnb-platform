import { createFileRoute } from '@tanstack/react-router';

import { OrderReasonsPage } from '../../features/order-reasons/order-reasons-page';
import { PermissionGate } from '../../shared-components/permission-gate';

function OrderReasonsRoute() {
  return (
    <PermissionGate permission="order.view">
      <OrderReasonsPage />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/order-reasons')({
  component: OrderReasonsRoute,
});
