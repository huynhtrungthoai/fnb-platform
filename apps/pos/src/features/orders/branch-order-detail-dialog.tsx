import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useOrder, useOrderRefunds } from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  Can,
  DangerButton,
  DateTime,
  Dialog,
  ErrorState,
  Money,
  Skeleton,
} from '@fnb/ui-pos';

import { networkStore } from '../../lib/network';
import { useStore } from '../../lib/store';
import { DocumentCode } from '../../shared-components/document-code';
import { formatQueueNumber } from '../payment/queue-number';
import { lineDetails } from '../sale/cart-panel';
import { canRefund, giveBranchRefund, refundTargetOfServer } from './refund';
import { RefundDialog } from './refund-dialog';

export interface BranchOrderDetailDialogProps {
  orderId: string;
  onClose: () => void;
}

/**
 * An order paid on another device of the branch, read from the server (M3-42, D-60; mockup
 * `pos-order-detail`). Online only: the refund uses the dialog of M3-39 and the cash leaves the
 * drawer of this device's open shift. Offline the refund button is disabled with the reason.
 */
export function BranchOrderDetailDialog({ orderId, onClose }: BranchOrderDetailDialogProps) {
  const { t, i18n } = useTranslation('pos');
  const locale = resolveLocale(i18n.language);
  const network = useStore(networkStore);
  const isOffline = network === 'offline';
  const order = useOrder(orderId);
  const refunds = useOrderRefunds(orderId);
  const [isRefunding, setRefunding] = useState(false);
  const data = order.data ?? null;
  const target = data ? refundTargetOfServer(data) : null;
  const queue = data ? formatQueueNumber(data.queueNumber, data.queuePrefix) : null;

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('orders.detailTitle', { number: data?.invoiceNumber ?? '' })}
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>{t('orders.close')}</Button>
          {/* `order.refund` is approvable: without it a manager approves on the spot (M3-39). */}
          {target && canRefund(target) ? (
            <Can permission="order.view">
              <DangerButton
                icon="retry"
                disabled={isOffline}
                onClick={() => {
                  setRefunding(true);
                }}
              >
                {t('refund.action')}
              </DangerButton>
            </Can>
          ) : null}
        </>
      }
    >
      {order.isPending ? (
        <Skeleton shape="rect" />
      ) : order.isError || !data ? (
        <ErrorState onRetry={() => void order.refetch()} />
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-text-muted">
            {queue ? `#${queue} · ` : ''}
            {t(`sale.orderTypes.${data.orderType}`)} ·{' '}
            <DateTime value={data.paidAt ?? data.occurredAt} />
          </p>
          <p className="text-text-muted text-sm">{t('orders.otherDevice')}</p>
          {isOffline ? (
            <p role="alert" className="text-danger-text">
              {t('refund.needsNetwork')}
            </p>
          ) : null}
          {data.customerName || data.customerPhone ? (
            <p>{[data.customerName, data.customerPhone].filter(Boolean).join(' · ')}</p>
          ) : null}
          <ul className="flex flex-col gap-2">
            {data.lines.map((line) => {
              const details = lineDetails(line, locale);
              return (
                <li
                  key={line.id}
                  className="border-border flex justify-between gap-3 border-b pb-2"
                >
                  <span className="flex flex-col">
                    <span className="font-semibold">
                      {line.quantity} × {localize(line.name, locale)}
                    </span>
                    {details ? <span className="text-text-muted text-sm">{details}</span> : null}
                    {line.refundedQuantity > 0 ? (
                      <span className="text-text-muted text-sm">
                        {t('refund.left', {
                          left: line.quantity - line.refundedQuantity,
                          quantity: line.quantity,
                        })}
                      </span>
                    ) : null}
                  </span>
                  <Money amount={line.lineTotal} />
                </li>
              );
            })}
          </ul>
          <div className="flex justify-between text-xl font-bold">
            <span>{t('sale.total')}</span>
            <Money amount={data.total} />
          </div>
          <div className="text-text-muted flex justify-between">
            <span>{t('orders.paid')}</span>
            <Money amount={data.paidAmount} />
          </div>
          {data.refundedAmount > 0 ? (
            <div className="text-text-muted flex justify-between">
              <span>{t('orders.refunded')}</span>
              <Money amount={-data.refundedAmount} />
            </div>
          ) : null}
          {(refunds.data ?? []).length > 0 ? (
            <section aria-label={t('refund.listTitle')} className="flex flex-col gap-2">
              <h3 className="font-semibold">{t('refund.listTitle')}</h3>
              <ul className="flex flex-col gap-2">
                {(refunds.data ?? []).map((refund) => (
                  <li key={refund.id} className="flex flex-col gap-1">
                    <span className="flex justify-between gap-3">
                      <span>{refund.isFull ? t('refund.full') : t('refund.lines')}</span>
                      <Money amount={-refund.amount} />
                    </span>
                    <DocumentCode code={refund.code} isProvisional={false} />
                    <span className="text-text-muted text-sm">
                      <DateTime value={refund.occurredAt} /> · {refund.reason}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
      {isRefunding && target ? (
        <RefundDialog
          target={target}
          needsNetwork
          give={async (request, context) => {
            const outcome = await giveBranchRefund(target, request, context);
            void order.refetch();
            void refunds.refetch();
            return outcome.status === 'refused' ? null : outcome.refund;
          }}
          onClose={() => {
            setRefunding(false);
          }}
        />
      ) : null}
    </Dialog>
  );
}
