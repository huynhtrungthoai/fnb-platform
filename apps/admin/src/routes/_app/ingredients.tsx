import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import {
  DEFAULT_INGREDIENT_FILTERS,
  IngredientsPage,
} from '../../features/ingredients/ingredients-page';
import { PermissionGate } from '../../shared-components/permission-gate';

import type { IngredientFilters } from '../../features/ingredients/ingredients-page';

const searchSchema = z.object({
  tab: z.enum(['ingredients', 'suppliers']).optional().catch(undefined),
  search: z.string().max(60).optional().catch(undefined),
  group: z.uuid().optional().catch(undefined),
  supplier: z.uuid().optional().catch(undefined),
  low: z.boolean().optional().catch(undefined),
});

function IngredientsRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const filters: IngredientFilters = {
    tab: search.tab ?? DEFAULT_INGREDIENT_FILTERS.tab,
    search: search.search ?? '',
    groupId: search.group ?? '',
    supplierId: search.supplier ?? '',
    lowOnly: search.low ?? false,
  };
  return (
    <PermissionGate permission="inventory.view">
      <IngredientsPage
        filters={filters}
        onFiltersChange={(next) =>
          void navigate({
            to: '/ingredients',
            search: {
              ...(next.tab === 'ingredients' ? {} : { tab: next.tab }),
              ...(next.search ? { search: next.search } : {}),
              ...(next.groupId ? { group: next.groupId } : {}),
              ...(next.supplierId ? { supplier: next.supplierId } : {}),
              ...(next.lowOnly ? { low: true } : {}),
            },
            replace: true,
          })
        }
        onOpenStock={() => void navigate({ to: '/stock' })}
        onOpenStockCard={(ingredient) =>
          void navigate({ to: '/stock/card', search: { ingredient } })
        }
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/ingredients')({
  validateSearch: searchSchema,
  component: IngredientsRoute,
});
