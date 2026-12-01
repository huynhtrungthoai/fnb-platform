import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { z } from 'zod';

import {
  DEFAULT_PRODUCT_FILTERS,
  ProductsListPage,
} from '../../../features/products/products-list-page';
import { PermissionGate } from '../../../shared-components/permission-gate';

import type { ProductFilters } from '../../../features/products/products-list-page';

const searchSchema = z.object({
  page: z.coerce.number().int().min(1).optional().catch(undefined),
  search: z.string().max(60).optional().catch(undefined),
  categoryId: z.uuid().optional().catch(undefined),
  status: z.enum(['available', 'soldOut', 'disabled', 'inactive']).optional().catch(undefined),
});

function ProductsRoute() {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const filters: ProductFilters = {
    page: search.page ?? DEFAULT_PRODUCT_FILTERS.page,
    search: search.search ?? '',
    categoryId: search.categoryId ?? '',
    status: search.status ?? 'all',
  };
  return (
    <PermissionGate permission="menu.view">
      <ProductsListPage
        filters={filters}
        onFiltersChange={(next) =>
          void navigate({
            to: '/products',
            search: {
              ...(next.page > 1 ? { page: next.page } : {}),
              ...(next.search ? { search: next.search } : {}),
              ...(next.categoryId ? { categoryId: next.categoryId } : {}),
              ...(next.status === 'all' ? {} : { status: next.status }),
            },
            replace: true,
          })
        }
        onCreate={() => void navigate({ to: '/products/new' })}
        onOpen={(id) => void navigate({ to: '/products/$id', params: { id } })}
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/products/')({
  validateSearch: searchSchema,
  component: ProductsRoute,
});
