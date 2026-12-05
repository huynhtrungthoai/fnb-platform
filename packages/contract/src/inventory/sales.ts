import { z } from 'zod';

/**
 * INV-34: cost of goods of a paid order, recorded when its stock was deducted (INV-30).
 * `isDeducted: false` while the deduction job has not run yet.
 */
export const saleCostSchema = z.object({
  orderId: z.uuid(),
  isDeducted: z.boolean(),
  /** Whole VND. */
  totalCost: z.number().int(),
  lines: z.array(z.object({ orderItemId: z.uuid(), cost: z.number().int() })),
  /** Lines sold without a recipe (INV-14): nothing was deducted for them. */
  missingRecipeItemIds: z.array(z.uuid()),
  deductedAt: z.iso.datetime().nullable(),
});

/** Cost of goods of a paid order. */
export type SaleCost = z.infer<typeof saleCostSchema>;
