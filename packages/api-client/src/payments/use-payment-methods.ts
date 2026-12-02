import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { PaymentMethod, UpdateBranchPaymentMethod } from '@fnb/contract';

/** Payment methods of the working branch; pass `enabled: false` without the permission. */
export function usePaymentMethods(options: { enabled?: boolean } = {}) {
  const { paymentMethods } = useApi();
  return useQuery({
    queryKey: queryKeys.paymentMethods.all,
    queryFn: ({ signal }) => paymentMethods.list(signal),
    enabled: options.enabled ?? true,
  });
}

/** Turns a method on or off and picks its fund. */
export function useUpdatePaymentMethod() {
  const { paymentMethods } = useApi();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ method, input }: { method: PaymentMethod; input: UpdateBranchPaymentMethod }) =>
      paymentMethods.update(method, input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.paymentMethods.all }),
  });
}
