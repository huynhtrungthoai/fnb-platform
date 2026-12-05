import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, inArray, isNotNull } from 'drizzle-orm';

import { roundQuantity } from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { DocumentNumbersService } from '../branches/document-numbers.service.js';
import { holdsAt } from './inventory-access.js';
import { SaleDeductionsService } from './sale-deductions.service.js';
import { ingredients, stockCountItems, stockCounts, stockIssues, stockLevels } from './schema.js';
import { StockIssuesService } from './stock-issues.service.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { Database, Executor } from '../../db/database.js';
import type {
  CloseStockCount,
  CreateStockCount,
  RecordStockCounts,
  StockCount,
  StockCountListItem,
  StockCountListQuery,
} from '@fnb/contract';

type CountRow = typeof stockCounts.$inferSelect;

const SCALE = 1000;

/**
 * Stock counts (INV-40, 41), `KK-<branch>-<number>`. Each line keeps the count and the book
 * quantity at the moment that count was typed; closing books one `DC-…` adjustment of
 * `counted − book` per counted line that differs, so sales booked after the count (even offline
 * ones synced late) still apply on top (16). Uncounted lines are left as they are.
 */
@Injectable()
export class StockCountsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly warehouses: WarehousesService,
    private readonly ledger: StockLedgerService,
    private readonly issues: StockIssuesService,
    private readonly numbers: DocumentNumbersService,
    private readonly deductions: SaleDeductionsService,
  ) {}

  async list(
    branchId: string,
    query: StockCountListQuery,
  ): Promise<{ items: StockCountListItem[]; total: number }> {
    const where = and(
      eq(stockCounts.branchId, branchId),
      query.status ? eq(stockCounts.status, query.status) : undefined,
    );
    const rows = await this.db
      .select({ row: stockCounts, adjustmentCode: stockIssues.code })
      .from(stockCounts)
      .leftJoin(stockIssues, eq(stockIssues.id, stockCounts.adjustmentId))
      .where(where)
      .orderBy(desc(stockCounts.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const [total] = await this.db.select({ total: count() }).from(stockCounts).where(where);
    const ids = rows.map(({ row }) => row.id);
    const counts =
      ids.length > 0
        ? await this.db
            .select({
              countId: stockCountItems.countId,
              items: count(),
              counted: count(stockCountItems.countedQuantity),
            })
            .from(stockCountItems)
            .where(inArray(stockCountItems.countId, ids))
            .groupBy(stockCountItems.countId)
        : [];
    return {
      items: rows.map(({ row, adjustmentCode }) => {
        const tally = counts.find((item) => item.countId === row.id);
        return {
          id: row.id,
          code: row.code,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
          closedAt: row.closedAt?.toISOString() ?? null,
          itemCount: tally?.items ?? 0,
          countedCount: tally?.counted ?? 0,
          adjustmentCode,
        };
      }),
      total: total?.total ?? 0,
    };
  }

  async get(auth: AuthContext, branchId: string, id: string): Promise<StockCount> {
    const row = await this.findRow(this.db, branchId, id);
    return this.toCount(row, holdsAt(auth, branchId, 'inventory.view_cost'));
  }

  /** INV-40: a count of every active ingredient, or of some groups. */
  async create(auth: AuthContext, branchId: string, input: CreateStockCount): Promise<StockCount> {
    const [existing] = await this.db.select().from(stockCounts).where(eq(stockCounts.id, input.id));
    if (existing) {
      if (existing.branchId !== branchId) {
        throw notFound('stock_count', input.id);
      }
      return this.get(auth, branchId, input.id);
    }
    const items = await this.db
      .select({ id: ingredients.id })
      .from(ingredients)
      .where(
        and(
          eq(ingredients.isActive, true),
          input.groupIds ? inArray(ingredients.groupId, input.groupIds) : undefined,
        ),
      )
      .orderBy(asc(ingredients.code));
    if (items.length === 0) {
      throw new AppError('STOCK_DOCUMENT_EMPTY', 'No ingredient to count');
    }
    await this.db.transaction(async (tx) => {
      const warehouse = await this.warehouses.defaultFor(branchId, tx);
      const { code } = await this.numbers.next(tx, branchId, 'stock_count');
      await tx.insert(stockCounts).values({
        id: input.id,
        branchId,
        warehouseId: warehouse.id,
        code,
        groupIds: input.groupIds,
        note: input.note,
        createdBy: auth.userId,
      });
      await tx
        .insert(stockCountItems)
        .values(items.map((item) => ({ branchId, countId: input.id, ingredientId: item.id })));
    });
    const created = await this.get(auth, branchId, input.id);
    this.audit.describe({
      entityType: 'stock_count',
      entityId: input.id,
      after: { code: created.code, groupIds: input.groupIds, itemCount: created.items.length },
    });
    return created;
  }

  /** Records counts; each keeps the book quantity of that moment (16). */
  async record(
    auth: AuthContext,
    branchId: string,
    id: string,
    input: RecordStockCounts,
  ): Promise<StockCount> {
    await this.db.transaction(async (tx) => {
      const row = await this.lockOpen(tx, branchId, id);
      const lines = await tx.select().from(stockCountItems).where(eq(stockCountItems.countId, id));
      const now = new Date();
      for (const item of input.items) {
        const line = lines.find((candidate) => candidate.ingredientId === item.ingredientId);
        if (!line) {
          throw new AppError('STOCK_COUNT_ITEM_INVALID', `${item.ingredientId} is not counted`, {
            params: { ingredientId: item.ingredientId },
          });
        }
        if (item.countedQuantity === null) {
          await tx
            .update(stockCountItems)
            .set({ countedQuantity: null, bookQuantity: null, countedAt: null, countedBy: null })
            .where(eq(stockCountItems.id, line.id));
          continue;
        }
        const [level] = await tx
          .select({ quantity: stockLevels.quantity })
          .from(stockLevels)
          .where(
            and(
              eq(stockLevels.warehouseId, row.warehouseId),
              eq(stockLevels.ingredientId, item.ingredientId),
            ),
          );
        await tx
          .update(stockCountItems)
          .set({
            countedQuantity: item.countedQuantity,
            bookQuantity: level?.quantity ?? 0,
            countedAt: now,
            countedBy: auth.userId,
          })
          .where(eq(stockCountItems.id, line.id));
      }
    });
    return this.get(auth, branchId, id);
  }

  /** INV-41: books one adjustment of the differences and closes the count. */
  async close(
    auth: AuthContext,
    branchId: string,
    id: string,
    input: CloseStockCount,
  ): Promise<StockCount> {
    const now = new Date();
    const businessDate = await this.ledger.businessDate(branchId, now);
    await this.db.transaction(async (tx) => {
      const row = await this.lockOpen(tx, branchId, id);
      const counted = await tx
        .select()
        .from(stockCountItems)
        .where(and(eq(stockCountItems.countId, id), isNotNull(stockCountItems.countedQuantity)));
      if (counted.length === 0) {
        throw new AppError('STOCK_COUNT_EMPTY', `${row.code} has no count`);
      }
      const lines = counted.flatMap((line) => {
        const difference =
          (Math.round((line.countedQuantity ?? 0) * SCALE) -
            Math.round((line.bookQuantity ?? 0) * SCALE)) /
          SCALE;
        return difference === 0
          ? []
          : [{ ingredientId: line.ingredientId, quantity: roundQuantity(difference), note: null }];
      });
      let adjustmentId: string | null = null;
      if (lines.length > 0) {
        adjustmentId = uuidv7();
        await this.issues.write(tx, {
          id: adjustmentId,
          branchId,
          kind: 'adjustment',
          reason: null,
          note: input.note ?? row.note,
          stockCountId: id,
          lines,
          occurredAt: now,
          businessDate,
          createdBy: auth.userId,
        });
      }
      await tx
        .update(stockCounts)
        .set({
          status: 'closed',
          closedAt: now,
          closedBy: auth.userId,
          adjustmentId,
          ...(input.note === null ? {} : { note: input.note }),
        })
        .where(eq(stockCounts.id, id));
    });
    const closed = await this.get(auth, branchId, id);
    this.audit.describe({
      entityType: 'stock_count',
      entityId: id,
      after: {
        code: closed.code,
        adjustmentCode: closed.adjustmentCode,
        counted: closed.items.filter((item) => item.countedQuantity !== null).length,
      },
    });
    return closed;
  }

  async cancel(auth: AuthContext, branchId: string, id: string): Promise<StockCount> {
    await this.db.transaction(async (tx) => {
      await this.lockOpen(tx, branchId, id);
      await tx
        .update(stockCounts)
        .set({ status: 'cancelled', closedAt: new Date(), closedBy: auth.userId })
        .where(eq(stockCounts.id, id));
    });
    const cancelled = await this.get(auth, branchId, id);
    this.audit.describe({
      entityType: 'stock_count',
      entityId: id,
      after: { code: cancelled.code },
    });
    return cancelled;
  }

  private async findRow(
    executor: Executor,
    branchId: string,
    id: string,
    forUpdate = false,
  ): Promise<CountRow> {
    const query = executor
      .select()
      .from(stockCounts)
      .where(and(eq(stockCounts.id, id), eq(stockCounts.branchId, branchId)));
    const [row] = forUpdate ? await query.for('update') : await query;
    if (!row) {
      throw notFound('stock_count', id);
    }
    return row;
  }

  private async lockOpen(tx: Executor, branchId: string, id: string): Promise<CountRow> {
    const row = await this.findRow(tx, branchId, id, true);
    if (row.status !== 'open') {
      throw new AppError('STOCK_COUNT_CLOSED', `${row.code} is ${row.status}`, {
        params: { status: row.status },
      });
    }
    return row;
  }

  private async toCount(row: CountRow, isCostVisible: boolean): Promise<StockCount> {
    const lines = await this.db
      .select({ line: stockCountItems, code: ingredients.code })
      .from(stockCountItems)
      .innerJoin(ingredients, eq(ingredients.id, stockCountItems.ingredientId))
      .where(eq(stockCountItems.countId, row.id))
      .orderBy(asc(ingredients.code));
    const levels = await this.ledger.levels(row.warehouseId);
    const [adjustment] = row.adjustmentId
      ? await this.db
          .select({ code: stockIssues.code })
          .from(stockIssues)
          .where(eq(stockIssues.id, row.adjustmentId))
      : [];
    return {
      id: row.id,
      branchId: row.branchId,
      code: row.code,
      status: row.status,
      groupIds: row.groupIds,
      note: row.note,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      closedAt: row.closedAt?.toISOString() ?? null,
      closedBy: row.closedBy,
      adjustmentId: row.adjustmentId,
      adjustmentCode: adjustment?.code ?? null,
      pendingDeductionCount:
        row.status === 'open' ? await this.deductions.pendingCount(row.branchId) : 0,
      items: lines.map(({ line }) => {
        const level = levels.get(line.ingredientId);
        const difference =
          line.countedQuantity === null || line.bookQuantity === null
            ? null
            : (Math.round(line.countedQuantity * SCALE) - Math.round(line.bookQuantity * SCALE)) /
              SCALE;
        return {
          ingredientId: line.ingredientId,
          bookQuantity: line.bookQuantity,
          countedQuantity: line.countedQuantity,
          difference,
          value:
            isCostVisible && difference !== null
              ? Math.round(difference * (level?.avgCost ?? 0))
              : null,
          countedAt: line.countedAt?.toISOString() ?? null,
          countedBy: line.countedBy,
          currentQuantity: level?.quantity ?? 0,
        };
      }),
    };
  }
}
