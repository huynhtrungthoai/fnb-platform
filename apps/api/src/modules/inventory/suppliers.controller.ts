import { Controller, Get, Patch, Post } from '@nestjs/common';
import { z } from 'zod';

import {
  createSupplierSchema,
  supplierPaymentAccountSchema,
  supplierPriceSchema,
  supplierSchema,
  updateSupplierSchema,
  warehouseSchema,
} from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { CashLedgerService } from '../cash/cash-ledger.service.js';
import { SuppliersService } from './suppliers.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  CreateSupplier,
  Supplier,
  SupplierPaymentAccount,
  SupplierPrice,
  UpdateSupplier,
  Warehouse,
} from '@fnb/contract';

/** Suppliers are the same at every branch: reading them needs `inventory.view` anywhere. */
const ANY_BRANCH = { branch: 'any' } as const;

const supplierListQuerySchema = z.object({
  includeInactive: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
});

/** Suppliers (INV-03) and the warehouses of a branch (INV-04), M6-03. */
@Controller('inventory')
export class SuppliersController {
  constructor(
    private readonly suppliers: SuppliersService,
    private readonly warehouses: WarehousesService,
    private readonly cash: CashLedgerService,
  ) {}

  @RequirePermission('inventory.view', ANY_BRANCH)
  @ZResponse(supplierSchema.array(), { summary: 'Suppliers with their usual ingredients' })
  @Get('suppliers')
  list(
    @ZQuery(supplierListQuerySchema) query: z.infer<typeof supplierListQuerySchema>,
  ): Promise<Supplier[]> {
    return this.suppliers.list(query);
  }

  @RequirePermission('inventory.view', ANY_BRANCH)
  @ZResponse(supplierSchema)
  @Get('suppliers/:id')
  get(@UuidParam() id: string): Promise<Supplier> {
    return this.suppliers.get(id);
  }

  @RequirePermission('inventory.view', ANY_BRANCH)
  @ZResponse(supplierPriceSchema.array(), { summary: 'Last price paid per ingredient (INV-03)' })
  @Get('suppliers/:id/prices')
  prices(@UuidParam() id: string): Promise<SupplierPrice[]> {
    return this.suppliers.prices(id);
  }

  @RequirePermission('supplier.manage')
  @Audited('supplier.create')
  @ZResponse(supplierSchema)
  @Post('suppliers')
  create(
    @Auth() auth: AuthContext,
    @ZBody(createSupplierSchema) body: CreateSupplier,
  ): Promise<Supplier> {
    return this.suppliers.create(body, auth.userId);
  }

  @RequirePermission('supplier.manage')
  @Audited('supplier.update')
  @ZResponse(supplierSchema)
  @Patch('suppliers/:id')
  update(
    @UuidParam() id: string,
    @ZBody(updateSupplierSchema) body: UpdateSupplier,
  ): Promise<Supplier> {
    return this.suppliers.update(id, body);
  }

  @RequirePermission('inventory.receive')
  @ZResponse(supplierPaymentAccountSchema.array(), {
    summary: 'Safe and bank funds a supplier can be paid from (INV-22, D-67)',
  })
  @Get('payment-accounts')
  async paymentAccounts(@Auth() auth: AuthContext): Promise<SupplierPaymentAccount[]> {
    const rows = await this.cash.supplierPaymentAccounts(requireBranchId(auth));
    return rows.flatMap((row) =>
      row.kind === 'safe' || row.kind === 'bank'
        ? [{ id: row.id, kind: row.kind, name: row.name }]
        : [],
    );
  }

  @RequirePermission('inventory.view')
  @ZResponse(warehouseSchema.array(), { summary: 'Warehouses of the branch (INV-04)' })
  @Get('warehouses')
  warehousesOf(@Auth() auth: AuthContext): Promise<Warehouse[]> {
    return this.warehouses.list(requireBranchId(auth));
  }
}
