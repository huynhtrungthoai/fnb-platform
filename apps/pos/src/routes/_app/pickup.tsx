import { createFileRoute } from '@tanstack/react-router';

import { Can, NoPermission } from '@fnb/ui-pos';

import { PickupPage } from '../../features/pickup/pickup-page';

function PickupRoute() {
  return (
    <Can permission="kitchen.view" fallback={<NoPermission permission="kitchen.view" />}>
      <PickupPage />
    </Can>
  );
}

export const Route = createFileRoute('/_app/pickup')({ component: PickupRoute });
