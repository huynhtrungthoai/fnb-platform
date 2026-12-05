import { describe, expect, it } from 'vitest';

import {
  DEFAULT_ROLE_CODES,
  DEFAULT_ROLES,
  defaultPermissionsOf,
  definePermissions,
  getPermission,
  isPermissionCode,
  PERMISSION_CODES,
  PERMISSION_LIST,
  permissionCodeSchema,
  PERMISSIONS,
  roleLimitsSchema,
  withRequiredPermissions,
} from './index.js';

import type { PermissionCode, PermissionDefinition } from './index.js';

describe('definePermissions', () => {
  it('adds the code and the module to every declaration', () => {
    const declared = definePermissions('sales', {
      'order.create': { scope: 'branch', surfaces: ['pos'], defaultRoles: ['cashier'] },
    });
    expect(declared['order.create']).toEqual({
      code: 'order.create',
      module: 'sales',
      scope: 'branch',
      surfaces: ['pos'],
      defaultRoles: ['cashier'],
    });
  });
});

describe('permission catalog', () => {
  it('uses module.action codes in snake_case', () => {
    for (const code of PERMISSION_CODES) {
      expect(code).toMatch(/^[a-z][a-z_]*\.[a-z][a-z_]*$/);
    }
  });

  it('only requires permissions that exist, and never itself', () => {
    const definitions: Record<string, PermissionDefinition> = PERMISSIONS;
    for (const [code, definition] of Object.entries(definitions)) {
      for (const required of definition.requires ?? []) {
        expect(isPermissionCode(required), `${code} requires unknown ${required}`).toBe(true);
        expect(required).not.toBe(code);
      }
    }
  });

  it('never grants a business-wide permission to a branch-level default group by accident', () => {
    // Business permissions only work on an all-branches assignment (06 section 3.4).
    // Manager, cashier, staff, kitchen and stock keeper are assigned per branch.
    const perBranchRoles = ['manager', 'cashier', 'staff', 'kitchen', 'stock_keeper'];
    for (const permission of PERMISSION_LIST.filter((item) => item.scope === 'business')) {
      for (const role of permission.defaultRoles) {
        expect(perBranchRoles, `${permission.code} -> ${role}`).not.toContain(role);
      }
    }
  });

  it('resolves optional attributes to definite values', () => {
    expect(getPermission('branch.manage')).toMatchObject({
      scope: 'business',
      isSensitive: true,
      isApprovable: false,
      requires: ['branch.view'],
    });
    expect(getPermission('branch.view')).toMatchObject({ isSensitive: false, requires: [] });
  });

  it('validates codes at runtime', () => {
    expect(permissionCodeSchema.parse('user.manage')).toBe('user.manage');
    expect(permissionCodeSchema.safeParse('user.fly').success).toBe(false);
    expect(isPermissionCode('toString')).toBe(false);
  });

  it('rejects a misspelled code at compile time', () => {
    const valid: PermissionCode = 'role.assign';
    // @ts-expect-error -- 'role.asign' is not a declared permission code
    const invalid: PermissionCode = 'role.asign';
    expect([valid, invalid]).toHaveLength(2);
  });
});

describe('default groups', () => {
  it('has the seven groups, with only the owner locked', () => {
    expect(DEFAULT_ROLES.map((role) => role.code)).toEqual([...DEFAULT_ROLE_CODES]);
    expect(DEFAULT_ROLES.filter((role) => role.isLocked).map((role) => role.code)).toEqual([
      'owner',
    ]);
  });

  it('gives the owner everything and the others what the declarations say', () => {
    expect(defaultPermissionsOf('owner')).toEqual(PERMISSION_CODES);
    // Foundation and menu are pinned here; later modules pin theirs in their own test.
    const LATER = [
      'order.',
      'payment.',
      'cash.',
      'cashbook.',
      'kitchen.',
      'inventory.',
      'supplier.',
      'report.',
    ];
    const early = (codes: PermissionCode[]) =>
      codes.filter((code) => !LATER.some((prefix) => code.startsWith(prefix)));
    expect(early(defaultPermissionsOf('manager'))).toEqual([
      'branch.view',
      'branch.settings',
      'user.view',
      'user.manage',
      'user.reset_credentials',
      'role.view',
      'role.assign',
      'device.manage',
      'printer.manage',
      'audit.view',
      'menu.view',
      'menu.price',
      'menu.availability',
    ]);
    expect(early(defaultPermissionsOf('accountant'))).toEqual([
      'branch.view',
      'user.view',
      'audit.view',
      'menu.view',
    ]);
    expect(early(defaultPermissionsOf('cashier'))).toEqual(['menu.view', 'menu.availability']);
  });

  it('gives the report permissions to the groups of 06 section 4.8', () => {
    const reports = (role: Parameters<typeof defaultPermissionsOf>[0]) =>
      defaultPermissionsOf(role).filter((code) => code.startsWith('report.'));
    expect(reports('manager')).toEqual([
      'report.sales',
      'report.products',
      'report.control',
      'report.inventory',
      'report.view_cost',
      'report.export',
    ]);
    expect(reports('accountant')).toEqual([
      'report.sales',
      'report.products',
      'report.control',
      'report.inventory',
      'report.view_cost',
      'report.export',
      'report.all_branches',
    ]);
    expect(reports('stock_keeper')).toEqual(['report.inventory']);
    expect(reports('cashier')).toEqual([]);
    expect(getPermission('report.all_branches').scope).toBe('business');
  });

  it('gives the sales permissions to the groups of 06 section 4.3', () => {
    const sales = (role: Parameters<typeof defaultPermissionsOf>[0]) =>
      defaultPermissionsOf(role).filter((code) => code.startsWith('order.'));
    expect(sales('manager')).toEqual([
      'order.create',
      'order.view',
      'order.print_bill',
      'order.reprint',
      'order.open_drawer',
      // M3-40 (D-57): a branch manager keeps the reasons of their branch.
      'order.manage_reasons',
      'order.discount_item',
      'order.discount_order',
      'order.void_item',
      'order.void_order',
      'order.refund',
    ]);
    expect(sales('cashier')).toEqual([
      'order.create',
      'order.view',
      'order.print_bill',
      'order.reprint',
      'order.open_drawer',
      'order.discount_item',
      'order.discount_order',
    ]);
    expect(sales('staff')).toEqual(['order.create', 'order.view']);
    expect(sales('accountant')).toEqual(['order.view']);
    expect(sales('kitchen')).toEqual([]);
  });

  it('gives the cashier session permissions to the groups of 06 section 4.5', () => {
    const cash = (role: Parameters<typeof defaultPermissionsOf>[0]) =>
      defaultPermissionsOf(role).filter((code) => code.startsWith('cash.'));
    expect(cash('cashier')).toEqual(['cash.open_session', 'cash.close_session', 'cash.pay_in_out']);
    expect(cash('accountant')).toEqual(['cash.view_expected', 'cash.approve_session']);
    expect(cash('staff')).toEqual([]);
  });

  it('gives the kitchen permissions to the groups of 06 section 4.4', () => {
    const kitchen = (role: Parameters<typeof defaultPermissionsOf>[0]) =>
      defaultPermissionsOf(role).filter((code) => code.startsWith('kitchen.'));
    expect(kitchen('manager')).toEqual([
      'kitchen.view',
      'kitchen.update',
      'kitchen.manage_stations',
    ]);
    expect(kitchen('cashier')).toEqual(['kitchen.view']);
    expect(kitchen('staff')).toEqual(['kitchen.view']);
    expect(kitchen('kitchen')).toEqual(['kitchen.view', 'kitchen.update']);
    expect(kitchen('stock_keeper')).toEqual([]);
  });

  it('gives the inventory permissions to the groups of 06 section 4.7', () => {
    const inventory = (role: Parameters<typeof defaultPermissionsOf>[0]) =>
      defaultPermissionsOf(role).filter(
        (code) => code.startsWith('inventory.') || code.startsWith('supplier.'),
      );
    expect(inventory('manager')).toEqual([
      'inventory.view',
      'inventory.receive',
      'inventory.issue',
      'inventory.adjust',
      'inventory.count',
      'inventory.view_cost',
    ]);
    expect(inventory('kitchen')).toEqual(['inventory.view', 'inventory.issue']);
    expect(inventory('stock_keeper')).toEqual([
      'inventory.view',
      'inventory.receive',
      'inventory.issue',
      'inventory.count',
    ]);
    expect(inventory('accountant')).toEqual(['inventory.view', 'inventory.view_cost']);
    expect(inventory('cashier')).toEqual([]);
    expect(inventory('staff')).toEqual([]);
  });

  it('gives every default group the permissions its own permissions require', () => {
    for (const role of DEFAULT_ROLE_CODES) {
      const held = defaultPermissionsOf(role);
      expect(withRequiredPermissions(held), role).toEqual(held);
    }
  });

  it('sets the installation limits of cashier and manager', () => {
    const limitsOf = (code: string) => DEFAULT_ROLES.find((role) => role.code === code)?.limits;
    expect(limitsOf('cashier')).toEqual({
      maxDiscountPercent: 10,
      maxPayOutAmount: 200_000,
      maxRefundAmount: null,
    });
    expect(limitsOf('manager')).toEqual({
      maxDiscountPercent: 100,
      maxPayOutAmount: null,
      maxRefundAmount: null,
    });
    for (const role of DEFAULT_ROLES) {
      expect(roleLimitsSchema.safeParse(role.limits).success).toBe(true);
    }
  });
});

describe('withRequiredPermissions', () => {
  it('adds required permissions transitively and keeps declaration order', () => {
    expect(withRequiredPermissions(['role.assign'])).toEqual([
      'user.view',
      'role.view',
      'role.assign',
    ]);
    expect(withRequiredPermissions([])).toEqual([]);
  });
});
