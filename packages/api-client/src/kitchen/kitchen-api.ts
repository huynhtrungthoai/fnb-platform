import { kitchenRoutingSchema, kitchenStationSchema, kitchenTicketSchema } from '@fnb/contract';

import { emptySchema } from '../http-client';

import type { HttpClient } from '../http-client';
import type {
  CreateKitchenStationInput,
  KitchenPriority,
  KitchenRouting,
  KitchenStation,
  KitchenTicket,
  KitchenTicketListQuery,
  ReplaceKitchenRoutes,
  UpdateKitchenStation,
} from '@fnb/contract';

/** Kitchen stations and routing of the working branch (KDS-01 → 03, M4-07). */
export interface KitchenApi {
  routing(signal?: AbortSignal): Promise<KitchenRouting>;
  createStation(input: CreateKitchenStationInput): Promise<KitchenStation>;
  updateStation(id: string, input: UpdateKitchenStation): Promise<KitchenStation>;
  removeStation(id: string): Promise<void>;
  replaceRoutes(input: ReplaceKitchenRoutes): Promise<KitchenRouting>;
  /** Tickets of the branch (KDS-20, 25). */
  tickets(query: Partial<KitchenTicketListQuery>, signal?: AbortSignal): Promise<KitchenTicket[]>;
  /** KDS-12: rush or hold an order in the kitchen. */
  setPriority(orderId: string, priority: KitchenPriority): Promise<KitchenTicket[]>;
}

/** Binds the kitchen calls to an HTTP client. */
export function createKitchenApi(http: HttpClient): KitchenApi {
  const station = (id: string) => `/kitchen/stations/${encodeURIComponent(id)}`;
  return {
    routing: (signal) =>
      http.get('/kitchen/routing', kitchenRoutingSchema, signal ? { signal } : {}),
    createStation: (input) => http.post('/kitchen/stations', kitchenStationSchema, { body: input }),
    updateStation: (id, input) => http.patch(station(id), kitchenStationSchema, { body: input }),
    removeStation: async (id) => {
      await http.delete(station(id), emptySchema);
    },
    replaceRoutes: (input) => http.put('/kitchen/routes', kitchenRoutingSchema, { body: input }),
    tickets: (query, signal) =>
      http.get('/kitchen/tickets', kitchenTicketSchema.array(), {
        query: { ...query },
        ...(signal ? { signal } : {}),
      }),
    setPriority: (orderId, priority) =>
      http.post(
        `/kitchen/orders/${encodeURIComponent(orderId)}/priority`,
        kitchenTicketSchema.array(),
        { body: { priority } },
      ),
  };
}
