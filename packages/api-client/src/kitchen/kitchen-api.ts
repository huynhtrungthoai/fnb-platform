import {
  kitchenRoutingSchema,
  kitchenStationSchema,
  kitchenTicketSchema,
  orderSchema,
  pickupBoardSchema,
} from '@fnb/contract';

import { emptySchema } from '../http-client';

import type { HttpClient } from '../http-client';
import type {
  CreateKitchenStationInput,
  KitchenPriority,
  KitchenRouting,
  KitchenStation,
  KitchenTicket,
  KitchenTicketListQuery,
  Order,
  PickupBoard,
  ReplaceKitchenRoutes,
  SetTicketItemStatus,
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
  /** KDS-21: start or finish a whole ticket, or move one line. */
  startTicket(id: string): Promise<KitchenTicket>;
  finishTicket(id: string): Promise<KitchenTicket>;
  /** KDS-25: put a ticket finished by mistake back. */
  undoTicket(id: string): Promise<KitchenTicket>;
  setTicketItem(id: string, itemId: string, input: SetTicketItemStatus): Promise<KitchenTicket>;
  /** KDS-24: the counter's board. */
  pickup(signal?: AbortSignal): Promise<PickupBoard>;
  /** The counter handed the order to the customer; answers its new state. */
  handOver(orderId: string): Promise<Pick<Order, 'id' | 'status'>>;
}

/** Binds the kitchen calls to an HTTP client. */
export function createKitchenApi(http: HttpClient): KitchenApi {
  const station = (id: string) => `/kitchen/stations/${encodeURIComponent(id)}`;
  const ticket = (id: string) => `/kitchen/tickets/${encodeURIComponent(id)}`;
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
    startTicket: (id) => http.post(`${ticket(id)}/start`, kitchenTicketSchema),
    finishTicket: (id) => http.post(`${ticket(id)}/done`, kitchenTicketSchema),
    undoTicket: (id) => http.post(`${ticket(id)}/undo`, kitchenTicketSchema),
    setTicketItem: (id, itemId, input) =>
      http.post(`${ticket(id)}/items/${encodeURIComponent(itemId)}/status`, kitchenTicketSchema, {
        body: input,
      }),
    pickup: (signal) => http.get('/kitchen/pickup', pickupBoardSchema, signal ? { signal } : {}),
    handOver: (orderId) =>
      http.post(
        `/orders/${encodeURIComponent(orderId)}/hand-over`,
        orderSchema.pick({ id: true, status: true }),
      ),
  };
}
