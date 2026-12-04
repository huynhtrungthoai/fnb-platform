import { z } from 'zod';

import { errorCodeSchema } from './errors.js';
import { flaggedRefundSchema } from './payments.js';

/** Path of the Socket.IO endpoint on the API origin (04, "Realtime"). */
export const REALTIME_PATH = '/socket.io';

/**
 * What a client sends when it opens the socket (`auth` of the handshake). The branch is the
 * one the screen works in; the socket joins that branch's room only when the user is assigned
 * there. Without a branch the socket only hears events addressed to the user.
 */
export const realtimeAuthSchema = z.object({
  token: z.string().min(1),
  branchId: z.uuid().optional(),
});

/** Handshake data of the socket. */
export type RealtimeAuth = z.infer<typeof realtimeAuthSchema>;

/** `data` of a refused connection (`connect_error`): the same error codes as HTTP. */
export const realtimeErrorDataSchema = z.object({ code: errorCodeSchema });

/** `data` of a refused connection. */
export type RealtimeErrorData = z.infer<typeof realtimeErrorDataSchema>;

/** `permissions.changed`: the user's permissions changed; reload `/auth/me` (06 section 7.2). */
export const permissionsChangedEventSchema = z.object({});

/**
 * `catalog.changed`: the menu changed (MENU-40). `branchId` null: the shared menu, every branch.
 * POS compares the menu version and reloads; Admin reloads its menu screens.
 */
export const catalogChangedEventSchema = z.object({ branchId: z.uuid().nullable() });

/**
 * `order.updated`: an order of the branch changed (created, edited, paid, refunded…). Screens
 * showing it reload it (04, "Realtime").
 */
export const orderUpdatedEventSchema = z.object({ orderId: z.uuid() });

/**
 * `ticket.created`: a kitchen ticket reached a station (KDS-10, 13). Kitchen screens reload their
 * board and ring for an order ticket (KDS-27).
 */
export const ticketCreatedEventSchema = z.object({
  ticketId: z.uuid(),
  stationId: z.uuid(),
  orderId: z.uuid(),
  kind: z.enum(['order', 'void']),
});

/** `ticket.updated`: a ticket changed state, priority or lines; screens showing it reload. */
export const ticketUpdatedEventSchema = z.object({
  ticketId: z.uuid(),
  stationId: z.uuid(),
  orderId: z.uuid(),
});

/**
 * `order.ready`: every kitchen ticket of the order is done (KDS-24); the counter shows the call
 * number and rings. Sent again when a ticket is undone and finished again.
 */
export const orderReadyEventSchema = z.object({
  orderId: z.uuid(),
  queueNumber: z.number().int().nullable(),
  queuePrefix: z.string().nullable(),
});

/**
 * `refund.flagged` (D-66): a refund was recorded with a flag to check. Sent only to the users
 * holding `cash.approve_session` at the branch; Admin shows an alert and reloads the sessions.
 */
export const refundFlaggedEventSchema = flaggedRefundSchema.extend({ branchId: z.uuid() });

/**
 * Every event the server pushes, with its payload. Events only say "something changed": the
 * client reloads the data through the API (04, "Realtime"). Later milestones add their events here.
 */
export const REALTIME_EVENT_SCHEMAS = {
  'permissions.changed': permissionsChangedEventSchema,
  'catalog.changed': catalogChangedEventSchema,
  'order.updated': orderUpdatedEventSchema,
  'ticket.created': ticketCreatedEventSchema,
  'ticket.updated': ticketUpdatedEventSchema,
  'order.ready': orderReadyEventSchema,
  'refund.flagged': refundFlaggedEventSchema,
} as const;

/** Name of a server event. */
export type RealtimeEventName = keyof typeof REALTIME_EVENT_SCHEMAS;

/** Payload of a server event. */
export type RealtimeEventPayload<E extends RealtimeEventName> = z.infer<
  (typeof REALTIME_EVENT_SCHEMAS)[E]
>;

/** Names of every server event. */
export const REALTIME_EVENT_NAMES = Object.keys(REALTIME_EVENT_SCHEMAS) as RealtimeEventName[];
