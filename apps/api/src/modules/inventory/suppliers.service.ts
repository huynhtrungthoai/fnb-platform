import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { IngredientsService } from './ingredients.service.js';
import { goodsReceiptItems, goodsReceipts, supplierIngredients, suppliers } from './schema.js';

import type { Database, Executor } from '../../db/database.js';
import type { CreateSupplier, Supplier, SupplierPrice, UpdateSupplier } from '@fnb/contract';

type SupplierRow = typeof suppliers.$inferSelect;

/**
 * Suppliers and the ingredients they usually supply (INV-03), shared by every branch: read with
 * `inventory.view` anywhere, edited with `supplier.manage` (business level). Suppliers are only
 * stopped, never deleted, so old goods receipts keep them.
 */
@Injectable()
export class SuppliersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly ingredients: IngredientsService,
  ) {}

  async list(options: { includeInactive?: boolean } = {}): Promise<Supplier[]> {
    const rows = await this.db
      .select()
      .from(suppliers)
      .where(options.includeInactive ? undefined : eq(suppliers.isActive, true))
      .orderBy(asc(suppliers.name));
    return this.toSuppliers(rows);
  }

  async get(id: string, executor: Executor = this.db): Promise<Supplier> {
    const row = await this.findRow(id, executor);
    const [supplier] = await this.toSuppliers([row], executor);
    if (!supplier) {
      throw notFound('supplier', id);
    }
    return supplier;
  }

  async findRow(id: string, executor: Executor = this.db): Promise<SupplierRow> {
    const [row] = await executor.select().from(suppliers).where(eq(suppliers.id, id));
    if (!row) {
      throw notFound('supplier', id);
    }
    return row;
  }

  async create(input: CreateSupplier, userId: string): Promise<Supplier> {
    const { ingredientIds, ...fields } = input;
    const id = await this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(suppliers)
        .values({ ...fields, createdBy: userId })
        .returning({ id: suppliers.id });
      const supplierId = row?.id ?? '';
      await this.replaceIngredients(tx, supplierId, ingredientIds);
      return supplierId;
    });
    const supplier = await this.get(id);
    this.audit.describe({ entityType: 'supplier', entityId: id, after: supplier });
    return supplier;
  }

  async update(id: string, input: UpdateSupplier): Promise<Supplier> {
    const before = await this.get(id);
    const { ingredientIds, ...fields } = input;
    await this.db.transaction(async (tx) => {
      if (Object.keys(fields).length > 0) {
        await tx.update(suppliers).set(fields).where(eq(suppliers.id, id));
      }
      if (ingredientIds) {
        await this.replaceIngredients(tx, id, ingredientIds);
      }
    });
    const after = await this.get(id);
    this.audit.describe({ entityType: 'supplier', entityId: id, before, after });
    return after;
  }

  /** INV-03: the last price paid to the supplier for each ingredient, newest receipt first. */
  async prices(id: string): Promise<SupplierPrice[]> {
    await this.findRow(id);
    const rows = await this.db
      .selectDistinctOn([goodsReceiptItems.ingredientId], {
        ingredientId: goodsReceiptItems.ingredientId,
        unitName: goodsReceiptItems.unitName,
        unitFactor: goodsReceiptItems.unitFactor,
        unitPrice: goodsReceiptItems.unitPrice,
        receivedAt: goodsReceipts.receivedAt,
        receiptCode: goodsReceipts.code,
      })
      .from(goodsReceiptItems)
      .innerJoin(goodsReceipts, eq(goodsReceipts.id, goodsReceiptItems.receiptId))
      .where(and(eq(goodsReceipts.supplierId, id), eq(goodsReceipts.status, 'completed')))
      .orderBy(goodsReceiptItems.ingredientId, desc(goodsReceipts.receivedAt));
    return rows.map((row) => ({ ...row, receivedAt: row.receivedAt.toISOString() }));
  }

  private async replaceIngredients(
    tx: Executor,
    supplierId: string,
    ingredientIds: readonly string[],
  ): Promise<void> {
    await this.ingredients.requireMany(ingredientIds, tx, { allowInactive: true });
    await tx.delete(supplierIngredients).where(eq(supplierIngredients.supplierId, supplierId));
    const unique = [...new Set(ingredientIds)];
    if (unique.length > 0) {
      await tx
        .insert(supplierIngredients)
        .values(unique.map((ingredientId) => ({ supplierId, ingredientId })));
    }
  }

  private async toSuppliers(
    rows: readonly SupplierRow[],
    executor: Executor = this.db,
  ): Promise<Supplier[]> {
    const ids = rows.map((row) => row.id);
    if (ids.length === 0) {
      return [];
    }
    const links = await executor
      .select()
      .from(supplierIngredients)
      .where(inArray(supplierIngredients.supplierId, ids));
    const last = await executor
      .selectDistinctOn([goodsReceipts.supplierId], {
        supplierId: goodsReceipts.supplierId,
        receivedAt: goodsReceipts.receivedAt,
        total: goodsReceipts.total,
      })
      .from(goodsReceipts)
      .where(
        and(
          inArray(goodsReceipts.supplierId, ids),
          eq(goodsReceipts.status, 'completed'),
          isNull(goodsReceipts.deletedAt),
        ),
      )
      .orderBy(goodsReceipts.supplierId, sql`${goodsReceipts.receivedAt} desc`);
    return rows.map((row) => {
      const receipt = last.find((item) => item.supplierId === row.id);
      return {
        id: row.id,
        name: row.name,
        contactName: row.contactName,
        phone: row.phone,
        email: row.email,
        address: row.address,
        taxCode: row.taxCode,
        note: row.note,
        isActive: row.isActive,
        ingredientIds: links
          .filter((link) => link.supplierId === row.id)
          .map((link) => link.ingredientId),
        lastReceiptAt: receipt?.receivedAt.toISOString() ?? null,
        lastReceiptTotal: receipt?.total ?? null,
        updatedAt: row.updatedAt.toISOString(),
      };
    });
  }
}
