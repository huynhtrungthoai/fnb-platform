import { Controller, Get, Headers, HttpCode, Post } from '@nestjs/common';

import {
  APPROVAL_HEADER,
  approveCashSessionSchema,
  carryOverResultSchema,
  cashMovementSchema,
  cashSessionListQuerySchema,
  cashSessionReportSchema,
  cashSessionListItemSchema,
  closeCashSessionSchema,
  currentCashSessionSchema,
  openCashSessionSchema,
} from '@fnb/contract';

import { onlineContext } from '../../common/commands/command-context.js';
import {
  Auth,
  Authenticated,
  RequirePermission,
  requireBranchId,
} from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZQuery, ZResponse } from '../../common/zod/zod.decorators.js';
import { CashSessionsService } from './cash-sessions.service.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { Paginated } from '../../common/http/pagination.js';
import type {
  ApproveCashSession,
  CarryOverResult,
  CashMovement,
  CashSessionListItem,
  CashSessionListQuery,
  CashSessionReport,
  CloseCashSession,
  OpenCashSession,
} from '@fnb/contract';

const contextOf = (auth: AuthContext, approvalToken?: string): CommandContext =>
  onlineContext(auth, requireBranchId(auth), approvalToken ? { approvalToken } : {});

/** Cashier sessions (CASH-01 → 10). Opening, moving and closing happen on the POS device. */
@Controller('cash-sessions')
export class CashSessionsController {
  constructor(private readonly sessions: CashSessionsService) {}

  @RequirePermission('cash.open_session')
  @ZResponse(cashSessionReportSchema, { summary: 'Open the session of this device (CASH-01)' })
  @Post()
  open(
    @Auth() auth: AuthContext,
    @ZBody(openCashSessionSchema) body: OpenCashSession,
  ): Promise<CashSessionReport> {
    return this.sessions.open(contextOf(auth), body);
  }

  /** Every staff member on the device sees whether a session is open (status bar, CASH-03). */
  @Authenticated()
  @ZResponse(currentCashSessionSchema, { summary: 'Open session of this device, or null' })
  @Get('current')
  current(@Auth() auth: AuthContext): Promise<CashSessionReport | null> {
    return this.sessions.current(contextOf(auth));
  }

  @RequirePermission('cash.pay_in_out')
  @ZResponse(cashSessionReportSchema, { summary: 'Put cash in or take it out (CASH-04)' })
  @Post(':id/movements')
  move(
    @Auth() auth: AuthContext,
    @Headers(APPROVAL_HEADER) approval: string | undefined,
    @UuidParam() id: string,
    @ZBody(cashMovementSchema) body: CashMovement,
  ): Promise<CashSessionReport> {
    return this.sessions.move(contextOf(auth, approval), id, body);
  }

  @RequirePermission('cash.carry_over_orders')
  @ZResponse(carryOverResultSchema, { summary: 'Move unpaid orders to the next session (CASH-08)' })
  @HttpCode(200)
  @Post(':id/carry-over')
  carryOver(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<CarryOverResult> {
    return this.sessions.carryOver(contextOf(auth), id);
  }

  @RequirePermission('cash.close_session')
  @ZResponse(cashSessionReportSchema, { summary: 'Count the drawer and close (CASH-05 → 08)' })
  @HttpCode(200)
  @Post(':id/close')
  close(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(closeCashSessionSchema) body: CloseCashSession,
  ): Promise<CashSessionReport> {
    return this.sessions.close(contextOf(auth), id, body);
  }

  @RequirePermission('cash.approve_session')
  @ZResponse(cashSessionReportSchema, { summary: 'Approve a closed session (CASH-09)' })
  @HttpCode(200)
  @Post(':id/approve')
  approve(
    @Auth() auth: AuthContext,
    @UuidParam() id: string,
    @ZBody(approveCashSessionSchema) body: ApproveCashSession,
  ): Promise<CashSessionReport> {
    return this.sessions.approve(contextOf(auth), id, body);
  }

  @RequirePermission('cash.approve_session')
  @ZResponse(cashSessionListItemSchema, {
    isPage: true,
    summary: 'Sessions of the branch (CASH-09)',
  })
  @Get()
  list(
    @Auth() auth: AuthContext,
    @ZQuery(cashSessionListQuerySchema) query: CashSessionListQuery,
  ): Promise<Paginated<CashSessionListItem>> {
    return this.sessions.list(contextOf(auth), query);
  }

  @RequirePermission('cash.view_expected')
  @ZResponse(cashSessionReportSchema, {
    summary: 'Report of a session with expected cash (CASH-07)',
  })
  @Get(':id')
  get(@Auth() auth: AuthContext, @UuidParam() id: string): Promise<CashSessionReport> {
    return this.sessions.get(contextOf(auth), id);
  }
}
