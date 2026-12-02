import { buildCashMovementDocument, buildShiftReportDocument } from '@fnb/pos-core';

import { DEFAULT_PAPER, methodName, storeInfo } from '../printing/documents';
import { createPrintText } from '../printing/print-text';

import type { ShiftSummary } from './shift-actions';
import type { LocalShift, ShiftMovement } from './shift-store';
import type { SyncSnapshot } from '@fnb/contract';
import type { PaperSettings, PrintDocument } from '@fnb/pos-core';

/** The shift report, provisional while open (CASH-07, PRINT-26). */
export function shiftReportDocument(
  shift: LocalShift,
  summary: ShiftSummary,
  options: {
    snapshot: SyncSnapshot | null;
    cashierName: string;
    deviceName: string;
    /** False without `cash.view_expected`: the expected cash is not printed (D-47). */
    canViewExpected: boolean;
    paper?: PaperSettings;
    now?: Date;
  },
): PrintDocument {
  return buildShiftReportDocument(
    {
      store: storeInfo(options.snapshot),
      sessionCode: shift.code,
      cashierName: options.cashierName,
      deviceName: options.deviceName,
      openedAt: shift.openedAt,
      closedAt: shift.closedAt,
      printedAt: (options.now ?? new Date()).toISOString(),
      orderCount: summary.orderCount,
      revenue: summary.revenue,
      revenueByMethod: summary.byMethod.map((item) => ({
        method: methodName(item.method),
        amount: item.amount,
      })),
      discountTotal: 0,
      voidCount: 0,
      voidTotal: 0,
      refundTotal: summary.cashRefunds,
      openingCash: shift.openingFloat ?? 0,
      cashSales: summary.cashSales,
      cashTips: summary.cashTips,
      cashRefunds: summary.cashRefunds,
      payIns: summary.payIns,
      payOuts: summary.payOuts,
      expectedCash: options.canViewExpected ? summary.expectedCash : null,
      countedCash: shift.countedAmount,
      note: shift.note,
    },
    options.paper ?? DEFAULT_PAPER,
    createPrintText('vi', options.snapshot?.settings.timezone),
  );
}

/** The slip of a pay-in or pay-out (CASH-04, PRINT-20). */
export function movementDocument(
  movement: ShiftMovement,
  options: {
    snapshot: SyncSnapshot | null;
    deviceName: string;
    approverName: string | null;
    paper?: PaperSettings;
  },
): PrintDocument {
  return buildCashMovementDocument(
    {
      kind: movement.kind,
      store: storeInfo(options.snapshot),
      slipNumber: movement.code,
      createdAt: movement.at,
      cashierName: movement.byName,
      deviceName: options.deviceName,
      approvedBy: options.approverName,
      reason: movement.reason,
      amount: movement.amount,
    },
    options.paper ?? DEFAULT_PAPER,
    createPrintText('vi', options.snapshot?.settings.timezone),
  );
}
