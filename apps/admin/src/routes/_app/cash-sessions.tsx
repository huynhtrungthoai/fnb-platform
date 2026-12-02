import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { CashSessionsPage } from '../../features/cash-sessions/cash-sessions-page';
import { PermissionGate } from '../../shared-components/permission-gate';

const searchSchema = z.object({
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  status: z.enum(['open', 'syncing', 'pending_approval', 'approved']).optional().catch(undefined),
  date: z.iso.date().optional().catch(undefined),
  id: z.uuid().optional().catch(undefined),
});

function CashSessionsRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  return (
    <PermissionGate permission="cash.approve_session">
      <CashSessionsPage
        filters={{
          page: search.page ?? 1,
          status: search.status ?? 'pending_approval',
          date: search.date ?? '',
          selected: search.id ?? null,
        }}
        onFiltersChange={(next) =>
          void navigate({
            to: '/cash-sessions',
            search: {
              ...(next.page > 1 ? { page: next.page } : {}),
              ...(next.status === 'pending_approval' ? {} : { status: next.status }),
              ...(next.date ? { date: next.date } : {}),
              ...(next.selected ? { id: next.selected } : {}),
            },
            replace: true,
          })
        }
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/cash-sessions')({
  validateSearch: searchSchema,
  component: CashSessionsRoute,
});
