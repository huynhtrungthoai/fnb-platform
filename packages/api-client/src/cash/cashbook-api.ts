import {
  cashAccountSchema,
  cashBookSchema,
  cashCategorySchema,
  cashEntrySchema,
} from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type {
  CashAccount,
  CashBook,
  CashBookQuery,
  CashCategory,
  CashEntry,
  CreateCashAccount,
  CreateCashCategory,
  CreateCashVoucherInput,
  UpdateCashAccount,
  UpdateCashCategory,
  VoidCashVoucher,
} from '@fnb/contract';

/** Funds, categories, vouchers and the cash book of the working branch (CASH-20 → 26). */
export interface CashbookApi {
  accounts(signal?: AbortSignal): Promise<CashAccount[]>;
  createAccount(input: CreateCashAccount): Promise<CashAccount>;
  updateAccount(id: string, input: UpdateCashAccount): Promise<CashAccount>;
  categories(signal?: AbortSignal): Promise<CashCategory[]>;
  createCategory(input: CreateCashCategory): Promise<CashCategory>;
  updateCategory(id: string, input: UpdateCashCategory): Promise<CashCategory>;
  /** A receipt, a payment or a transfer; the client makes the id, so a retry is safe. */
  createVoucher(input: CreateCashVoucherInput): Promise<CashEntry[]>;
  /** Cancels a voucher with reversal lines (CASH-26). */
  voidVoucher(id: string, input: VoidCashVoucher): Promise<CashEntry[]>;
  book(query: CashBookQuery, signal?: AbortSignal): Promise<CashBook>;
}

/** Binds the cash book calls to an HTTP client. */
export function createCashbookApi(http: HttpClient): CashbookApi {
  const withSignal = (signal: AbortSignal | undefined) => (signal ? { signal } : {});
  return {
    accounts: (signal) => http.get('/cash-accounts', cashAccountSchema.array(), withSignal(signal)),
    createAccount: (input) => http.post('/cash-accounts', cashAccountSchema, { body: input }),
    updateAccount: (id, input) =>
      http.patch(`/cash-accounts/${encodeURIComponent(id)}`, cashAccountSchema, { body: input }),
    categories: (signal) =>
      http.get('/cash-categories', cashCategorySchema.array(), withSignal(signal)),
    createCategory: (input) => http.post('/cash-categories', cashCategorySchema, { body: input }),
    updateCategory: (id, input) =>
      http.patch(`/cash-categories/${encodeURIComponent(id)}`, cashCategorySchema, {
        body: input,
      }),
    createVoucher: (input) => http.post('/cash-vouchers', cashEntrySchema.array(), { body: input }),
    voidVoucher: (id, input) =>
      http.post(`/cash-vouchers/${encodeURIComponent(id)}/void`, cashEntrySchema.array(), {
        body: input,
      }),
    book: (query, signal) =>
      http.get('/cash-book', cashBookSchema, { query: { ...query }, ...withSignal(signal) }),
  };
}
