import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { ProductListQuery } from '@fnb/contract';

/**
 * A page of products; the previous page stays on screen while the next one loads. `enabled:
 * false` waits, for example until the working branch is known.
 */
export function useProducts(query: Partial<ProductListQuery>, options: { enabled?: boolean } = {}) {
  const { products } = useApi();
  return useQuery({
    queryKey: queryKeys.catalog.products(query),
    queryFn: ({ signal }) => products.list(query, signal),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  });
}

/** Menu version of a branch; `branchId` null waits. */
export function useMenuVersion(branchId: string | null) {
  const { products } = useApi();
  return useQuery({
    queryKey: queryKeys.catalog.version(branchId ?? ''),
    queryFn: ({ signal }) => products.menuVersion(branchId ?? '', signal),
    enabled: branchId !== null,
  });
}

function useInvalidateCatalog() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog.all });
}

/** Copies a product (MENU-16). */
export function useDuplicateProduct() {
  const { products } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({ mutationFn: (id: string) => products.duplicate(id), onSuccess: invalidate });
}

/** Stops or resumes selling a product everywhere (MENU-15). */
export function useSetProductActive() {
  const { products } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      products.setActive(id, isActive),
    onSuccess: invalidate,
  });
}

/** Deletes a product (soft delete). */
export function useDeleteProduct() {
  const { products } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({ mutationFn: (id: string) => products.remove(id), onSuccess: invalidate });
}
