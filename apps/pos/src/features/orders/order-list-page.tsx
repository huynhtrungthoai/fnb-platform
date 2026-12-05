import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useOrders } from '@fnb/api-client';
import {
  Badge,
  Button,
  DateTime,
  EmptyState,
  ErrorState,
  Input,
  Money,
  SegmentedControl,
  Skeleton,
  usePermission,
} from '@fnb/ui-pos';

import { networkStore } from '../../lib/network';
import { useStore } from '../../lib/store';
import { listLocalOrders } from '../payment/order-history';
import { formatQueueNumber } from '../payment/queue-number';
import { PosScreen } from '../shell/pos-screen';
import { BranchOrderDetailDialog } from './branch-order-detail-dialog';
import { OrderDetailDialog } from './order-detail-dialog';

import type { LocalOrder } from '../payment/order-history';
import type { OrderType, PaymentStatus } from '@fnb/contract';
import type { BadgeTone } from '@fnb/ui-pos';

type Source = 'device' | 'branch';
type TypeFilter = 'all' | OrderType;

const PAYMENT_TONES: Record<PaymentStatus, BadgeTone> = {
  unpaid: 'warning',
  partially_paid: 'warning',
  paid: 'success',
  partially_refunded: 'info',
  refunded: 'neutral',
};

function matches(order: LocalOrder, search: string, type: TypeFilter): boolean {
  const term = search.trim().toLowerCase();
  const queue = formatQueueNumber(order.queueNumber, order.queuePrefix) ?? '';
  return (
    (type === 'all' || order.orderType === type) &&
    (term === '' ||
      (order.invoiceNumber ?? '').toLowerCase().includes(term) ||
      queue.toLowerCase().includes(term) ||
      (order.customerPhone ?? '').includes(term))
  );
}

/**
 * Orders (POS-40, mockup `pos-order-list`): the orders paid on this device work offline; the
 * whole branch is read from the server when online (12: offline, other devices' orders are not
 * shown). An order of another device opens its detail from the server and can be refunded
 * online (M3-42, D-60).
 */
export function OrderListPage() {
  const { t } = useTranslation('pos');
  const network = useStore(networkStore);
  // M7-09: the whole branch's list is read with `order.view`; without it only this device's orders.
  const canViewBranch = usePermission('order.view');
  const [source, setSource] = useState<Source>('device');
  const [type, setType] = useState<TypeFilter>('all');
  const [search, setSearch] = useState('');
  const [local, setLocal] = useState<LocalOrder[] | null>(null);
  const [selected, setSelected] = useState<LocalOrder | null>(null);
  /** An order of another device, read from the server (M3-42). */
  const [branchOrderId, setBranchOrderId] = useState<string | null>(null);
  const branch = useOrders(
    {
      ...(type === 'all' ? {} : { orderType: type }),
      ...(search.trim() === '' ? {} : { search: search.trim() }),
      pageSize: 50,
    },
    { enabled: canViewBranch && source === 'branch' && network === 'online' },
  );

  useEffect(() => {
    void listLocalOrders().then(setLocal);
  }, []);

  const typeOptions = (['all', 'dine_in', 'takeaway', 'delivery'] as const).map((value) => ({
    value,
    label: value === 'all' ? t('sale.allCategories') : t(`sale.orderTypes.${value}`),
  }));

  const deviceList = (local ?? []).filter((order) => matches(order, search, type));

  return (
    <PosScreen>
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-4">
        <h1 className="text-2xl font-bold">{t('orders.title')}</h1>
        <div className="flex flex-wrap items-end gap-3">
          {canViewBranch ? (
            <SegmentedControl
              label={t('orders.source')}
              value={source}
              options={[
                { value: 'device', label: t('orders.thisDevice') },
                { value: 'branch', label: t('orders.wholeBranch') },
              ]}
              onChange={setSource}
            />
          ) : null}
          <SegmentedControl
            label={t('sale.orderType')}
            value={type}
            options={typeOptions}
            onChange={setType}
          />
          <div className="min-w-48 flex-1">
            <Input label={t('orders.search')} value={search} type="search" onChange={setSearch} />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {source === 'device' ? (
            local === null ? (
              <Skeleton shape="rect" />
            ) : deviceList.length === 0 ? (
              <EmptyState title={t('orders.empty')} />
            ) : (
              <ul className="flex flex-col gap-2">
                {deviceList.map((order) => (
                  <li
                    key={order.id}
                    className="border-border bg-bg flex items-center justify-between gap-3 rounded-md border p-3"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="font-semibold">
                        {formatQueueNumber(order.queueNumber, order.queuePrefix) ?? '—'} ·{' '}
                        {order.invoiceNumber}
                      </span>
                      <span className="text-text-muted text-sm">
                        {t(`sale.orderTypes.${order.orderType}`)} ·{' '}
                        <DateTime value={order.paidAt} format="time" />
                        {order.reprintCount > 0
                          ? ` · ${t('orders.reprinted', { count: String(order.reprintCount) })}`
                          : ''}
                      </span>
                    </span>
                    <span className="flex items-center gap-3">
                      <Money amount={order.total} className="font-semibold" />
                      <Button
                        size="md"
                        onClick={() => {
                          setSelected(order);
                        }}
                      >
                        {t('orders.view')}
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            )
          ) : network === 'offline' ? (
            <EmptyState
              title={t('orders.needsNetwork')}
              description={t('orders.needsNetworkHint')}
            />
          ) : branch.isPending ? (
            <Skeleton shape="rect" />
          ) : branch.isError ? (
            <ErrorState onRetry={() => void branch.refetch()} />
          ) : (branch.data?.data ?? []).length === 0 ? (
            <EmptyState title={t('orders.empty')} />
          ) : (
            <ul className="flex flex-col gap-2">
              {(branch.data?.data ?? []).map((order) => (
                <li
                  key={order.id}
                  className="border-border bg-bg flex items-center justify-between gap-3 rounded-md border p-3"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold">
                      {formatQueueNumber(order.queueNumber, order.queuePrefix) ?? '—'} ·{' '}
                      {order.invoiceNumber}
                    </span>
                    <span className="text-text-muted text-sm">
                      {t(`sale.orderTypes.${order.orderType}`)} ·{' '}
                      <DateTime value={order.occurredAt} format="time" />
                    </span>
                  </span>
                  <span className="flex items-center gap-3">
                    <Badge tone={PAYMENT_TONES[order.paymentStatus]}>
                      {t(`orders.paymentStatus.${order.paymentStatus}`)}
                    </Badge>
                    <Money amount={order.total} className="font-semibold" />
                    <Button
                      size="md"
                      onClick={() => {
                        // An order of this device opens from the device; others from the server.
                        const own = (local ?? []).find((item) => item.id === order.id);
                        if (own) {
                          setSelected(own);
                        } else {
                          setBranchOrderId(order.id);
                        }
                      }}
                    >
                      {t('orders.view')}
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {selected ? (
        <OrderDetailDialog
          order={selected}
          onClose={() => {
            setSelected(null);
          }}
          onChanged={(next) => {
            setLocal((current) =>
              (current ?? []).map((item) => (item.id === next.id ? next : item)),
            );
          }}
        />
      ) : null}
      {branchOrderId ? (
        <BranchOrderDetailDialog
          orderId={branchOrderId}
          onClose={() => {
            setBranchOrderId(null);
            void branch.refetch();
          }}
        />
      ) : null}
    </PosScreen>
  );
}
