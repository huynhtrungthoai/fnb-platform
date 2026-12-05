import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useProductMargins, useProductReport } from '@fnb/api-client';
import { formatPercent, localize, resolveLocale } from '@fnb/i18n';
import {
  Card,
  DataTable,
  EmptyState,
  Money,
  SegmentedControl,
  StatCard,
  usePermission,
} from '@fnb/ui-web';

import { Notice } from '../../shared-components/notice';
import { periodQuery } from './report-filters';

import type { ReportFilters } from './report-filters';
import type { CategorySalesRow, ModifierSalesRow, ProductSalesRow } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

export interface ProductsTabProps {
  filters: ReportFilters;
}

type ProductSort = 'best' | 'slow' | 'revenue';

/** BC1 Products tab (RPT-20 → 23): best and slow sellers, categories, options, margins. */
export function ProductsTab({ filters }: ProductsTabProps) {
  const { t, i18n } = useTranslation(['reports', 'common']);
  const locale = resolveLocale(i18n.language);
  const query = periodQuery(filters);
  const report = useProductReport(query);
  // RPT-23: margins are a separate call that needs report.view_cost.
  const isCostVisible = usePermission('report.view_cost');
  const margins = useProductMargins(isCostVisible ? query : null);
  const marginOf = new Map((margins.data?.rows ?? []).map((row) => [row.productId, row]));
  const [sort, setSort] = useState<ProductSort>('best');
  const data = report.data;
  const products = [...(data?.products ?? [])];
  if (sort === 'slow') {
    products.sort((a, b) => a.quantity - b.quantity || a.revenue - b.revenue);
  } else if (sort === 'revenue') {
    products.sort((a, b) => b.revenue - a.revenue);
  }
  const sold = (data?.products ?? []).filter((row) => row.quantity > 0);
  const missingCost =
    margins.data !== undefined &&
    sold.some((row) => (marginOf.get(row.productId)?.costedQuantity ?? 0) < row.quantity);

  const columns: Column<ProductSalesRow>[] = [
    {
      key: 'rank',
      header: t('columns.rank'),
      align: 'end',
      cell: (row) => products.indexOf(row) + 1,
    },
    {
      key: 'name',
      header: t('columns.product'),
      cell: (row) => <span className="font-semibold">{localize(row.name, locale)}</span>,
    },
    {
      key: 'quantity',
      header: t('columns.quantity'),
      align: 'end',
      cell: (row) => row.quantity,
    },
    {
      key: 'refunded',
      header: t('columns.refundedQuantity'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => row.refundedQuantity,
    },
    {
      key: 'revenue',
      header: t('columns.revenue'),
      align: 'end',
      cell: (row) => <Money amount={row.revenue} />,
    },
    ...(isCostVisible
      ? [
          {
            key: 'margin',
            header: t('columns.margin'),
            align: 'end' as const,
            cell: (row: ProductSalesRow) => {
              const margin = marginOf.get(row.productId);
              if (!margin || margin.costedQuantity === 0) {
                return row.quantity > 0 ? (
                  <span className="text-warning-text text-sm">{t('products.noRecipe')}</span>
                ) : (
                  '—'
                );
              }
              return (
                <span className="text-success-text font-semibold">
                  <Money amount={margin.margin} />
                </span>
              );
            },
          },
          {
            key: 'marginPercent',
            header: t('columns.marginPercent'),
            align: 'end' as const,
            hideOnMobile: true,
            cell: (row: ProductSalesRow) => {
              const percent = marginOf.get(row.productId)?.marginPercent ?? null;
              return percent === null ? '—' : formatPercent(percent, locale);
            },
          },
        ]
      : []),
  ];
  const categoryColumns: Column<CategorySalesRow>[] = [
    {
      key: 'name',
      header: t('columns.category'),
      cell: (row) => (row.name ? localize(row.name, locale) : t('products.noCategory')),
    },
    { key: 'quantity', header: t('columns.quantity'), align: 'end', cell: (row) => row.quantity },
    {
      key: 'revenue',
      header: t('columns.revenue'),
      align: 'end',
      cell: (row) => <Money amount={row.revenue} />,
    },
  ];
  const modifierColumns: Column<ModifierSalesRow>[] = [
    { key: 'name', header: t('columns.modifier'), cell: (row) => localize(row.name, locale) },
    {
      key: 'group',
      header: t('columns.modifierGroup'),
      hideOnMobile: true,
      cell: (row) => (row.groupName ? localize(row.groupName, locale) : '—'),
    },
    { key: 'quantity', header: t('columns.quantity'), align: 'end', cell: (row) => row.quantity },
    {
      key: 'revenue',
      header: t('columns.revenue'),
      align: 'end',
      cell: (row) => <Money amount={row.revenue} />,
    },
  ];
  const totalQuantity = sold.reduce((sum, row) => sum + row.quantity, 0);
  const totalRevenue = sold.reduce((sum, row) => sum + row.revenue, 0);
  const totalMargin = (margins.data?.rows ?? []).reduce((sum, row) => sum + row.margin, 0);

  return (
    <div className="flex flex-col gap-4">
      {data ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard icon="utensils" label={t('products.soldItems')} value={totalQuantity} />
          <StatCard
            icon="wallet"
            label={t('products.revenue')}
            value={<Money amount={totalRevenue} />}
          />
          <StatCard
            icon="list"
            label={t('products.sellingProducts')}
            value={sold.length}
            note={t('products.unsold', { value: data.products.length - sold.length })}
          />
          {isCostVisible && (margins.data?.rows ?? []).some((row) => row.costedQuantity > 0) ? (
            <StatCard
              icon="chart"
              label={t('products.margin')}
              value={<Money amount={totalMargin} />}
            />
          ) : null}
        </div>
      ) : null}
      {missingCost ? <Notice tone="warning">{t('products.missingCost')}</Notice> : null}
      <Card
        title={t('products.title')}
        padding="none"
        actions={
          <SegmentedControl<ProductSort>
            label={t('products.sort')}
            value={sort}
            onChange={setSort}
            options={[
              { value: 'best', label: t('products.sortBest') },
              { value: 'revenue', label: t('products.sortRevenue') },
              { value: 'slow', label: t('products.sortSlow') },
            ]}
          />
        }
      >
        <DataTable
          label={t('products.title')}
          columns={columns}
          rows={data ? products : undefined}
          rowKey={(row) => row.productId}
          loading={report.isPending}
          error={report.isError}
          onRetry={() => {
            void report.refetch();
          }}
          rowTone={(row) => (row.quantity === 0 ? 'muted' : 'default')}
          empty={<EmptyState description={t('products.empty')} />}
          footer={
            <p className="text-text-muted text-sm">
              {isCostVisible ? t('products.footerCost') : t('products.footer')}
            </p>
          }
        />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t('products.categories')} padding="none">
          <DataTable
            label={t('products.categories')}
            columns={categoryColumns}
            rows={data?.categories}
            rowKey={(row) => row.categoryId ?? 'none'}
            loading={report.isPending}
            error={report.isError}
            empty={<EmptyState description={t('products.empty')} />}
          />
        </Card>
        <Card title={t('products.modifiers')} padding="none">
          <DataTable
            label={t('products.modifiers')}
            columns={modifierColumns}
            rows={data?.modifiers}
            rowKey={(row) => row.modifierId}
            loading={report.isPending}
            error={report.isError}
            empty={<EmptyState description={t('products.noModifiers')} />}
          />
        </Card>
      </div>
    </div>
  );
}
