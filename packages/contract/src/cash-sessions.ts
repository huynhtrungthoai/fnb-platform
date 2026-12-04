import { z } from 'zod';

import { isoDateSchema } from './branches.js';
import { cashSessionStatusSchema } from './cash.js';
import { paginationQuerySchema } from './pagination.js';
import { flaggedRefundSchema, paymentMethodSchema } from './payments.js';

const amountSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

const optionalNote = z
  .string()
  .trim()
  .max(300)
  .nullish()
  .transform((value) => (value === null || value === undefined || value === '' ? null : value));

/** Body of `POST /cash-sessions` (CASH-01): the POS makes the id, so an offline open keeps it. */
export const openCashSessionSchema = z.object({
  id: z.uuid(),
  /** Cash in the drawer when the session starts. */
  openingFloat: amountSchema,
});

/** Body of `POST /cash-sessions`. */
export type OpenCashSession = z.infer<typeof openCashSessionSchema>;

/** Kind of a movement of the drawer during a session (CASH-04). */
export const cashMovementKindSchema = z.enum(['pay_in', 'pay_out']);

/** Body of `POST /cash-sessions/:id/movements` (CASH-04): cash put in or taken out. */
export const cashMovementSchema = z.object({
  id: z.uuid(),
  kind: cashMovementKindSchema,
  amount: amountSchema.refine((value) => value > 0),
  reason: z.string().trim().min(1).max(200),
});

/** Body of `POST /cash-sessions/:id/movements`. */
export type CashMovement = z.infer<typeof cashMovementSchema>;

/** Cash counted by denomination (CASH-05). */
export const denominationCountSchema = z.object({
  denomination: z.number().int().min(1).max(10_000_000),
  quantity: z.number().int().min(0).max(100_000),
});

/**
 * Body of `POST /cash-sessions/:id/close` (CASH-05, 06). Counts by denomination, or the counted
 * amount alone. `lastSeq` is the outbox number of the device's last command of the session: the
 * session waits in `syncing` until the server has every command up to it (14).
 */
export const closeCashSessionSchema = z
  .object({
    counts: z.array(denominationCountSchema).max(30).nullish(),
    countedAmount: amountSchema.nullish(),
    note: optionalNote,
    lastSeq: z.number().int().min(0).nullish(),
  })
  .refine((value) => (value.counts ?? null) !== null || (value.countedAmount ?? null) !== null, {
    path: ['countedAmount'],
    error: 'Counts or a counted amount are needed',
  })
  .transform((value) => ({
    counts: value.counts ?? null,
    countedAmount: value.countedAmount ?? null,
    note: value.note,
    lastSeq: value.lastSeq ?? null,
  }));

/** Body of `POST /cash-sessions/:id/close`. */
export type CloseCashSession = z.infer<typeof closeCashSessionSchema>;

/** Body of `POST /cash-sessions/:id/approve` (CASH-09). */
export const approveCashSessionSchema = z.object({ note: optionalNote });

/** Body of `POST /cash-sessions/:id/approve`. */
export type ApproveCashSession = z.infer<typeof approveCashSessionSchema>;

/** A cashier session. Amounts of the close are null while it is open. */
export const cashSessionSchema = z.object({
  id: z.uuid(),
  /** `CA-<branch code>-<number>`, given by the server (M3-41). */
  code: z.string(),
  /** Code the device showed before it synced (`CA-<device code>-<seq>`), or null. */
  provisionalCode: z.string().nullable(),
  branchId: z.uuid(),
  deviceId: z.uuid(),
  cashAccountId: z.uuid(),
  status: cashSessionStatusSchema,
  businessDate: isoDateSchema,
  openedBy: z.uuid(),
  openedAt: z.iso.datetime(),
  openingFloat: z.number().int(),
  closedBy: z.uuid().nullable(),
  closedAt: z.iso.datetime().nullable(),
  countedAmount: z.number().int().nullable(),
  /** Hidden (null) from a caller without `cash.view_expected` (blind count, 14). */
  expectedAmount: z.number().int().nullable(),
  difference: z.number().int().nullable(),
  closeNote: z.string().nullable(),
  lastSeq: z.number().int().nullable(),
  approvedBy: z.uuid().nullable(),
  approvedAt: z.iso.datetime().nullable(),
  approvalNote: z.string().nullable(),
  isOffline: z.boolean(),
});

/** A cashier session. */
export type CashSession = z.infer<typeof cashSessionSchema>;

/**
 * What a session took in, for the quick view (CASH-03) and the session report (CASH-07). The
 * expected cash is null for a caller without `cash.view_expected`.
 */
export const cashSessionReportSchema = z.object({
  session: cashSessionSchema,
  /** Orders paid in full in the session. */
  orderCount: z.number().int(),
  /** Money received for orders, every method. */
  revenue: z.number().int(),
  byMethod: z.array(z.object({ method: paymentMethodSchema, amount: z.number().int() })),
  tips: z.number().int(),
  discounts: z.number().int(),
  voidedOrders: z.number().int(),
  cashRefunds: z.number().int(),
  payIn: z.number().int(),
  payOut: z.number().int(),
  /** Unpaid orders still on the session (CASH-08). */
  unpaidOrders: z.number().int(),
  expectedCash: z.number().int().nullable(),
  counts: z.array(denominationCountSchema),
  /**
   * D-66: refunds of the session recorded with a flag to check (above what was left, or after a
   * rejection the device never got). Approving the session then needs a note.
   */
  flaggedRefunds: z.array(flaggedRefundSchema),
});

/** What a session took in. */
export type CashSessionReport = z.infer<typeof cashSessionReportSchema>;

/** Answer of `GET /cash-sessions/current`: the device's open session, if any. */
export const currentCashSessionSchema = cashSessionReportSchema.nullable();

/** One row of `GET /cash-sessions` (Admin BH3): the session with names and its revenue. */
export const cashSessionListItemSchema = cashSessionSchema.extend({
  deviceCode: z.string().nullable(),
  openedByName: z.string().nullable(),
  closedByName: z.string().nullable(),
  approvedByName: z.string().nullable(),
  /** Payments taken in the session, tips and rounding excluded. */
  revenue: z.number().int(),
  /** D-66: refunds of the session with a flag to check. */
  flaggedRefundCount: z.number().int(),
});

/** One row of `GET /cash-sessions`. */
export type CashSessionListItem = z.infer<typeof cashSessionListItemSchema>;

/** Query of `GET /cash-sessions` (CASH-09). */
export const cashSessionListQuerySchema = paginationQuerySchema.extend({
  status: cashSessionStatusSchema.optional(),
  businessDate: isoDateSchema.optional(),
  deviceId: z.uuid().optional(),
});

/** Query of `GET /cash-sessions`. */
export type CashSessionListQuery = z.infer<typeof cashSessionListQuerySchema>;

/** Answer of `POST /cash-sessions/:id/carry-over` (CASH-08). */
export const carryOverResultSchema = z.object({ orderIds: z.array(z.uuid()) });

/** Answer of `POST /cash-sessions/:id/carry-over`. */
export type CarryOverResult = z.infer<typeof carryOverResultSchema>;
