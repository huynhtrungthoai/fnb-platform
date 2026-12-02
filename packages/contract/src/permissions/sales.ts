import { definePermissions } from './define.js';

/**
 * Sales permissions (plans/06-permissions.md section 4.3, plans/12-pos-sales.md). Each code is
 * declared together with the endpoints that use it. Printing and the drawer happen on the device;
 * their endpoints record what the device did (D-53, M3-36).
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
  'order.print_bill': {
    scope: 'branch',
    surfaces: ['pos'],
    requires: ['order.view'],
    defaultRoles: ['manager', 'cashier'],
  },
  'order.reprint': {
    scope: 'branch',
    surfaces: ['pos'],
    sensitive: true,
    approvable: true,
    requires: ['order.view'],
    defaultRoles: ['manager', 'cashier'],
  },
  'order.open_drawer': {
    scope: 'branch',
    surfaces: ['pos'],
    sensitive: true,
    defaultRoles: ['manager', 'cashier'],
  },
  /**
   * Branch level (M3-40, D-57): reasons of the branches where it is held; reasons shared by every
   * branch need it from the all-branches assignment (checked in the service).
   */
  'order.manage_reasons': {
    scope: 'branch',
    surfaces: ['admin'],
    requires: ['order.view'],
    defaultRoles: ['manager'],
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
