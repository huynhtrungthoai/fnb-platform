import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, count, eq, gte, isNotNull, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';

import { afterCommit } from '../../common/commands/command-context.js';
import { notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { QueueService } from '../../queue/queue.service.js';
import { OrdersRepository } from '../orders/orders.repository.js';
import { orders } from '../orders/schema.js';
import { recipeKey, RecipesService, usedPerUnit } from './recipes.service.js';
import { saleConsumptions, saleDeductions } from './schema.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { Database } from '../../db/database.js';
import type { OrderAggregate } from '../orders/orders.repository.js';
import type { RecipeTargetType, RecipeVersion, SaleCost } from '@fnb/contract';

/** Queue of the inventory jobs (D-25). */
export const INVENTORY_QUEUE = 'inventory';
/** Job deducting the stock of one paid order (INV-30). */
export const DEDUCT_SALE_JOB = 'deduct-sale';
/** Job looking for paid orders whose deduction was never queued (crash between commit and queue). */
export const SWEEP_JOB = 'sweep-sales';
/** How often the sweep runs. */
export const SWEEP_EVERY_MS = 10 * 60 * 1000;
/** How far back the sweep looks: longer than the 72-hour offline snapshot (04). */
export const SWEEP_WINDOW_MS = 7 * 24 * 3600 * 1000;

/** Job giving back to stock what a refund's unmade lines used, by its reason (D-68). */
export const RETURN_REFUND_JOB = 'return-refund';

const jobSchema = z.object({ orderId: z.uuid().optional(), refundId: z.uuid().optional() });

/** What the refund-return jobs need from the refund side of the inventory module (D-68). */
export interface RefundReturnJobs {
  returnRefund: (refundId: string) => Promise<unknown>;
  pending: (since: Date) => Promise<string[]>;
}

/** Outcome of deducting one order. */
export type DeductionOutcome = 'deducted' | 'already' | 'skipped';

const SCALE = 1000;

/** What one line of an order uses: ingredient → quantity in thousandths of the base unit. */
export interface LineUse {
  itemId: string;
  uses: Map<string, number>;
  hasRecipe: boolean;
}

/**
 * INV-30, 33, 34: what each line of a paid order uses, from the recipes in force when the order
 * was made (16). A variant uses its own recipe, else the product's; each option chosen adds its
 * recipe per unit. Lines voided before payment use nothing.
 */
export function orderUses(
  aggregate: OrderAggregate,
  recipes: ReadonlyMap<string, RecipeVersion>,
): LineUse[] {
  const recipeOf = (type: RecipeTargetType, id: string | null) =>
    id ? recipes.get(recipeKey(type, id)) : undefined;
  return aggregate.items
    .filter((item) => item.voidedAt === null)
    .map((item) => {
      const own = recipeOf('variant', item.variantId);
      const base = own && own.items.length > 0 ? own : recipeOf('product', item.productId);
      const uses = new Map<string, number>();
      const add = (recipe: RecipeVersion | undefined, units: number) => {
        for (const line of recipe?.items ?? []) {
          const milli = Math.round(usedPerUnit(line) * SCALE) * units;
          uses.set(line.ingredientId, (uses.get(line.ingredientId) ?? 0) + milli);
        }
      };
      add(base, item.quantity);
      for (const modifier of item.modifiers) {
        add(recipeOf('modifier', modifier.modifierId), modifier.quantity * item.quantity);
      }
      return { itemId: item.id, uses, hasRecipe: (base?.items.length ?? 0) > 0 };
    });
}

/**
 * Deducts the stock of paid orders (INV-30, M6-08). The paying transaction tells the relay; the
 * job is queued once it is committed (online and through `/sync/push` alike) and runs on BullMQ.
 * Idempotent by order: the job first inserts the order's `sale_deductions` row, so a second run,
 * a retry or the sweep deduct nothing more. Movements are valued at the average cost when the job
 * runs and dated when the order was paid (16).
 */
@Injectable()
export class SaleDeductionsService {
  private readonly logger = new Logger('SaleDeductions');
  private refundJobs: RefundReturnJobs | null = null;

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly queues: QueueService,
    private readonly orders: OrdersRepository,
    private readonly recipes: RecipesService,
    private readonly ledger: StockLedgerService,
    private readonly warehouses: WarehousesService,
  ) {}

  /** Starts the worker and the sweep schedule; called by the module at start. */
  async start(refundJobs: RefundReturnJobs | null = null): Promise<void> {
    this.refundJobs = refundJobs;
    this.queues.register(INVENTORY_QUEUE, jobSchema, async (job) => {
      if (job.name === SWEEP_JOB) {
        return this.sweep();
      }
      if (job.name === RETURN_REFUND_JOB) {
        return job.data.refundId && this.refundJobs
          ? this.refundJobs.returnRefund(job.data.refundId)
          : 'skipped';
      }
      return job.data.orderId ? this.deduct(job.data.orderId) : 'skipped';
    });
    try {
      await this.queues.schedule(INVENTORY_QUEUE, SWEEP_JOB, SWEEP_EVERY_MS, {
        name: SWEEP_JOB,
        data: {},
      });
    } catch (error) {
      this.logger.error(`Could not schedule the sale sweep: ${String(error)}`);
    }
  }

  /** Queues the deduction of an order once the paying transaction is committed. */
  onPaid(context: Parameters<typeof afterCommit>[0], orderId: string): void {
    afterCommit(context, () => {
      void this.enqueue(orderId);
    });
  }

  /** D-68: queues the automatic return of a refund once its transaction is committed. */
  onRefunded(context: Parameters<typeof afterCommit>[0], refundId: string): void {
    afterCommit(context, () => {
      void this.enqueueRefundReturn(refundId);
    });
  }

  /** Queues the automatic return of a refund; one job per refund (`jobId`). */
  async enqueueRefundReturn(refundId: string): Promise<void> {
    try {
      await this.queues.enqueue(
        INVENTORY_QUEUE,
        RETURN_REFUND_JOB,
        { refundId },
        { jobId: `return-refund-${refundId}` },
      );
    } catch (error) {
      // The sweep picks the refund up later.
      this.logger.error(`Could not queue the return of refund ${refundId}: ${String(error)}`);
    }
  }

  /** Queues the deduction of an order; one queued job per order at a time (`jobId`). */
  async enqueue(orderId: string): Promise<void> {
    try {
      await this.queues.enqueue(
        INVENTORY_QUEUE,
        DEDUCT_SALE_JOB,
        { orderId },
        { jobId: `deduct-${orderId}` },
      );
    } catch (error) {
      // The sweep picks the order up later.
      this.logger.error(`Could not queue the deduction of ${orderId}: ${String(error)}`);
    }
  }

  /** Deducts the stock of one paid order, once. */
  async deduct(orderId: string): Promise<DeductionOutcome> {
    const aggregate = await this.orders.findAggregate(orderId);
    const paidAt = aggregate?.order.paidAt ?? null;
    if (!aggregate || paidAt === null || aggregate.order.status === 'voided') {
      return 'skipped';
    }
    const [done] = await this.db
      .select({ id: saleDeductions.orderId })
      .from(saleDeductions)
      .where(eq(saleDeductions.orderId, orderId));
    if (done) {
      return 'already';
    }
    const { order } = aggregate;
    const targets = aggregate.items.flatMap((item) => [
      { targetType: 'product' as const, targetId: item.productId },
      ...(item.variantId ? [{ targetType: 'variant' as const, targetId: item.variantId }] : []),
      ...item.modifiers.map((modifier) => ({
        targetType: 'modifier' as const,
        targetId: modifier.modifierId,
      })),
    ]);
    const recipes = await this.recipes.effectiveAt(targets, order.occurredAt);
    const lines = orderUses(aggregate, recipes);
    const totals = new Map<string, number>();
    for (const line of lines) {
      for (const [ingredientId, milli] of line.uses) {
        totals.set(ingredientId, (totals.get(ingredientId) ?? 0) + milli);
      }
    }
    const businessDate = await this.ledger.businessDate(order.branchId, paidAt);
    return this.db.transaction(async (tx) => {
      const warehouse = await this.warehouses.defaultFor(order.branchId, tx);
      const [claimed] = await tx
        .insert(saleDeductions)
        .values({
          orderId,
          branchId: order.branchId,
          warehouseId: warehouse.id,
          occurredAt: paidAt,
          missingRecipeItemIds: lines.filter((line) => !line.hasRecipe).map((line) => line.itemId),
        })
        .onConflictDoNothing()
        .returning({ orderId: saleDeductions.orderId });
      if (!claimed) {
        return 'already';
      }
      const movements = await this.ledger.post(tx, {
        branchId: order.branchId,
        warehouseId: warehouse.id,
        sourceType: 'order',
        sourceId: orderId,
        sourceCode: order.invoiceNumber,
        occurredAt: paidAt,
        businessDate,
        createdBy: null,
        entries: [...totals].map(([ingredientId, milli]) => ({
          ingredientId,
          kind: 'sale' as const,
          quantity: -milli / SCALE,
        })),
      });
      const costOf = new Map(movements.map((row) => [row.ingredientId, row.unitCost]));
      const consumptions = lines.flatMap((line) =>
        [...line.uses].map(([ingredientId, milli]) => {
          const unitCost = costOf.get(ingredientId) ?? 0;
          return {
            branchId: order.branchId,
            orderId,
            orderItemId: line.itemId,
            ingredientId,
            quantity: milli / SCALE,
            unitCost,
            value: Math.round((milli * unitCost) / SCALE),
          };
        }),
      );
      if (consumptions.length > 0) {
        await tx.insert(saleConsumptions).values(consumptions);
      }
      await tx
        .update(saleDeductions)
        .set({ totalCost: consumptions.reduce((sum, row) => sum + row.value, 0) })
        .where(eq(saleDeductions.orderId, orderId));
      return 'deducted';
    });
  }

  /** INV-34: cost of goods of an order of the branch (`404` for another branch's order). */
  async cost(branchId: string, orderId: string): Promise<SaleCost> {
    const [order] = await this.db
      .select({ id: orders.id })
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.branchId, branchId)));
    if (!order) {
      throw notFound('order', orderId);
    }
    const [deduction] = await this.db
      .select()
      .from(saleDeductions)
      .where(eq(saleDeductions.orderId, orderId));
    const rows = deduction
      ? await this.db
          .select({ orderItemId: saleConsumptions.orderItemId, value: saleConsumptions.value })
          .from(saleConsumptions)
          .where(eq(saleConsumptions.orderId, orderId))
      : [];
    const byLine = new Map<string, number>();
    for (const row of rows) {
      byLine.set(row.orderItemId, (byLine.get(row.orderItemId) ?? 0) + row.value);
    }
    return {
      orderId,
      isDeducted: deduction !== undefined,
      totalCost: deduction?.totalCost ?? 0,
      lines: [...byLine].map(([orderItemId, cost]) => ({ orderItemId, cost })),
      missingRecipeItemIds: deduction?.missingRecipeItemIds ?? [],
      deductedAt: deduction?.processedAt.toISOString() ?? null,
    };
  }

  /** Queues the paid orders of the last days that were never deducted. Returns how many. */
  async sweep(): Promise<number> {
    const rows = await this.pendingOrders();
    for (const row of rows) {
      await this.enqueue(row.id);
    }
    const refundIds =
      (await this.refundJobs?.pending(new Date(Date.now() - SWEEP_WINDOW_MS))) ?? [];
    for (const refundId of refundIds) {
      await this.enqueueRefundReturn(refundId);
    }
    return rows.length + refundIds.length;
  }

  /** Paid orders of a branch not deducted yet (shown before a stock count, 16). */
  async pendingCount(branchId: string): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(orders)
      .leftJoin(saleDeductions, eq(saleDeductions.orderId, orders.id))
      .where(
        and(
          eq(orders.branchId, branchId),
          isNotNull(orders.paidAt),
          ne(orders.status, 'voided'),
          isNull(saleDeductions.orderId),
          gte(orders.paidAt, new Date(Date.now() - SWEEP_WINDOW_MS)),
        ),
      );
    return row?.total ?? 0;
  }

  private pendingOrders() {
    return this.db
      .select({ id: orders.id })
      .from(orders)
      .leftJoin(saleDeductions, eq(saleDeductions.orderId, orders.id))
      .where(
        and(
          isNotNull(orders.paidAt),
          ne(orders.status, 'voided'),
          isNull(saleDeductions.orderId),
          gte(orders.paidAt, new Date(Date.now() - SWEEP_WINDOW_MS)),
        ),
      )
      .limit(500);
  }
}
