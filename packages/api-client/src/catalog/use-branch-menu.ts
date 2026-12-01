import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { CopyBranchMenu, MarkBackInStock, MarkSoldOut, UpdateBranchMenu } from '@fnb/contract';

/** What one branch does differently from the shared menu; `branchId` null waits. */
export function useBranchMenu(branchId: string | null) {
  const { branchMenu } = useApi();
  return useQuery({
    queryKey: queryKeys.catalog.branchMenu(branchId ?? ''),
    queryFn: ({ signal }) => branchMenu.get(branchId ?? '', signal),
    enabled: branchId !== null,
  });
}

/** The settings of several branches at once, in the order given (TD3 read-only columns). */
export function useBranchMenus(branchIds: readonly string[]) {
  const { branchMenu } = useApi();
  return useQueries({
    queries: branchIds.map((branchId) => ({
      queryKey: queryKeys.catalog.branchMenu(branchId),
      queryFn: ({ signal }: { signal: AbortSignal }) => branchMenu.get(branchId, signal),
    })),
  });
}

/** The menu POS at a branch sells (MENU-41); `branchId` null waits. */
export function useMenuSnapshot(branchId: string | null) {
  const { branchMenu } = useApi();
  return useQuery({
    queryKey: queryKeys.catalog.snapshot(branchId ?? ''),
    queryFn: ({ signal }) => branchMenu.snapshot(branchId ?? '', signal),
    enabled: branchId !== null,
  });
}

function useInvalidateCatalog() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog.all });
}

/** Saves branch prices and selling switches (MENU-30, 31). */
export function useUpdateBranchMenu() {
  const { branchMenu } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: ({ branchId, input }: { branchId: string; input: UpdateBranchMenu }) =>
      branchMenu.update(branchId, input),
    onSuccess: invalidate,
  });
}

/** Marks products or options sold out (`isSoldOut`), or sells them again (MENU-24, 32). */
export function useSetSoldOut() {
  const { branchMenu } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: (
      change:
        | { branchId: string; isSoldOut: true; input: MarkSoldOut }
        | { branchId: string; isSoldOut: false; input: MarkBackInStock },
    ) =>
      change.isSoldOut
        ? branchMenu.markSoldOut(change.branchId, change.input)
        : branchMenu.markBackInStock(change.branchId, change.input),
    onSuccess: invalidate,
  });
}

/** Copies prices and/or switches from another branch (MENU-33). */
export function useCopyBranchMenu() {
  const { branchMenu } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: ({ branchId, input }: { branchId: string; input: CopyBranchMenu }) =>
      branchMenu.copy(branchId, input),
    onSuccess: invalidate,
  });
}
