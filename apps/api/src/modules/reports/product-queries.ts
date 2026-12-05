import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';

import { DB } from '../../db/database.js';
import { categories, modifierGroups, products } from '../catalog/schema.js';
import { saleConsumptions } from '../inventory/schema.js';
import { orderItemModifiers, orderItems, orders } from '../orders/schema.js';
import { toInt } from './report-period.js';
import { SalesQueries } from './sales-queries.js';

import type { Database } from '../../db/database.js';
import type { ReportFilter } from './report-period.js';
import type {
  CategorySalesRow,
  LocalizedText,
  ModifierSalesRow,
  ProductMarginRow,
  ProductSalesRow,
} from '@fnb/contract';

/**
 * Product report queries (RPT-20 → 23, M7-01): lines of the paid orders of the period, without
 * the lines voided before payment (`voided_at`). Category and option group names are read from
 * the menu as it is now; product and option names from the snapshot on the lines.
 */
@Injectable()
export class ProductQueries {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly sales: SalesQueries,
  ) {}

  /** RPT-20: every product sold in the period, then the products of the menu that sold nothing. */
  async products(filter: ReportFilter): Promise<ProductSalesRow[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const rows = await this.db
      .select({
        productId: orderItems.productId,
        name: sql<LocalizedText>`(array_agg(${orderItems.name} order by ${orderItems.createdAt} desc))[1]`,
        quantity: sql<string>`sum(${orderItems.quantity})`,
        refundedQuantity: sql<string>`sum(${orderItems.refundedQuantity})`,
        revenue: sql<string>`coalesce(sum(${orderItems.lineTotal} - ${orderItems.refundedAmount}), 0)`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(this.sales.paidOrders(filter), isNull(orderItems.voidedAt)))
      .groupBy(orderItems.productId);
    const menu = await this.db
      .select({
        id: products.id,
        name: products.name,
        categoryId: products.categoryId,
        isActive: products.isActive,
        deletedAt: products.deletedAt,
      })
      .from(products)
      .orderBy(asc(products.sortOrder));
    const menuOf = new Map(menu.map((row) => [row.id, row]));
    const sold: ProductSalesRow[] = rows.map((row) => ({
      productId: row.productId,
      name: row.name,
      categoryId: menuOf.get(row.productId)?.categoryId ?? null,
      quantity: toInt(row.quantity),
      refundedQuantity: toInt(row.refundedQuantity),
      revenue: toInt(row.revenue),
    }));
    sold.sort((a, b) => b.quantity - a.quantity || b.revenue - a.revenue);
    const soldIds = new Set(sold.map((row) => row.productId));
    // Slow sellers (RPT-20): products on the menu that sold nothing come last.
    const unsold: ProductSalesRow[] = menu
      .filter((row) => row.isActive && row.deletedAt === null && !soldIds.has(row.id))
      .map((row) => ({
        productId: row.id,
        name: row.name,
        categoryId: row.categoryId,
        quantity: 0,
        refundedQuantity: 0,
        revenue: 0,
      }));
    return [...sold, ...unsold];
  }

  /**
   * RPT-23: margin of each product sold, from the cost of goods of its lines (INV-34). Lines
   * without a deduction (no recipe, job not run yet) are left out of revenue and cost alike.
   */
  async margins(filter: ReportFilter): Promise<ProductMarginRow[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    // Cost of goods of each line, summed before the join so lines are not repeated.
    const lineCost = this.db
      .select({
        orderItemId: saleConsumptions.orderItemId,
        value: sql<string>`sum(${saleConsumptions.value})`.as('value'),
      })
      .from(saleConsumptions)
      .groupBy(saleConsumptions.orderItemId)
      .as('line_cost');
    const net = sql`${orderItems.lineTotal} - ${orderItems.refundedAmount}`;
    const rows = await this.db
      .select({
        productId: orderItems.productId,
        quantity: sql<string>`sum(${orderItems.quantity})`,
        cost: sql<string>`coalesce(sum(${lineCost.value}), 0)`,
        costedRevenue: sql<string>`coalesce(sum(${net}) filter (where ${lineCost.value} is not null), 0)`,
        costedQuantity: sql<string>`coalesce(sum(${orderItems.quantity}) filter (where ${lineCost.value} is not null), 0)`,
      })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .leftJoin(lineCost, eq(lineCost.orderItemId, orderItems.id))
      .where(and(this.sales.paidOrders(filter), isNull(orderItems.voidedAt)))
      .groupBy(orderItems.productId);
    return rows.map((row) => {
      const revenue = toInt(row.costedRevenue);
      const cost = toInt(row.cost);
      const margin = revenue - cost;
      return {
        productId: row.productId,
        quantity: toInt(row.quantity),
        costedQuantity: toInt(row.costedQuantity),
        revenue,
        cost,
        margin,
        marginPercent: revenue === 0 ? null : Math.round((margin / revenue) * 1000) / 10,
      };
    });
  }

  /** RPT-21: sums of the product rows by their category on the menu now. */
  async categories(rows: readonly ProductSalesRow[]): Promise<CategorySalesRow[]> {
    const ids = [
      ...new Set(rows.map((row) => row.categoryId).filter((id): id is string => id !== null)),
    ];
    const names =
      ids.length > 0
        ? await this.db
            .select({ id: categories.id, name: categories.name })
            .from(categories)
            .where(inArray(categories.id, ids))
        : [];
    const nameOf = new Map(names.map((row) => [row.id, row.name]));
    const sums = new Map<string | null, { quantity: number; revenue: number }>();
    for (const row of rows) {
      const sum = sums.get(row.categoryId) ?? { quantity: 0, revenue: 0 };
      sums.set(row.categoryId, {
        quantity: sum.quantity + row.quantity,
        revenue: sum.revenue + row.revenue,
      });
    }
    return [...sums.entries()]
      .map(([categoryId, sum]) => ({
        categoryId,
        name: categoryId === null ? null : (nameOf.get(categoryId) ?? null),
        ...sum,
      }))
      .filter((row) => row.quantity > 0)
      .sort((a, b) => b.revenue - a.revenue);
  }

  /** RPT-22: options picked on the lines of the period. */
  async modifiers(filter: ReportFilter): Promise<ModifierSalesRow[]> {
    if (filter.branchIds.length === 0) {
      return [];
    }
    const picks = sql`${orderItemModifiers.quantity} * ${orderItems.quantity}`;
    const rows = await this.db
      .select({
        modifierId: orderItemModifiers.modifierId,
        groupId: sql<string>`(array_agg(${orderItemModifiers.groupId}))[1]`,
        name: sql<LocalizedText>`(array_agg(${orderItemModifiers.name} order by ${orderItems.createdAt} desc))[1]`,
        quantity: sql<string>`sum(${picks})`,
        revenue: sql<string>`coalesce(sum(${orderItemModifiers.priceDelta} * ${picks}), 0)`,
      })
      .from(orderItemModifiers)
      .innerJoin(orderItems, eq(orderItems.id, orderItemModifiers.orderItemId))
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(and(this.sales.paidOrders(filter), isNull(orderItems.voidedAt)))
      .groupBy(orderItemModifiers.modifierId);
    const groupIds = [...new Set(rows.map((row) => row.groupId))];
    const groups =
      groupIds.length > 0
        ? await this.db
            .select({ id: modifierGroups.id, name: modifierGroups.name })
            .from(modifierGroups)
            .where(inArray(modifierGroups.id, groupIds))
        : [];
    const groupOf = new Map(groups.map((row) => [row.id, row.name]));
    return rows
      .map((row) => ({
        modifierId: row.modifierId,
        name: row.name,
        groupName: groupOf.get(row.groupId) ?? null,
        quantity: toInt(row.quantity),
        revenue: toInt(row.revenue),
      }))
      .sort((a, b) => b.quantity - a.quantity);
  }
}
