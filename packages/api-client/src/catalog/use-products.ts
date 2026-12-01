import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { CreateProduct, ProductListQuery } from '@fnb/contract';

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

/** One product with its variants and modifier groups; `id` null waits (a new product). */
export function useProduct(id: string | null) {
  const { products } = useApi();
  return useQuery({
    queryKey: queryKeys.catalog.product(id ?? ''),
    queryFn: ({ signal }) => products.get(id ?? '', signal),
    enabled: id !== null,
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

/**
 * Saves a product from the form (MENU-10 → 14, 23): creates or edits it, then sets its modifier
 * groups when they changed. Returns the saved product.
 */
export function useSaveProduct() {
  const { products } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: async ({
      id,
      input,
      modifierGroupIds,
    }: {
      /** Null creates a product. */
      id: string | null;
      input: CreateProduct;
      /** The groups to offer, in order; null leaves them as they are. */
      modifierGroupIds: readonly string[] | null;
    }) => {
      const saved = id ? await products.update(id, input) : await products.create(input);
      const isSame =
        modifierGroupIds === null ||
        (modifierGroupIds.length === saved.modifierGroupIds.length &&
          modifierGroupIds.every((groupId, index) => saved.modifierGroupIds[index] === groupId));
      return isSame ? saved : products.setModifierGroups(saved.id, modifierGroupIds);
    },
    onSuccess: invalidate,
  });
}
