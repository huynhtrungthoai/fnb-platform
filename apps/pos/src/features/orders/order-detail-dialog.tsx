import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { localize, resolveLocale } from '@fnb/i18n';
import { printDocumentToText } from '@fnb/pos-core';
import {
  Button,
  Can,
  DangerButton,
  DateTime,
  Dialog,
  Money,
  ReceiptPreview,
  toast,
} from '@fnb/ui-pos';

import { networkStore } from '../../lib/network';
import { useStore } from '../../lib/store';
import { DocumentCode } from '../../shared-components/document-code';
import { saveLocalOrder } from '../payment/order-history';
import { formatQueueNumber } from '../payment/queue-number';
import { billDocument, DEFAULT_PAPER, methodName } from '../printing/documents';
import { announceKitchenPrint } from '../printing/kitchen-print-toast';
import { printKitchenTickets } from '../printing/kitchen-tickets';
import { lineDetails } from '../sale/cart-panel';
import { draftTotals } from '../sale/draft-store';
import { isFinalCode } from '../sync/document-codes';
import { snapshotStore } from '../sync/snapshot-store';
import { canRefund, giveRefund, refundsElsewhere, refundTargetOfOwn, settleRefund } from './refund';
import { RefundDialog } from './refund-dialog';
import { useReprint } from './use-reprint';
import { useServerOrder } from './use-server-order';

import type { LocalOrder } from '../payment/order-history';

export interface OrderDetailDialogProps {
  order: LocalOrder;
  onClose: () => void;
  onChanged: (order: LocalOrder) => void;
}

/**
 * An order of this device: lines, money, payments and reprint (POS-41, mockup `pos-order-detail`).
 * Online, the server's copy is read too (D-62): refunds another device gave are shown and the
 * refund offers only what is left; it is read again before the refund opens and is confirmed.
 */
export function OrderDetailDialog({ order, onClose, onChanged }: OrderDetailDialogProps) {
  const { t, i18n } = useTranslation('pos');
  const locale = resolveLocale(i18n.language);
  const snapshot = useStore(snapshotStore);
  const [preview, setPreview] = useState<LocalOrder | null>(null);
  const [isRefunding, setRefunding] = useState(false);
  const [isOpening, setOpening] = useState(false);
  const isOnline = useStore(networkStore) === 'online';
  const server = useServerOrder(order.id, isOnline);
  const reprinter = useReprint((next) => {
    onChanged(next);
    setPreview(next);
  });
  const totals = draftTotals(order, snapshot);
  const queue = formatQueueNumber(order.queueNumber, order.queuePrefix);
  const target = refundTargetOfOwn(order, snapshot, server.state);
  const elsewhere = refundsElsewhere(order, server.state?.refunds ?? null);

  /** KDS-14: the kitchen tickets again, marked as a copy; no permission, like a test print. */
  const reprintKitchen = async () => {
    const next = { ...order, kitchenReprintCount: order.kitchenReprintCount + 1 };
    await saveLocalOrder(next);
    onChanged(next);
    const result = await printKitchenTickets(next, {
      snapshot,
      isOffline: !isOnline,
      reprintCount: next.kitchenReprintCount,
    });
    announceKitchenPrint(result, t);
    if (result.printed.length > 0) {
      toast({ tone: 'info', message: t('orders.kitchenReprinted') });
    }
  };

  /** The target from the server's copy read now; offline, the device's own figures. */
  const refreshTarget = async () =>
    refundTargetOfOwn(order, snapshot, isOnline ? await server.reload() : null);

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('orders.detailTitle', { number: order.invoiceNumber ?? '' })}
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>{t('orders.close')}</Button>
          {/* `order.refund` is approvable: without it a manager approves on the spot (M3-39). */}
          {canRefund(target) ? (
            <Can permission="order.view">
              <DangerButton
                icon="retry"
                loading={isOpening}
                onClick={() => {
                  setOpening(true);
                  void (async () => {
                    // D-62: read the order again first, another device may have refunded it.
                    await refreshTarget();
                    setOpening(false);
                    setRefunding(true);
                  })();
                }}
              >
                {t('refund.action')}
              </DangerButton>
            </Can>
          ) : null}
          {order.kitchenTickets.length > 0 ? (
            <Button
              icon="printer"
              onClick={() => {
                void reprintKitchen();
              }}
            >
              {t('orders.reprintKitchen')}
            </Button>
          ) : null}
          {/* `order.reprint` is approvable: without it a manager approves on the spot. */}
          <Can permission="order.view">
            <Button
              icon="printer"
              onClick={() => {
                reprinter.reprint(order);
              }}
            >
              {t('orders.reprint')}
            </Button>
          </Can>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-text-muted">
          {queue ? `#${queue} · ` : ''}
          {t(`sale.orderTypes.${order.orderType}`)} · <DateTime value={order.paidAt} /> ·{' '}
          {order.cashierName}
        </p>
        {order.customerName || order.customerPhone ? (
          <p>{[order.customerName, order.customerPhone].filter(Boolean).join(' · ')}</p>
        ) : null}
        <ul className="flex flex-col gap-2">
          {order.cart.lines.map((line) => {
            const amounts = totals.lines.find((item) => item.lineId === line.id);
            const details = lineDetails(line, locale);
            return (
              <li key={line.id} className="border-border flex justify-between gap-3 border-b pb-2">
                <span className="flex flex-col">
                  <span className="font-semibold">
                    {line.quantity} × {localize(line.name, locale)}
                  </span>
                  {details ? <span className="text-text-muted text-sm">{details}</span> : null}
                  {line.note ? (
                    <span className="text-text-muted text-sm italic">{line.note}</span>
                  ) : null}
                </span>
                <Money amount={amounts?.net ?? 0} />
              </li>
            );
          })}
        </ul>
        <div className="flex justify-between text-xl font-bold">
          <span>{t('sale.total')}</span>
          <Money amount={order.total} />
        </div>
        <ul aria-label={t('payment.parts')} className="flex flex-col gap-1">
          {order.payments.map((payment) => (
            <li key={payment.id} className="text-text-muted flex justify-between">
              <span>{methodName(payment.method, locale)}</span>
              <Money amount={payment.amount + payment.roundingAmount} />
            </li>
          ))}
        </ul>
        {order.refunds.length + elsewhere.length > 0 ? (
          <section aria-label={t('refund.listTitle')} className="flex flex-col gap-2">
            <h3 className="font-semibold">{t('refund.listTitle')}</h3>
            <ul className="flex flex-col gap-2">
              {order.refunds.map((refund) => (
                <li key={refund.id} className="flex flex-col gap-1">
                  <span className="flex justify-between gap-3">
                    <span>{refund.isFull ? t('refund.full') : t('refund.lines')}</span>
                    <Money amount={-refund.amount} />
                  </span>
                  {refund.code ? (
                    <DocumentCode code={refund.code} isProvisional={!isFinalCode(refund.code)} />
                  ) : null}
                  <span className="text-text-muted text-sm">
                    <DateTime value={refund.at} /> · {refund.reason}
                    {refund.approverName
                      ? ` · ${t('refund.approvedBy', { name: refund.approverName })}`
                      : ''}
                  </span>
                </li>
              ))}
              {elsewhere.map((refund) => (
                <li key={refund.id} className="flex flex-col gap-1">
                  <span className="flex justify-between gap-3">
                    <span>{refund.isFull ? t('refund.full') : t('refund.lines')}</span>
                    <Money amount={-refund.amount} />
                  </span>
                  <DocumentCode code={refund.code} isProvisional={false} />
                  <span className="text-text-muted text-sm">
                    <DateTime value={refund.occurredAt} /> · {refund.reason} ·{' '}
                    {t('refund.otherDevice')}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
      {isRefunding ? (
        <RefundDialog
          target={target}
          refresh={refreshTarget}
          give={async (request, context) => {
            // D-62: online, the server answers before the cash is given and may refuse it.
            const online = { ...context, isOnline: networkStore.get() === 'online' };
            const saved = await giveRefund(order, request, online);
            const id = saved.refunds.at(-1)?.id ?? '';
            const settled = await settleRefund(saved, id, online);
            onChanged(settled.order);
            return settled.outcome;
          }}
          onClose={() => {
            setRefunding(false);
          }}
        />
      ) : null}
      {preview ? (
        <Dialog
          open
          onClose={() => {
            setPreview(null);
          }}
          title={t('orders.reprint')}
          size="md"
        >
          <ReceiptPreview
            paper={DEFAULT_PAPER.paper}
            text={printDocumentToText(
              billDocument(preview, {
                kind: 'bill',
                snapshot,
                cashierName: preview.cashierName,
                reprintCount: preview.reprintCount,
              }),
            )}
          />
        </Dialog>
      ) : null}
      {reprinter.dialog}
    </Dialog>
  );
}
