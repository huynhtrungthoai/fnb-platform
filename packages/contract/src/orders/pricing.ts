import { z } from 'zod';

import { priceSchema } from '../catalog/products.js';

/** A surcharge typed on the order (POS-14), for example a box or delivery fee. */
export const surchargeSchema = z.object({
  id: z.uuid(),
  label: z.string().trim().min(1).max(100),
  amount: priceSchema,
  /** When VAT is on, the surcharge bears VAT at the branch rate (12, "Quy tắc tính tiền"). */
  isTaxable: z.boolean(),
});

/** A surcharge on an order. */
export type Surcharge = z.infer<typeof surchargeSchema>;
