import { z } from 'zod';

import { localizedTextSchema } from './localized-text.js';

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
