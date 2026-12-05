import {
  ingredientGroupSchema,
  ingredientSchema,
  supplierPaymentAccountSchema,
  supplierPriceSchema,
  supplierSchema,
  warehouseSchema,
} from '@fnb/contract';

import { emptySchema } from '../http-client';

import type { HttpClient } from '../http-client';
import type {
  CreateIngredientGroupInput,
  CreateIngredientInput,
  CreateSupplierInput,
  Ingredient,
  IngredientGroup,
  IngredientListQuery,
  Supplier,
  SupplierPaymentAccount,
  SupplierPrice,
  UpdateIngredient,
  UpdateIngredientGroup,
  UpdateSupplier,
  Warehouse,
} from '@fnb/contract';

/** Query of the supplier list. */
export interface SupplierListQuery {
  includeInactive?: boolean;
}

/** Ingredients, their groups and units, suppliers and warehouses (INV-01 → 04). */
export interface IngredientsApi {
  groups(signal?: AbortSignal): Promise<IngredientGroup[]>;
  createGroup(input: CreateIngredientGroupInput): Promise<IngredientGroup>;
  updateGroup(id: string, input: UpdateIngredientGroup): Promise<IngredientGroup>;
  /** Soft delete; a group that still has ingredients answers `409 INGREDIENT_GROUP_IN_USE`. */
  removeGroup(id: string): Promise<void>;
  list(query: Partial<IngredientListQuery>, signal?: AbortSignal): Promise<Ingredient[]>;
  get(id: string, signal?: AbortSignal): Promise<Ingredient>;
  create(input: CreateIngredientInput): Promise<Ingredient>;
  /** Edits an ingredient; `units`, when sent, is the full list. `isActive: false` stops it. */
  update(id: string, input: UpdateIngredient): Promise<Ingredient>;
  suppliers(query: SupplierListQuery, signal?: AbortSignal): Promise<Supplier[]>;
  supplier(id: string, signal?: AbortSignal): Promise<Supplier>;
  /** Last price paid per ingredient, from completed goods receipts. */
  supplierPrices(id: string, signal?: AbortSignal): Promise<SupplierPrice[]>;
  createSupplier(input: CreateSupplierInput): Promise<Supplier>;
  updateSupplier(id: string, input: UpdateSupplier): Promise<Supplier>;
  /** Warehouses of the working branch; phase 1 has one default warehouse. */
  warehouses(signal?: AbortSignal): Promise<Warehouse[]>;
  /** Safe and bank funds of the working branch a supplier can be paid from (D-67). */
  paymentAccounts(signal?: AbortSignal): Promise<SupplierPaymentAccount[]>;
}

const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

/** Binds the ingredient and supplier calls to an HTTP client. */
export function createIngredientsApi(http: HttpClient): IngredientsApi {
  const group = (id: string) => `/inventory/ingredient-groups/${encodeURIComponent(id)}`;
  const item = (id: string) => `/inventory/ingredients/${encodeURIComponent(id)}`;
  const supplier = (id: string) => `/inventory/suppliers/${encodeURIComponent(id)}`;
  return {
    groups: (signal) =>
      http.get('/inventory/ingredient-groups', ingredientGroupSchema.array(), withSignal(signal)),
    createGroup: (input) =>
      http.post('/inventory/ingredient-groups', ingredientGroupSchema, { body: input }),
    updateGroup: (id, input) => http.patch(group(id), ingredientGroupSchema, { body: input }),
    removeGroup: async (id) => {
      await http.delete(group(id), emptySchema);
    },
    list: (query, signal) =>
      http.get('/inventory/ingredients', ingredientSchema.array(), {
        query: {
          search: query.search,
          groupId: query.groupId,
          includeInactive: query.includeInactive,
        },
        ...withSignal(signal),
      }),
    get: (id, signal) => http.get(item(id), ingredientSchema, withSignal(signal)),
    create: (input) => http.post('/inventory/ingredients', ingredientSchema, { body: input }),
    update: (id, input) => http.patch(item(id), ingredientSchema, { body: input }),
    suppliers: (query, signal) =>
      http.get('/inventory/suppliers', supplierSchema.array(), {
        query: { includeInactive: query.includeInactive },
        ...withSignal(signal),
      }),
    supplier: (id, signal) => http.get(supplier(id), supplierSchema, withSignal(signal)),
    supplierPrices: (id, signal) =>
      http.get(`${supplier(id)}/prices`, supplierPriceSchema.array(), withSignal(signal)),
    createSupplier: (input) => http.post('/inventory/suppliers', supplierSchema, { body: input }),
    updateSupplier: (id, input) => http.patch(supplier(id), supplierSchema, { body: input }),
    warehouses: (signal) =>
      http.get('/inventory/warehouses', warehouseSchema.array(), withSignal(signal)),
    paymentAccounts: (signal) =>
      http.get(
        '/inventory/payment-accounts',
        supplierPaymentAccountSchema.array(),
        withSignal(signal),
      ),
  };
}
