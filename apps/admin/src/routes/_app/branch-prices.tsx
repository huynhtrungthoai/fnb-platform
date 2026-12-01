import { createFileRoute } from '@tanstack/react-router';

import { BranchPricesPage } from '../../features/branch-prices/branch-prices-page';
import { PermissionGate } from '../../shared-components/permission-gate';

function BranchPricesRoute() {
  return (
    <PermissionGate permission="menu.view">
      <BranchPricesPage />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/branch-prices')({ component: BranchPricesRoute });
