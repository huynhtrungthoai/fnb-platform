import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useMe, useOrderDaySummary, useOrders } from '@fnb/api-client';
import { formatDate, formatDateTime, resolveLocale } from '@fnb/i18n';
import {
  DataTable,
  EmptyState,
  FilterBar,
  Input,
  Money,
  PageHeader,
  Pagination,
  Select,
  StatCard,
} from '@fnb/ui-web';

import { resolveWorkingAccess } from '../../lib/access';
import { useSelectedBranchId } from '../../lib/branch-store';
import { useDebouncedValue } from '../../lib/use-debounced-value';
import { OrderStatusBadge, PaymentStatusBadge, formatQueue } from './order-badges';

import type {
  OrderListItem,
  OrderListQuery,
  OrderStatus,
  OrderType,
  PaymentStatus,
} from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

/** Filters of the order list, kept in the URL. */
export interface OrderFilters {
  page: number;
  /** Business day `YYYY-MM-DD`. */
  date: string;
  search: string;
  orderType: OrderType | '';
  paymentStatus: PaymentStatus | '';
  status: OrderStatus | '';
}

const PAGE_SIZE = 20;
const ALL = 'all';
const ORDER_TYPES: readonly OrderType[] = ['dine_in', 'takeaway', 'delivery'];
const PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'unpaid',
  'partially_paid',
  'paid',
  'partially_refunded',
  'refunded',
];
const ORDER_STATUSES: readonly OrderStatus[] = ['draft', 'sent', 'served', 'completed', 'voided'];

const pick = <T extends string>(values: readonly T[], value: string): T | '' =>
  values.find((item) => item === value) ?? '';

export interface OrdersListPageProps {
  filters: OrderFilters;
  onFiltersChange: (filters: OrderFilters) => void;
  onOpen: (id: string) => void;
}

/**
 * BH1 Orders (POS-40 on Admin): the orders of one business day at the working branch, with the
 * day's key figures. Same list pattern as Products: `PageHeader` → stats → `FilterBar` →
 * `DataTable` → `Pagination`.
 */
export function OrdersListPage({ filters, onFiltersChange, onOpen }: OrdersListPageProps) {
  const { t, i18n } = useTranslation(['sales', 'common']);
  const locale = resolveLocale(i18n.language);
  const me = useMe();
  const working = resolveWorkingAccess(me.data, useSelectedBranchId()).current;
  const [searchText, setSearchText] = useState(filters.search);
  const debouncedSearch = useDebouncedValue(searchText);

  useEffect(() => {
    if (debouncedSearch !== filters.search) {
      onFiltersChange({ ...filters, search: debouncedSearch, page: 1 });
    }
  }, [debouncedSearch, filters, onFiltersChange]);

  const query: Partial<OrderListQuery> = {
    page: filters.page,
    pageSize: PAGE_SIZE,
    businessDate: filters.date,
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.orderType ? { orderType: filters.orderType } : {}),
    ...(filters.paymentStatus ? { paymentStatus: filters.paymentStatus } : {}),
    ...(filters.status ? { status: filters.status } : {}),
  };
  const orders = useOrders(query);
  const day = useOrderDaySummary(filters.date);
  const set = (patch: Partial<OrderFilters>) => {
    onFiltersChange({ ...filters, page: 1, ...patch });
  };
  const isFiltered =
    filters.search !== '' ||
    filters.orderType !== '' ||
    filters.paymentStatus !== '' ||
    filters.status !== '';

  const columns: Column<OrderListItem>[] = [
    {
      key: 'queue',
      header: t('orders.columns.queue'),
      cell: (order) => {
        const queue = formatQueue(order.queueNumber, order.queuePrefix);
        return (
          <button
            type="button"
            aria-label={t('orders.open', { number: order.invoiceNumber })}
            onClick={() => {
              onOpen(order.id);
            }}
            className="text-text focus-visible:outline-ring font-semibold hover:underline focus-visible:outline-2"
          >
            {queue ? `#${queue}` : t('orders.noQueue')}
          </button>
        );
      },
    },
    {
      key: 'invoice',
      header: t('orders.columns.invoice'),
      cell: (order) => (
        <span className="flex flex-col">
          <code className="text-text text-sm">{order.invoiceNumber}</code>
          <span className="text-text-muted text-xs">
            {formatDateTime(order.occurredAt, locale)}
          </span>
        </span>
      ),
    },
    {
      key: 'type',
      header: t('orders.columns.type'),
      hideOnMobile: true,
      cell: (order) => t(`orderType.${order.orderType}`),
    },
    {
      key: 'source',
      header: t('orders.columns.source'),
      hideOnMobile: true,
      cell: (order) => (
        <span className="flex flex-col">
          {t('orders.sourcePos', { device: order.deviceCode ?? '—' })}
          {order.isOffline ? (
            <span className="text-warning-text text-xs">{t('orders.offline')}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'who',
      header: t('orders.columns.who'),
      hideOnMobile: true,
      cell: (order) => (
        <span className="flex flex-col">
          <span>{order.createdByName ?? '—'}</span>
          <span className="text-text-muted text-xs">
            {[order.customerName, order.customerPhone].filter(Boolean).join(' · ') ||
              t('orders.walkIn')}
          </span>
        </span>
      ),
    },
    {
      key: 'total',
      header: t('orders.columns.total'),
      align: 'end',
      cell: (order) => <Money amount={order.total} className="font-semibold" />,
    },
    {
      key: 'payment',
      header: t('orders.columns.payment'),
      cell: (order) => <PaymentStatusBadge status={order.paymentStatus} />,
    },
    {
      key: 'status',
      header: t('orders.columns.status'),
      hideOnMobile: true,
      cell: (order) => <OrderStatusBadge status={order.status} />,
    },
  ];

  const option = (value: string, label: string) => ({ value, label });

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('crumb') }, { label: t('orders.title') }]}
        title={t('orders.title')}
        description={t('orders.description', {
          date: formatDate(filters.date, locale),
          branch: working?.branch.name ?? '',
        })}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={t('orders.stats.orders')}
          value={day.data?.paidOrders ?? '—'}
          note={t('orders.stats.ordersNote')}
        />
        <StatCard
          label={t('orders.stats.collected')}
          value={day.data ? <Money amount={day.data.collected} /> : '—'}
          note={t('orders.stats.collectedNote')}
        />
        <StatCard
          label={t('orders.stats.kitchen')}
          value={day.data?.inKitchen ?? '—'}
          note={t('orders.stats.kitchenNote')}
        />
        <StatCard
          label={t('orders.stats.voids')}
          value={day.data ? day.data.voided + day.data.refunded : '—'}
          note={t('orders.stats.voidsNote', {
            voided: day.data?.voided ?? 0,
            refunded: day.data?.refunded ?? 0,
          })}
        />
      </div>
      <FilterBar
        search={{
          label: t('orders.searchLabel'),
          value: searchText,
          onChange: setSearchText,
          placeholder: t('orders.searchPlaceholder'),
        }}
        isFiltered={isFiltered}
        onClear={() => {
          setSearchText('');
          onFiltersChange({
            ...filters,
            page: 1,
            search: '',
            orderType: '',
            paymentStatus: '',
            status: '',
          });
        }}
      >
        <Input
          type="date"
          label={t('orders.date')}
          hideLabel
          value={filters.date}
          onChange={(value) => {
            if (value !== '') {
              set({ date: value });
            }
          }}
        />
        <Select
          label={t('orders.filters.type')}
          hideLabel
          options={[
            option(ALL, t('orders.filters.allTypes')),
            ...ORDER_TYPES.map((type) => option(type, t(`orderType.${type}`))),
          ]}
          value={filters.orderType || ALL}
          onChange={(value) => {
            set({ orderType: pick(ORDER_TYPES, value) });
          }}
        />
        <Select
          label={t('orders.filters.payment')}
          hideLabel
          options={[
            option(ALL, t('orders.filters.allPayments')),
            ...PAYMENT_STATUSES.map((status) => option(status, t(`paymentStatus.${status}`))),
          ]}
          value={filters.paymentStatus || ALL}
          onChange={(value) => {
            set({ paymentStatus: pick(PAYMENT_STATUSES, value) });
          }}
        />
        <Select
          label={t('orders.filters.status')}
          hideLabel
          options={[
            option(ALL, t('orders.filters.allStatuses')),
            ...ORDER_STATUSES.map((status) => option(status, t(`orderStatus.${status}`))),
          ]}
          value={filters.status || ALL}
          onChange={(value) => {
            set({ status: pick(ORDER_STATUSES, value) });
          }}
        />
      </FilterBar>
      <DataTable
        label={t('orders.listLabel')}
        columns={columns}
        rows={orders.data?.data}
        rowKey={(order) => order.id}
        loading={orders.isPending}
        error={orders.isError}
        onRetry={() => {
          void orders.refetch();
        }}
        rowTone={(order) => (order.status === 'voided' ? 'muted' : 'default')}
        empty={
          <EmptyState title={isFiltered ? t('orders.empty.filtered') : t('orders.empty.title')} />
        }
        footer={
          <Pagination
            page={filters.page}
            pageSize={PAGE_SIZE}
            total={orders.data?.meta.total ?? 0}
            onChange={(page) => {
              onFiltersChange({ ...filters, page });
            }}
          />
        }
      />
    </div>
  );
}
