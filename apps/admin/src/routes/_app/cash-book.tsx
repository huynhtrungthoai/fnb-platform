import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { getBusinessDate } from '@fnb/utils';

import { CashBookPage } from '../../features/cash-book/cash-book-page';
import { PermissionGate } from '../../shared-components/permission-gate';

const searchSchema = z.object({
  tab: z.enum(['book', 'setup']).optional().catch(undefined),
  fund: z.uuid().optional().catch(undefined),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  category: z.uuid().optional().catch(undefined),
});

function CashBookRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  // Default: today's business day (default time zone and cut-off, D-36).
  const today = getBusinessDate(new Date());
  return (
    <PermissionGate permission="cashbook.view">
      <CashBookPage
        filters={{
          tab: search.tab ?? 'book',
          accountId: search.fund ?? null,
          from: search.from ?? today,
          to: search.to ?? today,
          categoryId: search.category ?? '',
        }}
        onFiltersChange={(next) =>
          void navigate({
            to: '/cash-book',
            search: {
              ...(next.tab === 'book' ? {} : { tab: next.tab }),
              ...(next.accountId ? { fund: next.accountId } : {}),
              ...(next.from === today ? {} : { from: next.from }),
              ...(next.to === today ? {} : { to: next.to }),
              ...(next.categoryId ? { category: next.categoryId } : {}),
            },
            replace: true,
          })
        }
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/cash-book')({
  validateSearch: searchSchema,
  component: CashBookRoute,
});
