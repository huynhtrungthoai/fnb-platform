import { definePermissions } from './define.js';

/**
 * Kitchen permissions (plans/06-permissions.md section 4.4, plans/13-tables-kitchen.md). The table
 * codes wait for the table service (D-26, EXT-47).
 */
export const kitchenPermissions = definePermissions('kitchen', {
  'kitchen.view': {
    scope: 'branch',
    surfaces: ['admin', 'pos', 'kds'],
    defaultRoles: ['manager', 'cashier', 'staff', 'kitchen'],
  },
  'kitchen.update': {
    scope: 'branch',
    surfaces: ['kds'],
    requires: ['kitchen.view'],
    defaultRoles: ['manager', 'kitchen'],
  },
  'kitchen.manage_stations': {
    scope: 'branch',
    surfaces: ['admin'],
    requires: ['kitchen.view'],
    defaultRoles: ['manager'],
  },
});
