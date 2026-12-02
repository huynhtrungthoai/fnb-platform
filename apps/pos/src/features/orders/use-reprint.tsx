import { useTranslation } from 'react-i18next';

import { useStore } from '../../lib/store';
import { useApproval } from '../approval/use-approval';
import { billDocument } from '../printing/documents';
import { recordReprint } from '../printing/print-records';
import { announcePrint } from '../printing/print-toast';
import { printOnReceiptPrinter } from '../printing/printing';
import { sessionStore } from '../session/session-store';
import { snapshotStore } from '../sync/snapshot-store';
import { markReprinted } from './reprint';

import type { LocalOrder } from '../payment/order-history';

/**
 * Reprints the bill of a paid order (PRINT-24): needs `order.reprint`, otherwise a manager
 * approves on the spot (approvable, 06 section 4.3). The copy is marked "BẢN IN LẠI (lần n)",
 * goes to the receipt printer and is recorded on the server through the outbox (D-53).
 */
export function useReprint(onReprinted: (order: LocalOrder) => void) {
  const { t } = useTranslation('pos');
  const session = useStore(sessionStore);
  const snapshot = useStore(snapshotStore);
  const approval = useApproval();

  const reprint = (order: LocalOrder) => {
    const reason = t('printing.reprintReason');
    approval.request({ permission: 'order.reprint' }, reason, (approverUserId) => {
      void markReprinted(order).then(async (next) => {
        onReprinted(next);
        announcePrint(
          await printOnReceiptPrinter('bill', (paper) =>
            billDocument(next, {
              kind: 'bill',
              snapshot,
              cashierName: next.cashierName,
              paper,
              reprintCount: next.reprintCount,
            }),
          ),
          t,
        );
        if (session) {
          await recordReprint(next.id, next.reprintCount, {
            actorUserId: session.userId,
            approval: approverUserId ? { approverUserId, reason } : null,
          });
        }
      });
    });
  };

  return { reprint, dialog: approval.dialog };
}
