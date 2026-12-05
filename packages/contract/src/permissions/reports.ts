import { definePermissions } from './define.js';

/**
 * Report permissions (plans/06-permissions.md section 4.8, plans/17-reports.md). Each code is
 * declared with the first endpoint that uses it (M7-01 → M7-06).
 */
export const reportPermissions = definePermissions('reports', {
  'report.inventory': {
    scope: 'branch',
    surfaces: ['admin'],
    defaultRoles: ['manager', 'stock_keeper', 'accountant'],
  },
});
