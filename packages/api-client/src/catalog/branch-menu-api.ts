import { branchMenuSchema, menuSnapshotSchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type {
  BranchMenu,
  CopyBranchMenu,
  MarkBackInStock,
  MarkSoldOut,
  MenuSnapshot,
  UpdateBranchMenu,
} from '@fnb/contract';

/** Calls of a branch's menu settings (MENU-30 → 33) and its POS snapshot (MENU-40, 41). */
export interface BranchMenuApi {
  /** What the branch does differently from the shared menu. */
  get(branchId: string, signal?: AbortSignal): Promise<BranchMenu>;
  /** Branch prices and selling switches; only the items that change. */
  update(branchId: string, input: UpdateBranchMenu): Promise<BranchMenu>;
  markSoldOut(branchId: string, input: MarkSoldOut): Promise<BranchMenu>;
  markBackInStock(branchId: string, input: MarkBackInStock): Promise<BranchMenu>;
  /** Replaces the branch's prices and/or switches with another branch's. */
  copy(branchId: string, input: CopyBranchMenu): Promise<BranchMenu>;
  /** The whole menu as POS at the branch sells it. */
  snapshot(branchId: string, signal?: AbortSignal): Promise<MenuSnapshot>;
}

const withSignal = (signal?: AbortSignal) => (signal ? { signal } : {});

/** Binds the branch menu calls to an HTTP client. */
export function createBranchMenuApi(http: HttpClient): BranchMenuApi {
  const path = (branchId: string) => `/branches/${encodeURIComponent(branchId)}/menu`;
  return {
    get: (branchId, signal) => http.get(path(branchId), branchMenuSchema, withSignal(signal)),
    update: (branchId, input) => http.patch(path(branchId), branchMenuSchema, { body: input }),
    markSoldOut: (branchId, input) =>
      http.post(`${path(branchId)}/sold-out`, branchMenuSchema, { body: input }),
    markBackInStock: (branchId, input) =>
      http.post(`${path(branchId)}/back-in-stock`, branchMenuSchema, { body: input }),
    copy: (branchId, input) =>
      http.post(`${path(branchId)}/copy`, branchMenuSchema, { body: input }),
    snapshot: (branchId, signal) =>
      http.get(`${path(branchId)}/snapshot`, menuSnapshotSchema, withSignal(signal)),
  };
}
