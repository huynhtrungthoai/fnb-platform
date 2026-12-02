import { Module } from '@nestjs/common';

import { CashLedgerService } from './cash-ledger.service.js';

/** Cashier sessions, funds and the cash book (plans/14-cash.md). */
@Module({
  providers: [CashLedgerService],
  exports: [CashLedgerService],
})
export class CashModule {}
