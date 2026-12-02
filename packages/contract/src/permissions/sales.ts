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
  'order.discount_item': {
    scope: 'branch',
    surfaces: ['pos'],
    sensitive: true,
    approvable: true,
    requires: ['order.create'],
    defaultRoles: ['manager', 'cashier'],
  },
  'order.discount_order': {
    scope: 'branch',
    surfaces: ['pos'],
    sensitive: true,
    approvable: true,
    requires: ['order.create'],
    defaultRoles: ['manager', 'cashier'],
  },
  'order.void_item': {
    scope: 'branch',
    surfaces: ['pos'],
    sensitive: true,
    approvable: true,
    requires: ['order.view'],
    defaultRoles: ['manager'],
  },
  'order.void_order': {
    scope: 'branch',
    surfaces: ['pos'],
    sensitive: true,
    approvable: true,
    requires: ['order.view'],
    defaultRoles: ['manager'],
  },
  'order.refund': {
    scope: 'branch',
    surfaces: ['pos'],
    sensitive: true,
    approvable: true,
    requires: ['order.view'],
    defaultRoles: ['manager'],
  },
});
