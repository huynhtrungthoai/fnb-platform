import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { usePermission } from '@fnb/ui-web';

import { StockPage } from '../../../features/stock/stock-page';
import { PermissionGate } from '../../../shared-components/permission-gate';

const searchSchema = z.object({
  group: z.uuid().optional().catch(undefined),
  alerts: z.boolean().optional().catch(undefined),
});

function StockRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const canSeeReports = usePermission('report.inventory');
  return (
    <PermissionGate permission="inventory.view">
      <StockPage
        filters={{ groupId: search.group ?? '', alertsOnly: search.alerts ?? false }}
        onFiltersChange={(next) =>
          void navigate({
            to: '/stock',
            search: {
              ...(next.groupId ? { group: next.groupId } : {}),
              ...(next.alertsOnly ? { alerts: true } : {}),
            },
            replace: true,
          })
        }
        onOpenCard={(ingredient) => void navigate({ to: '/stock/card', search: { ingredient } })}
        onOpenStocktakes={() => void navigate({ to: '/stocktakes' })}
        {...(canSeeReports ? { onOpenReport: () => void navigate({ to: '/stock-reports' }) } : {})}
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/stock/')({
  validateSearch: searchSchema,
  component: StockRoute,
});
