import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { StockReportsPage } from '../../features/stock-reports/stock-reports-page';
import { businessDateDaysAgo } from '../../lib/date-input';
import { PermissionGate } from '../../shared-components/permission-gate';

const searchSchema = z.object({
  tab: z.enum(['movements', 'variance']).optional().catch(undefined),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  group: z.uuid().optional().catch(undefined),
});

/** Default period: the last 30 business days. */
const DEFAULT_DAYS = 29;

function StockReportsRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const today = businessDateDaysAgo(0);
  const start = businessDateDaysAgo(DEFAULT_DAYS);
  return (
    <PermissionGate permission="report.inventory">
      <StockReportsPage
        filters={{
          tab: search.tab ?? 'movements',
          from: search.from ?? start,
          to: search.to ?? today,
          groupId: search.group ?? '',
        }}
        onFiltersChange={(next) =>
          void navigate({
            to: '/stock-reports',
            search: {
              ...(next.tab === 'movements' ? {} : { tab: next.tab }),
              ...(next.from === start ? {} : { from: next.from }),
              ...(next.to === today ? {} : { to: next.to }),
              ...(next.groupId ? { group: next.groupId } : {}),
            },
            replace: true,
          })
        }
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/stock-reports')({
  validateSearch: searchSchema,
  component: StockReportsRoute,
});
