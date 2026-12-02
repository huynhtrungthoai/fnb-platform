import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type {
  CreateNotePresetInput,
  NotePreset,
  ReorderNotePresets,
  UpdateNotePreset,
} from '@fnb/contract';

/** Every preset note in display order (D-55). */
export function useNotePresets() {
  const { notePresets } = useApi();
  return useQuery({
    queryKey: queryKeys.catalog.notePresets,
    queryFn: ({ signal }) => notePresets.list(signal),
  });
}

function useInvalidateCatalog() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog.all });
}

/** Creates a preset note, last in the list. */
export function useCreateNotePreset() {
  const { notePresets } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: (input: CreateNotePresetInput) => notePresets.create(input),
    onSuccess: invalidate,
  });
}

/** Renames a preset note or hides it from POS. */
export function useUpdateNotePreset() {
  const { notePresets } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateNotePreset }) =>
      notePresets.update(id, input),
    onSuccess: invalidate,
  });
}

/** Deletes a preset note (soft delete). */
export function useDeleteNotePreset() {
  const { notePresets } = useApi();
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: (id: string) => notePresets.remove(id),
    onSuccess: invalidate,
  });
}

/** Saves a new order; the list shows it at once and a refused save puts the old one back. */
export function useReorderNotePresets() {
  const { notePresets } = useApi();
  const queryClient = useQueryClient();
  const key = queryKeys.catalog.notePresets;
  return useMutation({
    mutationFn: (input: ReorderNotePresets) => notePresets.reorder(input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<NotePreset[]>(key);
      if (previous) {
        const position = new Map(input.presetIds.map((id, index) => [id, index]));
        queryClient.setQueryData<NotePreset[]>(
          key,
          [...previous]
            .map((row) => ({ ...row, sortOrder: position.get(row.id) ?? row.sortOrder }))
            .sort((a, b) => a.sortOrder - b.sortOrder),
        );
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) {
        queryClient.setQueryData(key, context.previous);
      }
    },
    onSuccess: (rows) => {
      queryClient.setQueryData(key, rows);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.catalog.all }),
  });
}
