import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { OrderDetailPage } from '../../../features/orders/order-detail-page';
import { PermissionGate } from '../../../shared-components/permission-gate';

function OrderRoute() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  return (
    <PermissionGate permission="order.view">
      <OrderDetailPage orderId={id} onBack={() => void navigate({ to: '/orders' })} />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/orders/$id')({
  component: OrderRoute,
});
