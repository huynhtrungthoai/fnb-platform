import { useTranslation } from 'react-i18next';

import { useSalesReport } from '@fnb/api-client';
import {
  formatDate,
  formatMoney,
  formatMonth,
  formatPercent,
  formatShortDate,
  formatTime,
  resolveLocale,
} from '@fnb/i18n';
import {
  Card,
  Chart,
  DataTable,
  EmptyState,
  ErrorState,
  Money,
  SegmentedControl,
  Skeleton,
  StatCard,
} from '@fnb/ui-web';

import { isoWeekday, signed, weekdayKey } from '../../lib/report-format';
import { percentChange, Trend } from '../../shared-components/trend';
import { periodQuery } from './report-filters';

import type { ReportFilters } from './report-filters';
import type {
  SalesBreakdown,
  SalesByBranch,
  SalesByCashier,
  SalesBySession,
  SalesGroupBy,
  SalesPoint,
} from '@fnb/contract';
import type { Column } from '@fnb/ui-web';
import type { ReactNode } from 'react';

export interface SalesTabProps {
  filters: ReportFilters;
  onChange: (patch: Partial<ReportFilters>) => void;
}

/** BC1 Revenue tab (RPT-10 → 15): key figures, series, breakdown and every split. */
export function SalesTab({ filters, onChange }: SalesTabProps) {
  const { t, i18n } = useTranslation(['reports', 'common']);
  const locale = resolveLocale(i18n.language);
  const report = useSalesReport({
    ...periodQuery(filters),
    groupBy: filters.groupBy,
    ...(filters.compare ? { compare: true } : {}),
  });
  const data = report.data;
  const money = (amount: number) => formatMoney(amount, locale);

  if (report.isError && !data) {
    return (
      <ErrorState
        onRetry={() => {
          void report.refetch();
        }}
      />
    );
  }
  if (!data) {
    return <Skeleton shape="rect" />;
  }
  const { summary, previous } = data;
  const delta = (current: number, before: number | undefined, isRiseBad = false) => {
    if (previous === null || before === undefined) {
      return undefined;
    }
    const change = percentChange(current, before);
    return (
      <Trend change={change} isRiseBad={isRiseBad}>
        {change === null
          ? t('sales.previousValue', { value: money(before) })
          : t('sales.vsPrevious', { change: signed(change) })}
      </Trend>
    );
  };

  const periodLabel = (point: SalesPoint): string =>
    filters.groupBy === 'month'
      ? formatMonth(point.period, locale)
      : formatShortDate(point.period, locale);
  const seriesPoints = data.series.map((point) => {
    const weekday = isoWeekday(point.period);
    return {
      key: point.period,
      label: periodLabel(point),
      value: point.net,
      valueLabel: money(point.net),
      tone:
        filters.groupBy === 'day' && weekday >= 6 ? ('secondary' as const) : ('primary' as const),
    };
  });
  const methodTotal = data.byPaymentMethod.reduce((sum, row) => sum + Math.max(row.net, 0), 0);
  const methodPoints = data.byPaymentMethod.map((row) => ({
    key: row.method,
    label: t(`methods.${row.method}`),
    value: row.net,
    valueLabel: t('sales.amountShare', {
      amount: money(row.net),
      share: formatPercent(methodTotal > 0 ? (row.net / methodTotal) * 100 : 0, locale),
    }),
    tone: 'tertiary' as const,
  }));
  const typeTotal = data.byOrderType.reduce((sum, row) => sum + Math.max(row.net, 0), 0);
  const typePoints = data.byOrderType.map((row) => ({
    key: row.orderType,
    label: t(`orderTypes.${row.orderType}`),
    value: row.net,
    valueLabel: t('sales.amountShare', {
      amount: money(row.net),
      share: formatPercent(typeTotal > 0 ? (row.net / typeTotal) * 100 : 0, locale),
    }),
    tone: 'secondary' as const,
  }));
  const hourPoints = data.byHour.map((row) => ({
    key: String(row.hour),
    label: String(row.hour),
    value: row.averageNet,
    valueLabel: money(row.averageNet),
  }));
  const weekdayPoints = data.byWeekday.map((row) => ({
    key: String(row.weekday),
    label: t(`weekdaysShort.${weekdayKey(row.weekday)}`),
    value: row.averageNet,
    valueLabel: money(row.averageNet),
    tone: row.weekday >= 6 ? ('secondary' as const) : ('primary' as const),
  }));
  const noSales = <EmptyState description={t('sales.empty')} />;

  const sessionColumns: Column<SalesBySession>[] = [
    { key: 'code', header: t('columns.session'), cell: (row) => row.code },
    ...(data.branches.length > 1
      ? [
          {
            key: 'branch',
            header: t('columns.branch'),
            cell: (row: SalesBySession) => row.branch.name,
          },
        ]
      : []),
    {
      key: 'cashier',
      header: t('columns.cashier'),
      cell: (row) => row.openedBy.name ?? t('unknownPerson'),
    },
    {
      key: 'opened',
      header: t('columns.openedAt'),
      hideOnMobile: true,
      cell: (row) => `${formatDate(row.businessDate, locale)} ${formatTime(row.openedAt, locale)}`,
    },
    {
      key: 'amount',
      header: t('columns.amount'),
      align: 'end',
      cell: (row) => <Money amount={row.amount} />,
    },
    {
      key: 'payments',
      header: t('columns.payments'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => row.paymentCount,
    },
    {
      key: 'refund',
      header: t('columns.refund'),
      align: 'end',
      cell: (row) => <Money amount={row.refund} />,
    },
  ];
  const cashierColumns: Column<SalesByCashier>[] = [
    {
      key: 'cashier',
      header: t('columns.cashier'),
      cell: (row) => row.cashier.name ?? t('unknownPerson'),
    },
    {
      key: 'amount',
      header: t('columns.amount'),
      align: 'end',
      cell: (row) => <Money amount={row.amount} />,
    },
    {
      key: 'payments',
      header: t('columns.payments'),
      align: 'end',
      cell: (row) => row.paymentCount,
    },
    {
      key: 'refund',
      header: t('columns.refund'),
      align: 'end',
      cell: (row) => <Money amount={row.refund} />,
    },
  ];
  const branchColumns: Column<SalesByBranch>[] = [
    { key: 'branch', header: t('columns.branch'), cell: (row) => row.branch.name },
    {
      key: 'net',
      header: t('columns.net'),
      align: 'end',
      cell: (row) => <Money amount={row.net} />,
    },
    {
      key: 'orders',
      header: t('columns.orders'),
      align: 'end',
      cell: (row) => row.orderCount,
    },
    {
      key: 'average',
      header: t('columns.averageOrder'),
      align: 'end',
      cell: (row) => <Money amount={row.averageOrder} />,
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon="wallet"
          label={t('sales.net')}
          value={<Money amount={summary.net} />}
          note={delta(summary.net, previous?.net)}
        />
        <StatCard
          icon="receipt"
          label={t('sales.orders')}
          value={summary.orderCount}
          note={delta(summary.orderCount, previous?.orderCount)}
        />
        <StatCard
          icon="tag"
          label={t('sales.averageOrder')}
          value={<Money amount={summary.averageOrder} />}
          note={delta(summary.averageOrder, previous?.averageOrder)}
        />
        <StatCard
          icon="undo"
          label={t('sales.discountAndRefund')}
          value={<Money amount={summary.discount + summary.refund} />}
          note={delta(
            summary.discount + summary.refund,
            previous ? previous.discount + previous.refund : undefined,
            true,
          )}
        />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card
          title={t('sales.series')}
          className="xl:col-span-2"
          actions={
            <SegmentedControl<SalesGroupBy>
              label={t('sales.groupBy')}
              value={filters.groupBy}
              onChange={(groupBy) => {
                onChange({ groupBy });
              }}
              options={[
                { value: 'day', label: t('sales.groupByDay') },
                { value: 'week', label: t('sales.groupByWeek') },
                { value: 'month', label: t('sales.groupByMonth') },
              ]}
            />
          }
        >
          <Chart
            label={t('sales.series')}
            points={seriesPoints}
            labelHeader={t('columns.period')}
            valueHeader={t('columns.net')}
            empty={noSales}
          />
          {filters.groupBy === 'day' && seriesPoints.length > 0 ? (
            <p className="text-text-muted mt-2 text-xs">{t('sales.weekendNote')}</p>
          ) : null}
        </Card>
        <BreakdownCard summary={summary} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t('sales.byPaymentMethod')}>
          <Chart
            label={t('sales.byPaymentMethod')}
            orientation="horizontal"
            points={methodPoints}
            labelHeader={t('columns.method')}
            valueHeader={t('columns.net')}
            empty={noSales}
          />
        </Card>
        <Card title={t('sales.byOrderType')}>
          <Chart
            label={t('sales.byOrderType')}
            orientation="horizontal"
            points={typePoints}
            labelHeader={t('columns.orderType')}
            valueHeader={t('columns.net')}
            empty={noSales}
          />
        </Card>
        <Card title={t('sales.byHour')}>
          <Chart
            label={t('sales.byHour')}
            points={hourPoints}
            labelHeader={t('columns.hour')}
            valueHeader={t('columns.averagePerDay')}
            size="sm"
            empty={noSales}
          />
        </Card>
        <Card title={t('sales.byWeekday')}>
          <Chart
            label={t('sales.byWeekday')}
            points={weekdayPoints}
            labelHeader={t('columns.weekday')}
            valueHeader={t('columns.averagePerDay')}
            size="sm"
            empty={noSales}
          />
        </Card>
      </div>
      {data.byBranch.length > 1 ? (
        <Card title={t('sales.byBranch')} padding="none">
          <DataTable
            label={t('sales.byBranch')}
            columns={branchColumns}
            rows={data.byBranch}
            rowKey={(row) => row.branch.id}
          />
        </Card>
      ) : null}
      <Card title={t('sales.bySession')} padding="none">
        <DataTable
          label={t('sales.bySession')}
          columns={sessionColumns}
          rows={data.bySession}
          rowKey={(row) => row.sessionId}
          empty={noSales}
        />
      </Card>
      <Card title={t('sales.byCashier')} padding="none">
        <DataTable
          label={t('sales.byCashier')}
          columns={cashierColumns}
          rows={data.byCashier}
          rowKey={(row) => row.cashier.id}
          empty={noSales}
        />
      </Card>
    </div>
  );
}

/** RPT-15: gross to net, then what is kept apart; VAT only when there is some (D-28). */
function BreakdownCard({ summary }: { summary: SalesBreakdown }) {
  const { t } = useTranslation('reports');
  const line = (
    label: string,
    amount: number,
    options: { strong?: boolean; minus?: boolean } = {},
  ) => ({
    label,
    // A deduction of 0 stays 0, not "-0 ₫".
    amount: options.minus && amount !== 0 ? -amount : amount,
    strong: options.strong ?? false,
  });
  const lines = [
    line(t('breakdown.gross'), summary.gross),
    line(t('breakdown.discount'), summary.discount, { minus: true }),
    line(t('breakdown.refund'), summary.refund, { minus: true }),
    line(t('breakdown.net'), summary.net, { strong: true }),
    line(t('breakdown.serviceCharge'), summary.serviceCharge),
    line(t('breakdown.surcharge'), summary.surcharge),
    ...(summary.tax !== 0 ? [line(t('breakdown.tax'), summary.tax)] : []),
    line(t('breakdown.rounding'), summary.rounding),
  ];
  const row = (label: ReactNode, amount: number, strong: boolean) => (
    <div
      className={`flex items-center justify-between gap-3 py-2 text-sm ${strong ? 'bg-bg-muted -mx-4 px-4 font-semibold' : ''}`}
    >
      <span>{label}</span>
      <span className={amount < 0 ? 'text-danger-text tabular-nums' : 'tabular-nums'}>
        <Money amount={amount} />
      </span>
    </div>
  );
  return (
    <Card title={t('sales.breakdown')}>
      <div className="divide-border flex flex-col divide-y">
        {lines.map((entry) => (
          <div key={entry.label}>{row(entry.label, entry.amount, entry.strong)}</div>
        ))}
      </div>
      <p className="text-text-muted mt-3 text-xs">{t('sales.tipNote')}</p>
      <div className="mt-1">{row(t('breakdown.tip'), summary.tip, false)}</div>
    </Card>
  );
}
