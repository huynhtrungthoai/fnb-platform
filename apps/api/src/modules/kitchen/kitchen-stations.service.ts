import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, isNull, max } from 'drizzle-orm';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { categories, products } from '../catalog/schema.js';
import { kitchenRoutes, kitchenStations } from './schema.js';

import type { Database, Executor } from '../../db/database.js';
import type {
  CreateKitchenStation,
  KitchenRoute,
  KitchenRouting,
  KitchenStation,
  ReplaceKitchenRoutes,
  UpdateKitchenStation,
} from '@fnb/contract';

type StationRow = typeof kitchenStations.$inferSelect;

function toStation(row: StationRow): KitchenStation {
  return {
    id: row.id,
    branchId: row.branchId,
    name: row.name,
    receiveMode: row.receiveMode,
    warnMinutes: row.warnMinutes,
    overdueMinutes: row.overdueMinutes,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Kitchen stations and routing of a branch (KDS-01 → 03, M4-07), managed with
 * `kitchen.manage_stations`. The POS gets the active ones in its snapshot to print tickets
 * offline; the server splits paid orders with the same rules (`createKitchenRouter`).
 */
@Injectable()
export class KitchenStationsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** Live stations of a branch in display order, and its routes. */
  async routing(branchId: string, executor: Executor = this.db): Promise<KitchenRouting> {
    const [stationRows, routeRows] = await Promise.all([
      executor
        .select()
        .from(kitchenStations)
        .where(and(eq(kitchenStations.branchId, branchId), isNull(kitchenStations.deletedAt)))
        .orderBy(asc(kitchenStations.sortOrder), asc(kitchenStations.createdAt)),
      executor
        .select()
        .from(kitchenRoutes)
        .where(eq(kitchenRoutes.branchId, branchId))
        .orderBy(asc(kitchenRoutes.createdAt)),
    ]);
    return {
      stations: stationRows.map(toStation),
      routes: routeRows.map((row) => ({
        stationId: row.stationId,
        categoryId: row.categoryId,
        productId: row.productId,
      })),
    };
  }

  /** What the POS snapshot carries: active stations and the routes that lead to them. */
  async snapshotRouting(branchId: string): Promise<KitchenRouting> {
    const routing = await this.routing(branchId);
    const stations = routing.stations.filter((station) => station.isActive);
    const ids = new Set(stations.map((station) => station.id));
    return { stations, routes: routing.routes.filter((route) => ids.has(route.stationId)) };
  }

  async create(
    branchId: string,
    input: CreateKitchenStation,
    createdBy: string,
  ): Promise<KitchenStation> {
    const [last] = await this.db
      .select({ value: max(kitchenStations.sortOrder) })
      .from(kitchenStations)
      .where(and(eq(kitchenStations.branchId, branchId), isNull(kitchenStations.deletedAt)));
    const [row] = await this.db
      .insert(kitchenStations)
      .values({ ...input, branchId, createdBy, sortOrder: (last?.value ?? -1) + 1 })
      .returning();
    if (!row) {
      throw new Error('Insert returned no row');
    }
    const station = toStation(row);
    this.audit.describe({
      entityType: 'kitchen_station',
      entityId: row.id,
      after: station,
      branchId,
    });
    return station;
  }

  async update(branchId: string, id: string, input: UpdateKitchenStation): Promise<KitchenStation> {
    const before = await this.requireRow(branchId, id);
    const warn = input.warnMinutes ?? before.warnMinutes;
    const overdue = input.overdueMinutes ?? before.overdueMinutes;
    if (warn > overdue) {
      throw new AppError('VALIDATION_FAILED', 'Warning comes after the late threshold', {
        issues: [{ path: 'warnMinutes', rule: 'warn_after_overdue' }],
      });
    }
    const [row] = await this.db
      .update(kitchenStations)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(kitchenStations.id, id))
      .returning();
    if (!row) {
      throw notFound('kitchen_station', id);
    }
    const station = toStation(row);
    this.audit.describe({
      entityType: 'kitchen_station',
      entityId: id,
      before: toStation(before),
      after: station,
      branchId,
    });
    return station;
  }

  /** Soft-deletes a station and drops its routes; its products then go nowhere until rerouted. */
  async remove(branchId: string, id: string): Promise<void> {
    const before = await this.requireRow(branchId, id);
    await this.db.transaction(async (tx) => {
      await tx.delete(kitchenRoutes).where(eq(kitchenRoutes.stationId, id));
      await tx
        .update(kitchenStations)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(eq(kitchenStations.id, id));
    });
    this.audit.describe({
      entityType: 'kitchen_station',
      entityId: id,
      before: toStation(before),
      branchId,
    });
  }

  /** KDS-02: replaces every route of the branch at once, as the Admin screen saves them. */
  async replaceRoutes(branchId: string, input: ReplaceKitchenRoutes): Promise<KitchenRouting> {
    const before = await this.routing(branchId);
    const stationIds = new Set(before.stations.map((station) => station.id));
    const unknownStation = input.routes.find((route) => !stationIds.has(route.stationId));
    if (unknownStation) {
      throw notFound('kitchen_station', unknownStation.stationId);
    }
    await this.assertTargetsExist(input.routes);
    await this.db.transaction(async (tx) => {
      await tx.delete(kitchenRoutes).where(eq(kitchenRoutes.branchId, branchId));
      if (input.routes.length > 0) {
        await tx
          .insert(kitchenRoutes)
          .values(input.routes.map((route) => ({ ...route, branchId })));
      }
    });
    const after = await this.routing(branchId);
    this.audit.describe({
      entityType: 'kitchen_routing',
      entityId: branchId,
      before: { routes: before.routes },
      after: { routes: after.routes },
      branchId,
    });
    return after;
  }

  private async assertTargetsExist(routes: readonly KitchenRoute[]): Promise<void> {
    const categoryIds = routes.flatMap((route) => (route.categoryId ? [route.categoryId] : []));
    const productIds = routes.flatMap((route) => (route.productId ? [route.productId] : []));
    const [foundCategories, foundProducts] = await Promise.all([
      categoryIds.length === 0
        ? []
        : this.db
            .select({ id: categories.id })
            .from(categories)
            .where(and(inArray(categories.id, categoryIds), isNull(categories.deletedAt))),
      productIds.length === 0
        ? []
        : this.db
            .select({ id: products.id })
            .from(products)
            .where(and(inArray(products.id, productIds), isNull(products.deletedAt))),
    ]);
    const known = new Set([...foundCategories, ...foundProducts].map((row) => row.id));
    const missing = [...categoryIds, ...productIds].find((targetId) => !known.has(targetId));
    if (missing) {
      throw notFound(categoryIds.includes(missing) ? 'category' : 'product', missing);
    }
  }

  private async requireRow(branchId: string, id: string): Promise<StationRow> {
    const [row] = await this.db
      .select()
      .from(kitchenStations)
      .where(and(eq(kitchenStations.id, id), isNull(kitchenStations.deletedAt)));
    if (row?.branchId !== branchId) {
      throw notFound('kitchen_station', id);
    }
    return row;
  }
}
