import { z } from 'zod';

import { localizedTextSchema } from './localized-text.js';
import { orderTypeSchema } from './orders/order-lines.js';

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

/** Longest station name. */
export const STATION_NAME_MAX = 40;

const stationName = localizedTextSchema.refine(
  (value) => value.vi.length <= STATION_NAME_MAX && (value.en?.length ?? 0) <= STATION_NAME_MAX,
  { error: 'too_long' },
);

const minutesSchema = z.number().int().min(1).max(240);

/** A kitchen station of a branch (KDS-01, 03, 22). */
export const kitchenStationSchema = z.object({
  id: z.uuid(),
  branchId: z.uuid(),
  name: localizedTextSchema,
  receiveMode: stationReceiveModeSchema,
  /** Minutes after which a ticket shows as nearly late. */
  warnMinutes: z.number().int(),
  /** Minutes after which a ticket shows as late (KDS-22). */
  overdueMinutes: z.number().int(),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  updatedAt: z.iso.datetime(),
});

/** A kitchen station. */
export type KitchenStation = z.infer<typeof kitchenStationSchema>;

const stationFields = {
  name: stationName,
  receiveMode: stationReceiveModeSchema.default('both'),
  warnMinutes: minutesSchema.default(8),
  overdueMinutes: minutesSchema.default(12),
};

/** Body of `POST /kitchen/stations`; new stations go last. */
export const createKitchenStationSchema = z
  .object(stationFields)
  .refine((value) => value.warnMinutes <= value.overdueMinutes, {
    path: ['warnMinutes'],
    error: 'warn_after_overdue',
  });

/** Body of `POST /kitchen/stations`. */
export type CreateKitchenStation = z.infer<typeof createKitchenStationSchema>;
/** Body of `POST /kitchen/stations` before parsing. */
export type CreateKitchenStationInput = z.input<typeof createKitchenStationSchema>;

/**
 * Body of `PATCH /kitchen/stations/:id`; `isActive: false` stops sending tickets to it. The
 * service checks the two thresholds together with the stored ones.
 */
export const updateKitchenStationSchema = z
  .object({
    name: stationName,
    receiveMode: stationReceiveModeSchema,
    warnMinutes: minutesSchema,
    overdueMinutes: minutesSchema,
    sortOrder: z.number().int().min(0).max(999),
    isActive: z.boolean(),
  })
  .partial();

/** Body of `PATCH /kitchen/stations/:id`. */
export type UpdateKitchenStation = z.infer<typeof updateKitchenStationSchema>;

/** One route: a category or a product goes to a station (KDS-02). */
export const kitchenRouteSchema = z
  .object({
    stationId: z.uuid(),
    categoryId: z.uuid().nullable(),
    productId: z.uuid().nullable(),
  })
  .refine((value) => (value.categoryId === null) !== (value.productId === null), {
    error: 'one_target',
  });

/** One route. */
export type KitchenRoute = z.infer<typeof kitchenRouteSchema>;

/** Body of `PUT /kitchen/routes`: every route of the branch; each target at most once. */
export const replaceKitchenRoutesSchema = z
  .object({ routes: z.array(kitchenRouteSchema).max(2_000) })
  .refine(
    (value) => {
      const targets = value.routes.map((route) => route.categoryId ?? route.productId);
      return new Set(targets).size === targets.length;
    },
    { path: ['routes'], error: 'duplicate_target' },
  );

/** Body of `PUT /kitchen/routes`. */
export type ReplaceKitchenRoutes = z.infer<typeof replaceKitchenRoutesSchema>;

/**
 * Stations and routes of a branch: `GET /kitchen/routing`, and the `kitchen` part of the POS
 * snapshot, so a POS prints kitchen tickets offline too (D-63).
 */
export const kitchenRoutingSchema = z.object({
  stations: z.array(kitchenStationSchema),
  routes: z.array(kitchenRouteSchema),
});

/** Stations and routes of a branch. */
export type KitchenRouting = z.infer<typeof kitchenRoutingSchema>;

/** An option of a ticket line, as sold. */
export const kitchenTicketModifierSchema = z.object({
  name: localizedTextSchema,
  quantity: z.number().int(),
});

/** A line of a kitchen ticket, with names as sold (KDS-11). */
export const kitchenTicketItemSchema = z.object({
  id: z.uuid(),
  orderItemId: z.uuid(),
  productId: z.uuid(),
  name: localizedTextSchema,
  variantName: localizedTextSchema.nullable(),
  modifiers: z.array(kitchenTicketModifierSchema),
  note: z.string().nullable(),
  quantity: z.number().int(),
  /** Taken back by a refund before the kitchen finished it (KDS-13). */
  cancelledQuantity: z.number().int(),
  status: kitchenTicketStatusSchema,
});

/** A line of a kitchen ticket. */
export type KitchenTicketItem = z.infer<typeof kitchenTicketItemSchema>;

/** A kitchen ticket of one station (KDS-10 → 14). */
export const kitchenTicketSchema = z.object({
  id: z.uuid(),
  branchId: z.uuid(),
  orderId: z.uuid(),
  stationId: z.uuid(),
  kind: kitchenTicketKindSchema,
  /** The ticket whose lines a void ticket cancels. */
  voidsTicketId: z.uuid().nullable(),
  status: kitchenTicketStatusSchema,
  priority: kitchenPrioritySchema,
  /** Call number of the order (POS-09); the prefix names the device of a number given offline. */
  queueNumber: z.number().int().nullable(),
  queuePrefix: z.string().nullable(),
  orderType: orderTypeSchema,
  businessDate: z.iso.date(),
  /** When the order was paid; the kitchen counts the waiting time from here. */
  sentAt: z.iso.datetime(),
  startedAt: z.iso.datetime().nullable(),
  doneAt: z.iso.datetime().nullable(),
  items: z.array(kitchenTicketItemSchema),
});

/** A kitchen ticket. */
export type KitchenTicket = z.infer<typeof kitchenTicketSchema>;

/**
 * Query of `GET /kitchen/tickets`: `open` is what the kitchen still works on (waiting or
 * preparing), `done` what it finished since `since` (KDS-25), `all` both, with the void tickets.
 */
export const kitchenTicketListQuerySchema = z.object({
  state: z.enum(['open', 'done', 'all']).default('open'),
  stationId: z.uuid().optional(),
  orderId: z.uuid().optional(),
  /** `done`: finished at or after this instant. */
  since: z.iso.datetime().optional(),
});

/** Query of `GET /kitchen/tickets`. */
export type KitchenTicketListQuery = z.infer<typeof kitchenTicketListQuerySchema>;

/**
 * How the paying POS split the order (D-63): each ticket it printed, with its id, station and
 * order lines. The server keeps that split, so the printed ticket and the kitchen screen agree;
 * a split it cannot use (unknown station, foreign line) is replaced by its own.
 */
export const deviceKitchenTicketSchema = z.object({
  id: z.uuid(),
  stationId: z.uuid(),
  itemIds: z.array(z.uuid()).min(1).max(200),
});

/** A kitchen ticket as the paying POS split it. */
export type DeviceKitchenTicket = z.infer<typeof deviceKitchenTicketSchema>;

/** Body of `POST /kitchen/orders/:orderId/priority` (KDS-12). */
export const setKitchenPrioritySchema = z.object({ priority: kitchenPrioritySchema });

/** Body of `POST /kitchen/orders/:orderId/priority`. */
export type SetKitchenPriority = z.infer<typeof setKitchenPrioritySchema>;

/** Body of `POST /kitchen/tickets/:id/items/:itemId/status` (KDS-21): one line moves. */
export const setTicketItemStatusSchema = z.object({
  status: z.enum(['waiting', 'preparing', 'done']),
});

/** Body of `POST /kitchen/tickets/:id/items/:itemId/status`. */
export type SetTicketItemStatus = z.infer<typeof setTicketItemStatusSchema>;

/**
 * An order at the counter (KDS-24, mockup `pos-orders`): still in the kitchen or ready to be
 * called. Progress counts the lines of stations that use the kitchen screen; an order whose
 * stations all print on paper only is never "ready" by itself.
 */
export const pickupOrderSchema = z.object({
  orderId: z.uuid(),
  queueNumber: z.number().int().nullable(),
  queuePrefix: z.string().nullable(),
  orderType: orderTypeSchema,
  priority: kitchenPrioritySchema,
  state: z.enum(['waiting', 'preparing', 'ready']),
  sentAt: z.iso.datetime(),
  /** When the last tracked ticket was done. */
  readyAt: z.iso.datetime().nullable(),
  /** When the order turns late: its sending plus the shortest "late" minutes of its stations. */
  overdueAt: z.iso.datetime().nullable(),
  itemsDone: z.number().int(),
  itemsTotal: z.number().int(),
  items: z.array(z.object({ name: localizedTextSchema, quantity: z.number().int() })),
});

/** An order at the counter. */
export type PickupOrder = z.infer<typeof pickupOrderSchema>;

/** Answer of `GET /kitchen/pickup`: orders of the business day still to hand out. */
export const pickupBoardSchema = z.object({
  orders: z.array(pickupOrderSchema),
  /** Orders handed out today, for the counter's footer. */
  handedOverToday: z.number().int(),
});

/** Answer of `GET /kitchen/pickup`. */
export type PickupBoard = z.infer<typeof pickupBoardSchema>;
