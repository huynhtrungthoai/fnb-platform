import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gte, inArray, lte } from 'drizzle-orm';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { orderItems, orders } from '../orders/schema.js';
import { refundItems, refunds } from '../payments/schema.js';
import { holdsAt } from './inventory-access.js';
import { SaleDeductionsService } from './sale-deductions.service.js';
import { refundStockReturns, saleConsumptions, saleDeductions } from './schema.js';
import { StockLedgerService } from './stock-ledger.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { Database, Executor } from '../../db/database.js';
import type { CreateRefundStockReturn, RefundStockState } from '@fnb/contract';

const SCALE = 1000;

type RefundRow = typeof refunds.$inferSelect;

/** What returning one refund puts back, per order line and per ingredient. */
interface ReturnPlan {
  lines: RefundStockState['lines'];
  /** Ingredient → quantity (thousandths) and the cost it was sold at. */
  entries: Map<string, { milli: number; unitCost: number }>;
  hasUnservedItems: boolean;
}

/**
 * Giving a refund back to stock (INV-31, D-59): decided by a manager on Admin with
 * `inventory.adjust`, never by the cashier (the POS always sends `returnToStock = false`). The
 * quantities are what the refunded lines used at the sale (`sale_consumptions`, so the recipe in
 * force when the order was made), at the cost they were sold at (INV-34). Once per refund
 * (`refund_stock_returns`); the `refunds` table of `payments` is only read.
 */
@Injectable()
export class RefundStockReturnsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly deductions: SaleDeductionsService,
    private readonly ledger: StockLedgerService,
  ) {}

  /** Stock state of every refund of an order of the branch, oldest first. */
  async ofOrder(auth: AuthContext, branchId: string, orderId: string): Promise<RefundStockState[]> {
    const [order] = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.branchId, branchId)));
    if (!order) {
      throw notFound('order', orderId);
    }
    const rows = await this.db
      .select()
      .from(refunds)
      .where(eq(refunds.orderId, orderId))
      .orderBy(asc(refunds.occurredAt));
    const isCostVisible = holdsAt(auth, branchId, 'inventory.view_cost');
    const states: RefundStockState[] = [];
    for (const refund of rows) {
      states.push(await this.state(refund, isCostVisible));
    }
    return states;
  }

  /**
   * Puts the refunded lines back into stock. A second call for the same refund returns the
   * first result and moves nothing.
   */
  async returnToStock(
    auth: AuthContext,
    branchId: string,
    input: CreateRefundStockReturn,
  ): Promise<RefundStockState> {
    const refund = await this.findRefund(branchId, input.refundId);
    const isCostVisible = holdsAt(auth, branchId, 'inventory.view_cost');
    const [done] = await this.db
      .select({ id: refundStockReturns.refundId })
      .from(refundStockReturns)
      .where(eq(refundStockReturns.refundId, refund.id));
    if (done) {
      return this.state(refund, isCostVisible);
    }
    const [anyLine] = await this.db
      .select({ id: refundItems.id })
      .from(refundItems)
      .where(eq(refundItems.refundId, refund.id))
      .limit(1);
    if (!anyLine) {
      throw new AppError('REFUND_NOT_RETURNABLE', `Refund ${refund.code} gave back no item`);
    }
    // The sale must be deducted before it can be given back; deducting is idempotent.
    await this.deductions.deduct(refund.orderId);
    const now = new Date();
    const businessDate = await this.ledger.businessDate(branchId, now);
    await this.db.transaction(async (tx) => {
      const [claimed] = await tx
        .insert(refundStockReturns)
        .values({
          refundId: refund.id,
          branchId,
          orderId: refund.orderId,
          note: input.note,
          returnedBy: auth.userId,
          returnedAt: now,
        })
        .onConflictDoNothing()
        .returning({ refundId: refundStockReturns.refundId });
      if (!claimed) {
        return;
      }
      const plan = await this.plan(refund, tx);
      const [deduction] = await tx
        .select({ warehouseId: saleDeductions.warehouseId })
        .from(saleDeductions)
        .where(eq(saleDeductions.orderId, refund.orderId));
      const movements =
        deduction && plan.entries.size > 0
          ? await this.ledger.post(tx, {
              branchId,
              warehouseId: deduction.warehouseId,
              sourceType: 'refund',
              sourceId: refund.id,
              sourceCode: refund.code,
              occurredAt: now,
              businessDate,
              createdBy: auth.userId,
              entries: [...plan.entries].map(([ingredientId, entry]) => ({
                ingredientId,
                kind: 'refund_return' as const,
                quantity: entry.milli / SCALE,
                unitCost: entry.unitCost,
                note: input.note,
              })),
            })
          : [];
      const value = movements.reduce((sum, row) => sum + row.value, 0);
      await tx
        .update(refundStockReturns)
        .set({ value })
        .where(eq(refundStockReturns.refundId, refund.id));
      await this.audit.record(
        {
          action: 'inventory.refund_return',
          actorUserId: auth.userId,
          branchId,
          deviceId: auth.deviceId ?? null,
          entityType: 'refund',
          entityId: refund.id,
          after: { refundCode: refund.code, orderId: refund.orderId, value, lines: plan.lines },
          metadata: { note: input.note, hasUnservedItems: plan.hasUnservedItems },
        },
        tx,
      );
    });
    return this.state(refund, isCostVisible);
  }

  /**
   * Refunds of the branch on these business days with what their lines used at the sale
   * (ingredient → thousandths and sale cost), and whether each was given back to stock. Read by
   * the consumption variance report (M6-16).
   */
  async consumptionOfRefunds(
    branchId: string,
    from: string,
    to: string,
  ): Promise<{ isReturned: boolean; entries: Map<string, { milli: number; unitCost: number }> }[]> {
    const rows = await this.db
      .select({ refund: refunds, returnedId: refundStockReturns.refundId })
      .from(refunds)
      .leftJoin(refundStockReturns, eq(refundStockReturns.refundId, refunds.id))
      .where(
        and(
          eq(refunds.branchId, branchId),
          gte(refunds.businessDate, from),
          lte(refunds.businessDate, to),
        ),
      )
      .orderBy(asc(refunds.occurredAt));
    const result = [];
    for (const row of rows) {
      const plan = await this.plan(row.refund);
      result.push({ isReturned: row.returnedId !== null, entries: plan.entries });
    }
    return result;
  }

  private async findRefund(branchId: string, id: string): Promise<RefundRow> {
    const [row] = await this.db
      .select()
      .from(refunds)
      .where(and(eq(refunds.id, id), eq(refunds.branchId, branchId)));
    if (!row) {
      throw notFound('refund', id);
    }
    return row;
  }

  /** What the refunded lines used at the sale, in proportion to the quantity refunded. */
  private async plan(refund: RefundRow, executor: Executor = this.db): Promise<ReturnPlan> {
    const lines = await executor
      .select({
        orderItemId: refundItems.orderItemId,
        quantity: refundItems.quantity,
        sold: orderItems.quantity,
        status: orderItems.status,
      })
      .from(refundItems)
      .innerJoin(orderItems, eq(orderItems.id, refundItems.orderItemId))
      .where(eq(refundItems.refundId, refund.id));
    const itemIds = lines.map((line) => line.orderItemId);
    const consumptions =
      itemIds.length > 0
        ? await executor
            .select()
            .from(saleConsumptions)
            .where(inArray(saleConsumptions.orderItemId, itemIds))
        : [];
    const entries = new Map<string, { milli: number; unitCost: number }>();
    const planned = lines.map((line) => {
      const ingredients = consumptions
        .filter((row) => row.orderItemId === line.orderItemId)
        .map((row) => {
          const milli = Math.round((Math.round(row.quantity * SCALE) * line.quantity) / line.sold);
          const current = entries.get(row.ingredientId);
          entries.set(row.ingredientId, {
            milli: (current?.milli ?? 0) + milli,
            unitCost: row.unitCost,
          });
          return { ingredientId: row.ingredientId, quantity: milli / SCALE };
        });
      return { orderItemId: line.orderItemId, quantity: line.quantity, ingredients };
    });
    for (const [ingredientId, entry] of entries) {
      if (entry.milli <= 0) {
        entries.delete(ingredientId);
      }
    }
    return {
      lines: planned,
      entries,
      // A line given back in full before it was served is voided (M3-11, KDS-13).
      hasUnservedItems: lines.some((line) => line.status === 'voided'),
    };
  }

  private async state(refund: RefundRow, isCostVisible: boolean): Promise<RefundStockState> {
    const [returned] = await this.db
      .select()
      .from(refundStockReturns)
      .where(eq(refundStockReturns.refundId, refund.id));
    const plan = await this.plan(refund);
    return {
      refundId: refund.id,
      refundCode: refund.code,
      orderId: refund.orderId,
      isReturned: returned !== undefined,
      returnedAt: returned?.returnedAt.toISOString() ?? null,
      returnedBy: returned?.returnedBy ?? null,
      note: returned?.note ?? null,
      value: isCostVisible && returned ? returned.value : null,
      hasUnservedItems: plan.hasUnservedItems,
      lines: plan.lines,
    };
  }
}
