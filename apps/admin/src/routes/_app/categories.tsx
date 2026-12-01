import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { CategoriesPage } from '../../features/categories/categories-page';
import { PermissionGate } from '../../shared-components/permission-gate';

// `id` of the category in the side panel, or `new`.
const searchSchema = z.object({
  id: z
    .union([z.uuid(), z.literal('new')])
    .optional()
    .catch(undefined),
});

function CategoriesRoute() {
  const { id } = Route.useSearch();
  const navigate = useNavigate();
  return (
    <PermissionGate permission="menu.view">
      <CategoriesPage
        selection={id ?? null}
        onSelectionChange={(selection) =>
          void navigate({ to: '/categories', search: { id: selection ?? undefined } })
        }
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/categories')({
  validateSearch: searchSchema,
  component: CategoriesRoute,
});
