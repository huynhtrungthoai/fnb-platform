import { branchPaymentMethodSchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { BranchPaymentMethod, PaymentMethod, UpdateBranchPaymentMethod } from '@fnb/contract';

/** Payment methods of the working branch (PAY-01, 02; M3-29). */
export interface PaymentMethodsApi {
  list(signal?: AbortSignal): Promise<BranchPaymentMethod[]>;
  update(method: PaymentMethod, input: UpdateBranchPaymentMethod): Promise<BranchPaymentMethod>;
}

/** Binds the payment method calls to an HTTP client. */
export function createPaymentMethodsApi(http: HttpClient): PaymentMethodsApi {
  return {
    list: (signal) =>
      http.get('/payment-methods', branchPaymentMethodSchema.array(), signal ? { signal } : {}),
    update: (method, input) =>
      http.put(`/payment-methods/${encodeURIComponent(method)}`, branchPaymentMethodSchema, {
        body: input,
      }),
  };
}
