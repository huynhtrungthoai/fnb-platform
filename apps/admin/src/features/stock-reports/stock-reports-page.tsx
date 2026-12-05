import { useTranslation } from 'react-i18next';

import {
  useConsumptionVarianceReport,
  useIngredientGroups,
  useStockMovementReport,
} from '@fnb/api-client';
import { formatPercent, formatQuantity, localize, resolveLocale } from '@fnb/i18n';
import {
  DataTable,
  EmptyState,
  FilterBar,
  Input,
  Money,
  PageHeader,
  Select,
  StatCard,
  Tabs,
  usePermission,
} from '@fnb/ui-web';

import { Notice } from '../../shared-components/notice';
import { ReportExportButton } from '../reports/report-export-button';

import type { ConsumptionVarianceRow, StockMovementReportRow } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

/** What the inventory reports show, kept in the URL. */
export interface StockReportFilters {
  tab: 'movements' | 'variance';
  from: string;
  to: string;
  groupId: string;
}

const ALL = 'all';

export interface StockReportsPageProps {
  filters: StockReportFilters;
  onFiltersChange: (filters: StockReportFilters) => void;
}

/**
 * K8 Inventory reports of the working branch over business days: stock movements (INV-45) and
 * consumption by recipe against the stock counts (INV-46). Values need `inventory.view_cost`.
 */
export function StockReportsPage({ filters, onFiltersChange }: StockReportsPageProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  // M7-09: the group filter reads ingredient groups (`inventory.view`), not part of `report.inventory`.
  const canViewGroups = usePermission('inventory.view');
  const groups = useIngredientGroups({ enabled: canViewGroups });
  const query = {
    from: filters.from,
    to: filters.to,
    ...(filters.groupId ? { groupId: filters.groupId } : {}),
  };
  const movements = useStockMovementReport(filters.tab === 'movements' ? query : null);
  const variance = useConsumptionVarianceReport(filters.tab === 'variance' ? query : null);
  const set = (patch: Partial<StockReportFilters>) => {
    onFiltersChange({ ...filters, ...patch });
  };
  const qty = (value: number, unit: StockMovementReportRow['baseUnit'], signed = false) =>
    formatQuantity(value, unit, locale, { signed });
  const money = (value: number | null) => (value === null ? '—' : <Money amount={value} />);
  const name = (row: { name: StockMovementReportRow['name']; code: string }) => (
    <span className="flex flex-col">
      <span className="font-semibold">{localize(row.name, locale)}</span>
      <span className="text-text-muted text-xs">{row.code}</span>
    </span>
  );
  const hasCost = (movements.data?.totals ?? variance.data?.totals ?? null) !== null;

  const movementColumns: Column<StockMovementReportRow>[] = [
    { key: 'name', header: t('reports.columns.ingredient'), cell: name },
    {
      key: 'opening',
      header: t('reports.columns.opening'),
      align: 'end',
      cell: (row) => qty(row.openingQuantity, row.baseUnit),
    },
    {
      key: 'receipt',
      header: t('reports.columns.receipt'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => qty(row.receiptQuantity, row.baseUnit),
    },
    {
      key: 'refund',
      header: t('reports.columns.refundReturn'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => qty(row.refundReturnQuantity, row.baseUnit),
    },
    {
      key: 'sale',
      header: t('reports.columns.sale'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => qty(row.saleQuantity, row.baseUnit),
    },
    {
      key: 'issue',
      header: t('reports.columns.issue'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => qty(row.issueQuantity, row.baseUnit),
    },
    {
      key: 'adjustment',
      header: t('reports.columns.adjustment'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => qty(row.adjustmentQuantity + row.reversalQuantity, row.baseUnit, true),
    },
    {
      key: 'in',
      header: t('reports.columns.in'),
      align: 'end',
      cell: (row) => qty(row.inQuantity, row.baseUnit),
    },
    {
      key: 'out',
      header: t('reports.columns.out'),
      align: 'end',
      cell: (row) => qty(row.outQuantity, row.baseUnit),
    },
    {
      key: 'closing',
      header: t('reports.columns.closing'),
      align: 'end',
      cell: (row) => (
        <span className="font-semibold">{qty(row.closingQuantity, row.baseUnit)}</span>
      ),
    },
    ...(hasCost
      ? [
          {
            key: 'closingValue',
            header: t('reports.columns.closingValue'),
            align: 'end' as const,
            cell: (row: StockMovementReportRow) => money(row.closingValue),
          },
        ]
      : []),
  ];

  const varianceColumns: Column<ConsumptionVarianceRow>[] = [
    { key: 'name', header: t('reports.columns.ingredient'), cell: name },
    {
      key: 'theoretical',
      header: t('reports.columns.theoretical'),
      align: 'end',
      cell: (row) => qty(row.theoreticalQuantity, row.baseUnit),
    },
    {
      key: 'refundWaste',
      header: t('reports.columns.refundWaste'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => qty(row.refundWasteQuantity, row.baseUnit),
    },
    {
      key: 'writeOff',
      header: t('reports.columns.writeOff'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => qty(row.writeOffQuantity, row.baseUnit),
    },
    {
      key: 'count',
      header: t('reports.columns.countDifference'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => qty(row.countDifferenceQuantity, row.baseUnit, true),
    },
    {
      key: 'actual',
      header: t('reports.columns.actual'),
      align: 'end',
      cell: (row) => qty(row.actualQuantity, row.baseUnit),
    },
    {
      key: 'variance',
      header: t('reports.columns.variance'),
      align: 'end',
      cell: (row) => (
        <span className={row.varianceQuantity > 0 ? 'text-danger-text font-semibold' : ''}>
          {qty(row.varianceQuantity, row.baseUnit, true)}
          {row.variancePercent === null ? null : ` (${formatPercent(row.variancePercent, locale)})`}
        </span>
      ),
    },
    ...(hasCost
      ? [
          {
            key: 'varianceValue',
            header: t('reports.columns.varianceValue'),
            align: 'end' as const,
            cell: (row: ConsumptionVarianceRow) => money(row.varianceValue),
          },
        ]
      : []),
  ];

  const filterBar = (
    <FilterBar
      isFiltered={filters.groupId !== ''}
      onClear={() => {
        set({ groupId: '' });
      }}
    >
      <Input
        type="date"
        label={t('documents.from')}
        value={filters.from}
        onChange={(from) => {
          if (from !== '') {
            set({ from });
          }
        }}
      />
      <Input
        type="date"
        label={t('documents.to')}
        value={filters.to}
        onChange={(to) => {
          if (to !== '') {
            set({ to });
          }
        }}
      />
      <Select
        label={t('ingredients.filters.group')}
        options={[
          { value: ALL, label: t('ingredients.filters.allGroups') },
          ...(groups.data ?? []).map((group) => ({
            value: group.id,
            label: localize(group.name, locale),
          })),
        ]}
        value={filters.groupId || ALL}
        onChange={(groupId) => {
          set({ groupId: groupId === ALL ? '' : groupId });
        }}
      />
    </FilterBar>
  );

  const movementsTab = (
    <div className="flex flex-col gap-4">
      {filterBar}
      {movements.data?.totals ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label={t('reports.totals.opening')}
            value={<Money amount={movements.data.totals.openingValue} />}
          />
          <StatCard
            label={t('reports.totals.in')}
            value={<Money amount={movements.data.totals.inValue} />}
          />
          <StatCard
            label={t('reports.totals.out')}
            value={<Money amount={movements.data.totals.outValue} />}
          />
          <StatCard
            label={t('reports.totals.closing')}
            value={<Money amount={movements.data.totals.closingValue} />}
          />
        </div>
      ) : null}
      <DataTable
        label={t('reports.movementsLabel')}
        columns={movementColumns}
        rows={movements.data?.rows}
        rowKey={(row) => row.ingredientId}
        loading={movements.isPending}
        error={movements.isError}
        onRetry={() => {
          void movements.refetch();
        }}
        empty={<EmptyState title={t('reports.empty')} />}
        footer={<p className="text-text-muted text-sm">{t('reports.movementsFooter')}</p>}
      />
    </div>
  );

  const varianceTab = (
    <div className="flex flex-col gap-4">
      {filterBar}
      {variance.data ? (
        variance.data.countCodes.length > 0 ? (
          <Notice>{t('reports.counts', { codes: variance.data.countCodes.join(', ') })}</Notice>
        ) : (
          <Notice tone="warning">{t('reports.noCounts')}</Notice>
        )
      ) : null}
      {variance.data?.totals ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <StatCard
            label={t('reports.totals.theoretical')}
            value={<Money amount={variance.data.totals.theoreticalValue} />}
          />
          <StatCard
            label={t('reports.totals.variance')}
            value={<Money amount={variance.data.totals.varianceValue} />}
          />
        </div>
      ) : null}
      <DataTable
        label={t('reports.varianceLabel')}
        columns={varianceColumns}
        rows={variance.data?.rows}
        rowKey={(row) => row.ingredientId}
        loading={variance.isPending}
        error={variance.isError}
        onRetry={() => {
          void variance.refetch();
        }}
        rowTone={(row) => (row.countDifferenceQuantity < 0 ? 'warning' : 'default')}
        empty={<EmptyState title={t('reports.empty')} />}
        footer={<p className="text-text-muted text-sm">{t('reports.varianceFooter')}</p>}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('crumb') }, { label: t('reports.title') }]}
        title={t('reports.title')}
        description={t('reports.description')}
        actions={
          <ReportExportButton
            query={{
              report: filters.tab === 'movements' ? 'stock-movements' : 'consumption-variance',
              from: filters.from,
              to: filters.to,
              ...(filters.groupId ? { groupId: filters.groupId } : {}),
            }}
          />
        }
      />
      <Tabs
        label={t('reports.tabsLabel')}
        value={filters.tab}
        onChange={(value) => {
          set({ tab: value === 'variance' ? 'variance' : 'movements' });
        }}
        items={[
          { value: 'movements', label: t('reports.tabs.movements'), content: movementsTab },
          { value: 'variance', label: t('reports.tabs.variance'), content: varianceTab },
        ]}
      />
    </div>
  );
}
