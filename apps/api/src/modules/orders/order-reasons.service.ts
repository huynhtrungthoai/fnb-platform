import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, max } from 'drizzle-orm';

import { notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { orderReasons } from './schema.js';

import type { Database } from '../../db/database.js';
import type { CreateOrderReason, OrderReason, UpdateOrderReason } from '@fnb/contract';

type ReasonRow = typeof orderReasons.$inferSelect;

function toReason(row: ReasonRow): OrderReason {
  return {
    id: row.id,
    branchId: row.branchId,
    kind: row.kind,
    name: row.name,
    sortOrder: row.sortOrder,
  };
}

/**
 * Reasons offered for voids, discounts and refunds (POS-24), edited on Admin (M3-29) with
 * `order.manage_reasons` (business level). A reason is for every branch (`branchId` null) or
 * for one. Deleting is soft: orders keep the reason text they were given. The POS reads them
 * from its snapshot, so a change reaches it at the next snapshot load.
 */
@Injectable()
export class OrderReasonsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly branches: BranchesService,
    private readonly audit: AuditService,
  ) {}

  async create(input: CreateOrderReason, createdBy: string): Promise<OrderReason> {
    if (input.branchId) {
      // Answers 404 for an unknown branch.
      await this.branches.getSettings(input.branchId);
    }
    const row = await this.db.transaction(async (tx) => {
      const [last] = await tx
        .select({ value: max(orderReasons.sortOrder) })
        .from(orderReasons)
        .where(and(eq(orderReasons.kind, input.kind), isNull(orderReasons.deletedAt)));
      const [inserted] = await tx
        .insert(orderReasons)
        .values({ ...input, sortOrder: (last?.value ?? -1) + 1, createdBy })
        .returning();
      return inserted;
    });
    if (!row) {
      throw new Error('Insert returned no row');
    }
    const reason = toReason(row);
    this.audit.describe({
      entityType: 'order_reason',
      entityId: row.id,
      after: reason,
      branchId: row.branchId,
    });
    return reason;
  }

  async update(id: string, input: UpdateOrderReason): Promise<OrderReason> {
    const before = await this.requireRow(id);
    const [row] = await this.db
      .update(orderReasons)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(orderReasons.id, id))
      .returning();
    if (!row) {
      throw notFound('order_reason', id);
    }
    const reason = toReason(row);
    this.audit.describe({
      entityType: 'order_reason',
      entityId: id,
      before: toReason(before),
      after: reason,
      branchId: row.branchId,
    });
    return reason;
  }

  async remove(id: string): Promise<void> {
    const before = await this.requireRow(id);
    await this.db
      .update(orderReasons)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(orderReasons.id, id));
    this.audit.describe({
      entityType: 'order_reason',
      entityId: id,
      before: toReason(before),
      branchId: before.branchId,
    });
  }

  private async requireRow(id: string): Promise<ReasonRow> {
    const [row] = await this.db
      .select()
      .from(orderReasons)
      .where(and(eq(orderReasons.id, id), isNull(orderReasons.deletedAt)));
    if (!row) {
      throw notFound('order_reason', id);
    }
    return row;
  }
}
