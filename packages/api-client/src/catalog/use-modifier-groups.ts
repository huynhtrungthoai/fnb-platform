import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { CreateModifierGroup } from '@fnb/contract';

/** Every modifier group with its options. */
export function useModifierGroups() {
  const { modifierGroups } = useApi();
  return useQuery({
    queryKey: queryKeys.catalog.modifierGroups,
    queryFn: ({ signal }) => modifierGroups.list(signal),
  });
}

/** One modifier group with the products offering it; `id` null waits. */
export function useModifierGroup(id: string | null) {
  const { modifierGroups } = useApi();
  return useQuery({
    queryKey: queryKeys.catalog.modifierGroup(id ?? ''),
    queryFn: ({ signal }) => modifierGroups.get(id ?? '', signal),
    enabled: id !== null,
  });
}

function useInvalidateCatalog() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog.all });
}

/** Creates or edits a modifier group with its full list of options. */
export function useSaveModifierGroup() {
  const { modifierGroups } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: CreateModifierGroup }) =>
      id ? modifierGroups.update(id, input) : modifierGroups.create(input),
    onSuccess: invalidate,
  });
}

/** Deletes a modifier group that no product offers. */
export function useDeleteModifierGroup() {
  const { modifierGroups } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: (id: string) => modifierGroups.remove(id),
    onSuccess: invalidate,
  });
}
