import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

import type { SupplierListQuery } from './ingredients-api';
import type {
  CreateIngredientGroupInput,
  CreateIngredientInput,
  CreateSupplierInput,
  IngredientListQuery,
  UpdateIngredient,
  UpdateIngredientGroup,
  UpdateSupplier,
} from '@fnb/contract';

/** Invalidates every inventory query: stock, documents and items move together. */
export function useInvalidateInventory() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });
}

/** Ingredient groups with their counts. */
export function useIngredientGroups(options: { enabled?: boolean } = {}) {
  const { ingredients } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.groups,
    queryFn: ({ signal }) => ingredients.groups(signal),
    enabled: options.enabled ?? true,
  });
}

/** Ingredients with their purchase units and usual suppliers. */
export function useIngredients(
  query: Partial<IngredientListQuery> = {},
  options: { enabled?: boolean } = {},
) {
  const { ingredients } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.ingredients(query),
    queryFn: ({ signal }) => ingredients.list(query, signal),
    enabled: options.enabled ?? true,
  });
}

/** Suppliers with their usual ingredients and last receipt. */
export function useSuppliers(query: SupplierListQuery = {}, options: { enabled?: boolean } = {}) {
  const { ingredients } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.suppliers(query),
    queryFn: ({ signal }) => ingredients.suppliers(query, signal),
    enabled: options.enabled ?? true,
  });
}

/** Last prices paid to one supplier; `id` null waits. */
export function useSupplierPrices(id: string | null) {
  const { ingredients } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.supplierPrices(id ?? ''),
    queryFn: id ? ({ signal }) => ingredients.supplierPrices(id, signal) : skipToken,
  });
}

/** Warehouses of the working branch. */
export function useWarehouses() {
  const { ingredients } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.warehouses,
    queryFn: ({ signal }) => ingredients.warehouses(signal),
  });
}

/** Funds a supplier can be paid from; pass `enabled: false` without `inventory.receive`. */
export function useSupplierPaymentAccounts(options: { enabled?: boolean } = {}) {
  const { ingredients } = useApi();
  return useQuery({
    queryKey: queryKeys.inventory.paymentAccounts,
    queryFn: ({ signal }) => ingredients.paymentAccounts(signal),
    enabled: options.enabled ?? true,
  });
}

/** Creates an ingredient group. */
export function useCreateIngredientGroup() {
  const { ingredients } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (input: CreateIngredientGroupInput) => ingredients.createGroup(input),
    onSuccess: invalidate,
  });
}

/** Renames or reorders an ingredient group. */
export function useUpdateIngredientGroup() {
  const { ingredients } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateIngredientGroup }) =>
      ingredients.updateGroup(id, input),
    onSuccess: invalidate,
  });
}

/** Deletes an empty ingredient group. */
export function useDeleteIngredientGroup() {
  const { ingredients } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (id: string) => ingredients.removeGroup(id),
    onSuccess: invalidate,
  });
}

/** Creates an ingredient with its purchase units. */
export function useCreateIngredient() {
  const { ingredients } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (input: CreateIngredientInput) => ingredients.create(input),
    onSuccess: invalidate,
  });
}

/** Edits, stops or resumes an ingredient. */
export function useUpdateIngredient() {
  const { ingredients } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateIngredient }) =>
      ingredients.update(id, input),
    onSuccess: invalidate,
  });
}

/** Creates a supplier. */
export function useCreateSupplier() {
  const { ingredients } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (input: CreateSupplierInput) => ingredients.createSupplier(input),
    onSuccess: invalidate,
  });
}

/** Edits, stops or resumes a supplier. */
export function useUpdateSupplier() {
  const { ingredients } = useApi();
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateSupplier }) =>
      ingredients.updateSupplier(id, input),
    onSuccess: invalidate,
  });
}
