import { useTranslation } from 'react-i18next';

import {
  isApiError,
  useOrder,
  useOrderEvents,
  useOrderPayments,
  useOrderRefunds,
  useRefundStockReturns,
} from '@fnb/api-client';
import { formatDate, formatDateTime, localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Money,
  PageHeader,
  Skeleton,
} from '@fnb/ui-web';

import { OrderStatusBadge, PaymentStatusBadge, formatQueue } from './order-badges';
import { RefundStockAction } from './refund-stock-action';

import type { Order, OrderEvent } from '@fnb/contract';
import type { ReactNode } from 'react';

export interface OrderDetailPageProps {
  orderId: string;
  onBack: () => void;
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-end">{children}</dd>
    </div>
  );
}

/**
 * BH2 Order detail (POS-41 on Admin): lines as sold, money, payments, refunds and the history
 * with who did and who approved what. Refunds and reprints are done on the POS (D-53), transfer
 * refunds come with M5 (PAY-21); the only action here is giving a refund back to stock (D-59).
 */
export function OrderDetailPage({ orderId, onBack }: OrderDetailPageProps) {
  const { t, i18n } = useTranslation(['sales', 'common', 'errors']);
  const locale = resolveLocale(i18n.language);
  const order = useOrder(orderId);
  const payments = useOrderPayments(orderId);
  const refunds = useOrderRefunds(orderId);
  const stockStates = useRefundStockReturns((refunds.data ?? []).length > 0 ? orderId : null);
  const events = useOrderEvents(orderId);

  if (order.isPending) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton shape="rect" />
        <Skeleton shape="rect" />
      </div>
    );
  }
  if (order.isError) {
    const isMissing = isApiError(order.error) && order.error.status === 404;
    return isMissing ? (
      <EmptyState
        title={t('order.notFound')}
        action={<Button onClick={onBack}>{t('order.back')}</Button>}
      />
    ) : (
      <ErrorState
        onRetry={() => {
          void order.refetch();
        }}
      />
    );
  }
  const data: Order = order.data;
  const queue = formatQueue(data.queueNumber, data.queuePrefix);
  const discount = data.itemDiscount + data.promotionDiscount + data.orderDiscountAmount;
  const title = queue
    ? t('order.titleWithQueue', { queue, number: data.invoiceNumber })
    : t('order.title', { number: data.invoiceNumber });

  const eventText = (event: OrderEvent): string => {
    const base = t(`order.history.types.${event.type}`);
    const extra: string[] = [];
    const kind = event.data?.kind;
    if (event.type === 'printed' && (kind === 'bill' || kind === 'provisional')) {
      extra.push(t(`order.history.printKind.${kind}`));
      if (event.data?.openedDrawer === true) {
        extra.push(t('order.history.drawer'));
      }
    }
    const count = event.data?.reprintCount;
    if (event.type === 'reprinted' && typeof count === 'number') {
      extra.push(t('order.history.reprintCount', { count }));
    }
    if (event.reason) {
      extra.push(event.reason);
    }
    return extra.length > 0 ? `${base}: ${extra.join(' · ')}` : base;
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('crumb') }, { label: t('order.crumb'), onSelect: onBack }]}
        title={title}
        description={t('order.actionsNote')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <PaymentStatusBadge status={data.paymentStatus} />
            <OrderStatusBadge status={data.status} />
          </div>
        }
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <Card title={t('order.items')}>
            <ul aria-label={t('order.itemsLabel')} className="flex flex-col">
              {data.lines.map((line) => (
                <li
                  key={line.id}
                  className="border-border flex items-start justify-between gap-3 border-b py-2"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold">
                      {line.quantity}× {localize(line.name, locale)}
                      {line.variantName ? ` · ${localize(line.variantName, locale)}` : ''}
                    </span>
                    {line.modifiers.length > 0 ? (
                      <span className="text-text-muted text-sm">
                        {line.modifiers
                          .map((modifier) =>
                            modifier.quantity > 1
                              ? `${localize(modifier.name, locale)} ×${modifier.quantity}`
                              : localize(modifier.name, locale),
                          )
                          .join(' · ')}
                      </span>
                    ) : null}
                    {line.note ? (
                      <span className="text-text-muted text-sm">{line.note}</span>
                    ) : null}
                    <span className="flex flex-wrap gap-2">
                      {line.status === 'voided' ? (
                        <Badge tone="danger" icon="x">
                          {t('order.voidedItem')}
                        </Badge>
                      ) : null}
                      {line.refundedQuantity > 0 ? (
                        <Badge tone="info" icon="undo">
                          {t('order.refundedItem', { quantity: line.refundedQuantity })}
                        </Badge>
                      ) : null}
                    </span>
                  </span>
                  <Money amount={line.lineTotal} className="font-semibold" />
                </li>
              ))}
            </ul>
            <dl className="mt-3 flex flex-col text-sm">
              <Row label={t('order.totals.itemsGross')}>
                <Money amount={data.itemsGross} />
              </Row>
              {discount > 0 ? (
                <Row label={t('order.totals.discount')}>
                  <Money amount={-discount} />
                </Row>
              ) : null}
              {data.serviceCharge > 0 ? (
                <Row label={t('order.totals.serviceCharge')}>
                  <Money amount={data.serviceCharge} />
                </Row>
              ) : null}
              {data.surcharges.map((surcharge) => (
                <Row key={surcharge.id} label={surcharge.label}>
                  <Money amount={surcharge.amount} />
                </Row>
              ))}
              <Row label={t('order.totals.total')}>
                <Money amount={data.total} className="text-base font-bold" />
              </Row>
              <Row label={t('order.totals.paid')}>
                <Money amount={data.paidAmount} />
              </Row>
              {data.refundedAmount > 0 ? (
                <Row label={t('order.totals.refunded')}>
                  <Money amount={-data.refundedAmount} />
                </Row>
              ) : null}
              {data.tipAmount > 0 ? (
                <Row label={t('order.totals.tip')}>
                  <Money amount={data.tipAmount} />
                </Row>
              ) : null}
              {data.roundingAmount !== 0 ? (
                <Row label={t('order.totals.rounding')}>
                  <Money amount={data.roundingAmount} />
                </Row>
              ) : null}
            </dl>
            <p className="text-text-muted mt-2 text-xs">{t('order.totals.taxNote')}</p>
          </Card>
          <Card title={t('order.history.title')}>
            {events.isPending ? (
              <Skeleton shape="row" />
            ) : (events.data ?? []).length === 0 ? (
              <p className="text-text-muted text-sm">{t('order.history.empty')}</p>
            ) : (
              <ol className="flex flex-col gap-2">
                {(events.data ?? []).map((event) => (
                  <li key={event.id} className="flex flex-wrap justify-between gap-2 text-sm">
                    <span>{eventText(event)}</span>
                    <span className="text-text-muted">
                      {[
                        formatDateTime(event.occurredAt, locale),
                        event.actorName ?? t('order.history.system'),
                        event.approverName
                          ? t('order.history.approvedBy', { name: event.approverName })
                          : null,
                        event.isOffline ? t('order.history.offline') : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
        <div className="flex flex-col gap-4">
          <Card title={t('order.info.title')}>
            <dl className="flex flex-col text-sm">
              <Row label={t('order.info.type')}>{t(`orderType.${data.orderType}`)}</Row>
              <Row label={t('order.info.businessDate')}>
                {formatDate(data.businessDate, locale)}
              </Row>
              <Row label={t('order.info.customer')}>
                {[data.customerName, data.customerPhone].filter(Boolean).join(' · ') ||
                  t('order.info.noCustomer')}
              </Row>
              {data.guestCount !== null ? (
                <Row label={t('order.info.guests')}>{data.guestCount}</Row>
              ) : null}
              {data.note ? <Row label={t('order.info.note')}>{data.note}</Row> : null}
              <Row label={t('order.info.catalogVersion')}>{`v${data.catalogVersion}`}</Row>
              {data.isOffline ? (
                <Row label={t('order.info.offline')}>
                  <Badge tone="warning" icon="triangle-alert">
                    {t('orders.offline')}
                  </Badge>
                </Row>
              ) : null}
              {data.flags.length > 0 ? (
                <Row label={t('order.info.flags')}>
                  {data.flags.map((flag) => t(`errors:${flag}`, { defaultValue: flag })).join(', ')}
                </Row>
              ) : null}
              {data.voidReason ? (
                <Row label={t('order.info.voidReason')}>{data.voidReason}</Row>
              ) : null}
            </dl>
          </Card>
          <Card title={t('order.payments.title')}>
            {(payments.data ?? []).length === 0 ? (
              <p className="text-text-muted text-sm">{t('order.payments.empty')}</p>
            ) : (
              <ul className="flex flex-col gap-3 text-sm">
                {(payments.data ?? []).map((payment) => (
                  <li key={payment.id} className="flex flex-col gap-1">
                    <span className="flex justify-between gap-2 font-semibold">
                      <span>
                        {t(`method.${payment.method}`)} ·{' '}
                        {formatDateTime(payment.occurredAt, locale)}
                      </span>
                      <Money amount={payment.amount} />
                    </span>
                    {payment.tendered !== null ? (
                      <span className="text-text-muted flex justify-between gap-2">
                        <span>{t('order.payments.tendered')}</span>
                        <span>
                          <Money amount={payment.tendered} /> /{' '}
                          <Money amount={payment.changeAmount} />
                        </span>
                      </span>
                    ) : null}
                    {payment.tipAmount > 0 ? (
                      <span className="text-text-muted flex justify-between gap-2">
                        <span>{t('order.payments.tip')}</span>
                        <Money amount={payment.tipAmount} />
                      </span>
                    ) : null}
                    {payment.roundingAmount !== 0 ? (
                      <span className="text-text-muted flex justify-between gap-2">
                        <span>{t('order.payments.rounding')}</span>
                        <Money amount={payment.roundingAmount} />
                      </span>
                    ) : null}
                    {payment.reference ? (
                      <span className="text-text-muted">
                        {t('order.payments.reference')}: {payment.reference}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={t('order.refunds.title')}>
            {(refunds.data ?? []).length === 0 ? (
              <p className="text-text-muted text-sm">{t('order.refunds.empty')}</p>
            ) : (
              <ul className="flex flex-col gap-2 text-sm">
                {(refunds.data ?? []).map((refund) => (
                  <li key={refund.id} className="flex flex-col">
                    <span className="flex justify-between gap-2 font-semibold">
                      <span>
                        {refund.code} ·{' '}
                        {refund.isFull ? t('order.refunds.full') : t('order.refunds.partial')} ·{' '}
                        {t(`method.${refund.method}`)}
                      </span>
                      <Money amount={-refund.amount} />
                    </span>
                    <span className="text-text-muted">
                      {[
                        formatDateTime(refund.occurredAt, locale),
                        refund.reason,
                        refund.returnToStock ? t('order.refunds.toStock') : null,
                        refund.provisionalCode
                          ? t('order.refunds.provisional', { code: refund.provisionalCode })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    <RefundStockAction
                      state={(stockStates.data ?? []).find((row) => row.refundId === refund.id)}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
