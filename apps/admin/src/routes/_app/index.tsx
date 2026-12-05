import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { DashboardPage } from '../../features/dashboard/dashboard-page';

function DashboardRoute() {
  const navigate = useNavigate();
  return (
    <DashboardPage
      onOpenReports={() => void navigate({ to: '/reports' })}
      onOpenBranches={() => void navigate({ to: '/reports/branches' })}
    />
  );
}

export const Route = createFileRoute('/_app/')({
  component: DashboardRoute,
});
