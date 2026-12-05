import { definePermissions } from './define.js';

/**
 * Inventory permissions (plans/06-permissions.md section 4.7, plans/16-inventory.md). Each code is
 * declared with the first endpoint that uses it (M6-02 → M6-10).
 */
export const inventoryPermissions = definePermissions('inventory', {
  'inventory.view': {
    scope: 'branch',
    surfaces: ['admin'],
    defaultRoles: ['manager', 'kitchen', 'stock_keeper', 'accountant'],
  },
  'inventory.manage_items': {
    // Ingredients and units are shared by every branch, like the menu (D-41).
    scope: 'business',
    surfaces: ['admin'],
    requires: ['inventory.view'],
    defaultRoles: [],
  },
  'inventory.manage_recipes': {
    // Recipes belong to the shared menu (D-41).
    scope: 'business',
    surfaces: ['admin'],
    requires: ['inventory.view'],
    defaultRoles: [],
  },
  'inventory.receive': {
    scope: 'branch',
    surfaces: ['admin'],
    requires: ['inventory.view'],
    defaultRoles: ['manager', 'stock_keeper'],
  },
  'inventory.issue': {
    scope: 'branch',
    surfaces: ['admin'],
    sensitive: true,
    requires: ['inventory.view'],
    defaultRoles: ['manager', 'kitchen', 'stock_keeper'],
  },
  'inventory.adjust': {
    scope: 'branch',
    surfaces: ['admin'],
    sensitive: true,
    requires: ['inventory.view'],
    defaultRoles: ['manager'],
  },
  'inventory.count': {
    scope: 'branch',
    surfaces: ['admin'],
    requires: ['inventory.view'],
    defaultRoles: ['manager', 'stock_keeper'],
  },
  'inventory.view_cost': {
    scope: 'branch',
    surfaces: ['admin'],
    requires: ['inventory.view'],
    defaultRoles: ['manager', 'accountant'],
  },
  'supplier.manage': {
    scope: 'business',
    surfaces: ['admin'],
    requires: ['inventory.view'],
    defaultRoles: [],
  },
});
