import { createFileRoute } from '@tanstack/react-router';

import { PrintTemplatesPage } from '../../features/print-templates/print-templates-page';
import { PermissionGate } from '../../shared-components/permission-gate';

function PrintTemplatesRoute() {
  return (
    <PermissionGate permission="printer.manage">
      <PrintTemplatesPage />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/print-templates')({
  component: PrintTemplatesRoute,
});
