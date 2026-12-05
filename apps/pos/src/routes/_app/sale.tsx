import { createFileRoute } from '@tanstack/react-router';

import { Can, NoPermission } from '@fnb/ui-pos';

import { SalePage } from '../../features/sale/sale-page';

// M7-09: orders made here reach the server through /sync/push, which only flags a missing
// permission (06 section 7.3); the screen itself needs `order.create`.
function SaleRoute() {
  return (
    <Can permission="order.create" fallback={<NoPermission permission="order.create" />}>
      <SalePage />
    </Can>
  );
}

export const Route = createFileRoute('/_app/sale')({ component: SaleRoute });
