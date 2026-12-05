import { createFileRoute } from '@tanstack/react-router';

import { KitchenStationsPage } from '../../features/kitchen-stations/kitchen-stations-page';
import { PermissionGate } from '../../shared-components/permission-gate';

function KitchenStationsRoute() {
  return (
    <PermissionGate permission="kitchen.view">
      {/* M7-09: the routing table lists the menu, read with `menu.view`. */}
      <PermissionGate permission="menu.view">
        <KitchenStationsPage />
      </PermissionGate>
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/kitchen-stations')({
  component: KitchenStationsRoute,
});
