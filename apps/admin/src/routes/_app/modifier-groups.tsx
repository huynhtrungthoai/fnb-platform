import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { ModifierGroupsPage } from '../../features/modifier-groups/modifier-groups-page';
import { PermissionGate } from '../../shared-components/permission-gate';

// `id` of the group in the side panel, or `new`.
const searchSchema = z.object({
  id: z
    .union([z.uuid(), z.literal('new')])
    .optional()
    .catch(undefined),
});

function ModifierGroupsRoute() {
  const { id } = Route.useSearch();
  const navigate = useNavigate();
  return (
    <PermissionGate permission="menu.view">
      <ModifierGroupsPage
        selection={id ?? null}
        onSelectionChange={(selection) =>
          void navigate({ to: '/modifier-groups', search: { id: selection ?? undefined } })
        }
        onOpenProduct={(productId) =>
          void navigate({ to: '/products/$id', params: { id: productId } })
        }
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/modifier-groups')({
  validateSearch: searchSchema,
  component: ModifierGroupsRoute,
});
