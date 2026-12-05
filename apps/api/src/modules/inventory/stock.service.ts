import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gte, inArray, lt, lte, or, sql } from 'drizzle-orm';

import { stockStatusOf } from '@fnb/contract';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { branches } from '../branches/schema.js';
import { branchReach, hasPermissionAt, reachesBranch } from '../rbac/access.js';
import { permissionDenied } from '../rbac/rbac.service.js';
import {
  ingredientBranchMinStocks,
  ingredients,
  stockLevels,
  stockMovements,
  warehouses,
} from './schema.js';
import { WarehousesService } from './warehouses.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { Database } from '../../db/database.js';
import type {
  BranchMinStock,
  LocalizedText,
  SetBranchMinStock,
  StockCard,
  StockCardLine,
  StockCardQuery,
  StockLevel,
  StockQuery,
  StockRow,
  StockValue,
} from '@fnb/contract';

const SCALE = 1000;
const sumQuantities = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + Math.round(value * SCALE), 0) / SCALE;

/** True when the caller may see costs at the branch (16: `inventory.view_cost`). */
export function canSeeCost(auth: AuthContext, branchId: string): boolean {
  return reachesBranch(branchReach(auth.access, 'inventory.view_cost'), branchId);
}

/**
 * Reading the stock (INV-42 → 44): levels per branch, stock value and the stock card. Costs and
 * values are left out (null) where the caller lacks `inventory.view_cost`.
 */
@Injectable()
export class StockService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly warehouses: WarehousesService,
    private readonly audit: AuditService,
  ) {}

  /** Own minimums of the branches, keyed `branchId:ingredientId` (M6-15). */
  private async branchMinimums(branchIds: readonly string[]): Promise<Map<string, number>> {
    const rows =
      branchIds.length > 0
        ? await this.db
            .select()
            .from(ingredientBranchMinStocks)
            .where(inArray(ingredientBranchMinStocks.branchId, [...branchIds]))
        : [];
    return new Map(rows.map((row) => [`${row.branchId}:${row.ingredientId}`, row.minStock]));
  }

  /**
   * M6-15: sets the minimum stock of an ingredient at the branch, or with `null` goes back to the
   * ingredient's default.
   */
  async setBranchMinStock(
    auth: AuthContext,
    branchId: string,
    input: SetBranchMinStock,
  ): Promise<BranchMinStock> {
    // D-69: the branch's stock keeper or manager, or whoever manages the shared ingredients.
    if (
      !hasPermissionAt(auth.access, 'inventory.receive', branchId) &&
      !hasPermissionAt(auth.access, 'inventory.manage_items', branchId)
    ) {
      throw permissionDenied('inventory.receive');
    }
    const [ingredient] = await this.db
      .select({ id: ingredients.id, minStock: ingredients.minStock })
      .from(ingredients)
      .where(eq(ingredients.id, input.ingredientId));
    if (!ingredient) {
      throw notFound('ingredient', input.ingredientId);
    }
    const key = and(
      eq(ingredientBranchMinStocks.ingredientId, input.ingredientId),
      eq(ingredientBranchMinStocks.branchId, branchId),
    );
    const [previous] = await this.db.select().from(ingredientBranchMinStocks).where(key);
    if (input.minStock === null) {
      await this.db.delete(ingredientBranchMinStocks).where(key);
    } else {
      await this.db
        .insert(ingredientBranchMinStocks)
        .values({
          ingredientId: input.ingredientId,
          branchId,
          minStock: input.minStock,
          updatedBy: auth.userId,
        })
        .onConflictDoUpdate({
          target: [ingredientBranchMinStocks.ingredientId, ingredientBranchMinStocks.branchId],
          set: { minStock: input.minStock, updatedAt: new Date(), updatedBy: auth.userId },
        });
    }
    const before: BranchMinStock = {
      ingredientId: input.ingredientId,
      branchId,
      minStock: previous?.minStock ?? ingredient.minStock,
      isBranchMinStock: previous !== undefined,
    };
    const after: BranchMinStock = {
      ingredientId: input.ingredientId,
      branchId,
      minStock: input.minStock ?? ingredient.minStock,
      isBranchMinStock: input.minStock !== null,
    };
    this.audit.describe({ entityType: 'ingredient', entityId: input.ingredientId, before, after });
    return after;
  }

  /**
   * INV-42, 44: every ingredient with its stock at each branch the caller sees the stock of
   * (`inventory.view`), or only `query.branchId`. Ingredients stopped with no stock left are
   * left out.
   */
  async overview(auth: AuthContext, query: StockQuery): Promise<StockRow[]> {
    const branchIds = await this.visibleBranches(auth, query.branchId);
    const levelRows =
      branchIds.length > 0
        ? await this.db
            .select({
              branchId: warehouses.branchId,
              ingredientId: stockLevels.ingredientId,
              quantity: stockLevels.quantity,
              avgCost: stockLevels.avgCost,
              lastMovementAt: stockLevels.lastMovementAt,
            })
            .from(stockLevels)
            .innerJoin(warehouses, eq(warehouses.id, stockLevels.warehouseId))
            .where(and(inArray(warehouses.branchId, branchIds), eq(warehouses.isDefault, true)))
        : [];
    const items = await this.db
      .select()
      .from(ingredients)
      .where(query.groupId ? eq(ingredients.groupId, query.groupId) : undefined)
      .orderBy(asc(ingredients.code));
    const costBranches = new Set(branchIds.filter((id) => canSeeCost(auth, id)));
    const ownMinimums = await this.branchMinimums(branchIds);
    const rows: StockRow[] = [];
    for (const item of items) {
      const levels: StockLevel[] = branchIds.map((branchId) => {
        const level = levelRows.find(
          (row) => row.branchId === branchId && row.ingredientId === item.id,
        );
        const quantity = level?.quantity ?? 0;
        const avgCost = level?.avgCost ?? 0;
        const isCostVisible = costBranches.has(branchId);
        const ownMinimum = ownMinimums.get(`${branchId}:${item.id}`);
        const minStock = ownMinimum ?? item.minStock;
        return {
          branchId,
          quantity,
          minStock,
          isBranchMinStock: ownMinimum !== undefined,
          status: stockStatusOf(quantity, minStock),
          avgCost: isCostVisible ? avgCost : null,
          value: isCostVisible ? Math.round(quantity * avgCost) : null,
          lastMovementAt: level?.lastMovementAt?.toISOString() ?? null,
        };
      });
      if (!item.isActive && levels.every((level) => level.quantity === 0)) {
        continue;
      }
      if (query.alertsOnly && levels.every((level) => level.status === 'ok')) {
        continue;
      }
      rows.push({
        ingredientId: item.id,
        code: item.code,
        name: item.name,
        groupId: item.groupId,
        baseUnit: item.baseUnit,
        minStock: item.minStock,
        isActive: item.isActive,
        levels,
      });
    }
    return rows;
  }

  /** INV-42: value of the stock of a branch at the moving-average cost. */
  async value(branchId: string): Promise<StockValue> {
    const warehouse = await this.warehouses.defaultFor(branchId);
    const rows = await this.db
      .select({
        ingredientId: stockLevels.ingredientId,
        quantity: stockLevels.quantity,
        avgCost: stockLevels.avgCost,
      })
      .from(stockLevels)
      .where(eq(stockLevels.warehouseId, warehouse.id));
    const active = await this.db
      .select({ minStock: ingredients.minStock, id: ingredients.id })
      .from(ingredients)
      .where(eq(ingredients.isActive, true));
    const levelOf = new Map(rows.map((row) => [row.ingredientId, row.quantity]));
    const ownMinimums = await this.branchMinimums([branchId]);
    const statuses = active.map((item) =>
      stockStatusOf(
        levelOf.get(item.id) ?? 0,
        ownMinimums.get(`${branchId}:${item.id}`) ?? item.minStock,
      ),
    );
    return {
      branchId,
      totalValue: rows.reduce(
        (sum, row) => sum + (row.quantity > 0 ? Math.round(row.quantity * row.avgCost) : 0),
        0,
      ),
      ingredientCount: active.length,
      lowCount: statuses.filter((status) => status === 'low' || status === 'out').length,
      negativeCount: statuses.filter((status) => status === 'negative').length,
    };
  }

  /**
   * Active ingredients of a branch below their minimum, out or negative, worst first; for the
   * end-of-day report (RPT-52, M7-07).
   */
  async lowStock(
    branchId: string,
  ): Promise<{ name: LocalizedText; status: 'low' | 'out' | 'negative' }[]> {
    const warehouse = await this.warehouses.defaultFor(branchId);
    const rows = await this.db
      .select({ ingredientId: stockLevels.ingredientId, quantity: stockLevels.quantity })
      .from(stockLevels)
      .where(eq(stockLevels.warehouseId, warehouse.id));
    const active = await this.db
      .select({ id: ingredients.id, name: ingredients.name, minStock: ingredients.minStock })
      .from(ingredients)
      .where(eq(ingredients.isActive, true))
      .orderBy(asc(ingredients.code));
    const levelOf = new Map(rows.map((row) => [row.ingredientId, row.quantity]));
    const ownMinimums = await this.branchMinimums([branchId]);
    const rank = { negative: 0, out: 1, low: 2 } as const;
    const result: { name: LocalizedText; status: 'low' | 'out' | 'negative' }[] = [];
    for (const item of active) {
      const status = stockStatusOf(
        levelOf.get(item.id) ?? 0,
        ownMinimums.get(`${branchId}:${item.id}`) ?? item.minStock,
      );
      // Ingredients without a minimum and never stocked are not worth an alert.
      if (status === 'ok' || (status === 'out' && !levelOf.has(item.id) && item.minStock === 0)) {
        continue;
      }
      result.push({ name: item.name, status });
    }
    return result.sort((a, b) => rank[a.status] - rank[b.status]);
  }

  /**
   * INV-43: movements of an ingredient at the branch between two business days, in the order
   * they happened (an offline sale synced late shows on its sale day), with a running balance.
   */
  async card(branchId: string, query: StockCardQuery, isCostVisible: boolean): Promise<StockCard> {
    if (query.from > query.to) {
      throw new AppError('VALIDATION_FAILED', 'from is after to', {
        issues: [{ path: 'from', rule: 'after_to' }],
      });
    }
    const [ingredient] = await this.db
      .select({ id: ingredients.id })
      .from(ingredients)
      .where(eq(ingredients.id, query.ingredientId));
    if (!ingredient) {
      throw notFound('ingredient', query.ingredientId);
    }
    const warehouse = await this.warehouses.defaultFor(branchId);
    const scope = and(
      eq(stockMovements.warehouseId, warehouse.id),
      eq(stockMovements.ingredientId, query.ingredientId),
    );
    const [opening] = await this.db
      .select({ quantity: sql<string>`coalesce(sum(${stockMovements.quantity}), 0)` })
      .from(stockMovements)
      .where(and(scope, lt(stockMovements.businessDate, query.from)));
    const openingQuantity = Number(opening?.quantity ?? 0);
    const movements = await this.db
      .select()
      .from(stockMovements)
      .where(
        and(
          scope,
          gte(stockMovements.businessDate, query.from),
          lte(stockMovements.businessDate, query.to),
        ),
      )
      .orderBy(
        asc(stockMovements.occurredAt),
        asc(stockMovements.createdAt),
        asc(stockMovements.id),
      );
    const lines: StockCardLine[] = [];
    let balanceMilli = Math.round(openingQuantity * SCALE);
    for (const row of movements) {
      const last = lines.at(-1);
      const isGrouped =
        query.groupSales === true &&
        row.kind === 'sale' &&
        last?.kind === 'sale' &&
        last.businessDate === row.businessDate;
      balanceMilli += Math.round(row.quantity * SCALE);
      const balance = balanceMilli / SCALE;
      if (isGrouped && last) {
        last.quantity = sumQuantities([last.quantity, row.quantity]);
        last.value = isCostVisible && last.value !== null ? last.value + row.value : null;
        last.unitCost =
          isCostVisible && last.value !== null && last.quantity !== 0
            ? Math.round((last.value / last.quantity) * 10_000) / 10_000
            : null;
        last.groupedCount += 1;
        last.balance = balance;
        last.isNegative = last.isNegative || row.isNegative;
        last.sourceId = null;
        last.sourceCode = null;
        continue;
      }
      lines.push({
        id: row.id,
        occurredAt: row.occurredAt.toISOString(),
        businessDate: row.businessDate,
        kind: row.kind,
        sourceType: row.sourceType,
        sourceId: row.sourceId,
        sourceCode: row.sourceCode,
        groupedCount: 1,
        note: row.note,
        quantity: row.quantity,
        unitCost: isCostVisible ? row.unitCost : null,
        value: isCostVisible ? row.value : null,
        balance,
        isNegative: row.isNegative,
        reversesMovementId: row.reversesMovementId,
      });
    }
    const quantities = movements.map((row) => row.quantity);
    const [level] = await this.db
      .select()
      .from(stockLevels)
      .where(
        and(
          eq(stockLevels.warehouseId, warehouse.id),
          eq(stockLevels.ingredientId, query.ingredientId),
        ),
      );
    return {
      ingredientId: query.ingredientId,
      branchId,
      from: query.from,
      to: query.to,
      openingQuantity,
      lines,
      totalIn: sumQuantities(quantities.filter((value) => value > 0)),
      totalOut: sumQuantities(quantities.filter((value) => value < 0)),
      closingQuantity: balanceMilli / SCALE,
      currentQuantity: level?.quantity ?? 0,
      currentAvgCost: isCostVisible ? (level?.avgCost ?? 0) : null,
    };
  }

  /** Active branches where the caller holds `inventory.view`, optionally just one of them. */
  private async visibleBranches(auth: AuthContext, only?: string): Promise<string[]> {
    const reach = branchReach(auth.access, 'inventory.view');
    const rows = await this.db
      .select({ id: branches.id })
      .from(branches)
      .where(or(eq(branches.isActive, true), only ? eq(branches.id, only) : sql`false`))
      .orderBy(asc(branches.code));
    const visible = rows.map((row) => row.id).filter((id) => reachesBranch(reach, id));
    if (only) {
      if (!visible.includes(only)) {
        throw new AppError('PERMISSION_DENIED', 'No inventory.view at this branch', {
          params: { permission: 'inventory.view' },
        });
      }
      return [only];
    }
    return visible;
  }
}
