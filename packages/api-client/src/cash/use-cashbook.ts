import {
  keepPreviousData,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type {
  CashBookQuery,
  CreateCashAccount,
  CreateCashCategory,
  CreateCashVoucherInput,
  UpdateCashAccount,
  UpdateCashCategory,
  VoidCashVoucher,
} from '@fnb/contract';

/** Funds of the working branch with balances (CASH-22). */
export function useCashAccounts(options: { enabled?: boolean } = {}) {
  const { cashbook } = useApi();
  return useQuery({
    queryKey: queryKeys.cashbook.accounts,
    queryFn: ({ signal }) => cashbook.accounts(signal),
    enabled: options.enabled ?? true,
  });
}

/** Receipt and payment categories (CASH-21). */
export function useCashCategories(options: { enabled?: boolean } = {}) {
  const { cashbook } = useApi();
  return useQuery({
    queryKey: queryKeys.cashbook.categories,
    queryFn: ({ signal }) => cashbook.categories(signal),
    enabled: options.enabled ?? true,
  });
}

/** The book of one fund over business days (CASH-25); `query` null waits. */
export function useCashBook(query: CashBookQuery | null) {
  const { cashbook } = useApi();
  return useQuery({
    queryKey: queryKeys.cashbook.book(query),
    queryFn: query ? ({ signal }) => cashbook.book(query, signal) : skipToken,
    placeholderData: keepPreviousData,
  });
}

function useInvalidateCashbook() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.cashbook.all });
}

/** Creates a safe or a bank fund. */
export function useCreateCashAccount() {
  const { cashbook } = useApi();
  const invalidate = useInvalidateCashbook();
  return useMutation({
    mutationFn: (input: CreateCashAccount) => cashbook.createAccount(input),
    onSuccess: invalidate,
  });
}

/** Renames a fund or retires it. */
export function useUpdateCashAccount() {
  const { cashbook } = useApi();
  const invalidate = useInvalidateCashbook();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateCashAccount }) =>
      cashbook.updateAccount(id, input),
    onSuccess: invalidate,
  });
}

/** Creates a receipt or payment category. */
export function useCreateCashCategory() {
  const { cashbook } = useApi();
  const invalidate = useInvalidateCashbook();
  return useMutation({
    mutationFn: (input: CreateCashCategory) => cashbook.createCategory(input),
    onSuccess: invalidate,
  });
}

/** Edits or retires a category. */
export function useUpdateCashCategory() {
  const { cashbook } = useApi();
  const invalidate = useInvalidateCashbook();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateCashCategory }) =>
      cashbook.updateCategory(id, input),
    onSuccess: invalidate,
  });
}

/** Records a receipt, a payment or a transfer (CASH-20, 23). */
export function useCreateCashVoucher() {
  const { cashbook } = useApi();
  const invalidate = useInvalidateCashbook();
  return useMutation({
    mutationFn: (input: CreateCashVoucherInput) => cashbook.createVoucher(input),
    onSuccess: invalidate,
  });
}

/** Cancels a voucher with reversal lines (CASH-26). */
export function useVoidCashVoucher() {
  const { cashbook } = useApi();
  const invalidate = useInvalidateCashbook();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: VoidCashVoucher }) =>
      cashbook.voidVoucher(id, input),
    onSuccess: invalidate,
  });
}
