import { Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';

import {
  cashAccountSchema,
  cashBookQuerySchema,
  cashBookSchema,
  cashCategorySchema,
  cashEntrySchema,
  createCashAccountSchema,
  createCashCategorySchema,
  createCashVoucherSchema,
  updateCashAccountSchema,
  updateCashCategorySchema,
  voidCashVoucherSchema,
} from '@fnb/contract';

import {
  Auth,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { CashbookService } from './cashbook.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  CashAccount,
  CashBook,
  CashBookQuery,
  CashCategory,
  CashEntry,
  CreateCashAccount,
  CreateCashCategory,
  CreateCashVoucher,
  UpdateCashAccount,
  UpdateCashCategory,
  VoidCashVoucher,
} from '@fnb/contract';

const callerOf = (auth: AuthContext) => ({ userId: auth.userId, branchId: requireBranchId(auth) });

/** The cash book on Admin (CASH-20 → 26). The branch comes from `X-Branch-Id`. */
@Controller()
export class CashbookController {
  constructor(private readonly cashbook: CashbookService) {}

  @RequirePermission('cashbook.view')
  @ZResponse(cashAccountSchema.array(), { summary: 'Funds of the branch with balances (CASH-22)' })
  @Get('cash-accounts')
  accounts(@Auth() auth: AuthContext): Promise<CashAccount[]> {
    return this.cashbook.accounts(requireBranchId(auth));
  }

  @RequirePermission('cashbook.manage_accounts')
  @Audited('cash_account.create')
  @ZResponse(cashAccountSchema)
  @Post('cash-accounts')
  createAccount(
    @Auth() auth: AuthContext,
    @ZBody(createCashAccountSchema) body: CreateCashAccount,
  ): Promise<CashAccount> {
    return this.cashbook.createAccount(callerOf(auth), body);
  }

  @RequirePermission('cashbook.manage_accounts')
  @Audited('cash_account.update')
  @ZResponse(cashAccountSchema)
  @Patch('cash-accounts/:id')
  updateAccount(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(updateCashAccountSchema) body: UpdateCashAccount,
  ): Promise<CashAccount> {
    return this.cashbook.updateAccount(callerOf(auth), id, body);
  }

  @RequirePermission('cashbook.view')
  @ZResponse(cashCategorySchema.array(), {
    summary: 'Categories of receipts and payments (CASH-21)',
  })
  @Get('cash-categories')
  categories(): Promise<CashCategory[]> {
    return this.cashbook.categories();
  }

  @RequirePermission('cashbook.manage_accounts')
  @Audited('cash_category.create')
  @ZResponse(cashCategorySchema)
  @Post('cash-categories')
  createCategory(
    @Auth() auth: AuthContext,
    @ZBody(createCashCategorySchema) body: CreateCashCategory,
  ): Promise<CashCategory> {
    return this.cashbook.createCategory(auth.userId, body);
  }

  @RequirePermission('cashbook.manage_accounts')
  @Audited('cash_category.update')
  @ZResponse(cashCategorySchema)
  @Patch('cash-categories/:id')
  updateCategory(
    @UuidParam() id: string,
    @ZBody(updateCashCategorySchema) body: UpdateCashCategory,
  ): Promise<CashCategory> {
    return this.cashbook.updateCategory(id, body);
  }

  @RequirePermission('cashbook.create')
  @Audited('cash_voucher.create')
  @ZResponse(cashEntrySchema.array(), { summary: 'Receipt, payment or transfer (CASH-20, 23)' })
  @Post('cash-vouchers')
  createVoucher(
    @Auth() auth: AuthContext,
    @ZBody(createCashVoucherSchema) body: CreateCashVoucher,
  ): Promise<CashEntry[]> {
    return this.cashbook.createVoucher(callerOf(auth), body);
  }

  @RequirePermission('cashbook.void')
  @Audited('cash_voucher.void')
  @ZResponse(cashEntrySchema.array(), { summary: 'Cancel a voucher with reversal lines (CASH-26)' })
  @HttpCode(200)
  @Post('cash-vouchers/:id/void')
  voidVoucher(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(voidCashVoucherSchema) body: VoidCashVoucher,
  ): Promise<CashEntry[]> {
    return this.cashbook.voidVoucher(callerOf(auth), id, body);
  }

  @RequirePermission('cashbook.view')
  @ZResponse(cashBookSchema, { summary: 'Book of a fund over business days (CASH-25)' })
  @Get('cash-book')
  book(
    @Auth() auth: AuthContext,
    @ZQuery(cashBookQuerySchema) query: CashBookQuery,
  ): Promise<CashBook> {
    return this.cashbook.book(requireBranchId(auth), query);
  }
}
