import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';

import { roundUnitCost } from '@fnb/contract';
import { getBusinessDate } from '@fnb/utils';

import { DB } from '../../db/database.js';
import { BranchesService } from '../branches/branches.service.js';
import { stockLevels, stockMovements } from './schema.js';

import type { Database, Executor } from '../../db/database.js';
import type { StockMovementKind, StockSourceType } from '@fnb/contract';

/** A stock movement row. */
export type StockMovementRow = typeof stockMovements.$inferSelect;
/** A stock level row. */
export type StockLevelRow = typeof stockLevels.$inferSelect;

/** One change of the stock of an ingredient. */
export interface StockEntry {
  ingredientId: string;
  kind: StockMovementKind;
  /** Signed quantity in the base unit (three decimals): > 0 in, < 0 out. */
  quantity: number;
  /**
   * Cost per base unit of the change. Given: the change moves the stock value by
   * `quantity × unitCost` and the average follows (receipts, refunds back to stock, reversals).
   * Left out: the change is valued at the current average, which stays (sales, write-offs,
   * adjustments).
   */
  unitCost?: number | null;
  sourceLineId?: string | null;
  reversesMovementId?: string | null;
  note?: string | null;
}

/** A set of changes from one source document. */
export interface StockPosting {
  branchId: string;
  warehouseId: string;
  sourceType: StockSourceType;
  sourceId: string;
  sourceCode: string | null;
  occurredAt: Date;
  /**
   * Business day of `occurredAt` at the branch, from `businessDate()` read before the
   * transaction opens (reading branch settings inside it would take a second connection).
   */
  businessDate: string;
  createdBy: string | null;
  entries: readonly StockEntry[];
}

/** Quantities are counted in thousandths so sums never drift (three decimals, 16). */
const SCALE = 1000;
const toMilli = (quantity: number): number => Math.round(quantity * SCALE);
const fromMilli = (milli: number): number => milli / SCALE;

/** What a change does to a stock level: the movement's cost and value, the new level. */
export interface StockChange {
  unitCost: number;
  value: number;
  quantityAfter: number;
  avgCostAfter: number;
}

/**
 * Moving-average costing of one change (16 "Quy tắc nghiệp vụ"):
 *  - valued at the average (no cost given): the average does not move;
 *  - in at a cost with stock at or below zero: the average becomes that cost (never averaged
 *    with a negative stock; what went out below zero keeps the cost it went out at);
 *  - in at a cost otherwise: weighted average of the stock and the change;
 *  - out at a cost (reversing a receipt): the change's value leaves the stock and the average is
 *    worked out again from what is left, unless nothing (or a negative value) is left.
 */
export function applyStockChange(
  level: { quantity: number; avgCost: number },
  change: { quantity: number; unitCost?: number | null },
): StockChange {
  const onHand = toMilli(level.quantity);
  const delta = toMilli(change.quantity);
  const after = onHand + delta;
  const explicit = change.unitCost ?? null;
  const unitCost = explicit ?? level.avgCost;
  const value = Math.round((delta * unitCost) / SCALE);
  let avgCostAfter = level.avgCost;
  if (explicit !== null) {
    if (delta > 0 && onHand <= 0) {
      avgCostAfter = explicit;
    } else if (after > 0) {
      const weighted = (onHand * level.avgCost + delta * explicit) / after;
      avgCostAfter = weighted >= 0 ? weighted : level.avgCost;
    }
  }
  return {
    unitCost: roundUnitCost(unitCost),
    value,
    quantityAfter: fromMilli(after),
    avgCostAfter: roundUnitCost(avgCostAfter),
  };
}

/**
 * The stock ledger (16, M6-04): the only writer of `stock_movements` and `stock_levels`. Every
 * change appends a movement and moves the level and its moving-average cost in the caller's
 * transaction (04 rule 7). Levels are locked in ingredient order so two documents touching the
 * same ingredients never deadlock. Stock may go below zero (INV-33): the movement is marked.
 */
@Injectable()
export class StockLedgerService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly branches: BranchesService,
  ) {}

  /** Business day of the branch at an instant (04 rule 6). */
  async businessDate(branchId: string, at: Date): Promise<string> {
    const settings = await this.branches.getSettings(branchId, at);
    return getBusinessDate(at, settings.timezone, settings.dayCutoffTime);
  }

  /** Appends the movements of a document; returns them in the order of its entries. */
  async post(tx: Executor, posting: StockPosting): Promise<StockMovementRow[]> {
    if (posting.entries.length === 0) {
      return [];
    }
    const order = posting.entries
      .map((entry, index) => ({ entry, index }))
      .sort((a, b) =>
        a.entry.ingredientId === b.entry.ingredientId
          ? a.index - b.index
          : a.entry.ingredientId < b.entry.ingredientId
            ? -1
            : 1,
      );
    const written: { index: number; row: StockMovementRow }[] = [];
    for (const { entry, index } of order) {
      const level = await this.lockLevel(tx, posting, entry.ingredientId);
      const change = applyStockChange(level, entry);
      const [row] = await tx
        .insert(stockMovements)
        .values({
          branchId: posting.branchId,
          warehouseId: posting.warehouseId,
          ingredientId: entry.ingredientId,
          kind: entry.kind,
          quantity: entry.quantity,
          unitCost: change.unitCost,
          value: change.value,
          balanceAfter: change.quantityAfter,
          avgCostAfter: change.avgCostAfter,
          isNegative: change.quantityAfter < 0,
          sourceType: posting.sourceType,
          sourceId: posting.sourceId,
          sourceLineId: entry.sourceLineId ?? null,
          sourceCode: posting.sourceCode,
          reversesMovementId: entry.reversesMovementId ?? null,
          note: entry.note ?? null,
          businessDate: posting.businessDate,
          occurredAt: posting.occurredAt,
          createdBy: posting.createdBy,
        })
        .returning();
      if (!row) {
        throw new Error('stock movement was not written');
      }
      await tx
        .update(stockLevels)
        .set({
          quantity: change.quantityAfter,
          avgCost: change.avgCostAfter,
          lastMovementAt: posting.occurredAt,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(stockLevels.warehouseId, posting.warehouseId),
            eq(stockLevels.ingredientId, entry.ingredientId),
          ),
        );
      written.push({ index, row });
    }
    return written.sort((a, b) => a.index - b.index).map((item) => item.row);
  }

  /** Movements of a source document, oldest first. */
  movementsOf(
    sourceType: StockSourceType,
    sourceId: string,
    executor: Executor = this.db,
  ): Promise<StockMovementRow[]> {
    return executor
      .select()
      .from(stockMovements)
      .where(and(eq(stockMovements.sourceType, sourceType), eq(stockMovements.sourceId, sourceId)))
      .orderBy(stockMovements.createdAt, stockMovements.id);
  }

  /**
   * Reverses every movement of a source document not reversed yet (INV-25): the same quantity
   * the other way at the cost it was booked at, so a reversed receipt also takes its value out
   * of the average (16). The reversal rows keep the document's code and the original time.
   */
  async reverse(
    tx: Executor,
    source: {
      branchId: string;
      warehouseId: string;
      sourceType: StockSourceType;
      sourceId: string;
      sourceCode: string | null;
      occurredAt: Date;
      businessDate: string;
      createdBy: string | null;
      note: string | null;
    },
  ): Promise<StockMovementRow[]> {
    const movements = await this.movementsOf(source.sourceType, source.sourceId, tx);
    const reversed = new Set(
      movements.flatMap((row) => (row.reversesMovementId ? [row.reversesMovementId] : [])),
    );
    const entries: StockEntry[] = movements
      .filter((row) => row.kind !== 'reversal' && !reversed.has(row.id))
      .map((row) => ({
        ingredientId: row.ingredientId,
        kind: 'reversal',
        quantity: -row.quantity,
        unitCost: row.unitCost,
        sourceLineId: row.sourceLineId,
        reversesMovementId: row.id,
        note: source.note,
      }));
    return this.post(tx, { ...source, entries });
  }

  /** Current level of some ingredients in a warehouse (zero for those never moved). */
  async levels(
    warehouseId: string,
    executor: Executor = this.db,
  ): Promise<Map<string, StockLevelRow>> {
    const rows = await executor
      .select()
      .from(stockLevels)
      .where(eq(stockLevels.warehouseId, warehouseId));
    return new Map(rows.map((row) => [row.ingredientId, row]));
  }

  /** Creates the level row if needed and locks it until the transaction ends. */
  private async lockLevel(
    tx: Executor,
    posting: StockPosting,
    ingredientId: string,
  ): Promise<StockLevelRow> {
    await tx
      .insert(stockLevels)
      .values({ warehouseId: posting.warehouseId, ingredientId, branchId: posting.branchId })
      .onConflictDoNothing();
    const [row] = await tx
      .select()
      .from(stockLevels)
      .where(
        and(
          eq(stockLevels.warehouseId, posting.warehouseId),
          eq(stockLevels.ingredientId, ingredientId),
        ),
      )
      .for('update');
    if (!row) {
      throw new Error(`stock level of ${ingredientId} was not written`);
    }
    return row;
  }
}
