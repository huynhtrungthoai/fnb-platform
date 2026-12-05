import { Inject, Injectable } from '@nestjs/common';
import { and, asc, count, desc, eq, gte, isNull, lt } from 'drizzle-orm';

import { getBusinessDayRange, uuidv7 } from '@fnb/utils';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { DocumentNumbersService } from '../branches/document-numbers.service.js';
import { users } from '../users/schema.js';
import { IngredientsService } from './ingredients.service.js';
import { holdsAt } from './inventory-access.js';
import { goodsReceipts, stockIssueItems, stockIssues, suppliers } from './schema.js';
import { StockLedgerService } from './stock-ledger.service.js';
import { WarehousesService } from './warehouses.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { Database, Executor } from '../../db/database.js';
import type {
  CreateStockAdjustment,
  CreateStockIssue,
  StockDocument,
  StockDocumentListQuery,
  StockIssue,
  StockIssueKind,
  StockIssueReason,
} from '@fnb/contract';

type IssueRow = typeof stockIssues.$inferSelect;

/** What one write-off or adjustment books. */
export interface IssueDraft {
  id: string;
  branchId: string;
  kind: StockIssueKind;
  reason: StockIssueReason | null;
  note: string | null;
  stockCountId: string | null;
  lines: readonly { ingredientId: string; quantity: number; note: string | null }[];
  occurredAt: Date;
  businessDate: string;
  createdBy: string;
}

/**
 * Write-offs (`XH-…`, INV-23) and adjustments (`DC-…`, INV-24, 41), booked when created at the
 * average cost and reversed with reversal rows (INV-25), plus the list of every stock document
 * of the branch (mockup "Phiếu kho").
 */
@Injectable()
export class StockIssuesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly ingredients: IngredientsService,
    private readonly warehouses: WarehousesService,
    private readonly ledger: StockLedgerService,
    private readonly numbers: DocumentNumbersService,
    private readonly branches: BranchesService,
  ) {}

  async get(auth: AuthContext, branchId: string, id: string, kind: StockIssueKind) {
    const row = await this.findRow(this.db, branchId, id, kind);
    return this.toIssue(row, holdsAt(auth, branchId, 'inventory.view_cost'));
  }

  async createIssue(auth: AuthContext, branchId: string, input: CreateStockIssue) {
    return this.create(auth, branchId, 'issue', {
      id: input.id,
      reason: input.reason,
      note: input.note,
      lines: input.lines,
    });
  }

  async createAdjustment(auth: AuthContext, branchId: string, input: CreateStockAdjustment) {
    return this.create(auth, branchId, 'adjustment', {
      id: input.id,
      reason: null,
      note: input.note,
      lines: input.lines,
    });
  }

  /**
   * Writes and books one document in the caller's transaction; returns its code. Write-off lines
   * go out (their quantity is taken out); adjustment lines are signed changes.
   */
  async write(tx: Executor, draft: IssueDraft): Promise<string> {
    const warehouse = await this.warehouses.defaultFor(draft.branchId, tx);
    const { code } = await this.numbers.next(
      tx,
      draft.branchId,
      draft.kind === 'issue' ? 'stock_issue' : 'stock_adjustment',
    );
    const lines = draft.lines.map((line, index) => ({ ...line, id: uuidv7(), index }));
    await tx.insert(stockIssues).values({
      id: draft.id,
      branchId: draft.branchId,
      warehouseId: warehouse.id,
      kind: draft.kind,
      code,
      reason: draft.reason,
      note: draft.note,
      stockCountId: draft.stockCountId,
      occurredAt: draft.occurredAt,
      createdBy: draft.createdBy,
    });
    const movements = await this.ledger.post(tx, {
      branchId: draft.branchId,
      warehouseId: warehouse.id,
      sourceType: draft.kind === 'issue' ? 'stock_issue' : 'stock_adjustment',
      sourceId: draft.id,
      sourceCode: code,
      occurredAt: draft.occurredAt,
      businessDate: draft.businessDate,
      createdBy: draft.createdBy,
      entries: lines.map((line) => ({
        ingredientId: line.ingredientId,
        kind: draft.kind,
        quantity: draft.kind === 'issue' ? -line.quantity : line.quantity,
        sourceLineId: line.id,
        note: line.note,
      })),
    });
    await tx.insert(stockIssueItems).values(
      lines.map((line) => {
        const movement = movements[line.index];
        return {
          id: line.id,
          branchId: draft.branchId,
          issueId: draft.id,
          ingredientId: line.ingredientId,
          quantity: line.quantity,
          unitCost: movement?.unitCost ?? 0,
          value: movement?.value ?? 0,
          note: line.note,
          sortOrder: line.index,
        };
      }),
    );
    await tx
      .update(stockIssues)
      .set({ totalValue: movements.reduce((sum, row) => sum + row.value, 0) })
      .where(eq(stockIssues.id, draft.id));
    return code;
  }

  /** INV-25: puts a write-off or adjustment back at the cost it was booked at. */
  async reverse(
    auth: AuthContext,
    branchId: string,
    id: string,
    kind: StockIssueKind,
    reason: string,
  ): Promise<StockIssue> {
    const now = new Date();
    const businessDate = await this.ledger.businessDate(branchId, now);
    await this.db.transaction(async (tx) => {
      const row = await this.findRow(tx, branchId, id, kind, true);
      if (row.status === 'reversed') {
        throw new AppError('STOCK_DOCUMENT_ALREADY_REVERSED', `${row.code} was reversed`);
      }
      await this.ledger.reverse(tx, {
        branchId,
        warehouseId: row.warehouseId,
        sourceType: kind === 'issue' ? 'stock_issue' : 'stock_adjustment',
        sourceId: id,
        sourceCode: row.code,
        occurredAt: now,
        businessDate,
        createdBy: auth.userId,
        note: reason,
      });
      await tx
        .update(stockIssues)
        .set({
          status: 'reversed',
          reversedAt: now,
          reversedBy: auth.userId,
          reverseReason: reason,
        })
        .where(eq(stockIssues.id, id));
    });
    const issue = await this.get(auth, branchId, id, kind);
    this.audit.describe({
      entityType: kind === 'issue' ? 'stock_issue' : 'stock_adjustment',
      entityId: id,
      after: { code: issue.code, reason },
    });
    return issue;
  }

  /** Every stock document of the branch, newest first (mockup "Phiếu kho"). */
  async list(
    auth: AuthContext,
    branchId: string,
    query: StockDocumentListQuery,
  ): Promise<{ items: StockDocument[]; total: number }> {
    const window = query.page * query.pageSize;
    const canSeeCost = holdsAt(auth, branchId, 'inventory.view_cost');
    const canSeeReceipts = canSeeCost || holdsAt(auth, branchId, 'inventory.receive');
    const wantsReceipts = (query.type ?? 'goods_receipt') === 'goods_receipt';
    const wantsIssues =
      query.type !== 'goods_receipt' && query.unpaidOnly !== true && query.status !== 'draft';
    const settings = await this.branches.getSettings(branchId);
    const from = query.from
      ? getBusinessDayRange(query.from, settings.timezone, settings.dayCutoffTime).start
      : null;
    const to = query.to
      ? getBusinessDayRange(query.to, settings.timezone, settings.dayCutoffTime).end
      : null;
    const issueStatus = query.status === 'draft' ? undefined : query.status;
    const receiptWhere = and(
      eq(goodsReceipts.branchId, branchId),
      isNull(goodsReceipts.deletedAt),
      query.status ? eq(goodsReceipts.status, query.status) : undefined,
      query.unpaidOnly
        ? and(eq(goodsReceipts.status, 'completed'), eq(goodsReceipts.paymentStatus, 'unpaid'))
        : undefined,
      from ? gte(goodsReceipts.receivedAt, from) : undefined,
      to ? lt(goodsReceipts.receivedAt, to) : undefined,
    );
    const issueWhere = and(
      eq(stockIssues.branchId, branchId),
      query.type === 'issue' || query.type === 'adjustment'
        ? eq(stockIssues.kind, query.type)
        : undefined,
      issueStatus ? eq(stockIssues.status, issueStatus) : undefined,
      from ? gte(stockIssues.occurredAt, from) : undefined,
      to ? lt(stockIssues.occurredAt, to) : undefined,
    );
    const receipts = wantsReceipts
      ? await this.db
          .select({ row: goodsReceipts, supplierName: suppliers.name, byName: users.fullName })
          .from(goodsReceipts)
          .leftJoin(suppliers, eq(suppliers.id, goodsReceipts.supplierId))
          .leftJoin(users, eq(users.id, goodsReceipts.createdBy))
          .where(receiptWhere)
          .orderBy(desc(goodsReceipts.receivedAt))
          .limit(window)
      : [];
    const issues = wantsIssues
      ? await this.db
          .select({ row: stockIssues, byName: users.fullName })
          .from(stockIssues)
          .leftJoin(users, eq(users.id, stockIssues.createdBy))
          .where(issueWhere)
          .orderBy(desc(stockIssues.occurredAt))
          .limit(window)
      : [];
    const [receiptCount] = wantsReceipts
      ? await this.db.select({ total: count() }).from(goodsReceipts).where(receiptWhere)
      : [{ total: 0 }];
    const [issueCount] = wantsIssues
      ? await this.db.select({ total: count() }).from(stockIssues).where(issueWhere)
      : [{ total: 0 }];
    const rows: StockDocument[] = [
      ...receipts.map(({ row, supplierName, byName }) => ({
        id: row.id,
        type: 'goods_receipt' as const,
        code: row.code,
        status: row.status,
        paymentStatus: row.paymentStatus,
        supplierName,
        reason: null,
        note: row.note,
        value: canSeeReceipts ? row.total : null,
        createdBy: row.createdBy,
        createdByName: byName,
        occurredAt: row.receivedAt.toISOString(),
      })),
      ...issues.map(({ row, byName }) => ({
        id: row.id,
        type: row.kind,
        code: row.code,
        status: row.status,
        paymentStatus: null,
        supplierName: null,
        reason: row.reason,
        note: row.note,
        value: canSeeCost ? row.totalValue : null,
        createdBy: row.createdBy,
        createdByName: byName,
        occurredAt: row.occurredAt.toISOString(),
      })),
    ].sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : a.occurredAt > b.occurredAt ? -1 : 0));
    const start = (query.page - 1) * query.pageSize;
    return {
      items: rows.slice(start, start + query.pageSize),
      total: (receiptCount?.total ?? 0) + (issueCount?.total ?? 0),
    };
  }

  private async create(
    auth: AuthContext,
    branchId: string,
    kind: StockIssueKind,
    input: Pick<IssueDraft, 'id' | 'reason' | 'note' | 'lines'>,
  ): Promise<StockIssue> {
    const [existing] = await this.db.select().from(stockIssues).where(eq(stockIssues.id, input.id));
    if (existing) {
      if (existing.branchId !== branchId || existing.kind !== kind) {
        throw notFound(kind === 'issue' ? 'stock_issue' : 'stock_adjustment', input.id);
      }
      return this.toIssue(existing, holdsAt(auth, branchId, 'inventory.view_cost'));
    }
    await this.ingredients.requireMany(input.lines.map((line) => line.ingredientId));
    const now = new Date();
    const businessDate = await this.ledger.businessDate(branchId, now);
    await this.db.transaction((tx) =>
      this.write(tx, {
        ...input,
        branchId,
        kind,
        stockCountId: null,
        occurredAt: now,
        businessDate,
        createdBy: auth.userId,
      }),
    );
    const issue = await this.get(auth, branchId, input.id, kind);
    this.audit.describe({
      entityType: kind === 'issue' ? 'stock_issue' : 'stock_adjustment',
      entityId: input.id,
      after: issue,
    });
    return issue;
  }

  private async findRow(
    executor: Executor,
    branchId: string,
    id: string,
    kind: StockIssueKind,
    forUpdate = false,
  ): Promise<IssueRow> {
    const query = executor
      .select()
      .from(stockIssues)
      .where(
        and(eq(stockIssues.id, id), eq(stockIssues.branchId, branchId), eq(stockIssues.kind, kind)),
      );
    const [row] = forUpdate ? await query.for('update') : await query;
    if (!row) {
      throw notFound(kind === 'issue' ? 'stock_issue' : 'stock_adjustment', id);
    }
    return row;
  }

  private async toIssue(row: IssueRow, isCostVisible: boolean): Promise<StockIssue> {
    const lines = await this.db
      .select()
      .from(stockIssueItems)
      .where(eq(stockIssueItems.issueId, row.id))
      .orderBy(asc(stockIssueItems.sortOrder));
    return {
      id: row.id,
      branchId: row.branchId,
      warehouseId: row.warehouseId,
      kind: row.kind,
      code: row.code,
      status: row.status,
      reason: row.reason,
      note: row.note,
      stockCountId: row.stockCountId,
      totalValue: isCostVisible ? row.totalValue : null,
      occurredAt: row.occurredAt.toISOString(),
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      reversedAt: row.reversedAt?.toISOString() ?? null,
      reverseReason: row.reverseReason,
      lines: lines.map((line) => ({
        id: line.id,
        ingredientId: line.ingredientId,
        quantity: line.quantity,
        unitCost: isCostVisible ? line.unitCost : null,
        value: isCostVisible ? line.value : null,
        note: line.note,
      })),
    };
  }
}
