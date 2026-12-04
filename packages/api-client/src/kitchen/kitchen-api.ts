import { kitchenRoutingSchema, kitchenStationSchema } from '@fnb/contract';

import { emptySchema } from '../http-client';

import type { HttpClient } from '../http-client';
import type {
  CreateKitchenStationInput,
  KitchenRouting,
  KitchenStation,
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
  };
}
