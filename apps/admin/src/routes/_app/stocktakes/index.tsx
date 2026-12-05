import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { StocktakesPage } from '../../../features/stocktakes/stocktakes-page';
import { PermissionGate } from '../../../shared-components/permission-gate';

const searchSchema = z.object({
  status: z.enum(['open', 'closed', 'cancelled']).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});

function StocktakesRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  return (
    <PermissionGate permission="inventory.view">
      <StocktakesPage
        filters={{ status: search.status ?? 'all', page: search.page ?? 1 }}
        onFiltersChange={(next) =>
          void navigate({
            to: '/stocktakes',
            search: {
              ...(next.status === 'all' ? {} : { status: next.status }),
              ...(next.page > 1 ? { page: next.page } : {}),
            },
            replace: true,
          })
        }
        onOpen={(id) => void navigate({ to: '/stocktakes/$id', params: { id } })}
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/stocktakes/')({
  validateSearch: searchSchema,
  component: StocktakesRoute,
});
