import { createStore } from '../../lib/store';

import type { LocalizedText, PermissionCode, RoleLimits } from '@fnb/contract';

/** The person working on the device now (CORE-13), with their access at its branch. */
export interface StaffSession {
  userId: string;
  fullName: string;
  roleName: LocalizedText | null;
  permissions: readonly PermissionCode[];
  limits: RoleLimits | null;
  /** The PIN was checked on the device against the snapshot (no server session yet). */
  isOffline: boolean;
  unlockedAt: string;
}

/**
 * The staff session lives in memory only: a reload or "Khoá máy" brings back the lock screen, so
 * a device left alone never stays signed in for someone else.
 */
export const sessionStore = createStore<StaffSession | null>(null);

/** Ends the staff session on the device (lock). Server tokens stay for the outbox to push. */
export function lockDevice(): void {
  sessionStore.set(null);
}
