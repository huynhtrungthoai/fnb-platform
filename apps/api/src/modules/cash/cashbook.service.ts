import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, gte, inArray, isNotNull, lt, lte, sum } from 'drizzle-orm';

import { getBusinessDate } from '@fnb/utils';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { users } from '../users/schema.js';
import { CashLedgerService } from './cash-ledger.service.js';
import { CashReportRepository } from './cash-report.repository.js';
import { cashAccountBalances, cashAccounts, cashCategories, cashEntries } from './schema.js';

import type { Database } from '../../db/database.js';
import type { CashAccountRow, CashEntryRow } from './cash-ledger.service.js';
import type {
  CashAccount,
  CashBook,
  CashBookEntry,
  CashBookQuery,
  CashCategory,
  CashEntry,
  CashEntryKind,
  CreateCashAccount,
  CreateCashCategory,
  CreateCashVoucher,
  UpdateCashAccount,
  UpdateCashCategory,
  VoidCashVoucher,
} from '@fnb/contract';

/** Lines made by vouchers on Admin; only these are voided by a reversal (CASH-26). */
const VOUCHER_KINDS = new Set<CashEntryKind>(['receipt', 'payment', 'transfer_in', 'transfer_out']);

type CategoryRow = typeof cashCategories.$inferSelect;

function toCategory(row: CategoryRow): CashCategory {
  return {
    id: row.id,
    code: row.code,
    kind: row.kind,
    name: row.name,
    sortOrder: row.sortOrder,
    isActive: row.deletedAt === null,
  };
}

function toEntry(
  row: CashEntryRow,
  reversed: ReadonlySet<string>,
  codes: ReadonlyMap<string, string>,
): CashEntry {
  return {
    id: row.id,
    cashAccountId: row.cashAccountId,
    cashSessionId: row.cashSessionId,
    kind: row.kind,
    categoryId: row.categoryId,
    amount: row.amount,
    voucherId: row.voucherId,
    documentCode: codes.get(row.id) ?? null,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    counterparty: row.counterparty,
    note: row.note,
    attachmentMediaId: row.attachmentMediaId,
    reversesEntryId: row.reversesEntryId,
    isReversed: reversed.has(row.id),
    isOffline: row.isOffline,
    businessDate: row.businessDate,
    occurredAt: row.occurredAt.toISOString(),
    createdBy: row.createdBy,
  };
}

/** Who makes a change on Admin and where. */
export interface CashbookCaller {
  userId: string;
  branchId: string;
}

/**
 * The cash book of Admin (CASH-20 → 26): funds and categories, receipts, payments and transfers
 * between funds, voids by reversal, the book of a fund by day. Lines go through
 * `CashLedgerService`, so balances move in the same transaction; nothing is edited or deleted.
 */
@Injectable()
export class CashbookService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly ledger: CashLedgerService,
    private readonly reports: CashReportRepository,
    private readonly branches: BranchesService,
    private readonly audit: AuditService,
  ) {}

  /** Funds of the branch with their balances (CASH-22). */
  async accounts(branchId: string): Promise<CashAccount[]> {
    const rows = await this.db
      .select({ account: cashAccounts, balance: cashAccountBalances.balance })
      .from(cashAccounts)
      .leftJoin(cashAccountBalances, eq(cashAccountBalances.cashAccountId, cashAccounts.id))
      .where(eq(cashAccounts.branchId, branchId))
      .orderBy(asc(cashAccounts.kind), asc(cashAccounts.createdAt));
    return rows.map(({ account, balance }) => this.toAccount(account, balance ?? 0));
  }

  async createAccount(caller: CashbookCaller, input: CreateCashAccount): Promise<CashAccount> {
    const [row] = await this.db
      .insert(cashAccounts)
      .values({
        branchId: caller.branchId,
        kind: input.kind,
        name: input.name,
        createdBy: caller.userId,
      })
      .returning();
    if (!row) {
      throw new Error('cash account was not written');
    }
    const account = this.toAccount(row, 0);
    this.audit.describe({ entityType: 'cash_account', entityId: row.id, after: account });
    return account;
  }

  async updateAccount(
    caller: CashbookCaller,
    id: string,
    input: UpdateCashAccount,
  ): Promise<CashAccount> {
    const before = await this.requireAccount(caller.branchId, id);
    await this.db.update(cashAccounts).set(input).where(eq(cashAccounts.id, id));
    const after = (await this.accounts(caller.branchId)).find((account) => account.id === id);
    if (!after) {
      throw notFound('cash_account', id);
    }
    this.audit.describe({
      entityType: 'cash_account',
      entityId: id,
      before: { name: before.name, isActive: before.isActive },
      after: { name: after.name, isActive: after.isActive },
    });
    return after;
  }

  /** Categories, business-wide (CASH-21). Retired ones are listed too, flagged inactive. */
  async categories(): Promise<CashCategory[]> {
    const rows = await this.db
      .select()
      .from(cashCategories)
      .orderBy(
        asc(cashCategories.kind),
        asc(cashCategories.sortOrder),
        asc(cashCategories.createdAt),
      );
    return rows.map(toCategory);
  }

  async createCategory(userId: string, input: CreateCashCategory): Promise<CashCategory> {
    const [row] = await this.db
      .insert(cashCategories)
      .values({ kind: input.kind, name: input.name, sortOrder: input.sortOrder, createdBy: userId })
      .returning();
    if (!row) {
      throw new Error('cash category was not written');
    }
    this.audit.describe({
      entityType: 'cash_category',
      entityId: row.id,
      after: toCategory(row),
      branchId: null,
    });
    return toCategory(row);
  }

  async updateCategory(id: string, input: UpdateCashCategory): Promise<CashCategory> {
    const [before] = await this.db.select().from(cashCategories).where(eq(cashCategories.id, id));
    if (!before) {
      throw notFound('cash_category', id);
    }
    if (before.code !== null) {
      throw new AppError('CASH_CATEGORY_SYSTEM', 'System categories cannot be changed');
    }
    const { isActive, ...rest } = input;
    const [row] = await this.db
      .update(cashCategories)
      .set({
        ...rest,
        ...(isActive === undefined ? {} : { deletedAt: isActive ? null : new Date() }),
      })
      .where(eq(cashCategories.id, id))
      .returning();
    const after = toCategory(row ?? before);
    this.audit.describe({
      entityType: 'cash_category',
      entityId: id,
      before: toCategory(before),
      after,
      branchId: null,
    });
    return after;
  }

  /**
   * CASH-20, 23: a receipt or payment on one fund, or a transfer between two funds of the
   * branch. Sending the same voucher id again returns the lines already written.
   */
  async createVoucher(caller: CashbookCaller, input: CreateCashVoucher): Promise<CashEntry[]> {
    const existing = await this.voucherLines(input.id);
    if (existing.length > 0) {
      return this.withReversals(existing);
    }
    const account = await this.requireActive(caller.branchId, input.accountId);
    const target =
      input.kind === 'transfer' && input.toAccountId
        ? await this.requireActive(caller.branchId, input.toAccountId)
        : null;
    if (target?.id === account.id) {
      throw new AppError('VALIDATION_FAILED', 'A transfer needs two different funds', {
        issues: [{ path: 'toAccountId', rule: 'same_account' }],
      });
    }
    let categoryId = input.categoryId;
    if (input.kind !== 'transfer') {
      const [category] = await this.db
        .select()
        .from(cashCategories)
        .where(eq(cashCategories.id, input.categoryId ?? ''));
      const expected = input.kind === 'receipt' ? 'income' : 'expense';
      if (category?.deletedAt !== null || category.kind !== expected) {
        throw new AppError('CASH_CATEGORY_MISMATCH', 'Category does not fit the voucher', {
          params: { kind: expected },
        });
      }
    } else {
      categoryId = await this.ledger.systemCategoryId('transfer');
    }
    const settings = await this.branches.getSettings(caller.branchId);
    const now = new Date();
    const base = {
      branchId: caller.branchId,
      cashSessionId: null,
      categoryId,
      voucherId: input.id,
      sourceType: 'voucher',
      counterparty: input.counterparty,
      note: input.note,
      attachmentMediaId: input.attachmentMediaId,
      isOffline: false,
      businessDate: getBusinessDate(now, settings.timezone, settings.dayCutoffTime),
      occurredAt: now,
      createdBy: caller.userId,
    };
    await this.db.transaction(async (tx) => {
      await this.ledger.codeVoucher(tx, {
        id: input.id,
        branchId: caller.branchId,
        kind: input.kind,
        provisionalCode: null,
      });
      if (input.kind === 'transfer' && target) {
        await this.ledger.post(tx, {
          ...base,
          cashAccountId: account.id,
          kind: 'transfer_out',
          amount: -input.amount,
        });
        await this.ledger.post(tx, {
          ...base,
          cashAccountId: target.id,
          kind: 'transfer_in',
          amount: input.amount,
        });
      } else {
        await this.ledger.post(tx, {
          ...base,
          cashAccountId: account.id,
          kind: input.kind === 'receipt' ? 'receipt' : 'payment',
          amount: input.kind === 'receipt' ? input.amount : -input.amount,
        });
      }
    });
    const lines = await this.withReversals(await this.voucherLines(input.id));
    this.audit.describe({ entityType: 'cash_voucher', entityId: input.id, after: lines });
    return lines;
  }

  /** CASH-26: cancels a voucher with reversal lines; the original lines stay. */
  async voidVoucher(
    caller: CashbookCaller,
    voucherId: string,
    input: VoidCashVoucher,
  ): Promise<CashEntry[]> {
    const lines = (await this.voucherLines(voucherId)).filter(
      (line) => line.branchId === caller.branchId,
    );
    if (lines.length === 0) {
      throw notFound('cash_voucher', voucherId);
    }
    const reversed = await this.reversedIds(lines.map((line) => line.id));
    if (lines.some((line) => !VOUCHER_KINDS.has(line.kind) || reversed.has(line.id))) {
      // Sales and refunds are corrected by their own documents; a voucher is voided once.
      throw new AppError('CASH_ENTRY_NOT_VOIDABLE', 'Only a live voucher can be voided');
    }
    const settings = await this.branches.getSettings(caller.branchId);
    const now = new Date();
    await this.db.transaction(async (tx) => {
      for (const line of lines) {
        await this.ledger.post(tx, {
          branchId: line.branchId,
          cashAccountId: line.cashAccountId,
          cashSessionId: null,
          kind: 'reversal',
          categoryId: line.categoryId,
          amount: -line.amount,
          voucherId,
          sourceType: 'reversal',
          note: input.reason,
          reversesEntryId: line.id,
          isOffline: false,
          businessDate: getBusinessDate(now, settings.timezone, settings.dayCutoffTime),
          occurredAt: now,
          createdBy: caller.userId,
        });
      }
    });
    const result = await this.withReversals(await this.voucherLines(voucherId));
    this.audit.describe({
      entityType: 'cash_voucher',
      entityId: voucherId,
      metadata: { reason: input.reason },
      after: result,
    });
    return result;
  }

  /** CASH-25: the book of a fund over business days. */
  async book(branchId: string, query: CashBookQuery): Promise<CashBook> {
    const account = (await this.accounts(branchId)).find((row) => row.id === query.accountId);
    if (!account) {
      throw notFound('cash_account', query.accountId);
    }
    const [before] = await this.db
      .select({ total: sum(cashEntries.amount) })
      .from(cashEntries)
      .where(
        and(eq(cashEntries.cashAccountId, account.id), lt(cashEntries.businessDate, query.from)),
      );
    const [during] = await this.db
      .select({ total: sum(cashEntries.amount) })
      .from(cashEntries)
      .where(
        and(
          eq(cashEntries.cashAccountId, account.id),
          gte(cashEntries.businessDate, query.from),
          lte(cashEntries.businessDate, query.to),
        ),
      );
    const rows = await this.db
      .select()
      .from(cashEntries)
      .where(
        and(
          eq(cashEntries.cashAccountId, account.id),
          gte(cashEntries.businessDate, query.from),
          lte(cashEntries.businessDate, query.to),
          ...(query.categoryId ? [eq(cashEntries.categoryId, query.categoryId)] : []),
        ),
      )
      .orderBy(asc(cashEntries.occurredAt), asc(cashEntries.id));
    const entries = await this.withNames(await this.withReversals(rows));
    const openingBalance = Number(before?.total ?? 0);
    return {
      account,
      from: query.from,
      to: query.to,
      openingBalance,
      totalIn: entries
        .filter((row) => row.amount > 0)
        .reduce((total, row) => total + row.amount, 0),
      totalOut: -entries
        .filter((row) => row.amount < 0)
        .reduce((total, row) => total + row.amount, 0),
      closingBalance: openingBalance + Number(during?.total ?? 0),
      entries,
    };
  }

  /** Adds who wrote each line, for the book on Admin (BH4). */
  private async withNames(entries: CashEntry[]): Promise<CashBookEntry[]> {
    const ids = [
      ...new Set(entries.flatMap((entry) => (entry.createdBy ? [entry.createdBy] : []))),
    ];
    const names = new Map(
      ids.length === 0
        ? []
        : (
            await this.db
              .select({ id: users.id, fullName: users.fullName })
              .from(users)
              .where(inArray(users.id, ids))
          ).map((row) => [row.id, row.fullName]),
    );
    return entries.map((entry) => ({
      ...entry,
      createdByName: entry.createdBy ? (names.get(entry.createdBy) ?? null) : null,
    }));
  }

  private toAccount(row: CashAccountRow, balance: number): CashAccount {
    return {
      id: row.id,
      branchId: row.branchId,
      kind: row.kind,
      name: row.name,
      deviceId: row.deviceId,
      isActive: row.isActive,
      balance,
    };
  }

  private async requireAccount(branchId: string, id: string): Promise<CashAccountRow> {
    const row = await this.ledger.findAccount(id);
    if (row?.branchId !== branchId) {
      throw notFound('cash_account', id);
    }
    return row;
  }

  private async requireActive(branchId: string, id: string): Promise<CashAccountRow> {
    const row = await this.requireAccount(branchId, id);
    if (!row.isActive) {
      throw new AppError('CASH_ACCOUNT_INACTIVE', `Fund ${row.name} is inactive`);
    }
    return row;
  }

  private voucherLines(voucherId: string): Promise<CashEntryRow[]> {
    return this.db
      .select()
      .from(cashEntries)
      .where(eq(cashEntries.voucherId, voucherId))
      .orderBy(asc(cashEntries.occurredAt), asc(cashEntries.id));
  }

  private async reversedIds(ids: readonly string[]): Promise<Set<string>> {
    if (ids.length === 0) {
      return new Set();
    }
    const rows = await this.db
      .select({ id: cashEntries.reversesEntryId })
      .from(cashEntries)
      .where(
        and(isNotNull(cashEntries.reversesEntryId), inArray(cashEntries.reversesEntryId, [...ids])),
      );
    return new Set(rows.flatMap((row) => (row.id ? [row.id] : [])));
  }

  private async withReversals(rows: readonly CashEntryRow[]): Promise<CashEntry[]> {
    const reversed = await this.reversedIds(rows.map((row) => row.id));
    const codes = await this.reports.documentCodes(rows);
    return rows.map((row) => toEntry(row, reversed, codes));
  }
}
