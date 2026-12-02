import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { getBusinessDate } from '@fnb/utils';

import { OrdersListPage } from '../../../features/orders/orders-list-page';
import { PermissionGate } from '../../../shared-components/permission-gate';

import type { OrderFilters } from '../../../features/orders/orders-list-page';

const searchSchema = z.object({
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  date: z.iso.date().optional().catch(undefined),
  search: z.string().max(40).optional().catch(undefined),
  type: z.enum(['dine_in', 'takeaway', 'delivery']).optional().catch(undefined),
  payment: z
    .enum(['unpaid', 'partially_paid', 'paid', 'partially_refunded', 'refunded'])
    .optional()
    .catch(undefined),
  status: z.enum(['draft', 'sent', 'served', 'completed', 'voided']).optional().catch(undefined),
});

function OrdersRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const filters: OrderFilters = {
    page: search.page ?? 1,
    // The default day uses the default time zone and cut-off (D-36); any day can be picked.
    date: search.date ?? getBusinessDate(new Date()),
    search: search.search ?? '',
    orderType: search.type ?? '',
    paymentStatus: search.payment ?? '',
    status: search.status ?? '',
  };
  return (
    <PermissionGate permission="order.view">
      <OrdersListPage
        filters={filters}
        onFiltersChange={(next) =>
          void navigate({
            to: '/orders',
            search: {
              ...(next.page > 1 ? { page: next.page } : {}),
              ...(search.date || next.date !== filters.date ? { date: next.date } : {}),
              ...(next.search ? { search: next.search } : {}),
              ...(next.orderType ? { type: next.orderType } : {}),
              ...(next.paymentStatus ? { payment: next.paymentStatus } : {}),
              ...(next.status ? { status: next.status } : {}),
            },
            replace: true,
          })
        }
        onOpen={(id) => void navigate({ to: '/orders/$id', params: { id } })}
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/orders/')({
  validateSearch: searchSchema,
  component: OrdersRoute,
});
