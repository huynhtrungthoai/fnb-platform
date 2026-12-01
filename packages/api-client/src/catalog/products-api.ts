import { menuVersionSchema, productSchema } from '@fnb/contract';

import { emptySchema } from '../http-client';

import type { HttpClient } from '../http-client';
import type {
  CreateProduct,
  MenuVersion,
  Page,
  Product,
  ProductListQuery,
  UpdateProduct,
} from '@fnb/contract';

/** Calls of the products (MENU-10 → 18) and the branch menu version (MENU-40). */
export interface ProductsApi {
  /** A page of products; with `branchId`, each carries how that branch sells it. */
  list(query: Partial<ProductListQuery>, signal?: AbortSignal): Promise<Page<Product>>;
  get(id: string, signal?: AbortSignal): Promise<Product>;
  /** Creates a product with its variants. */
  create(input: CreateProduct): Promise<Product>;
  /** Edits a product; `variants`, when sent, is the full list. */
  update(id: string, input: UpdateProduct): Promise<Product>;
  /** The modifier groups the product offers, in order (MENU-23). */
  setModifierGroups(id: string, groupIds: readonly string[]): Promise<Product>;
  /** A copy without codes that starts stopped (MENU-16). */
  duplicate(id: string): Promise<Product>;
  /** Stops (`false`) or resumes (`true`) selling at every branch (MENU-15). */
  setActive(id: string, isActive: boolean): Promise<Product>;
  /** Soft delete. */
  remove(id: string): Promise<void>;
  /** Menu version of a branch and when it last moved. */
  menuVersion(branchId: string, signal?: AbortSignal): Promise<MenuVersion>;
}

const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

/** Binds the product calls to an HTTP client. */
export function createProductsApi(http: HttpClient): ProductsApi {
  const path = (id: string) => `/products/${encodeURIComponent(id)}`;
  return {
    list: (query, signal) =>
      http.getPage('/products', productSchema, {
        query: {
          page: query.page,
          pageSize: query.pageSize,
          search: query.search,
          categoryId: query.categoryId,
          status: query.status,
          kind: query.kind,
          branchId: query.branchId,
          availability: query.availability,
        },
        ...withSignal(signal),
      }),
    get: (id, signal) => http.get(path(id), productSchema, withSignal(signal)),
    create: (input) => http.post('/products', productSchema, { body: input }),
    update: (id, input) => http.patch(path(id), productSchema, { body: input }),
    setModifierGroups: (id, groupIds) =>
      http.put(`${path(id)}/modifier-groups`, productSchema, { body: { groupIds } }),
    duplicate: (id) => http.post(`${path(id)}/duplicate`, productSchema),
    setActive: (id, isActive) =>
      http.post(`${path(id)}/${isActive ? 'activate' : 'deactivate'}`, productSchema),
    remove: async (id) => {
      await http.delete(path(id), emptySchema);
    },
    menuVersion: (branchId, signal) =>
      http.get(
        `/branches/${encodeURIComponent(branchId)}/menu/version`,
        menuVersionSchema,
        withSignal(signal),
      ),
  };
}
