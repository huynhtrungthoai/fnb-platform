import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { BranchComparisonPage } from '../../../features/reports/branch-comparison-page';
import { ReportExportButton } from '../../../features/reports/report-export-button';
import { businessDateDaysAgo } from '../../../lib/date-input';
import { PermissionGate } from '../../../shared-components/permission-gate';

const searchSchema = z.object({
  date: z.iso.date().optional().catch(undefined),
});

function BranchComparisonRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const today = businessDateDaysAgo(0);
  const date = search.date ?? today;
  return (
    <PermissionGate permission="report.sales">
      <BranchComparisonPage
        date={date}
        onDateChange={(next) =>
          void navigate({
            to: '/reports/branches',
            search: next === today ? {} : { date: next },
            replace: true,
          })
        }
        onOpenControl={() =>
          void navigate({ to: '/reports', search: { tab: 'control', from: date, to: date } })
        }
        actions={<ReportExportButton query={{ report: 'branches', date }} />}
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/reports/branches')({
  validateSearch: searchSchema,
  component: BranchComparisonRoute,
});
