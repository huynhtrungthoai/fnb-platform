import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { StockCardPage } from '../../../features/stock/stock-card-page';
import { businessDateDaysAgo } from '../../../lib/date-input';
import { PermissionGate } from '../../../shared-components/permission-gate';

const searchSchema = z.object({
  ingredient: z.uuid().optional().catch(undefined),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  group: z.boolean().optional().catch(undefined),
});

/** Default period: the last 7 business days. */
const DEFAULT_DAYS = 6;

function StockCardRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const today = businessDateDaysAgo(0);
  const start = businessDateDaysAgo(DEFAULT_DAYS);
  return (
    <PermissionGate permission="inventory.view">
      <StockCardPage
        filters={{
          ingredientId: search.ingredient ?? '',
          from: search.from ?? start,
          to: search.to ?? today,
          groupSales: search.group ?? false,
        }}
        onFiltersChange={(next) =>
          void navigate({
            to: '/stock/card',
            search: {
              ...(next.ingredientId ? { ingredient: next.ingredientId } : {}),
              ...(next.from === start ? {} : { from: next.from }),
              ...(next.to === today ? {} : { to: next.to }),
              ...(next.groupSales ? { group: true } : {}),
            },
            replace: true,
          })
        }
        onBack={() => void navigate({ to: '/stock' })}
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/stock/card')({
  validateSearch: searchSchema,
  component: StockCardRoute,
});
