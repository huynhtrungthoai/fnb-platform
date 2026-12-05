import { definePermissions } from './define.js';

/**
 * Menu permissions (plans/06-permissions.md section 4.2, plans/11-menu.md). `menu.import_export`
 * is declared with its endpoints (M2-14).
 */
export const menuPermissions = definePermissions('menu', {
  'menu.view': {
    scope: 'branch',
    surfaces: ['admin', 'pos', 'kds'],
    defaultRoles: ['manager', 'cashier', 'staff', 'kitchen', 'stock_keeper', 'accountant'],
  },
  'menu.manage': {
    // D-41: the shared menu is edited by all-branches groups only.
    scope: 'business',
    surfaces: ['admin'],
    requires: ['menu.view'],
    defaultRoles: [],
  },
  'menu.price': {
    // D-41: a branch manager sets prices and what is sold at their own branch.
    scope: 'branch',
    surfaces: ['admin'],
    sensitive: true,
    requires: ['menu.view'],
    defaultRoles: ['manager'],
  },
  'menu.availability': {
    scope: 'branch',
    surfaces: ['admin', 'pos', 'kds'],
    requires: ['menu.view'],
    defaultRoles: ['manager', 'cashier', 'kitchen'],
  },
  'menu.import_export': {
    // Writes the shared menu like menu.manage (D-41).
    scope: 'business',
    surfaces: ['admin'],
    requires: ['menu.manage'],
    defaultRoles: [],
  },
});
