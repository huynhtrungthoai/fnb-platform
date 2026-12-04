import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';

import { notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { branches } from '../branches/schema.js';
import { warehouses } from './schema.js';

import type { Database, Executor } from '../../db/database.js';
import type { Warehouse } from '@fnb/contract';

/** A warehouse row. */
export type WarehouseRow = typeof warehouses.$inferSelect;

/**
 * Warehouses of a branch (INV-04). Phase 1 keeps one default warehouse per branch, made the first
 * time the branch needs it; every document and movement of the branch uses it.
 */
@Injectable()
export class WarehousesService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** The default warehouse of a branch, created on first use. */
  async defaultFor(branchId: string, executor: Executor = this.db): Promise<WarehouseRow> {
    const existing = await this.findDefault(branchId, executor);
    if (existing) {
      return existing;
    }
    const [branch] = await executor
      .select({ name: branches.name })
      .from(branches)
      .where(eq(branches.id, branchId));
    if (!branch) {
      throw notFound('branch', branchId);
    }
    await executor
      .insert(warehouses)
      .values({
        branchId,
        // The branch name is a proper name; only the word "warehouse" is translated.
        name: { vi: `Kho ${branch.name}`, en: `${branch.name} store` },
        isDefault: true,
      })
      .onConflictDoNothing();
    const created = await this.findDefault(branchId, executor);
    if (!created) {
      throw new Error(`default warehouse of ${branchId} was not written`);
    }
    return created;
  }

  async list(branchId: string): Promise<Warehouse[]> {
    const row = await this.defaultFor(branchId);
    return [{ id: row.id, branchId: row.branchId, name: row.name, isDefault: row.isDefault }];
  }

  private async findDefault(
    branchId: string,
    executor: Executor,
  ): Promise<WarehouseRow | undefined> {
    const [row] = await executor
      .select()
      .from(warehouses)
      .where(and(eq(warehouses.branchId, branchId), eq(warehouses.isDefault, true)));
    return row;
  }
}
