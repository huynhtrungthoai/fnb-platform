import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gte, inArray, isNotNull, lte } from 'drizzle-orm';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { orderItems, orderReasons, orders } from '../orders/schema.js';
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

/** Which refunded lines a plan covers (D-68). */
type LineScope = 'all' | 'unmade' | 'served';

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
    const returns = await this.returnsOf(refund.id);
    if (returns.manual) {
      return this.state(refund, isCostVisible);
    }
    // D-68: what the reason already gave back automatically is not returned twice.
    const remaining = (await this.plan(refund, this.db, returns.auto ? 'served' : 'all')).lines;
    if (remaining.length === 0) {
      throw new AppError(
        'REFUND_NOT_RETURNABLE',
        `Refund ${refund.code} has nothing left to return`,
      );
    }
    // The sale must be deducted before it can be given back; deducting is idempotent.
    await this.deductions.deduct(refund.orderId);
    await this.book(refund, {
      isAutomatic: false,
      lines: returns.auto ? 'served' : 'all',
      note: input.note,
      actorUserId: auth.userId,
      deviceId: auth.deviceId ?? null,
    });
    return this.state(refund, isCostVisible);
  }

  /**
   * D-68: a refund recorded with a reason that gives stock back returns, once, what its lines
   * the kitchen had not made used. Run by the inventory queue after the refund is committed;
   * served lines stay as waste unless a manager presses "Hoàn kho".
   */
  async autoReturn(refundId: string): Promise<'returned' | 'already' | 'skipped'> {
    const [refund] = await this.db.select().from(refunds).where(eq(refunds.id, refundId));
    if (!refund || !(await this.reasonReturnsToStock(refund))) {
      return 'skipped';
    }
    const returns = await this.returnsOf(refund.id);
    if (returns.auto) {
      return 'already';
    }
    if (returns.manual) {
      // The manager already gave every line back.
      return 'skipped';
    }
    const unmade = await this.plan(refund, this.db, 'unmade');
    if (unmade.lines.length === 0) {
      return 'skipped';
    }
    await this.deductions.deduct(refund.orderId);
    const isBooked = await this.book(refund, {
      isAutomatic: true,
      lines: 'unmade',
      note: null,
      actorUserId: null,
      deviceId: null,
    });
    return isBooked ? 'returned' : 'already';
  }

  /** Recent refunds whose reason gives stock back and that were not returned yet (sweep). */
  async pendingAutoReturns(since: Date): Promise<string[]> {
    const rows = await this.db
      .select({ id: refunds.id })
      .from(refunds)
      .innerJoin(orderReasons, eq(orderReasons.id, refunds.reasonId))
      .where(
        and(
          eq(orderReasons.returnsToStock, true),
          isNotNull(refunds.reasonId),
          gte(refunds.createdAt, since),
        ),
      );
    if (rows.length === 0) {
      return [];
    }
    const withReturn = await this.db
      .select({ id: refundStockReturns.refundId })
      .from(refundStockReturns)
      .where(
        inArray(
          refundStockReturns.refundId,
          rows.map((row) => row.id),
        ),
      );
    const done = new Set(withReturn.map((row) => row.id));
    return [...new Set(rows.map((row) => row.id))].filter((id) => !done.has(id));
  }

  /** Books one return of a refund in a transaction; false when another run claimed it first. */
  private async book(
    refund: RefundRow,
    options: {
      isAutomatic: boolean;
      lines: LineScope;
      note: string | null;
      actorUserId: string | null;
      deviceId: string | null;
    },
  ): Promise<boolean> {
    const branchId = refund.branchId;
    const now = new Date();
    const businessDate = await this.ledger.businessDate(branchId, now);
    return this.db.transaction(async (tx) => {
      const [claimed] = await tx
        .insert(refundStockReturns)
        .values({
          refundId: refund.id,
          isAutomatic: options.isAutomatic,
          branchId,
          orderId: refund.orderId,
          note: options.note,
          returnedBy: options.actorUserId,
          returnedAt: now,
        })
        .onConflictDoNothing()
        .returning({ refundId: refundStockReturns.refundId });
      if (!claimed) {
        return false;
      }
      const plan = await this.plan(refund, tx, options.lines);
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
              createdBy: options.actorUserId,
              entries: [...plan.entries].map(([ingredientId, entry]) => ({
                ingredientId,
                kind: 'refund_return' as const,
                quantity: entry.milli / SCALE,
                unitCost: entry.unitCost,
                note: options.note,
              })),
            })
          : [];
      const value = movements.reduce((sum, row) => sum + row.value, 0);
      await tx
        .update(refundStockReturns)
        .set({ value })
        .where(
          and(
            eq(refundStockReturns.refundId, refund.id),
            eq(refundStockReturns.isAutomatic, options.isAutomatic),
          ),
        );
      await this.audit.record(
        {
          action: options.isAutomatic ? 'inventory.refund_return_auto' : 'inventory.refund_return',
          actorUserId: options.actorUserId,
          branchId,
          deviceId: options.deviceId,
          entityType: 'refund',
          entityId: refund.id,
          after: { refundCode: refund.code, orderId: refund.orderId, value, lines: plan.lines },
          metadata: {
            note: options.note,
            hasUnservedItems: plan.hasUnservedItems,
            ...(options.isAutomatic ? { reasonId: refund.reasonId } : {}),
          },
        },
        tx,
      );
      return true;
    });
  }

  private async reasonReturnsToStock(refund: RefundRow): Promise<boolean> {
    if (!refund.reasonId) {
      return false;
    }
    const [reason] = await this.db
      .select({ returnsToStock: orderReasons.returnsToStock, kind: orderReasons.kind })
      .from(orderReasons)
      .where(eq(orderReasons.id, refund.reasonId));
    return reason?.kind === 'refund' && reason.returnsToStock;
  }

  private async returnsOf(refundId: string) {
    const rows = await this.db
      .select()
      .from(refundStockReturns)
      .where(eq(refundStockReturns.refundId, refundId));
    return {
      auto: rows.find((row) => row.isAutomatic),
      manual: rows.find((row) => !row.isAutomatic),
    };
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
  ): Promise<
    {
      entries: Map<string, { milli: number; unitCost: number }>;
      /** What lines not given back to stock used: waste (INV-32). */
      wasteEntries: Map<string, { milli: number; unitCost: number }>;
    }[]
  > {
    const rows = await this.db
      .select()
      .from(refunds)
      .where(
        and(
          eq(refunds.branchId, branchId),
          gte(refunds.businessDate, from),
          lte(refunds.businessDate, to),
        ),
      )
      .orderBy(asc(refunds.occurredAt));
    const result = [];
    for (const refund of rows) {
      const returns = await this.returnsOf(refund.id);
      const plan = await this.plan(refund);
      const waste = returns.manual
        ? new Map<string, { milli: number; unitCost: number }>()
        : returns.auto
          ? (await this.plan(refund, this.db, 'served')).entries
          : plan.entries;
      result.push({ entries: plan.entries, wasteEntries: waste });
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

  /**
   * What the refunded lines used at the sale, in proportion to the quantity refunded: every line,
   * only the lines the kitchen had not made (voided by the refund, D-68), or only the others.
   */
  private async plan(
    refund: RefundRow,
    executor: Executor = this.db,
    scope: LineScope = 'all',
  ): Promise<ReturnPlan> {
    const rawLines = await executor
      .select({
        orderItemId: refundItems.orderItemId,
        quantity: refundItems.quantity,
        sold: orderItems.quantity,
        status: orderItems.status,
      })
      .from(refundItems)
      .innerJoin(orderItems, eq(orderItems.id, refundItems.orderItemId))
      .where(eq(refundItems.refundId, refund.id));
    const allLines = rawLines;
    const lines = allLines.filter((line) =>
      scope === 'all'
        ? true
        : scope === 'unmade'
          ? line.status === 'voided'
          : line.status !== 'voided',
    );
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
      hasUnservedItems: allLines.some((line) => line.status === 'voided'),
    };
  }

  private async state(refund: RefundRow, isCostVisible: boolean): Promise<RefundStockState> {
    const { auto, manual } = await this.returnsOf(refund.id);
    const plan = await this.plan(refund);
    const autoIds = auto ? (await this.plan(refund, this.db, 'unmade')).lines : [];
    const remaining = auto ? (await this.plan(refund, this.db, 'served')).lines : plan.lines;
    return {
      refundId: refund.id,
      refundCode: refund.code,
      orderId: refund.orderId,
      isReturned: manual !== undefined,
      returnedAt: manual?.returnedAt.toISOString() ?? null,
      returnedBy: manual?.returnedBy ?? null,
      note: manual?.note ?? null,
      value: isCostVisible && manual ? manual.value : null,
      isAutoReturned: auto !== undefined,
      autoReturnedAt: auto?.returnedAt.toISOString() ?? null,
      autoValue: isCostVisible && auto ? auto.value : null,
      autoReturnedItemIds: autoIds.map((line) => line.orderItemId),
      canReturn: manual === undefined && remaining.length > 0,
      hasUnservedItems: plan.hasUnservedItems,
      lines: plan.lines,
    };
  }
}
