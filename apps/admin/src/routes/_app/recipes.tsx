import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import { RecipesPage } from '../../features/recipes/recipes-page';
import { PermissionGate } from '../../shared-components/permission-gate';

const searchSchema = z.object({
  product: z.uuid().optional().catch(undefined),
  search: z.string().max(60).optional().catch(undefined),
  missing: z.boolean().optional().catch(undefined),
});

function RecipesRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  return (
    // M7-09: recipes are written against the menu, read with `menu.view`.
    <PermissionGate permission="inventory.view">
      <PermissionGate permission="menu.view">
        <RecipesPage
          filters={{
            productId: search.product ?? '',
            search: search.search ?? '',
            missingOnly: search.missing ?? false,
          }}
          onFiltersChange={(next) =>
            void navigate({
              to: '/recipes',
              search: {
                ...(next.productId ? { product: next.productId } : {}),
                ...(next.search ? { search: next.search } : {}),
                ...(next.missingOnly ? { missing: true } : {}),
              },
              replace: true,
            })
          }
        />
      </PermissionGate>
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/recipes')({
  validateSearch: searchSchema,
  component: RecipesRoute,
});
