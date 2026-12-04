import { z } from 'zod';

import {
  closeCashSessionSchema,
  cashMovementSchema,
  openCashSessionSchema,
} from './cash-sessions.js';
import {
  createOrderSchema,
  setDiscountSchema,
  updateOrderSchema,
  voidSchema,
} from './orders/orders.js';
import {
  recordDrawerOpeningSchema,
  recordPrintSchema,
  recordReprintSchema,
} from './orders/print-events.js';
import { createPaymentSchema, createRefundSchema } from './payments.js';

/**
 * Who made an offline change and, for an action that needs it, who approved it on the device
 * (06 sections 6, 7.3). Every command payload carries it.
 */
const actorFields = {
  actorUserId: z.uuid(),
  approval: z
    .object({ approverUserId: z.uuid(), reason: z.string().trim().min(1).max(200) })
    .nullish()
    .transform((value) => value ?? null),
};

/** Menu and calculator versions come with the command (`catalogVersion`, `calcVersion`). */
const orderDraftPayload = updateOrderSchema.omit({ catalogVersion: true, calcVersion: true });

/**
 * Payload of each command type of `/sync/push` (M3-14). The command's `aggregateId` is the order
 * of `order.*`, `payment.create` and `order.refund`, and the session of `cash_session.*`;
 * `cash_drawer.open` and `staff.pin_failed` have none.
 */
export const SYNC_PAYLOAD_SCHEMAS = {
  'order.create': createOrderSchema
    .omit({ catalogVersion: true, calcVersion: true })
    .extend(actorFields),
  'order.update': orderDraftPayload.extend(actorFields),
  'order.discount_item': setDiscountSchema.and(z.object({ itemId: z.uuid(), ...actorFields })),
  'order.discount_order': setDiscountSchema.and(z.object(actorFields)),
  'order.void_item': voidSchema.extend({ itemId: z.uuid(), ...actorFields }),
  'order.void': voidSchema.extend(actorFields),
  'order.discard': z.object(actorFields),
  'payment.create': createPaymentSchema.extend({
    ...actorFields,
    /** Session of the device the money was taken in. */
    cashSessionId: z
      .uuid()
      .nullish()
      .transform((value) => value ?? null),
    /**
     * Call number the device gave while offline (POS-09); kept with the device prefix so it
     * never collides with numbers the server gives. Null: the server gives one.
     */
    queueNumber: z
      .number()
      .int()
      .min(1)
      .max(99_999)
      .nullish()
      .transform((value) => value ?? null),
  }),
  'order.refund': createRefundSchema.extend({
    ...actorFields,
    cashSessionId: z
      .uuid()
      .nullish()
      .transform((value) => value ?? null),
    /**
     * Cash the device gives back (`planRefund`). Offline, above what the server finds left, the
     * refund is booked at this amount and flagged, since the cash left the drawer (D-62).
     */
    amount: z
      .number()
      .int()
      .min(0)
      .nullish()
      .transform((value) => value ?? null),
    /**
     * D-62: sent while online, and the device waits for the answer before giving the cash. A
     * refund above what is left is then `rejected` and the device rolls it back. The device
     * clears it before giving the cash when the push does not answer (the command turns offline).
     */
    isOnline: z
      .boolean()
      .nullish()
      .transform((value) => value ?? false),
    /**
     * D-65: the push sent online got no answer, so the device gave the cash and turned the
     * command offline. The server never refuses it for being above what is left; a rejection it
     * stored for this id (the answer the device never got) is run again once, offline, and the
     * refund is recorded at `amount`, flagged `REFUND_AFTER_REJECT`.
     */
    cashHandedOut: z
      .boolean()
      .nullish()
      .transform((value) => value ?? false),
  }),
  'cash_session.open': openCashSessionSchema.extend(actorFields),
  'cash_session.movement': cashMovementSchema.extend(actorFields),
  'cash_session.carry_over': z.object(actorFields),
  'cash_session.close': closeCashSessionSchema.and(z.object(actorFields)),
  /** A bill or provisional bill printed (D-53); the history of the order records it. */
  'order.print': recordPrintSchema.extend(actorFields),
  /** A copy of a bill (PRINT-24); needs `order.reprint`, approvable on the device. */
  'order.reprint': recordReprintSchema.extend(actorFields),
  /** The drawer opened without a sale (PRINT-07); written to the audit log. */
  'cash_drawer.open': recordDrawerOpeningSchema.extend(actorFields),
  /** Wrong PINs typed offline for one person (06 section 7.3); they count towards the lockout. */
  'staff.pin_failed': z.object({
    ...actorFields,
    userId: z.uuid(),
    count: z.number().int().min(1).max(10),
  }),
} as const;

/** A command type of `/sync/push`. */
export type SyncCommandType = keyof typeof SYNC_PAYLOAD_SCHEMAS;

/** Every command type, as the POS writes them into its outbox. */
export const SYNC_COMMAND_TYPES = Object.keys(SYNC_PAYLOAD_SCHEMAS) as SyncCommandType[];

/** True when the value names a command type the server knows. */
export function isSyncCommandType(value: string): value is SyncCommandType {
  return Object.hasOwn(SYNC_PAYLOAD_SCHEMAS, value);
}

/** Payload of one command type. */
export type SyncPayload<T extends SyncCommandType> = z.infer<(typeof SYNC_PAYLOAD_SCHEMAS)[T]>;
