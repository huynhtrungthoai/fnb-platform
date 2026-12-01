import { createFileRoute } from '@tanstack/react-router';

import { MenuPreviewPage } from '../../features/menu-preview/menu-preview-page';
import { PermissionGate } from '../../shared-components/permission-gate';

function MenuPreviewRoute() {
  return (
    <PermissionGate permission="menu.view">
      <MenuPreviewPage />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/menu-preview')({ component: MenuPreviewRoute });
