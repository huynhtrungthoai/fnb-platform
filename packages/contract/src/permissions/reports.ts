import { definePermissions } from './define.js';

/**
 * Report permissions (plans/06-permissions.md section 4.8, plans/17-reports.md). Each code is
 * declared with the first endpoint that uses it (M7-01 → M7-06).
 */
export const reportPermissions = definePermissions('reports', {
  'report.sales': {
    scope: 'branch',
    surfaces: ['admin'],
    defaultRoles: ['manager', 'accountant'],
  },
  'report.products': {
    scope: 'branch',
    surfaces: ['admin'],
    defaultRoles: ['manager', 'accountant'],
  },
  'report.control': {
    scope: 'branch',
    surfaces: ['admin'],
    defaultRoles: ['manager', 'accountant'],
  },
  'report.inventory': {
    scope: 'branch',
    surfaces: ['admin'],
    defaultRoles: ['manager', 'stock_keeper', 'accountant'],
  },
  'report.view_cost': {
    scope: 'branch',
    surfaces: ['admin'],
    defaultRoles: ['manager', 'accountant'],
  },
  'report.export': {
    scope: 'branch',
    surfaces: ['admin'],
    defaultRoles: ['manager', 'accountant'],
  },
  'report.all_branches': {
    // Combining and comparing branches is a business-wide view (06 section 4.8).
    scope: 'business',
    surfaces: ['admin'],
    defaultRoles: ['accountant'],
  },
});
