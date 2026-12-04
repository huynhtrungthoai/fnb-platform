import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type {
  CreateKitchenStationInput,
  ReplaceKitchenRoutes,
  UpdateKitchenStation,
} from '@fnb/contract';

/** Stations and routes of the working branch; needs `kitchen.view`. */
export function useKitchenRouting(options: { enabled?: boolean } = {}) {
  const { kitchen } = useApi();
  return useQuery({
    queryKey: queryKeys.kitchen.routing,
    queryFn: ({ signal }) => kitchen.routing(signal),
    enabled: options.enabled ?? true,
  });
}

function useInvalidateRouting() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.kitchen.routing });
}

/** Adds a station. */
export function useCreateKitchenStation() {
  const { kitchen } = useApi();
  const invalidate = useInvalidateRouting();
  return useMutation({
    mutationFn: (input: CreateKitchenStationInput) => kitchen.createStation(input),
    onSuccess: invalidate,
  });
}

/** Edits a station or stops it. */
export function useUpdateKitchenStation() {
  const { kitchen } = useApi();
  const invalidate = useInvalidateRouting();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateKitchenStation }) =>
      kitchen.updateStation(id, input),
    onSuccess: invalidate,
  });
}

/** Removes a station and its routes. */
export function useDeleteKitchenStation() {
  const { kitchen } = useApi();
  const invalidate = useInvalidateRouting();
  return useMutation({
    mutationFn: (id: string) => kitchen.removeStation(id),
    onSuccess: invalidate,
  });
}

/** Saves every route of the branch at once (KDS-02). */
export function useReplaceKitchenRoutes() {
  const { kitchen } = useApi();
  const invalidate = useInvalidateRouting();
  return useMutation({
    mutationFn: (input: ReplaceKitchenRoutes) => kitchen.replaceRoutes(input),
    onSuccess: invalidate,
  });
}
