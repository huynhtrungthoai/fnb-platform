import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useStockCounts } from '@fnb/api-client';
import { formatDateTime, resolveLocale } from '@fnb/i18n';
import {
  Button,
  Can,
  DataTable,
  EmptyState,
  FilterBar,
  PageHeader,
  Pagination,
  Select,
} from '@fnb/ui-web';

import { StockCountStatusBadge } from './stock-count-status-badge';
import { StocktakeCreateDialog } from './stocktake-create-dialog';

import type { StockCountListItem, StockCountStatus } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

/** What the stock count list shows, kept in the URL. */
export interface StocktakeFilters {
  status: StockCountStatus | 'all';
  page: number;
}

const PAGE_SIZE = 20;
const STATUSES = ['all', 'open', 'closed', 'cancelled'] as const;

function isStatus(value: string): value is StocktakeFilters['status'] {
  return (STATUSES as readonly string[]).includes(value);
}

export interface StocktakesPageProps {
  filters: StocktakeFilters;
  onFiltersChange: (filters: StocktakeFilters) => void;
  onOpen: (id: string) => void;
}

/** K5 Stock counts (INV-40, 41) of the working branch, newest first. */
export function StocktakesPage({ filters, onFiltersChange, onOpen }: StocktakesPageProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const [isCreating, setCreating] = useState(false);
  const counts = useStockCounts({
    page: filters.page,
    pageSize: PAGE_SIZE,
    ...(filters.status === 'all' ? {} : { status: filters.status }),
  });

  const columns: Column<StockCountListItem>[] = [
    {
      key: 'code',
      header: t('counts.columns.code'),
      cell: (row) => (
        <button
          type="button"
          className="text-text focus-visible:outline-ring font-mono font-semibold hover:underline focus-visible:outline-2"
          onClick={() => {
            onOpen(row.id);
          }}
        >
          {row.code}
        </button>
      ),
    },
    {
      key: 'status',
      header: t('counts.columns.status'),
      cell: (row) => <StockCountStatusBadge status={row.status} />,
    },
    {
      key: 'progress',
      header: t('counts.columns.progress'),
      align: 'end',
      cell: (row) => t('counts.progress', { counted: row.countedCount, total: row.itemCount }),
    },
    {
      key: 'adjustment',
      header: t('counts.columns.adjustment'),
      hideOnMobile: true,
      cell: (row) => (row.adjustmentCode ? <code>{row.adjustmentCode}</code> : '—'),
    },
    {
      key: 'created',
      header: t('counts.columns.created'),
      cell: (row) => formatDateTime(row.createdAt, locale),
    },
    {
      key: 'closed',
      header: t('counts.columns.closed'),
      hideOnMobile: true,
      cell: (row) => (row.closedAt ? formatDateTime(row.closedAt, locale) : '—'),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('crumb') }, { label: t('counts.title') }]}
        title={t('counts.title')}
        description={t('counts.description')}
        actions={
          <Can permission="inventory.count">
            <Button
              variant="primary"
              icon="plus"
              onClick={() => {
                setCreating(true);
              }}
            >
              {t('counts.create')}
            </Button>
          </Can>
        }
      />
      <FilterBar
        isFiltered={filters.status !== 'all'}
        onClear={() => {
          onFiltersChange({ status: 'all', page: 1 });
        }}
      >
        <Select
          label={t('counts.statusFilter')}
          hideLabel
          options={STATUSES.map((value) => ({ value, label: t(`counts.statusOptions.${value}`) }))}
          value={filters.status}
          onChange={(value) => {
            onFiltersChange({ status: isStatus(value) ? value : 'all', page: 1 });
          }}
        />
      </FilterBar>
      <DataTable
        label={t('counts.listLabel')}
        columns={columns}
        rows={counts.data?.data}
        rowKey={(row) => row.id}
        loading={counts.isPending}
        error={counts.isError}
        onRetry={() => {
          void counts.refetch();
        }}
        rowTone={(row) => (row.status === 'cancelled' ? 'muted' : 'default')}
        empty={<EmptyState title={t('counts.empty')} description={t('counts.emptyHint')} />}
        footer={
          <Pagination
            page={filters.page}
            pageSize={PAGE_SIZE}
            total={counts.data?.meta.total ?? 0}
            onChange={(page) => {
              onFiltersChange({ ...filters, page });
            }}
          />
        }
      />
      {isCreating ? (
        <StocktakeCreateDialog
          onClose={() => {
            setCreating(false);
          }}
          onCreated={onOpen}
        />
      ) : null}
    </div>
  );
}
