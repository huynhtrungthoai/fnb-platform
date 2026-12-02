import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { ReceiptTemplateSettings } from '@fnb/contract';

/** The receipt template of the working branch (M3-32). */
export function useReceiptTemplate() {
  const { printTemplates } = useApi();
  return useQuery({
    queryKey: queryKeys.printTemplates.receipt,
    queryFn: ({ signal }) => printTemplates.receipt(signal),
  });
}

/** Saves the receipt template; the POS picks it up with its next snapshot. */
export function useSaveReceiptTemplate() {
  const { printTemplates } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (settings: ReceiptTemplateSettings) => printTemplates.saveReceipt(settings),
    onSuccess: (template) => {
      queryClient.setQueryData(queryKeys.printTemplates.receipt, template);
    },
  });
}
