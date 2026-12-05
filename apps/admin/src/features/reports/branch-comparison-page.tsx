import { useTranslation } from 'react-i18next';

import { useBranchComparison } from '@fnb/api-client';
import { formatDate, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Card,
  DataTable,
  EmptyState,
  FilterBar,
  Input,
  Money,
  PageHeader,
  Skeleton,
  StatCard,
  usePermission,
} from '@fnb/ui-web';

import { isoWeekday, signed, weekdayKey } from '../../lib/report-format';
import { Notice } from '../../shared-components/notice';
import { percentChange, Trend } from '../../shared-components/trend';

import type { BranchComparisonFigures, BranchComparisonRow, BranchDayState } from '@fnb/contract';
import type { BadgeTone, Column, IconName } from '@fnb/ui-web';
import type { ReactNode } from 'react';

export interface BranchComparisonPageProps {
  date: string;
  onDateChange: (date: string) => void;
  /** Opens the control report of the day (RPT-34 flagged orders). */
  onOpenControl?: () => void;
  /** Header actions added by later tasks (Excel export). */
  actions?: ReactNode;
}

const STATE: Record<BranchDayState, { tone: BadgeTone; icon: IconName }> = {
  open: { tone: 'info', icon: 'clock' },
  syncing: { tone: 'warning', icon: 'triangle-alert' },
  difference: { tone: 'danger', icon: 'circle-alert' },
  closed: { tone: 'success', icon: 'circle-check' },
};

/** A row of the table: a branch, or the total. */
interface TableRow {
  key: string;
  name: string;
  figures: BranchComparisonFigures;
  isTotal: boolean;
}

/**
 * BC2 Comparison of branches on one business day (RPT-03, CORE-04). Every branch with
 * `report.all_branches`; otherwise only the working branch (17).
 */
export function BranchComparisonPage({
  date,
  onDateChange,
  onOpenControl,
  actions,
}: BranchComparisonPageProps) {
  const { t, i18n } = useTranslation(['reports', 'common']);
  const locale = resolveLocale(i18n.language);
  const canSeeAll = usePermission('report.all_branches');
  const comparison = useBranchComparison(date);
  const data = comparison.data;
  const weekday = t(`weekdays.${weekdayKey(isoWeekday(date))}`);
  const flagged = (data?.rows ?? []).reduce((sum, row) => sum + row.flaggedOrderCount, 0);

  const rows: TableRow[] = data
    ? [
        ...data.rows.map((row) => ({
          key: row.branch.id,
          name: row.branch.name,
          figures: row.figures,
          isTotal: false,
        })),
        ...(data.rows.length > 1
          ? [{ key: 'total', name: t('branches.total'), figures: data.total, isTotal: true }]
          : []),
      ]
    : [];
  const strong = (row: TableRow, content: ReactNode) =>
    row.isTotal ? <span className="font-semibold">{content}</span> : content;
  const columns: Column<TableRow>[] = [
    { key: 'name', header: t('columns.branch'), cell: (row) => strong(row, row.name) },
    {
      key: 'net',
      header: t('columns.net'),
      align: 'end',
      cell: (row) => strong(row, <Money amount={row.figures.net} />),
    },
    {
      key: 'orders',
      header: t('columns.orders'),
      align: 'end',
      cell: (row) => strong(row, row.figures.orderCount),
    },
    {
      key: 'average',
      header: t('columns.averageOrder'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => <Money amount={row.figures.averageOrder} />,
    },
    {
      key: 'cash',
      header: t('columns.cash'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => <Money amount={row.figures.cash} />,
    },
    {
      key: 'nonCash',
      header: t('columns.nonCash'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => <Money amount={row.figures.nonCash} />,
    },
    {
      key: 'discount',
      header: t('columns.discount'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => <Money amount={row.figures.discount} />,
    },
    {
      key: 'voided',
      header: t('columns.voidedAfterKitchen'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => row.figures.voidedAfterKitchen,
    },
    {
      key: 'refund',
      header: t('columns.refund'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => <Money amount={row.figures.refund} />,
    },
    {
      key: 'difference',
      header: t('columns.cashDifference'),
      align: 'end',
      cell: (row) => (
        <span className={row.figures.cashDifference < 0 ? 'text-danger-text font-semibold' : ''}>
          <Money amount={row.figures.cashDifference} />
        </span>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={t('branches.title')}
        description={canSeeAll ? t('branches.description') : t('branches.descriptionOwn')}
        breadcrumb={[{ label: t('title') }, { label: t('branches.title') }]}
        actions={actions}
      />
      <FilterBar isFiltered={false} onClear={() => undefined}>
        <Input
          type="date"
          label={t('filters.date')}
          value={date}
          onChange={(next) => {
            if (next !== '') {
              onDateChange(next);
            }
          }}
        />
      </FilterBar>
      {data ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {data.rows.map((row) => (
            <BranchCard key={row.branch.id} row={row} weekday={weekday} />
          ))}
        </div>
      ) : comparison.isPending ? (
        <Skeleton shape="rect" />
      ) : null}
      {flagged > 0 ? (
        <Notice
          tone="warning"
          action={
            onOpenControl ? (
              <button type="button" className="font-semibold underline" onClick={onOpenControl}>
                {t('branches.openControl')}
              </button>
            ) : null
          }
        >
          {t('branches.flagged', { value: flagged })}
        </Notice>
      ) : null}
      <Card title={t('branches.tableTitle', { date: formatDate(date, locale) })} padding="none">
        <DataTable
          label={t('branches.tableTitle', { date: formatDate(date, locale) })}
          columns={columns}
          rows={data ? rows : undefined}
          rowKey={(row) => row.key}
          loading={comparison.isPending}
          error={comparison.isError}
          onRetry={() => {
            void comparison.refetch();
          }}
          rowTone={(row) => (row.isTotal ? 'muted' : 'default')}
          empty={<EmptyState description={t('branches.empty')} />}
          footer={<p className="text-text-muted text-sm">{t('branches.footer')}</p>}
        />
      </Card>
    </>
  );
}

function BranchCard({ row, weekday }: { row: BranchComparisonRow; weekday: string }) {
  const { t } = useTranslation('reports');
  const change = percentChange(row.figures.net, row.lastWeekNet);
  const state = STATE[row.state];
  return (
    <StatCard
      label={row.branch.name}
      value={<Money amount={row.figures.net} />}
      note={
        <span className="flex flex-col gap-1">
          <Trend change={change}>
            {change === null
              ? t('dashboard.noLastWeek', { weekday })
              : t('dashboard.vsLastWeek', { change: signed(change), weekday })}
          </Trend>
          <Badge tone={state.tone} icon={state.icon}>
            {t(`branches.states.${row.state}`)}
          </Badge>
        </span>
      }
    />
  );
}
