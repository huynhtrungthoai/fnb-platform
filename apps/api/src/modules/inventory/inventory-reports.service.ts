import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gte, inArray, isNotNull, lt, lte, sql } from 'drizzle-orm';

import { MAX_INVENTORY_REPORT_DAYS } from '@fnb/contract';

import { AppError } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { RefundStockReturnsService } from './refund-returns.service.js';
import { ingredients, stockCounts, stockIssues, stockMovements } from './schema.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { Database } from '../../db/database.js';
import type {
  ConsumptionVariance,
  ConsumptionVarianceRow,
  InventoryReportQuery,
  StockMovementKind,
  StockMovementReport,
  StockMovementReportRow,
} from '@fnb/contract';

/** Quantities are summed in thousandths so totals never drift (three decimals, 16). */
const SCALE = 1000;
const toMilli = (value: number | string | null | undefined): number =>
  Math.round(Number(value ?? 0) * SCALE);
const fromMilli = (milli: number): number => milli / SCALE;

type IngredientRow = typeof ingredients.$inferSelect;

/** Sums of one ingredient over a set of movements. */
interface Sums {
  milli: number;
  value: number;
}

const emptySums = (): Sums => ({ milli: 0, value: 0 });

/**
 * Inventory reports of a branch (INV-45, 46, M6-16), read from the stock ledger of its default
 * warehouse by business day. Values come from the ledger's signed `value` column and are left out
 * (null) without `inventory.view_cost`.
 */
@Injectable()
export class InventoryReportsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly warehouses: WarehousesService,
    private readonly ledger: StockLedgerService,
    private readonly refundReturns: RefundStockReturnsService,
  ) {}

  /**
   * INV-45: opening, movements by kind, in, out and closing of every ingredient over the period.
   */
  async stockMovements(
    branchId: string,
    query: InventoryReportQuery,
    isCostVisible: boolean,
  ): Promise<StockMovementReport> {
    assertPeriod(query);
    const warehouse = await this.warehouses.defaultFor(branchId);
    const opening = await this.db
      .select({
        ingredientId: stockMovements.ingredientId,
        quantity: sql<string>`sum(${stockMovements.quantity})`,
        value: sql<string>`sum(${stockMovements.value})`,
      })
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.warehouseId, warehouse.id),
          lt(stockMovements.businessDate, query.from),
        ),
      )
      .groupBy(stockMovements.ingredientId);
    const period = await this.db
      .select({
        ingredientId: stockMovements.ingredientId,
        kind: stockMovements.kind,
        inQuantity: sql<string>`coalesce(sum(${stockMovements.quantity}) filter (where ${stockMovements.quantity} > 0), 0)`,
        outQuantity: sql<string>`coalesce(sum(${stockMovements.quantity}) filter (where ${stockMovements.quantity} < 0), 0)`,
        inValue: sql<string>`coalesce(sum(${stockMovements.value}) filter (where ${stockMovements.quantity} > 0), 0)`,
        outValue: sql<string>`coalesce(sum(${stockMovements.value}) filter (where ${stockMovements.quantity} < 0), 0)`,
      })
      .from(stockMovements)
      .where(
        and(
          eq(stockMovements.warehouseId, warehouse.id),
          gte(stockMovements.businessDate, query.from),
          lte(stockMovements.businessDate, query.to),
        ),
      )
      .groupBy(stockMovements.ingredientId, stockMovements.kind);

    const openingOf = new Map(
      opening.map((row) => [
        row.ingredientId,
        { milli: toMilli(row.quantity), value: Number(row.value ?? 0) },
      ]),
    );
    const periodOf = new Map<string, typeof period>();
    for (const row of period) {
      periodOf.set(row.ingredientId, [...(periodOf.get(row.ingredientId) ?? []), row]);
    }
    const items = await this.ingredientsFor(query, [...openingOf.keys(), ...periodOf.keys()]);

    const rows: StockMovementReportRow[] = [];
    const totals = { openingValue: 0, inValue: 0, outValue: 0, closingValue: 0 };
    for (const item of items) {
      const start = openingOf.get(item.id) ?? emptySums();
      const kinds = periodOf.get(item.id) ?? [];
      if (!item.isActive && start.milli === 0 && kinds.length === 0) {
        continue;
      }
      const byKind = (kind: StockMovementKind) => {
        const row = kinds.find((entry) => entry.kind === kind);
        return toMilli(row?.inQuantity) + toMilli(row?.outQuantity);
      };
      const inMilli = kinds.reduce((sum, row) => sum + toMilli(row.inQuantity), 0);
      const outMilli = -kinds.reduce((sum, row) => sum + toMilli(row.outQuantity), 0);
      const inValue = kinds.reduce((sum, row) => sum + Number(row.inValue), 0);
      const outValue = -kinds.reduce((sum, row) => sum + Number(row.outValue), 0);
      const closingValue = start.value + inValue - outValue;
      totals.openingValue += start.value;
      totals.inValue += inValue;
      totals.outValue += outValue;
      totals.closingValue += closingValue;
      rows.push({
        ...ingredientFields(item),
        openingQuantity: fromMilli(start.milli),
        receiptQuantity: fromMilli(byKind('receipt')),
        refundReturnQuantity: fromMilli(byKind('refund_return')),
        saleQuantity: fromMilli(-byKind('sale')),
        issueQuantity: fromMilli(-byKind('issue')),
        adjustmentQuantity: fromMilli(byKind('adjustment')),
        reversalQuantity: fromMilli(byKind('reversal')),
        inQuantity: fromMilli(inMilli),
        outQuantity: fromMilli(outMilli),
        closingQuantity: fromMilli(start.milli + inMilli - outMilli),
        openingValue: isCostVisible ? start.value : null,
        inValue: isCostVisible ? inValue : null,
        outValue: isCostVisible ? outValue : null,
        closingValue: isCostVisible ? closingValue : null,
      });
    }
    return {
      branchId,
      from: query.from,
      to: query.to,
      rows,
      totals: isCostVisible ? totals : null,
    };
  }

  /**
   * INV-46: recipe consumption of the period against what write-offs, refunds kept as waste and
   * stock counts say was really used.
   */
  async consumptionVariance(
    branchId: string,
    query: InventoryReportQuery,
    isCostVisible: boolean,
  ): Promise<ConsumptionVariance> {
    assertPeriod(query);
    const warehouse = await this.warehouses.defaultFor(branchId);
    const inPeriod = and(
      eq(stockMovements.warehouseId, warehouse.id),
      gte(stockMovements.businessDate, query.from),
      lte(stockMovements.businessDate, query.to),
    );
    const sumBy = async (where: ReturnType<typeof and>): Promise<Map<string, Sums>> => {
      const rows = await this.db
        .select({
          ingredientId: stockMovements.ingredientId,
          quantity: sql<string>`sum(${stockMovements.quantity})`,
          value: sql<string>`sum(${stockMovements.value})`,
        })
        .from(stockMovements)
        .where(where)
        .groupBy(stockMovements.ingredientId);
      return new Map(
        rows.map((row) => [
          row.ingredientId,
          { milli: toMilli(row.quantity), value: Number(row.value ?? 0) },
        ]),
      );
    };
    const sales = await sumBy(and(inPeriod, eq(stockMovements.kind, 'sale')));
    // Write-offs and the reversals of write-offs share the source of the write-off.
    const writeOffs = await sumBy(and(inPeriod, eq(stockMovements.sourceType, 'stock_issue')));
    const countAdjustments = this.db
      .select({ id: stockIssues.id })
      .from(stockIssues)
      .where(and(eq(stockIssues.branchId, branchId), isNotNull(stockIssues.stockCountId)));
    const counts = await sumBy(
      and(
        inPeriod,
        eq(stockMovements.sourceType, 'stock_adjustment'),
        inArray(stockMovements.sourceId, countAdjustments),
      ),
    );

    // Refunds count on the refund's business day, like revenue (17): what their lines used is
    // taken off the sales; the part not given back to stock is waste (INV-32).
    const refunded = new Map<string, Sums>();
    const refundWaste = new Map<string, Sums>();
    for (const refund of await this.refundReturns.consumptionOfRefunds(
      branchId,
      query.from,
      query.to,
    )) {
      for (const [ingredientId, entry] of refund.entries) {
        add(
          refunded,
          ingredientId,
          entry.milli,
          Math.round(fromMilli(entry.milli) * entry.unitCost),
        );
      }
      // D-68: lines given back (automatically or by a manager) are not waste.
      for (const [ingredientId, entry] of refund.wasteEntries) {
        add(
          refundWaste,
          ingredientId,
          entry.milli,
          Math.round(fromMilli(entry.milli) * entry.unitCost),
        );
      }
    }

    const items = await this.ingredientsFor(query, [
      ...sales.keys(),
      ...writeOffs.keys(),
      ...counts.keys(),
      ...refunded.keys(),
    ]);
    const rows: ConsumptionVarianceRow[] = [];
    const totals = { theoreticalValue: 0, varianceValue: 0 };
    for (const item of items) {
      const sale = sales.get(item.id) ?? emptySums();
      const back = refunded.get(item.id) ?? emptySums();
      const waste = refundWaste.get(item.id) ?? emptySums();
      const writeOff = writeOffs.get(item.id) ?? emptySums();
      const count = counts.get(item.id) ?? emptySums();
      const hasAny = [sale, back, writeOff, count].some((sums) => sums.milli !== 0);
      if (!item.isActive && !hasAny) {
        continue;
      }
      // Sale and write-off movements are negative: flip them to amounts used.
      const theoreticalMilli = -sale.milli - back.milli;
      const writeOffMilli = -writeOff.milli;
      const actualMilli = theoreticalMilli + waste.milli + writeOffMilli - count.milli;
      const varianceMilli = actualMilli - theoreticalMilli;
      const theoreticalValue = -sale.value - back.value;
      const varianceValue = waste.value - writeOff.value - count.value;
      totals.theoreticalValue += theoreticalValue;
      totals.varianceValue += varianceValue;
      rows.push({
        ...ingredientFields(item),
        theoreticalQuantity: fromMilli(theoreticalMilli),
        refundWasteQuantity: fromMilli(waste.milli),
        writeOffQuantity: fromMilli(writeOffMilli),
        countDifferenceQuantity: fromMilli(count.milli),
        actualQuantity: fromMilli(actualMilli),
        varianceQuantity: fromMilli(varianceMilli),
        variancePercent:
          theoreticalMilli === 0
            ? null
            : Math.round((varianceMilli / theoreticalMilli) * 1000) / 10,
        theoreticalValue: isCostVisible ? theoreticalValue : null,
        varianceValue: isCostVisible ? varianceValue : null,
      });
    }
    return {
      branchId,
      from: query.from,
      to: query.to,
      countCodes: await this.closedCountCodes(branchId, query),
      rows,
      totals: isCostVisible ? totals : null,
    };
  }

  /** `KK-…` of the counts of the branch closed on a business day of the period. */
  private async closedCountCodes(branchId: string, query: InventoryReportQuery): Promise<string[]> {
    // A business day may start before midnight UTC of its date; a day of margin each side,
    // then the exact business day of each count.
    const after = new Date(`${query.from}T00:00:00Z`);
    after.setUTCDate(after.getUTCDate() - 1);
    const before = new Date(`${query.to}T00:00:00Z`);
    before.setUTCDate(before.getUTCDate() + 2);
    const rows = await this.db
      .select({ code: stockCounts.code, closedAt: stockCounts.closedAt })
      .from(stockCounts)
      .where(
        and(
          eq(stockCounts.branchId, branchId),
          eq(stockCounts.status, 'closed'),
          gte(stockCounts.closedAt, after),
          lt(stockCounts.closedAt, before),
        ),
      )
      .orderBy(asc(stockCounts.closedAt));
    const codes: string[] = [];
    for (const row of rows) {
      const day = row.closedAt ? await this.ledger.businessDate(branchId, row.closedAt) : null;
      if (day !== null && day >= query.from && day <= query.to) {
        codes.push(row.code);
      }
    }
    return codes;
  }

  /**
   * Ingredients of the report: active ones and any other with figures, in the group asked for,
   * by code.
   */
  private async ingredientsFor(
    query: InventoryReportQuery,
    withFigures: readonly string[],
  ): Promise<IngredientRow[]> {
    const ids = new Set(withFigures);
    const rows = await this.db
      .select()
      .from(ingredients)
      .where(query.groupId ? eq(ingredients.groupId, query.groupId) : undefined)
      .orderBy(asc(ingredients.code));
    return rows.filter((row) => row.isActive || ids.has(row.id));
  }
}

function add(map: Map<string, Sums>, ingredientId: string, milli: number, value: number): void {
  const current = map.get(ingredientId) ?? emptySums();
  map.set(ingredientId, { milli: current.milli + milli, value: current.value + value });
}

function ingredientFields(item: IngredientRow) {
  return {
    ingredientId: item.id,
    code: item.code,
    name: item.name,
    baseUnit: item.baseUnit,
    groupId: item.groupId,
  };
}

/** The period must run forwards and last at most a year (MAX_INVENTORY_REPORT_DAYS). */
function assertPeriod(query: InventoryReportQuery): void {
  if (query.from > query.to) {
    throw new AppError('VALIDATION_FAILED', 'from is after to', {
      issues: [{ path: 'from', rule: 'after_to' }],
    });
  }
  const days =
    (Date.parse(`${query.to}T00:00:00Z`) - Date.parse(`${query.from}T00:00:00Z`)) / 86_400_000 + 1;
  if (days > MAX_INVENTORY_REPORT_DAYS) {
    throw new AppError('VALIDATION_FAILED', 'period too long', {
      issues: [{ path: 'to', rule: 'too_long' }],
    });
  }
}
