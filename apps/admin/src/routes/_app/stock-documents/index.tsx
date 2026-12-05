import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { StockDocumentsPage } from '../../../features/stock-documents/stock-documents-page';
import { businessDateDaysAgo } from '../../../lib/date-input';
import { PermissionGate } from '../../../shared-components/permission-gate';

const searchSchema = z.object({
  type: z.enum(['goods_receipt', 'issue', 'adjustment']).optional().catch(undefined),
  status: z.enum(['draft', 'completed', 'reversed']).optional().catch(undefined),
  unpaid: z.boolean().optional().catch(undefined),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});

/** Default period: the last 30 business days. */
const DEFAULT_DAYS = 29;

function StockDocumentsRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const today = businessDateDaysAgo(0);
  const start = businessDateDaysAgo(DEFAULT_DAYS);
  return (
    <PermissionGate permission="inventory.view">
      <StockDocumentsPage
        filters={{
          type: search.type ?? 'all',
          status: search.status ?? 'all',
          unpaidOnly: search.unpaid ?? false,
          from: search.from ?? start,
          to: search.to ?? today,
          page: search.page ?? 1,
        }}
        onFiltersChange={(next) =>
          void navigate({
            to: '/stock-documents',
            search: {
              ...(next.type === 'all' ? {} : { type: next.type }),
              ...(next.status === 'all' ? {} : { status: next.status }),
              ...(next.unpaidOnly ? { unpaid: true } : {}),
              ...(next.from === start ? {} : { from: next.from }),
              ...(next.to === today ? {} : { to: next.to }),
              ...(next.page > 1 ? { page: next.page } : {}),
            },
            replace: true,
          })
        }
        onCreateReceipt={() => void navigate({ to: '/stock-documents/receipts/new' })}
        onOpenReceipt={(id) =>
          void navigate({ to: '/stock-documents/receipts/$id', params: { id } })
        }
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/stock-documents/')({
  validateSearch: searchSchema,
  component: StockDocumentsRoute,
});
