import { modifierGroupDetailSchema, modifierGroupSchema } from '@fnb/contract';

import { emptySchema } from '../http-client';

import type { HttpClient } from '../http-client';
import type {
  CreateModifierGroup,
  ModifierGroup,
  ModifierGroupDetail,
  UpdateModifierGroup,
} from '@fnb/contract';

/** Calls of the modifier groups (MENU-20 → 25). */
export interface ModifierGroupsApi {
  /** Every group with its options and how many products offer it. */
  list(signal?: AbortSignal): Promise<ModifierGroup[]>;
  /** One group with the products that offer it (MENU-25). */
  get(id: string, signal?: AbortSignal): Promise<ModifierGroupDetail>;
  create(input: CreateModifierGroup): Promise<ModifierGroupDetail>;
  update(id: string, input: UpdateModifierGroup): Promise<ModifierGroupDetail>;
  /** Soft delete; refused with `MODIFIER_GROUP_IN_USE` while a product offers it. */
  remove(id: string): Promise<void>;
}

const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

/** Binds the modifier group calls to an HTTP client. */
export function createModifierGroupsApi(http: HttpClient): ModifierGroupsApi {
  const path = (id: string) => `/modifier-groups/${encodeURIComponent(id)}`;
  return {
    list: (signal) => http.get('/modifier-groups', modifierGroupSchema.array(), withSignal(signal)),
    get: (id, signal) => http.get(path(id), modifierGroupDetailSchema, withSignal(signal)),
    create: (input) => http.post('/modifier-groups', modifierGroupDetailSchema, { body: input }),
    update: (id, input) => http.patch(path(id), modifierGroupDetailSchema, { body: input }),
    remove: async (id) => {
      await http.delete(path(id), emptySchema);
    },
  };
}
