import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, isNull } from 'drizzle-orm';

import { roundQuantity, roundUnitCost } from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { DocumentNumbersService } from '../branches/document-numbers.service.js';
import { CashLedgerService } from '../cash/cash-ledger.service.js';
import { MediaService } from '../media/media.service.js';
import { IngredientsService } from './ingredients.service.js';
import { holdsAt } from './inventory-access.js';
import { goodsReceiptItems, goodsReceipts, suppliers } from './schema.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { Database, Executor } from '../../db/database.js';
import type {
  CompleteGoodsReceipt,
  CreateGoodsReceipt,
  GoodsReceipt,
  GoodsReceiptLineInput,
  SupplierPaymentInput,
  UpdateGoodsReceipt,
} from '@fnb/contract';

type ReceiptRow = typeof goodsReceipts.$inferSelect;
type NewReceiptLine = typeof goodsReceiptItems.$inferInsert;

/**
 * Goods receipts (INV-20 → 22, 25), `PN-<branch>-<number>` from the branch counter when created
 * (D-61). A draft books nothing; completing books every line into the stock at its cost per base
 * unit, which moves the moving average. Paying writes a `PC-…` voucher in the cash book (CASH-24).
 * A completed receipt is never edited: it is reversed (INV-25), at its own cost.
 */
@Injectable()
export class GoodsReceiptsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly ingredients: IngredientsService,
    private readonly warehouses: WarehousesService,
    private readonly ledger: StockLedgerService,
    private readonly cash: CashLedgerService,
    private readonly numbers: DocumentNumbersService,
    private readonly media: MediaService,
  ) {}

  async get(auth: AuthContext, branchId: string, id: string): Promise<GoodsReceipt> {
    const row = await this.findRow(branchId, id);
    return this.toReceipt(row, this.canSeePrices(auth, branchId));
  }

  /** Creates a draft; sending the same id again answers the receipt already made. */
  async create(
    auth: AuthContext,
    branchId: string,
    input: CreateGoodsReceipt,
  ): Promise<GoodsReceipt> {
    const [existing] = await this.db
      .select()
      .from(goodsReceipts)
      .where(eq(goodsReceipts.id, input.id));
    if (existing) {
      if (existing.branchId !== branchId) {
        throw notFound('goods_receipt', input.id);
      }
      return this.toReceipt(existing, true);
    }
    await this.requireSupplier(input.supplierId);
    await this.requireInvoiceImage(input.invoiceMediaId);
    const lines = await this.buildLines(branchId, input.id, input.lines);
    await this.db.transaction(async (tx) => {
      const warehouse = await this.warehouses.defaultFor(branchId, tx);
      const { code } = await this.numbers.next(tx, branchId, 'goods_receipt');
      await tx.insert(goodsReceipts).values({
        id: input.id,
        branchId,
        warehouseId: warehouse.id,
        code,
        supplierId: input.supplierId,
        supplierInvoiceNumber: input.supplierInvoiceNumber,
        invoiceMediaId: input.invoiceMediaId,
        receivedAt: input.receivedAt ? new Date(input.receivedAt) : new Date(),
        total: lines.reduce((sum, line) => sum + line.lineTotal, 0),
        note: input.note,
        createdBy: auth.userId,
      });
      if (lines.length > 0) {
        await tx.insert(goodsReceiptItems).values(lines);
      }
    });
    const receipt = await this.get(auth, branchId, input.id);
    this.audit.describe({ entityType: 'goods_receipt', entityId: input.id, after: receipt });
    return receipt;
  }

  /** Edits a draft; `lines` replaces every line. */
  async update(
    auth: AuthContext,
    branchId: string,
    id: string,
    input: UpdateGoodsReceipt,
  ): Promise<GoodsReceipt> {
    const before = await this.get(auth, branchId, id);
    if (input.supplierId) {
      await this.requireSupplier(input.supplierId);
    }
    await this.requireInvoiceImage(input.invoiceMediaId ?? null);
    const lines = input.lines ? await this.buildLines(branchId, id, input.lines) : null;
    await this.db.transaction(async (tx) => {
      const row = await this.lockDraft(tx, branchId, id);
      if (lines) {
        await tx.delete(goodsReceiptItems).where(eq(goodsReceiptItems.receiptId, id));
        if (lines.length > 0) {
          await tx.insert(goodsReceiptItems).values(lines);
        }
      }
      await tx
        .update(goodsReceipts)
        .set({
          ...(input.supplierId === undefined ? {} : { supplierId: input.supplierId }),
          ...(input.supplierInvoiceNumber === undefined
            ? {}
            : { supplierInvoiceNumber: input.supplierInvoiceNumber }),
          ...(input.invoiceMediaId === undefined ? {} : { invoiceMediaId: input.invoiceMediaId }),
          ...(input.receivedAt === undefined ? {} : { receivedAt: new Date(input.receivedAt) }),
          ...(input.note === undefined ? {} : { note: input.note }),
          total: lines ? lines.reduce((sum, line) => sum + line.lineTotal, 0) : row.total,
        })
        .where(eq(goodsReceipts.id, id));
    });
    const after = await this.get(auth, branchId, id);
    this.audit.describe({ entityType: 'goods_receipt', entityId: id, before, after });
    return after;
  }

  /** Deletes a draft; its number is not given again (D-61). */
  async remove(auth: AuthContext, branchId: string, id: string): Promise<void> {
    const before = await this.get(auth, branchId, id);
    await this.db.transaction(async (tx) => {
      await this.lockDraft(tx, branchId, id);
      await tx.update(goodsReceipts).set({ deletedAt: new Date() }).where(eq(goodsReceipts.id, id));
    });
    this.audit.describe({ entityType: 'goods_receipt', entityId: id, before });
  }

  /**
   * INV-21: books the draft into the stock at the time the goods came in, each line at its cost
   * per base unit (line total ÷ base quantity), and pays the supplier now when asked (INV-22).
   */
  async complete(
    auth: AuthContext,
    branchId: string,
    id: string,
    input: CompleteGoodsReceipt,
  ): Promise<GoodsReceipt> {
    if (input.payment) {
      this.requireCashbook(auth, branchId);
    }
    const draft = await this.findRow(branchId, id);
    const now = new Date();
    const businessDate = await this.ledger.businessDate(branchId, draft.receivedAt);
    const paymentDate = await this.ledger.businessDate(branchId, now);
    await this.db.transaction(async (tx) => {
      const row = await this.lockDraft(tx, branchId, id);
      const lines = await tx
        .select()
        .from(goodsReceiptItems)
        .where(eq(goodsReceiptItems.receiptId, id))
        .orderBy(asc(goodsReceiptItems.sortOrder));
      if (lines.length === 0) {
        throw new AppError('STOCK_DOCUMENT_EMPTY', `Receipt ${id} has no lines`);
      }
      await this.ingredients.requireMany(
        lines.map((line) => line.ingredientId),
        tx,
      );
      await this.ledger.post(tx, {
        branchId,
        warehouseId: row.warehouseId,
        sourceType: 'goods_receipt',
        sourceId: id,
        sourceCode: row.code,
        occurredAt: row.receivedAt,
        businessDate,
        createdBy: auth.userId,
        entries: lines.map((line) => ({
          ingredientId: line.ingredientId,
          kind: 'receipt' as const,
          quantity: line.baseQuantity,
          unitCost: roundUnitCost(line.lineTotal / line.baseQuantity),
          sourceLineId: line.id,
        })),
      });
      await tx
        .update(goodsReceipts)
        .set({ status: 'completed', completedAt: now, completedBy: auth.userId })
        .where(eq(goodsReceipts.id, id));
      if (input.payment) {
        await this.payInside(tx, auth, row, input.payment, now, paymentDate);
      }
    });
    const receipt = await this.get(auth, branchId, id);
    this.audit.describe({
      entityType: 'goods_receipt',
      entityId: id,
      after: { code: receipt.code, total: receipt.total, paid: input.payment !== null },
    });
    return receipt;
  }

  /** INV-22: records paying an unpaid completed receipt from a fund of the branch. */
  async pay(
    auth: AuthContext,
    branchId: string,
    id: string,
    input: SupplierPaymentInput,
  ): Promise<GoodsReceipt> {
    this.requireCashbook(auth, branchId);
    const now = new Date();
    const businessDate = await this.ledger.businessDate(branchId, now);
    await this.db.transaction(async (tx) => {
      const row = await this.lock(tx, branchId, id);
      if (row.status !== 'completed') {
        throw new AppError('STOCK_DOCUMENT_NOT_COMPLETED', `Receipt ${id} is ${row.status}`, {
          params: { status: row.status },
        });
      }
      await this.payInside(tx, auth, row, input, now, businessDate);
    });
    const receipt = await this.get(auth, branchId, id);
    this.audit.describe({
      entityType: 'goods_receipt',
      entityId: id,
      after: { code: receipt.code, total: receipt.total, voucher: receipt.cashVoucherCode },
    });
    return receipt;
  }

  /**
   * INV-25: takes a completed receipt back out of the stock at its own cost; the average is
   * worked out again from what is left (16). Sales already costed keep their cost. A payment
   * already made stays in the cash book: void its `PC-…` voucher there if the money came back.
   */
  async reverse(
    auth: AuthContext,
    branchId: string,
    id: string,
    reason: string,
  ): Promise<GoodsReceipt> {
    const now = new Date();
    const businessDate = await this.ledger.businessDate(branchId, now);
    await this.db.transaction(async (tx) => {
      const row = await this.lock(tx, branchId, id);
      if (row.status === 'reversed') {
        throw new AppError('STOCK_DOCUMENT_ALREADY_REVERSED', `Receipt ${id} was reversed`);
      }
      if (row.status !== 'completed') {
        throw new AppError('STOCK_DOCUMENT_NOT_COMPLETED', `Receipt ${id} is ${row.status}`, {
          params: { status: row.status },
        });
      }
      await this.ledger.reverse(tx, {
        branchId,
        warehouseId: row.warehouseId,
        sourceType: 'goods_receipt',
        sourceId: id,
        sourceCode: row.code,
        occurredAt: now,
        businessDate,
        createdBy: auth.userId,
        note: reason,
      });
      await tx
        .update(goodsReceipts)
        .set({
          status: 'reversed',
          reversedAt: now,
          reversedBy: auth.userId,
          reverseReason: reason,
        })
        .where(eq(goodsReceipts.id, id));
    });
    const receipt = await this.get(auth, branchId, id);
    this.audit.describe({
      entityType: 'goods_receipt',
      entityId: id,
      after: { code: receipt.code, reason, paymentStatus: receipt.paymentStatus },
    });
    return receipt;
  }

  private async payInside(
    tx: Executor,
    auth: AuthContext,
    row: ReceiptRow,
    payment: SupplierPaymentInput,
    now: Date,
    businessDate: string,
  ): Promise<void> {
    if (row.paymentStatus === 'paid') {
      throw new AppError('GOODS_RECEIPT_ALREADY_PAID', `Receipt ${row.id} is paid`);
    }
    const supplierName = row.supplierId
      ? ((
          await tx
            .select({ name: suppliers.name })
            .from(suppliers)
            .where(eq(suppliers.id, row.supplierId))
        )[0]?.name ?? null)
      : null;
    const voucherId = row.total > 0 ? uuidv7() : null;
    if (voucherId) {
      await this.cash.paySupplier(tx, {
        voucherId,
        branchId: row.branchId,
        accountId: payment.accountId,
        amount: row.total,
        sourceType: 'goods_receipt',
        sourceId: row.id,
        counterparty: supplierName,
        note: payment.note ?? row.code,
        businessDate,
        occurredAt: now,
        createdBy: auth.userId,
      });
    }
    await tx
      .update(goodsReceipts)
      .set({
        paymentStatus: 'paid',
        paidAccountId: payment.accountId,
        cashVoucherId: voucherId,
        paidAt: now,
        paidBy: auth.userId,
      })
      .where(eq(goodsReceipts.id, row.id));
  }

  /** Paying writes the cash book, so it also needs `cashbook.create` at the branch (CASH-20). */
  private requireCashbook(auth: AuthContext, branchId: string): void {
    if (!holdsAt(auth, branchId, 'cashbook.create')) {
      throw new AppError('PERMISSION_DENIED', 'Paying a supplier needs cashbook.create', {
        params: { permission: 'cashbook.create' },
      });
    }
  }

  /** Prices of receipts are for those who buy (`inventory.receive`) or see costs (16). */
  private canSeePrices(auth: AuthContext, branchId: string): boolean {
    return (
      holdsAt(auth, branchId, 'inventory.receive') || holdsAt(auth, branchId, 'inventory.view_cost')
    );
  }

  private async requireSupplier(id: string | null): Promise<void> {
    if (!id) {
      return;
    }
    const [row] = await this.db.select().from(suppliers).where(eq(suppliers.id, id));
    if (!row) {
      throw notFound('supplier', id);
    }
    if (!row.isActive) {
      throw new AppError('SUPPLIER_INACTIVE', `Supplier ${id} is stopped`);
    }
  }

  /** INV-20: the invoice photo must be an image uploaded for a goods receipt (`stock_invoice`). */
  private async requireInvoiceImage(id: string | null): Promise<void> {
    if (id !== null && !(await this.media.isOfPurpose(id, 'stock_invoice'))) {
      throw new AppError('VALIDATION_FAILED', 'Not a stock invoice image', {
        issues: [{ path: 'invoiceMediaId', rule: 'not_found' }],
      });
    }
  }

  /** Checks the lines and works out base quantities and totals. */
  private async buildLines(
    branchId: string,
    receiptId: string,
    lines: readonly GoodsReceiptLineInput[],
  ): Promise<(NewReceiptLine & { lineTotal: number })[]> {
    const byId = await this.ingredients.requireMany(lines.map((line) => line.ingredientId));
    const units = await this.ingredients.unitsOf([...byId.keys()]);
    return lines.map((line, index) => {
      const ingredient = byId.get(line.ingredientId);
      const unit = line.unitId ? units.find((row) => row.id === line.unitId) : undefined;
      if (line.unitId && unit?.ingredientId !== line.ingredientId) {
        throw new AppError('INGREDIENT_UNIT_INVALID', `Unit ${line.unitId} is not of the line`, {
          params: { index, unitId: line.unitId },
        });
      }
      const factor = unit?.factor ?? 1;
      const baseQuantity = roundQuantity(line.quantity * factor);
      const lineTotal = Math.round(line.quantity * line.unitPrice) - line.discount;
      if (lineTotal < 0 || baseQuantity <= 0) {
        throw new AppError('VALIDATION_FAILED', 'Discount above the line amount', {
          issues: [{ path: `lines.${index}.discount`, rule: 'too_big' }],
        });
      }
      return {
        branchId,
        receiptId,
        ingredientId: line.ingredientId,
        unitId: unit?.id ?? null,
        unitName: unit?.name ?? ingredient?.baseUnit ?? { vi: '' },
        unitFactor: factor,
        quantity: line.quantity,
        baseQuantity,
        unitPrice: line.unitPrice,
        discount: line.discount,
        lineTotal,
        sortOrder: index,
      };
    });
  }

  private async findRow(branchId: string, id: string): Promise<ReceiptRow> {
    const [row] = await this.db
      .select()
      .from(goodsReceipts)
      .where(
        and(
          eq(goodsReceipts.id, id),
          eq(goodsReceipts.branchId, branchId),
          isNull(goodsReceipts.deletedAt),
        ),
      );
    if (!row) {
      throw notFound('goods_receipt', id);
    }
    return row;
  }

  private async lock(tx: Executor, branchId: string, id: string): Promise<ReceiptRow> {
    const [row] = await tx
      .select()
      .from(goodsReceipts)
      .where(
        and(
          eq(goodsReceipts.id, id),
          eq(goodsReceipts.branchId, branchId),
          isNull(goodsReceipts.deletedAt),
        ),
      )
      .for('update');
    if (!row) {
      throw notFound('goods_receipt', id);
    }
    return row;
  }

  private async lockDraft(tx: Executor, branchId: string, id: string): Promise<ReceiptRow> {
    const row = await this.lock(tx, branchId, id);
    if (row.status !== 'draft') {
      throw new AppError('STOCK_DOCUMENT_NOT_DRAFT', `Receipt ${id} is ${row.status}`, {
        params: { status: row.status },
      });
    }
    return row;
  }

  private async toReceipt(row: ReceiptRow, isPriceVisible: boolean): Promise<GoodsReceipt> {
    const lines = await this.db
      .select()
      .from(goodsReceiptItems)
      .where(eq(goodsReceiptItems.receiptId, row.id))
      .orderBy(asc(goodsReceiptItems.sortOrder));
    const supplierName = row.supplierId
      ? ((
          await this.db
            .select({ name: suppliers.name })
            .from(suppliers)
            .where(eq(suppliers.id, row.supplierId))
        )[0]?.name ?? null)
      : null;
    const voucherCode = row.cashVoucherId ? await this.cash.voucherCode(row.cashVoucherId) : null;
    return {
      id: row.id,
      branchId: row.branchId,
      warehouseId: row.warehouseId,
      code: row.code,
      supplierId: row.supplierId,
      supplierName,
      supplierInvoiceNumber: row.supplierInvoiceNumber,
      invoiceMediaId: row.invoiceMediaId,
      receivedAt: row.receivedAt.toISOString(),
      status: row.status,
      total: isPriceVisible ? row.total : null,
      note: row.note,
      paymentStatus: row.paymentStatus,
      paidAccountId: row.paidAccountId,
      cashVoucherCode: voucherCode,
      paidAt: row.paidAt?.toISOString() ?? null,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      completedAt: row.completedAt?.toISOString() ?? null,
      completedBy: row.completedBy,
      reversedAt: row.reversedAt?.toISOString() ?? null,
      reverseReason: row.reverseReason,
      lines: lines.map((line) => ({
        id: line.id,
        ingredientId: line.ingredientId,
        unitId: line.unitId,
        unitName: line.unitName,
        unitFactor: line.unitFactor,
        quantity: line.quantity,
        baseQuantity: line.baseQuantity,
        unitPrice: isPriceVisible ? line.unitPrice : null,
        discount: isPriceVisible ? line.discount : null,
        lineTotal: isPriceVisible ? line.lineTotal : null,
      })),
    };
  }
}
