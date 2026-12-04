import { createFileRoute } from '@tanstack/react-router';

import { KitchenStationsPage } from '../../features/kitchen-stations/kitchen-stations-page';
import { PermissionGate } from '../../shared-components/permission-gate';

function KitchenStationsRoute() {
  return (
    <PermissionGate permission="kitchen.view">
      <KitchenStationsPage />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/kitchen-stations')({
  component: KitchenStationsRoute,
});
