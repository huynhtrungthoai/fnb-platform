import { definePermissions } from './define.js';

/**
 * Payment permissions (plans/06-permissions.md section 4.6, plans/15-payments.md). The QR,
 * reconciliation codes are declared with their endpoints in M5; method settings in M3-29.
 */
export const paymentPermissions = definePermissions('payments', {
  'payment.take': {
    scope: 'branch',
    surfaces: ['pos'],
    defaultRoles: ['manager', 'cashier'],
  },
  'payment.manage_methods': {
    scope: 'business',
    surfaces: ['admin'],
    sensitive: true,
    defaultRoles: [],
  },
});
