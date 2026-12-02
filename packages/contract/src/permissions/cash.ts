import { definePermissions } from './define.js';

/** Cashier session permissions (plans/06-permissions.md section 4.5, plans/14-cash.md). */
export const cashPermissions = definePermissions('cash', {
  'cash.open_session': {
    scope: 'branch',
    surfaces: ['pos'],
    defaultRoles: ['manager', 'cashier'],
  },
  'cash.close_session': {
    scope: 'branch',
    surfaces: ['pos'],
    defaultRoles: ['manager', 'cashier'],
  },
  'cash.pay_in_out': {
    scope: 'branch',
    surfaces: ['pos'],
    sensitive: true,
    approvable: true,
    defaultRoles: ['manager', 'cashier'],
  },
  'cash.carry_over_orders': {
    scope: 'branch',
    surfaces: ['pos'],
    sensitive: true,
    approvable: true,
    requires: ['cash.close_session'],
    defaultRoles: ['manager'],
  },
  'cash.view_expected': {
    scope: 'branch',
    surfaces: ['admin', 'pos'],
    defaultRoles: ['manager', 'accountant'],
  },
  'cash.approve_session': {
    scope: 'branch',
    surfaces: ['admin'],
    sensitive: true,
    requires: ['cash.view_expected'],
    defaultRoles: ['manager', 'accountant'],
  },
});
