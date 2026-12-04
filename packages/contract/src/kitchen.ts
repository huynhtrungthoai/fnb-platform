import { z } from 'zod';

/**
 * How a station receives its tickets (KDS-03, D-63): printed on its kitchen printer, shown on the
 * kitchen screen, or both.
 */
export const stationReceiveModeSchema = z.enum(['printer', 'screen', 'both']);

/** How a station receives its tickets. */
export type StationReceiveMode = z.infer<typeof stationReceiveModeSchema>;

/**
 * A kitchen ticket: `order` carries what a station must make for a paid order (KDS-10); `void`
 * tells the station that lines it already received were cancelled (KDS-13).
 */
export const kitchenTicketKindSchema = z.enum(['order', 'void']);

/** Kind of a kitchen ticket. */
export type KitchenTicketKind = z.infer<typeof kitchenTicketKindSchema>;

/**
 * State of a ticket and of each of its lines (KDS-21): waiting → preparing → done; `cancelled`
 * when every line of it was cancelled. A void ticket is `done` as soon as it is created.
 */
export const kitchenTicketStatusSchema = z.enum(['waiting', 'preparing', 'done', 'cancelled']);

/** State of a ticket or a ticket line. */
export type KitchenTicketStatus = z.infer<typeof kitchenTicketStatusSchema>;

/** KDS-12: a normal ticket, one to rush, or one to hold until asked ("ra món sau"). */
export const kitchenPrioritySchema = z.enum(['normal', 'rush', 'later']);

/** Priority of a ticket. */
export type KitchenPriority = z.infer<typeof kitchenPrioritySchema>;
