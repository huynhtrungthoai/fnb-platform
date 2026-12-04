import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { resolveLocale } from '@fnb/i18n';
import { printDocumentToText } from '@fnb/pos-core';
import {
  ActionBar,
  Button,
  Can,
  Dialog,
  EmptyState,
  Money,
  QueueNumber,
  ReceiptPreview,
  Skeleton,
} from '@fnb/ui-pos';

import { useStore } from '../../lib/store';
import { useReprint } from '../orders/use-reprint';
import { billDocument, DEFAULT_PAPER, methodName } from '../printing/documents';
import { kitchenSummary } from '../printing/kitchen-tickets';
import { PosScreen } from '../shell/pos-screen';
import { snapshotStore } from '../sync/snapshot-store';
import { getLocalOrder } from './order-history';
import { formatQueueNumber } from './queue-number';
import { fetchServerQueueNumber } from './server-queue-number';

import type { LocalOrder } from './order-history';

export interface PaidPageProps {
  orderId: string;
}

/** Paid: the call number, change and the receipt (POS-09, mockup `pos-paid`). */
export function PaidPage({ orderId }: PaidPageProps) {
  const { t, i18n } = useTranslation('pos');
  const locale = i18n.language === 'en' ? 'en' : 'vi';
  const navigate = useNavigate();
  const snapshot = useStore(snapshotStore);
  const [order, setOrder] = useState<LocalOrder | null | undefined>(undefined);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const reprinter = useReprint((next) => {
    setOrder(next);
    setIsPreviewOpen(true);
  });

  useEffect(() => {
    let isActive = true;
    void (async () => {
      const local = await getLocalOrder(orderId);
      if (!isActive) {
        return;
      }
      setOrder(local);
      if (local?.queueNumber === null) {
        const withNumber = await fetchServerQueueNumber(local);
        if (isActive) {
          setOrder(withNumber);
        }
      }
    })();
    return () => {
      isActive = false;
    };
  }, [orderId]);

  const stations = order ? kitchenSummary(order, snapshot, resolveLocale(i18n.language)) : [];

  const newOrder = () => {
    void navigate({ to: '/sale' });
  };

  if (order === undefined) {
    return (
      <PosScreen>
        <Skeleton shape="rect" />
      </PosScreen>
    );
  }
  if (order === null) {
    return (
      <PosScreen>
        <EmptyState
          title={t('paid.notFound')}
          action={<Button onClick={newOrder}>{t('paid.newOrder')}</Button>}
        />
      </PosScreen>
    );
  }

  const cash = order.payments.filter((payment) => payment.method === 'cash');
  const tendered = cash.reduce((sum, payment) => sum + (payment.tendered ?? 0), 0);
  const change = cash.reduce((sum, payment) => sum + payment.change, 0);
  const collected = order.payments.reduce(
    (sum, payment) => sum + payment.amount + payment.roundingAmount,
    0,
  );
  const queue = formatQueueNumber(order.queueNumber, order.queuePrefix);

  return (
    <PosScreen
      actionBar={
        <ActionBar
          start={
            <Can permission="order.view">
              <Button
                icon="printer"
                onClick={() => {
                  reprinter.reprint(order);
                }}
              >
                {t('paid.reprint')}
              </Button>
            </Can>
          }
          end={
            <Button variant="primary" icon="plus" onClick={newOrder}>
              {t('paid.newOrder')}
            </Button>
          }
        />
      }
    >
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-4 text-center">
        <p className="text-success-text text-xl font-semibold">
          {t('paid.collected', {
            methods: [
              ...new Set(order.payments.map((payment) => methodName(payment.method, locale))),
            ].join(', '),
          })}{' '}
          <Money amount={collected} />
        </p>
        {queue ? (
          <QueueNumber value={queue} label={t('paid.queueLabel')} />
        ) : (
          <p className="text-text-muted">{t('paid.queuePending')}</p>
        )}
        <p className="text-text-muted">
          {t(`sale.orderTypes.${order.orderType}`)} · {order.invoiceNumber}
        </p>
        {cash.length > 0 ? (
          <div className="flex gap-8 text-xl">
            <span>
              {t('payment.tendered')}: <Money amount={tendered} />
            </span>
            <span className="font-bold">
              {t('payment.change')}: <Money amount={change} />
            </span>
          </div>
        ) : null}
        <p className="text-text-muted">
          {stations.length > 0
            ? t('paid.kitchenTo', {
                stations: stations
                  .map((station) =>
                    t('paid.kitchenStation', { name: station.name, count: station.count }),
                  )
                  .join(', '),
              })
            : (snapshot?.kitchen.stations.length ?? 0) > 0
              ? t('paid.kitchenNone')
              : t('paid.kitchenSent')}
        </p>
      </div>
      <Dialog
        open={isPreviewOpen}
        onClose={() => {
          setIsPreviewOpen(false);
        }}
        title={t('paid.receipt')}
        size="md"
      >
        <ReceiptPreview
          paper={DEFAULT_PAPER.paper}
          text={printDocumentToText(
            billDocument(order, {
              kind: 'bill',
              snapshot,
              cashierName: order.cashierName,
              reprintCount: order.reprintCount,
            }),
          )}
        />
      </Dialog>
      {reprinter.dialog}
    </PosScreen>
  );
}
