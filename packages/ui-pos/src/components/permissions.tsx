import { createContext, useContext, useMemo } from 'react';

import type { PermissionCode } from '@fnb/contract';
import type { ReactNode } from 'react';

/** Permissions of the person signed in on the device; read through `usePermission` or `Can`. */
export const PermissionContext = createContext<ReadonlySet<PermissionCode>>(new Set());

export interface PermissionProviderProps {
  /** What the staff member may do at the device's branch, from the offline snapshot. */
  permissions: readonly PermissionCode[];
  children: ReactNode;
}

/** Supplies the staff member's permissions to `Can` and `usePermission` below it (06 section 7.2). */
export function PermissionProvider({ permissions, children }: PermissionProviderProps) {
  const value = useMemo(() => new Set(permissions), [permissions]);
  return <PermissionContext.Provider value={value}>{children}</PermissionContext.Provider>;
}

/** True when the staff member holds the permission. Hiding is a convenience; the server checks again. */
export function usePermission(code: PermissionCode): boolean {
  return useContext(PermissionContext).has(code);
}

export interface CanProps {
  permission: PermissionCode;
  /** Shown instead when the permission is missing; on POS often a button that asks for approval. */
  fallback?: ReactNode;
  children: ReactNode;
}

/** Renders its children only when the staff member holds the permission. */
export function Can({ permission, fallback = null, children }: CanProps) {
  return usePermission(permission) ? children : fallback;
}
