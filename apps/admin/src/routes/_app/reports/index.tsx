import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { orderTypeSchema, reportScopeSchema, salesGroupBySchema } from '@fnb/contract';

import { REPORT_TABS } from '../../../features/reports/report-filters';
import { ReportsPage } from '../../../features/reports/reports-page';
import { reportPeriods } from '../../../lib/report-periods';
import { PermissionGate } from '../../../shared-components/permission-gate';

import type { ReportFilters } from '../../../features/reports/report-filters';

const searchSchema = z.object({
  tab: z.enum(REPORT_TABS).optional().catch(undefined),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
  compare: z.boolean().optional().catch(undefined),
  type: orderTypeSchema.optional().catch(undefined),
  scope: reportScopeSchema.optional().catch(undefined),
  group: salesGroupBySchema.optional().catch(undefined),
});

function ReportsRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  // Default period: this month so far (BC1).
  const month = reportPeriods().find((period) => period.key === 'thisMonth');
  const defaultFrom = month?.from ?? '';
  const defaultTo = month?.to ?? '';
  const filters: ReportFilters = {
    tab: search.tab ?? 'sales',
    from: search.from ?? defaultFrom,
    to: search.to ?? defaultTo,
    compare: search.compare ?? false,
    orderType: search.type ?? '',
    scope: search.scope ?? 'branch',
    groupBy: search.group ?? 'day',
  };
  return (
    <PermissionGate permission="report.sales">
      <ReportsPage
        filters={filters}
        onFiltersChange={(next) =>
          void navigate({
            to: '/reports',
            search: {
              ...(next.tab === 'sales' ? {} : { tab: next.tab }),
              ...(next.from === defaultFrom ? {} : { from: next.from }),
              ...(next.to === defaultTo ? {} : { to: next.to }),
              ...(next.compare ? { compare: true } : {}),
              ...(next.orderType ? { type: next.orderType } : {}),
              ...(next.scope === 'all' ? { scope: 'all' as const } : {}),
              ...(next.groupBy === 'day' ? {} : { group: next.groupBy }),
            },
            replace: true,
          })
        }
        onOpenBranches={() => void navigate({ to: '/reports/branches' })}
        onOpenStockReports={() => void navigate({ to: '/stock-reports' })}
        onOpenOrder={(id) => void navigate({ to: '/orders/$id', params: { id } })}
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/reports/')({
  validateSearch: searchSchema,
  component: ReportsRoute,
});
