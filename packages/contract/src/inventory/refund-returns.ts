import { z } from 'zod';

/** Body of `POST /inventory/refund-returns` (INV-31, D-59): give one refund back to stock. */
export const createRefundStockReturnSchema = z.object({
  refundId: z.uuid(),
  note: z.string().trim().max(300).nullable().default(null),
});

/** Body of `POST /inventory/refund-returns`. */
export type CreateRefundStockReturn = z.infer<typeof createRefundStockReturnSchema>;
/** Input of `POST /inventory/refund-returns` before defaults. */
export type CreateRefundStockReturnInput = z.input<typeof createRefundStockReturnSchema>;

/** Query of `GET /inventory/refund-returns`. */
export const refundStockReturnQuerySchema = z.object({ orderId: z.uuid() });

/** Query of `GET /inventory/refund-returns`. */
export type RefundStockReturnQuery = z.infer<typeof refundStockReturnQuerySchema>;

/**
 * Stock state of one refund of an order, for the "Hoàn kho" action of the Admin order detail
 * (D-59). `value` is null without `inventory.view_cost`.
 */
export const refundStockStateSchema = z.object({
  refundId: z.uuid(),
  refundCode: z.string(),
  orderId: z.uuid(),
  /** A manager gave the refund back to stock ("Hoàn kho"). */
  isReturned: z.boolean(),
  returnedAt: z.iso.datetime().nullable(),
  returnedBy: z.uuid().nullable(),
  note: z.string().nullable(),
  value: z.number().int().nullable(),
  /** D-68: the server gave back the unmade lines because of the refund reason. */
  isAutoReturned: z.boolean(),
  autoReturnedAt: z.iso.datetime().nullable(),
  /** Value given back automatically; null without `inventory.view_cost`. */
  autoValue: z.number().int().nullable(),
  /** Order lines given back automatically; "Hoàn kho" returns the other lines. */
  autoReturnedItemIds: z.array(z.uuid()),
  /** "Hoàn kho" still has lines to give back. */
  canReturn: z.boolean(),
  /**
   * INV-32: the refund took back lines the kitchen had not finished (their kitchen tickets were
   * voided). Without a return to stock, what they used counts as waste.
   */
  hasUnservedItems: z.boolean(),
  /** Lines of the refund, with what returning them puts back. */
  lines: z.array(
    z.object({
      orderItemId: z.uuid(),
      quantity: z.number().int(),
      ingredients: z.array(z.object({ ingredientId: z.uuid(), quantity: z.number() })),
    }),
  ),
});

/** Stock state of one refund. */
export type RefundStockState = z.infer<typeof refundStockStateSchema>;
