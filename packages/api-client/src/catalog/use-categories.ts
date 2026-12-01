import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type {
  Category,
  CreateCategoryInput,
  ReorderCategories,
  UpdateCategory,
} from '@fnb/contract';

/** Every menu category in display order. */
export function useCategories() {
  const { categories } = useApi();
  return useQuery({
    queryKey: queryKeys.catalog.categories,
    queryFn: ({ signal }) => categories.list(signal),
  });
}

function useInvalidateCatalog() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog.all });
}

/** Creates a category, last among its siblings. */
export function useCreateCategory() {
  const { categories } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: (input: CreateCategoryInput) => categories.create(input),
    onSuccess: invalidate,
  });
}

/** Edits a category; moving it under another parent puts it last there. */
export function useUpdateCategory() {
  const { categories } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateCategory }) =>
      categories.update(id, input),
    onSuccess: invalidate,
  });
}

/** Deletes an empty category. */
export function useDeleteCategory() {
  const { categories } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: (id: string) => categories.remove(id),
    onSuccess: invalidate,
  });
}

/**
 * Saves a new order of the categories under one parent (MENU-02). The list shows the new order
 * at once; a refused save puts the server's order back.
 */
export function useReorderCategories() {
  const { categories } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ReorderCategories) => categories.reorder(input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.catalog.categories });
      const previous = queryClient.getQueryData<Category[]>(queryKeys.catalog.categories);
      if (previous) {
        const position = new Map(input.categoryIds.map((id, index) => [id, index]));
        queryClient.setQueryData<Category[]>(
          queryKeys.catalog.categories,
          previous.map((row) => {
            const sortOrder = position.get(row.id);
            return sortOrder === undefined ? row : { ...row, sortOrder };
          }),
        );
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKeys.catalog.categories, context.previous);
      }
    },
    onSuccess: (rows) => {
      queryClient.setQueryData(queryKeys.catalog.categories, rows);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog.all }),
  });
}
