import { getLineRefundAmount } from './totals.js';

/** A line of a paid order as far as a refund is concerned. */
export interface RefundableLine {
  lineId: string;
  /** What the line cost, discounts included (`LineTotals.total`, the server's `line_total`). */
  total: number;
  quantity: number;
  /** Quantity already given back by earlier refunds. */
  refundedQuantity: number;
}

/** One line of a planned refund. */
export interface RefundPlanLine {
  lineId: string;
  quantity: number;
  amount: number;
}

/** What a refund gives back, as the server will compute it (15 "Hoàn tiền", PAY-22). */
export interface RefundPlan {
  isFull: boolean;
  lines: RefundPlanLine[];
  /** Money given back. */
  amount: number;
  /** Money of the order still refundable before this refund: paid minus refunded. */
  left: number;
}

/**
 * Plans a refund of a paid order (POS-23, PAY-22) the way `POST /orders/:id/refunds` computes it:
 *  - `selection: null` is a full refund: every line's remaining quantity, and all the money still
 *    paid (surcharges and service charge included);
 *  - otherwise each picked line gives back its share (`getLineRefundAmount`), quantities above
 *    what is left on a line are cut to it.
 * The amount is never above `left`; cash rounding is never refunded.
 */
export function planRefund(input: {
  lines: readonly RefundableLine[];
  paidAmount: number;
  refundedAmount: number;
  selection: readonly { lineId: string; quantity: number }[] | null;
}): RefundPlan {
  const left = Math.max(input.paidAmount - input.refundedAmount, 0);
  const wanted =
    input.selection ??
    input.lines.map((line) => ({
      lineId: line.lineId,
      quantity: line.quantity - line.refundedQuantity,
    }));
  const lines = wanted.flatMap((pick) => {
    const line = input.lines.find((row) => row.lineId === pick.lineId);
    if (!line) {
      return [];
    }
    const quantity = Math.min(Math.max(pick.quantity, 0), line.quantity - line.refundedQuantity);
    if (quantity <= 0) {
      return [];
    }
    return [
      {
        lineId: line.lineId,
        quantity,
        amount: getLineRefundAmount(line, line.quantity, line.refundedQuantity, quantity),
      },
    ];
  });
  const isFull = input.selection === null;
  const amount = isFull ? left : lines.reduce((sum, line) => sum + line.amount, 0);
  return { isFull, lines, amount: Math.min(amount, left), left };
}
