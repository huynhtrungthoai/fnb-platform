import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDashboard } from '@fnb/api-client';
import { formatDate, formatMoney, formatTime, localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Card,
  Chart,
  DataTable,
  EmptyState,
  ErrorState,
  Money,
  PageHeader,
  SegmentedControl,
  Skeleton,
  StatCard,
  usePermission,
} from '@fnb/ui-web';

import { isoWeekday, signed, weekdayKey } from '../../lib/report-format';
import { percentChange, Trend } from '../../shared-components/trend';
import { HomePage } from '../home/home-page';

import type { DashboardBranch, DashboardSession, ReportScope } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

/** Minutes without a push after which a device with an open session counts as out of sync. */
const STALE_SYNC_MINUTES = 5;

/**
 * A2 Overview (RPT-01 → 04): today of the working branch, or of every branch with
 * `report.all_branches` (CORE-04). Without `report.sales` the greeting of the home page shows.
 */
export function DashboardPage(props: DashboardProps) {
  const canSeeSales = usePermission('report.sales');
  return canSeeSales ? <Dashboard {...props} /> : <HomePage />;
}

export interface DashboardProps {
  /** Opens the report screen; the button is hidden without it. */
  onOpenReports?: () => void;
  onOpenBranches: () => void;
}

function Dashboard({ onOpenReports, onOpenBranches }: DashboardProps) {
  const { t, i18n } = useTranslation(['reports', 'common']);
  const locale = resolveLocale(i18n.language);
  const canSeeAll = usePermission('report.all_branches');
  const [scope, setScope] = useState<ReportScope>('branch');
  const dashboard = useDashboard(canSeeAll ? scope : 'branch');
  const data = dashboard.data;
  const money = (amount: number) => formatMoney(amount, locale);
  const weekday = data ? t(`weekdays.${weekdayKey(isoWeekday(data.businessDate))}`) : '';

  const header = (
    <PageHeader
      title={t('dashboard.title')}
      description={
        data
          ? t('dashboard.description', {
              date: formatDate(data.businessDate, locale),
              time: formatTime(data.generatedAt, locale),
            })
          : undefined
      }
      actions={
        <>
          {canSeeAll ? (
            <SegmentedControl
              label={t('scope.label')}
              value={scope}
              onChange={setScope}
              options={[
                { value: 'branch', label: t('scope.branch') },
                { value: 'all', label: t('scope.all') },
              ]}
            />
          ) : null}
          <Button icon="store" onClick={onOpenBranches}>
            {t('dashboard.openBranches')}
          </Button>
          {onOpenReports ? (
            <Button variant="primary" icon="chart" onClick={onOpenReports}>
              {t('dashboard.openReports')}
            </Button>
          ) : null}
        </>
      }
    />
  );

  if (dashboard.isError && !data) {
    return (
      <>
        {header}
        <ErrorState
          onRetry={() => {
            void dashboard.refetch();
          }}
        />
      </>
    );
  }
  if (!data) {
    return (
      <>
        {header}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Skeleton shape="rect" />
          <Skeleton shape="rect" />
          <Skeleton shape="rect" />
          <Skeleton shape="rect" />
        </div>
        <Skeleton shape="rect" />
      </>
    );
  }

  const { today, lastWeek } = data;
  const vsLastWeek = (current: number, previous: number, formatted: string) => {
    const change = percentChange(current, previous);
    return {
      change,
      text:
        change === null
          ? t('dashboard.lastWeekValue', { value: formatted, weekday })
          : t('dashboard.vsLastWeek', { change: signed(change), weekday }),
    };
  };
  const net = vsLastWeek(today.net, lastWeek.net, money(lastWeek.net));
  const orders = vsLastWeek(today.orderCount, lastWeek.orderCount, String(lastWeek.orderCount));
  const average = vsLastWeek(
    today.averageOrder,
    lastWeek.averageOrder,
    money(lastWeek.averageOrder),
  );

  const hourPoints = data.hourly.map((row) => ({
    key: String(row.hour),
    label: t('dashboard.hour', { hour: row.hour }),
    value: row.net,
    valueLabel: money(row.net),
  }));
  const topPoints = data.topProducts.map((row) => ({
    key: row.productId,
    label: localize(row.name, locale),
    value: row.quantity,
    valueLabel: t('dashboard.portions', { quantity: row.quantity }),
    tone: 'secondary' as const,
  }));

  const branchColumns: Column<DashboardBranch>[] = [
    { key: 'branch', header: t('columns.branch'), cell: (row) => row.branch.name },
    {
      key: 'net',
      header: t('columns.net'),
      align: 'end',
      cell: (row) => <Money amount={row.today.net} />,
    },
    {
      key: 'orders',
      header: t('columns.orders'),
      align: 'end',
      cell: (row) => row.today.orderCount,
    },
    {
      key: 'average',
      header: t('columns.averageOrder'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => <Money amount={row.today.averageOrder} />,
    },
    {
      key: 'trend',
      header: t('columns.vsLastWeek'),
      align: 'end',
      cell: (row) => {
        const change = percentChange(row.today.net, row.lastWeek.net);
        return (
          <Trend change={change}>
            {change === null ? '—' : t('percent', { value: signed(change) })}
          </Trend>
        );
      },
    },
  ];

  const sessionColumns: Column<DashboardSession>[] = [
    { key: 'branch', header: t('columns.branch'), cell: (row) => row.branch.name },
    {
      key: 'cashier',
      header: t('columns.cashier'),
      cell: (row) => row.openedBy.name ?? t('unknownPerson'),
    },
    {
      key: 'opened',
      header: t('columns.openedAt'),
      hideOnMobile: true,
      cell: (row) => formatTime(row.openedAt, locale),
    },
    {
      key: 'amount',
      header: t('columns.sessionRevenue'),
      align: 'end',
      cell: (row) => <Money amount={row.amount} />,
    },
    {
      key: 'cash',
      header: t('columns.expectedCash'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => (row.expectedCash === null ? '—' : <Money amount={row.expectedCash} />),
    },
    {
      key: 'sync',
      header: t('columns.sync'),
      cell: (row) => <SyncBadge session={row} generatedAt={data.generatedAt} />,
    },
  ];

  return (
    <>
      {header}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon="wallet"
          label={t('dashboard.net')}
          value={<Money amount={today.net} />}
          note={<Trend change={net.change}>{net.text}</Trend>}
        />
        <StatCard
          icon="receipt"
          label={t('dashboard.orders')}
          value={today.orderCount}
          note={<Trend change={orders.change}>{orders.text}</Trend>}
        />
        <StatCard
          icon="tag"
          label={t('dashboard.averageOrder')}
          value={<Money amount={today.averageOrder} />}
          note={<Trend change={average.change}>{average.text}</Trend>}
        />
        <StatCard
          icon="triangle-alert"
          label={t('dashboard.voidedAfterKitchen')}
          value={today.voidedAfterKitchen}
          note={t('dashboard.yesterdayValue', { value: data.yesterday.voidedAfterKitchen })}
        />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title={t('dashboard.hourly')} className="xl:col-span-2">
          <Chart
            label={t('dashboard.hourly')}
            points={hourPoints}
            labelHeader={t('columns.hour')}
            valueHeader={t('columns.net')}
            empty={<EmptyState description={t('dashboard.noSales')} />}
          />
        </Card>
        <Card title={t('dashboard.topProducts')}>
          <Chart
            label={t('dashboard.topProducts')}
            orientation="horizontal"
            points={topPoints}
            labelHeader={t('columns.product')}
            valueHeader={t('columns.quantity')}
            empty={<EmptyState description={t('dashboard.noSales')} />}
          />
        </Card>
      </div>
      {data.branches.length > 1 ? (
        <DataTable
          label={t('dashboard.branchesLabel')}
          columns={branchColumns}
          rows={data.branches}
          rowKey={(row) => row.branch.id}
        />
      ) : null}
      <Card
        title={t('dashboard.sessions')}
        padding="none"
        actions={
          <span className="text-text-muted text-sm">
            {t('dashboard.openOrders', {
              open: data.openOrderCount,
              kitchen: data.kitchenOrderCount,
            })}
          </span>
        }
      >
        <DataTable
          label={t('dashboard.sessions')}
          columns={sessionColumns}
          rows={data.sessions}
          rowKey={(row) => row.id}
          empty={<EmptyState description={t('dashboard.noSessions')} />}
        />
      </Card>
    </>
  );
}

function SyncBadge({ session, generatedAt }: { session: DashboardSession; generatedAt: string }) {
  const { t } = useTranslation('reports');
  if (session.rejectedCount > 0) {
    return (
      <Badge tone="danger" icon="circle-alert">
        {t('dashboard.syncRejected', { value: session.rejectedCount })}
      </Badge>
    );
  }
  const minutes =
    session.lastSyncAt === null
      ? null
      : Math.floor((Date.parse(generatedAt) - Date.parse(session.lastSyncAt)) / 60_000);
  if (minutes !== null && minutes > STALE_SYNC_MINUTES) {
    return (
      <Badge tone="warning" icon="clock">
        {t('dashboard.syncStale', { minutes })}
      </Badge>
    );
  }
  return (
    <Badge tone="success" icon="circle-check">
      {minutes === null ? t('dashboard.syncOnline') : t('dashboard.synced')}
    </Badge>
  );
}
