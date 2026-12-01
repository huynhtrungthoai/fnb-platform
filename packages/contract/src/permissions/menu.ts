import { definePermissions } from './define.js';

/**
 * Menu permissions (plans/06-permissions.md section 4.2, plans/11-menu.md). `menu.price`,
 * `menu.availability` and `menu.import_export` are declared with their endpoints (M2-05, M2-14).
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
});
