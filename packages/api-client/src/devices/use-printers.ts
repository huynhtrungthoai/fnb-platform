import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { CreatePrinterInput, UpdatePrinter } from '@fnb/contract';

/** Printers of the working branch; pass `enabled: false` without `printer.manage`. */
export function usePrinters(options: { enabled?: boolean } = {}) {
  const { printers } = useApi();
  return useQuery({
    queryKey: queryKeys.printers.all,
    queryFn: ({ signal }) => printers.list(signal),
    enabled: options.enabled ?? true,
  });
}

function useInvalidatePrinters() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.printers.all });
}

/** Declares a printer. */
export function useCreatePrinter() {
  const { printers } = useApi();
  const invalidate = useInvalidatePrinters();
  return useMutation({
    mutationFn: (input: CreatePrinterInput) => printers.create(input),
    onSuccess: invalidate,
  });
}

/** Edits a printer or takes it off the POS list. */
export function useUpdatePrinter() {
  const { printers } = useApi();
  const invalidate = useInvalidatePrinters();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdatePrinter }) => printers.update(id, input),
    onSuccess: invalidate,
  });
}

/** Removes a printer (soft delete). */
export function useDeletePrinter() {
  const { printers } = useApi();
  const invalidate = useInvalidatePrinters();
  return useMutation({
    mutationFn: (id: string) => printers.remove(id),
    onSuccess: invalidate,
  });
}
