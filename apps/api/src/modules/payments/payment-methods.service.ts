import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';

import { PAYMENT_METHODS } from '@fnb/contract';

import { AppError } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { CashLedgerService } from '../cash/cash-ledger.service.js';
import { branchPaymentMethods } from './schema.js';

import type { Database } from '../../db/database.js';
import type { BranchPaymentMethod, PaymentMethod, UpdateBranchPaymentMethod } from '@fnb/contract';

const invalid = (path: string, rule: string, message: string): AppError =>
  new AppError('VALIDATION_FAILED', message, { issues: [{ path, rule }] });

/**
 * Payment methods of a branch (PAY-01, 02; M3-29): on or off, and the fund other than cash
 * goes to (cash always goes to the drawer of the session). No row means on, default fund.
 * The POS reads them from its snapshot.
 */
@Injectable()
export class PaymentMethodsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly ledger: CashLedgerService,
    private readonly audit: AuditService,
  ) {}

  async list(branchId: string): Promise<BranchPaymentMethod[]> {
    const rows = await this.db
      .select()
      .from(branchPaymentMethods)
      .where(eq(branchPaymentMethods.branchId, branchId));
    const byMethod = new Map(rows.map((row) => [row.method, row]));
    return PAYMENT_METHODS.map((method) => ({
      method,
      isEnabled: byMethod.get(method)?.isEnabled ?? true,
      cashAccountId: byMethod.get(method)?.cashAccountId ?? null,
    }));
  }

  async update(
    branchId: string,
    method: PaymentMethod,
    input: UpdateBranchPaymentMethod,
  ): Promise<BranchPaymentMethod> {
    if (input.cashAccountId) {
      if (method === 'cash') {
        throw invalid('cashAccountId', 'cash_drawer', 'Cash always goes to the drawer');
      }
      const account = await this.ledger.findAccount(input.cashAccountId);
      if (account?.branchId !== branchId || account.kind === 'drawer') {
        throw invalid('cashAccountId', 'not_found', 'Pick a safe or bank fund of the branch');
      }
    }
    const before = (await this.list(branchId)).find((row) => row.method === method);
    await this.db
      .insert(branchPaymentMethods)
      .values({ branchId, method, ...input })
      .onConflictDoUpdate({
        target: [branchPaymentMethods.branchId, branchPaymentMethods.method],
        set: { ...input, updatedAt: new Date() },
      });
    const after = { method, ...input };
    this.audit.describe({
      entityType: 'payment_method',
      entityId: method,
      before,
      after,
      branchId,
    });
    return after;
  }
}
