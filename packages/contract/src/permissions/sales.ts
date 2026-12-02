import { definePermissions } from './define.js';

/**
 * Sales permissions (plans/06-permissions.md section 4.3, plans/12-pos-sales.md). Each code is
 * declared together with the endpoints that use it; printing and the drawer come with the POS
 * screens that need them.
 */
export const salesPermissions = definePermissions('sales', {
  'order.create': {
    scope: 'branch',
    surfaces: ['pos'],
    defaultRoles: ['manager', 'cashier', 'staff'],
  },
  'order.view': {
    scope: 'branch',
    surfaces: ['admin', 'pos'],
    defaultRoles: ['manager', 'cashier', 'staff', 'accountant'],
  },
});
