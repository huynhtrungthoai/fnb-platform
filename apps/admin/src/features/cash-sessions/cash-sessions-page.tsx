import { useTranslation } from 'react-i18next';

import { useCashSessions } from '@fnb/api-client';
import { formatDate, formatDateTime, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  DataTable,
  EmptyState,
  FilterBar,
  Input,
  Money,
  PageHeader,
  Pagination,
  SegmentedControl,
} from '@fnb/ui-web';

import { CashSessionBadge } from './cash-session-badge';
import { CashSessionPanel } from './cash-session-panel';

import type { CashSessionListItem, CashSessionStatus } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

/** Filters of the session list, kept in the URL. */
export interface CashSessionFilters {
  page: number;
  status: CashSessionStatus;
  /** Business day `YYYY-MM-DD`, or '' for every day. */
  date: string;
  /** Session open in the side panel. */
  selected: string | null;
}

const PAGE_SIZE = 20;
const STATUSES: readonly CashSessionStatus[] = ['pending_approval', 'syncing', 'open', 'approved'];

export interface CashSessionsPageProps {
  filters: CashSessionFilters;
  onFiltersChange: (filters: CashSessionFilters) => void;
}

/**
 * BH3 Cashier sessions (CASH-09): sessions of the working branch by state; a closed session
 * waits for approval and is locked once approved. Same list pattern as the other Admin lists,
 * with the report in a side panel like Categories.
 */
export function CashSessionsPage({ filters, onFiltersChange }: CashSessionsPageProps) {
  const { t, i18n } = useTranslation(['sales', 'common']);
  const locale = resolveLocale(i18n.language);
  const sessions = useCashSessions({
    page: filters.page,
    pageSize: PAGE_SIZE,
    status: filters.status,
    ...(filters.date ? { businessDate: filters.date } : {}),
  });
  const rows = sessions.data?.data ?? [];
  const selected = rows.find((row) => row.id === filters.selected) ?? null;
  const set = (patch: Partial<CashSessionFilters>) => {
    onFiltersChange({ ...filters, page: 1, selected: null, ...patch });
  };

  const columns: Column<CashSessionListItem>[] = [
    {
      key: 'session',
      header: t('sessions.columns.session'),
      cell: (row) => (
        <button
          type="button"
          onClick={() => {
            onFiltersChange({ ...filters, selected: row.id });
          }}
          className="text-text focus-visible:outline-ring flex flex-col text-start hover:underline focus-visible:outline-2"
        >
          <span className="font-semibold">{row.code}</span>
          <span className="text-text-muted text-xs">
            {formatDate(row.businessDate, locale)} · {row.deviceCode ?? '—'}
          </span>
        </button>
      ),
    },
    {
      key: 'time',
      header: t('sessions.columns.time'),
      hideOnMobile: true,
      cell: (row) => (
        <span className="flex flex-col">
          <span>{[row.openedByName, row.closedByName].filter(Boolean).join(' → ') || '—'}</span>
          <span className="text-text-muted text-xs">
            {formatDateTime(row.openedAt, locale)} →{' '}
            {row.closedAt ? formatDateTime(row.closedAt, locale) : t('sessions.stillOpen')}
          </span>
        </span>
      ),
    },
    {
      key: 'revenue',
      header: t('sessions.columns.revenue'),
      align: 'end',
      cell: (row) => <Money amount={row.revenue} />,
    },
    {
      key: 'difference',
      header: t('sessions.columns.difference'),
      align: 'end',
      cell: (row) =>
        row.difference === null ? (
          '—'
        ) : (
          <span
            className={
              row.difference === 0 ? 'text-success-text' : 'text-danger-text font-semibold'
            }
          >
            <Money amount={row.difference} />
          </span>
        ),
    },
    {
      key: 'status',
      header: t('sessions.columns.status'),
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-2">
          <CashSessionBadge status={row.status} />
          {row.flaggedRefundCount > 0 ? (
            <Badge tone="danger" icon="triangle-alert">
              {t('sessions.flaggedRefunds.badge', { count: row.flaggedRefundCount })}
            </Badge>
          ) : null}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('crumb') }, { label: t('sessions.title') }]}
        title={t('sessions.title')}
        description={t('sessions.description')}
      />
      <FilterBar
        isFiltered={filters.date !== ''}
        onClear={() => {
          set({ date: '' });
        }}
      >
        <SegmentedControl
          label={t('sessions.filters.status')}
          value={filters.status}
          options={STATUSES.map((status) => ({
            value: status,
            label: t(`sessions.status.${status}`),
          }))}
          onChange={(status) => {
            set({ status });
          }}
        />
        <Input
          type="date"
          label={t('sessions.filters.date')}
          hideLabel
          value={filters.date}
          onChange={(date) => {
            set({ date });
          }}
        />
      </FilterBar>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <DataTable
            label={t('sessions.listLabel')}
            columns={columns}
            rows={sessions.data?.data}
            rowKey={(row) => row.id}
            loading={sessions.isPending}
            error={sessions.isError}
            onRetry={() => {
              void sessions.refetch();
            }}
            rowTone={(row) => (row.id === filters.selected ? 'selected' : 'default')}
            empty={<EmptyState title={t(`sessions.empty.${filters.status}`)} />}
            footer={
              <Pagination
                page={filters.page}
                pageSize={PAGE_SIZE}
                total={sessions.data?.meta.total ?? 0}
                onChange={(page) => {
                  onFiltersChange({ ...filters, page });
                }}
              />
            }
          />
        </div>
        {selected ? (
          <CashSessionPanel
            key={selected.id}
            session={selected}
            onClose={() => {
              onFiltersChange({ ...filters, selected: null });
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
