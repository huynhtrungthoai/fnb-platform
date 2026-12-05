import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';

import { uuidv7 } from '@fnb/utils';

import { violation } from '../../common/commands/command-context.js';
import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { DocumentNumbersService } from '../branches/document-numbers.service.js';
import {
  cashAccountBalances,
  cashAccounts,
  cashCategories,
  cashEntries,
  cashSessions,
  cashVouchers,
} from './schema.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Database, Executor } from '../../db/database.js';
import type { CashCategoryKind, CashEntryKind, DocumentKind, LocalizedText } from '@fnb/contract';

/** Kinds of voucher that get a code in `cash_vouchers` (M3-41). */
export type CashVoucherCodeKind = Extract<
  DocumentKind,
  'receipt' | 'payment' | 'transfer' | 'pay_in' | 'pay_out'
>;

/** A cashier session row. */
export type CashSessionRow = typeof cashSessions.$inferSelect;
/** A fund row. */
export type CashAccountRow = typeof cashAccounts.$inferSelect;
/** A cash book row. */
export type CashEntryRow = typeof cashEntries.$inferSelect;

/** Categories the system books automatic lines to (CASH-21, 24). Created on first use. */
export const SYSTEM_CATEGORIES = {
  sale: { kind: 'income', name: { vi: 'Bán hàng', en: 'Sales' } },
  refund: { kind: 'expense', name: { vi: 'Hoàn tiền', en: 'Refunds' } },
  tip: { kind: 'income', name: { vi: 'Tiền tip', en: 'Tips' } },
  pay_in: { kind: 'income', name: { vi: 'Nộp tiền vào két', en: 'Cash in' } },
  pay_out: { kind: 'expense', name: { vi: 'Rút tiền khỏi két', en: 'Cash out' } },
  transfer: { kind: 'income', name: { vi: 'Chuyển quỹ', en: 'Transfer between funds' } },
  supplier_payment: {
    kind: 'expense',
    name: { vi: 'Trả nhà cung cấp', en: 'Supplier payments' },
  },
} as const satisfies Record<string, { kind: CashCategoryKind; name: LocalizedText }>;

/** Code of a system category. */
export type SystemCategoryCode = keyof typeof SYSTEM_CATEGORIES;

/** One line to add to the cash book. */
export interface NewCashEntry {
  /** Set when the client made the id (a pay-in or pay-out); a retry is then harmless. */
  id?: string;
  branchId: string;
  cashAccountId: string;
  cashSessionId: string | null;
  kind: CashEntryKind;
  /** Signed: > 0 money in, < 0 money out. */
  amount: number;
  categoryId?: string | null;
  systemCategory?: SystemCategoryCode;
  voucherId?: string;
  sourceType?: string | null;
  sourceId?: string | null;
  counterparty?: string | null;
  note?: string | null;
  attachmentMediaId?: string | null;
  reversesEntryId?: string | null;
  isOffline: boolean;
  businessDate: string;
  occurredAt: Date;
  createdBy: string | null;
}

/**
 * The cash book and the drawer of each session (14). The only writer of `cash_entries` and of
 * the balances: every line is appended together with its fund's balance, in the caller's
 * transaction (04 rule 7). Other modules book sales and refunds through here.
 */
@Injectable()
export class CashLedgerService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly numbers: DocumentNumbersService,
  ) {}

  /**
   * Gives a voucher its code from the branch counter (M3-41) and keeps it in `cash_vouchers`;
   * `id` is the `voucher_id` its lines carry. Returns the code.
   */
  async codeVoucher(
    tx: Executor,
    voucher: {
      id: string;
      branchId: string;
      kind: CashVoucherCodeKind;
      provisionalCode: string | null;
    },
  ): Promise<string> {
    const { code } = await this.numbers.next(tx, voucher.branchId, voucher.kind);
    await tx.insert(cashVouchers).values({
      id: voucher.id,
      branchId: voucher.branchId,
      kind: voucher.kind,
      code,
      provisionalCode: voucher.provisionalCode,
    });
    return code;
  }

  /**
   * Pays a supplier from a fund of the branch (INV-22, CASH-24): a payment voucher `PC-…` with one
   * line in the `supplier_payment` category, in the caller's transaction. Only a safe or a bank
   * account: drawers belong to cashier sessions. The voucher is voided like any other (CASH-26).
   */
  async paySupplier(
    tx: Executor,
    payment: {
      voucherId: string;
      branchId: string;
      accountId: string;
      amount: number;
      sourceType: string;
      sourceId: string;
      counterparty: string | null;
      note: string | null;
      businessDate: string;
      occurredAt: Date;
      createdBy: string;
    },
  ): Promise<string> {
    const account = await this.findAccount(payment.accountId, tx);
    if (account?.branchId !== payment.branchId) {
      throw notFound('cash_account', payment.accountId);
    }
    if (!account.isActive) {
      throw new AppError('CASH_ACCOUNT_INACTIVE', `Fund ${account.id} is not in use`);
    }
    if (account.kind === 'drawer') {
      throw new AppError('VALIDATION_FAILED', 'Suppliers are paid from a safe or a bank account', {
        issues: [{ path: 'accountId', rule: 'drawer_not_allowed' }],
      });
    }
    const code = await this.codeVoucher(tx, {
      id: payment.voucherId,
      branchId: payment.branchId,
      kind: 'payment',
      provisionalCode: null,
    });
    await this.post(tx, {
      branchId: payment.branchId,
      cashAccountId: account.id,
      cashSessionId: null,
      kind: 'payment',
      systemCategory: 'supplier_payment',
      amount: -payment.amount,
      voucherId: payment.voucherId,
      sourceType: payment.sourceType,
      sourceId: payment.sourceId,
      counterparty: payment.counterparty,
      note: payment.note,
      isOffline: false,
      businessDate: payment.businessDate,
      occurredAt: payment.occurredAt,
      createdBy: payment.createdBy,
    });
    return code;
  }

  /** Code of a voucher, or null when it has none (sales, refunds). */
  async voucherCode(id: string, executor: Executor = this.db): Promise<string | null> {
    const [row] = await executor
      .select({ code: cashVouchers.code })
      .from(cashVouchers)
      .where(eq(cashVouchers.id, id));
    return row?.code ?? null;
  }

  /** The open session of a device, if any. */
  async findOpenSession(
    deviceId: string,
    executor: Executor = this.db,
  ): Promise<CashSessionRow | undefined> {
    const [row] = await executor
      .select()
      .from(cashSessions)
      .where(and(eq(cashSessions.deviceId, deviceId), eq(cashSessions.status, 'open')));
    return row;
  }

  async findSession(
    id: string,
    executor: Executor = this.db,
    forUpdate = false,
  ): Promise<CashSessionRow | undefined> {
    const query = executor.select().from(cashSessions).where(eq(cashSessions.id, id));
    const [row] = forUpdate ? await query.for('update') : await query;
    return row;
  }

  async findAccount(id: string, executor: Executor = this.db): Promise<CashAccountRow | undefined> {
    const [row] = await executor.select().from(cashAccounts).where(eq(cashAccounts.id, id));
    return row;
  }

  /** Active safe and bank funds of a branch: where a supplier can be paid from (16, D-67). */
  async supplierPaymentAccounts(branchId: string): Promise<CashAccountRow[]> {
    return this.db
      .select()
      .from(cashAccounts)
      .where(
        and(
          eq(cashAccounts.branchId, branchId),
          inArray(cashAccounts.kind, ['safe', 'bank']),
          eq(cashAccounts.isActive, true),
        ),
      )
      .orderBy(asc(cashAccounts.kind), asc(cashAccounts.createdAt));
  }

  /** The first active bank account of a branch: where non-cash money goes by default (14). */
  async defaultBankAccount(
    branchId: string,
    executor: Executor = this.db,
  ): Promise<CashAccountRow | undefined> {
    const [row] = await executor
      .select()
      .from(cashAccounts)
      .where(
        and(
          eq(cashAccounts.branchId, branchId),
          eq(cashAccounts.kind, 'bank'),
          eq(cashAccounts.isActive, true),
        ),
      )
      .orderBy(asc(cashAccounts.createdAt))
      .limit(1);
    return row;
  }

  /** Id of a system category, created the first time it is needed. */
  async systemCategoryId(code: SystemCategoryCode, executor: Executor = this.db): Promise<string> {
    const definition = SYSTEM_CATEGORIES[code];
    await executor
      .insert(cashCategories)
      .values({ code, kind: definition.kind, name: definition.name })
      .onConflictDoNothing({ target: cashCategories.code });
    const [row] = await executor
      .select({ id: cashCategories.id })
      .from(cashCategories)
      .where(eq(cashCategories.code, code));
    return row?.id ?? '';
  }

  /** Appends one line and moves the fund's balance by its amount. */
  async post(tx: Executor, entry: NewCashEntry): Promise<CashEntryRow> {
    const categoryId =
      entry.categoryId ??
      (entry.systemCategory ? await this.systemCategoryId(entry.systemCategory, tx) : null);
    const [row] = await tx
      .insert(cashEntries)
      .values({
        ...(entry.id ? { id: entry.id } : {}),
        branchId: entry.branchId,
        cashAccountId: entry.cashAccountId,
        cashSessionId: entry.cashSessionId,
        kind: entry.kind,
        categoryId,
        amount: entry.amount,
        voucherId: entry.voucherId ?? uuidv7(),
        sourceType: entry.sourceType ?? null,
        sourceId: entry.sourceId ?? null,
        counterparty: entry.counterparty ?? null,
        note: entry.note ?? null,
        attachmentMediaId: entry.attachmentMediaId ?? null,
        reversesEntryId: entry.reversesEntryId ?? null,
        isOffline: entry.isOffline,
        businessDate: entry.businessDate,
        occurredAt: entry.occurredAt,
        createdBy: entry.createdBy,
      })
      .returning();
    await tx
      .insert(cashAccountBalances)
      .values({
        cashAccountId: entry.cashAccountId,
        branchId: entry.branchId,
        balance: entry.amount,
      })
      .onConflictDoUpdate({
        target: cashAccountBalances.cashAccountId,
        set: {
          balance: sql`${cashAccountBalances.balance} + ${entry.amount}`,
          updatedAt: new Date(),
        },
      });
    if (!row) {
      throw new Error('cash entry was not written');
    }
    return row;
  }

  /** Lines of a session, oldest first. */
  sessionEntries(sessionId: string, executor: Executor = this.db): Promise<CashEntryRow[]> {
    return executor
      .select()
      .from(cashEntries)
      .where(eq(cashEntries.cashSessionId, sessionId))
      .orderBy(asc(cashEntries.occurredAt), asc(cashEntries.id));
  }

  /**
   * The session money taken or given back is booked to. Online: the open session of the device,
   * required (`409 CASH_SESSION_REQUIRED`). Offline: the session named by the command when it is
   * the device's, else the open one; without any, the money is still recorded and flagged.
   */
  async sessionForMoney(
    tx: Executor,
    context: CommandContext,
    deviceId: string,
    sessionId: string | null | undefined,
  ): Promise<CashSessionRow | undefined> {
    const named = sessionId ? await this.findSession(sessionId, tx) : undefined;
    const session = named?.deviceId === deviceId ? named : await this.findOpenSession(deviceId, tx);
    if (!session || (context.mode === 'online' && session.status !== 'open')) {
      violation(context, new AppError('CASH_SESSION_REQUIRED', 'No open cashier session'));
    }
    if (session?.status === 'approved') {
      // 14: a command of an approved session arrived late; it is booked outside the session.
      violation(context, new AppError('CASH_SESSION_APPROVED', 'The session is already approved'));
    }
    return session;
  }

  /** The session a line is booked to: none once the session is approved (14). */
  bookingSessionId(session: CashSessionRow | undefined): string | null {
    return session && session.status !== 'approved' ? session.id : null;
  }
}
