import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { localize, resolveLocale } from '@fnb/i18n';
import { printDocumentToText } from '@fnb/pos-core';
import { Button, Can, DangerButton, DateTime, Dialog, Money, ReceiptPreview } from '@fnb/ui-pos';

import { useStore } from '../../lib/store';
import { DocumentCode } from '../../shared-components/document-code';
import { formatQueueNumber } from '../payment/queue-number';
import { billDocument, DEFAULT_PAPER, methodName } from '../printing/documents';
import { lineDetails } from '../sale/cart-panel';
import { draftTotals } from '../sale/draft-store';
import { isFinalCode } from '../sync/document-codes';
import { snapshotStore } from '../sync/snapshot-store';
import { canRefund, giveRefund, refundTargetOfLocal, settleRefundCode } from './refund';
import { RefundDialog } from './refund-dialog';
import { useReprint } from './use-reprint';

import type { LocalOrder } from '../payment/order-history';

export interface OrderDetailDialogProps {
  order: LocalOrder;
  onClose: () => void;
  onChanged: (order: LocalOrder) => void;
}

/** An order of this device: lines, money, payments and reprint (POS-41, mockup `pos-order-detail`). */
export function OrderDetailDialog({ order, onClose, onChanged }: OrderDetailDialogProps) {
  const { t, i18n } = useTranslation('pos');
  const locale = resolveLocale(i18n.language);
  const snapshot = useStore(snapshotStore);
  const [preview, setPreview] = useState<LocalOrder | null>(null);
  const [isRefunding, setRefunding] = useState(false);
  const reprinter = useReprint((next) => {
    onChanged(next);
    setPreview(next);
  });
  const totals = draftTotals(order, snapshot);
  const queue = formatQueueNumber(order.queueNumber, order.queuePrefix);
  const target = refundTargetOfLocal(order, snapshot);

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
                onClick={() => {
                  setRefunding(true);
                }}
              >
                {t('refund.action')}
              </DangerButton>
            </Can>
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
        {order.refunds.length > 0 ? (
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
            </ul>
          </section>
        ) : null}
      </div>
      {isRefunding ? (
        <RefundDialog
          target={target}
          give={async (request, context) => {
            const saved = await giveRefund(order, request, context);
            const id = saved.refunds.at(-1)?.id;
            const next = await settleRefundCode(saved);
            onChanged(next);
            return next.refunds.find((refund) => refund.id === id) ?? null;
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
