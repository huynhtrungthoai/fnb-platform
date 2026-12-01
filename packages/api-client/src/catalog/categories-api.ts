import { categorySchema } from '@fnb/contract';

import { emptySchema } from '../http-client';

import type { HttpClient } from '../http-client';
import type {
  Category,
  CreateCategoryInput,
  ReorderCategories,
  UpdateCategory,
} from '@fnb/contract';

/** Calls of the menu categories (MENU-01 → 03). */
export interface CategoriesApi {
  /** Every category: each top-level category followed by its sub-categories. */
  list(signal?: AbortSignal): Promise<Category[]>;
  create(input: CreateCategoryInput): Promise<Category>;
  update(id: string, input: UpdateCategory): Promise<Category>;
  /** New order of the categories under one parent; returns the whole list. */
  reorder(input: ReorderCategories): Promise<Category[]>;
  /** Soft delete; refused with `CATEGORY_NOT_EMPTY` while it has products or children. */
  remove(id: string): Promise<void>;
}

const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

/** Binds the category calls to an HTTP client. */
export function createCategoriesApi(http: HttpClient): CategoriesApi {
  const path = (id: string) => `/categories/${encodeURIComponent(id)}`;
  return {
    list: (signal) => http.get('/categories', categorySchema.array(), withSignal(signal)),
    create: (input) => http.post('/categories', categorySchema, { body: input }),
    update: (id, input) => http.patch(path(id), categorySchema, { body: input }),
    reorder: (input) => http.put('/categories/order', categorySchema.array(), { body: input }),
    remove: async (id) => {
      await http.delete(path(id), emptySchema);
    },
  };
}
