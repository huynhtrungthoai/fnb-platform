import { z } from 'zod';

/** What the POS printed for an order (PRINT-02): the paid bill or the provisional bill. */
export const printKindSchema = z.enum(['bill', 'provisional']);

/** What the POS printed for an order. */
export type PrintKind = z.infer<typeof printKindSchema>;

/**
 * Body of `POST /orders/:id/prints` and the `order.print` command (D-53, PRINT-07): a bill or a
 * provisional bill went to the printer. The device makes the id, so a retry records it once.
 */
export const recordPrintSchema = z.object({
  id: z.uuid(),
  kind: printKindSchema,
  /** The drawer opened together with the bill of a cash payment (PRINT-07). */
  openedDrawer: z.boolean().default(false),
});

/** Body of `POST /orders/:id/prints`. */
export type RecordPrint = z.infer<typeof recordPrintSchema>;
/** Body of `POST /orders/:id/prints` before parsing. */
export type RecordPrintInput = z.input<typeof recordPrintSchema>;

/**
 * Body of `POST /orders/:id/reprints` and the `order.reprint` command (PRINT-24): a copy of a
 * printed bill, marked "BẢN IN LẠI (lần n)". Needs `order.reprint`; approvable on the spot.
 */
export const recordReprintSchema = z.object({
  id: z.uuid(),
  /** Number printed on the copy: 1 for the first reprint. */
  reprintCount: z.number().int().min(1).max(999),
});

/** Body of `POST /orders/:id/reprints`. */
export type RecordReprint = z.infer<typeof recordReprintSchema>;

/**
 * Body of `POST /cash-drawer/openings` and the `cash_drawer.open` command (PRINT-07, D-53): the
 * drawer opened without a sale. Needs `order.open_drawer` and a reason; written to the audit log.
 */
export const recordDrawerOpeningSchema = z.object({
  id: z.uuid(),
  reason: z.string().trim().min(1).max(200),
  /** Session open on the device at the time, if any. */
  cashSessionId: z
    .uuid()
    .nullish()
    .transform((value) => value ?? null),
});

/** Body of `POST /cash-drawer/openings`. */
export type RecordDrawerOpening = z.infer<typeof recordDrawerOpeningSchema>;

/** Answer of the print and drawer records: `isDuplicate` when the id was already recorded. */
export const deviceEventResultSchema = z.object({ id: z.uuid(), isDuplicate: z.boolean() });

/** Answer of the print and drawer records. */
export type DeviceEventResult = z.infer<typeof deviceEventResultSchema>;
