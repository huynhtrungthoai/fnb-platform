import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useStockDocuments } from '@fnb/api-client';
import { formatDateTime, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Can,
  Checkbox,
  DataTable,
  EmptyState,
  FilterBar,
  Input,
  Money,
  PageHeader,
  Pagination,
  Select,
  Tabs,
} from '@fnb/ui-web';

import { DocumentStatusBadge } from './document-status-badge';
import { StockIssueDetailDialog } from './stock-issue-detail-dialog';
import { StockIssueDialog } from './stock-issue-dialog';

import type { StockDocument, StockDocumentType } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

/** What the stock document list shows, kept in the URL. */
export interface StockDocumentFilters {
  type: StockDocumentType | 'all';
  status: 'draft' | 'completed' | 'reversed' | 'all';
  unpaidOnly: boolean;
  from: string;
  to: string;
  page: number;
}

const PAGE_SIZE = 20;
const STATUSES = ['all', 'draft', 'completed', 'reversed'] as const;
const TYPES = ['all', 'goods_receipt', 'issue', 'adjustment'] as const;

function isStatus(value: string): value is StockDocumentFilters['status'] {
  return (STATUSES as readonly string[]).includes(value);
}

function isType(value: string): value is StockDocumentFilters['type'] {
  return (TYPES as readonly string[]).includes(value);
}

export interface StockDocumentsPageProps {
  filters: StockDocumentFilters;
  onFiltersChange: (filters: StockDocumentFilters) => void;
  onCreateReceipt: () => void;
  onOpenReceipt: (id: string) => void;
}

/**
 * K3 Stock documents (INV-20 → 25) of the working branch: goods receipts, write-offs and
 * adjustments, newest first. A booked document is never edited; a mistake is reversed.
 */
export function StockDocumentsPage({
  filters,
  onFiltersChange,
  onCreateReceipt,
  onOpenReceipt,
}: StockDocumentsPageProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const [creating, setCreating] = useState<'issue' | 'adjustment' | null>(null);
  const [opened, setOpened] = useState<StockDocument | null>(null);
  const documents = useStockDocuments({
    page: filters.page,
    pageSize: PAGE_SIZE,
    from: filters.from,
    to: filters.to,
    ...(filters.type === 'all' ? {} : { type: filters.type }),
    ...(filters.status === 'all' ? {} : { status: filters.status }),
    ...(filters.unpaidOnly ? { unpaidOnly: true } : {}),
  });
  const set = (patch: Partial<StockDocumentFilters>) => {
    onFiltersChange({ ...filters, page: 1, ...patch });
  };
  const open = (row: StockDocument) => {
    if (row.type === 'goods_receipt') {
      onOpenReceipt(row.id);
    } else {
      setOpened(row);
    }
  };

  const columns: Column<StockDocument>[] = [
    {
      key: 'code',
      header: t('documents.columns.code'),
      cell: (row) => (
        <button
          type="button"
          className="text-text focus-visible:outline-ring font-mono font-semibold hover:underline focus-visible:outline-2"
          onClick={() => {
            open(row);
          }}
        >
          {row.code}
        </button>
      ),
    },
    {
      key: 'type',
      header: t('documents.columns.type'),
      cell: (row) => t(`documents.types.${row.type}`),
    },
    {
      key: 'party',
      header: t('documents.columns.party'),
      hideOnMobile: true,
      cell: (row) =>
        row.type === 'goods_receipt'
          ? (row.supplierName ?? t('documents.noSupplier'))
          : [row.reason ? t(`issues.reasons.${row.reason}`) : null, row.note]
              .filter(Boolean)
              .join(': ') || '—',
    },
    {
      key: 'value',
      header: t('documents.columns.value'),
      align: 'end',
      cell: (row) => (row.value === null ? '—' : <Money amount={row.value} />),
    },
    {
      key: 'payment',
      header: t('documents.columns.payment'),
      hideOnMobile: true,
      cell: (row) =>
        row.paymentStatus === null || row.status !== 'completed' ? (
          '—'
        ) : row.paymentStatus === 'paid' ? (
          <Badge tone="success" icon="check">
            {t('documents.payment.paid')}
          </Badge>
        ) : (
          <Badge tone="warning" icon="clock">
            {t('documents.payment.unpaid')}
          </Badge>
        ),
    },
    {
      key: 'status',
      header: t('documents.columns.status'),
      cell: (row) => <DocumentStatusBadge status={row.status} />,
    },
    {
      key: 'by',
      header: t('documents.columns.by'),
      hideOnMobile: true,
      cell: (row) => row.createdByName ?? '—',
    },
    {
      key: 'date',
      header: t('documents.columns.date'),
      cell: (row) => formatDateTime(row.occurredAt, locale),
    },
  ];

  const table = (
    <div className="flex flex-col gap-4">
      <FilterBar
        isFiltered={filters.status !== 'all' || filters.unpaidOnly}
        onClear={() => {
          set({ status: 'all', unpaidOnly: false });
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
          label={t('documents.statusFilter')}
          options={STATUSES.map((value) => ({
            value,
            label: t(`documents.statusOptions.${value}`),
          }))}
          value={filters.status}
          onChange={(value) => {
            set({ status: isStatus(value) ? value : 'all' });
          }}
        />
        <Checkbox
          checked={filters.unpaidOnly}
          label={t('documents.unpaidOnly')}
          onChange={(unpaidOnly) => {
            set({ unpaidOnly });
          }}
        />
      </FilterBar>
      <DataTable
        label={t('documents.listLabel')}
        columns={columns}
        rows={documents.data?.data}
        rowKey={(row) => `${row.type}-${row.id}`}
        loading={documents.isPending}
        error={documents.isError}
        onRetry={() => {
          void documents.refetch();
        }}
        rowTone={(row) => (row.status === 'reversed' ? 'muted' : 'default')}
        empty={<EmptyState title={t('documents.empty')} />}
        footer={
          <Pagination
            page={filters.page}
            pageSize={PAGE_SIZE}
            total={documents.data?.meta.total ?? 0}
            onChange={(page) => {
              onFiltersChange({ ...filters, page });
            }}
          />
        }
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('crumb') }, { label: t('documents.title') }]}
        title={t('documents.title')}
        description={t('documents.description')}
        actions={
          <>
            <Can permission="inventory.issue">
              <Button
                icon="trash"
                onClick={() => {
                  setCreating('issue');
                }}
              >
                {t('documents.newIssue')}
              </Button>
            </Can>
            <Can permission="inventory.adjust">
              <Button
                icon="sliders"
                onClick={() => {
                  setCreating('adjustment');
                }}
              >
                {t('documents.newAdjustment')}
              </Button>
            </Can>
            <Can permission="inventory.receive">
              <Button variant="primary" icon="plus" onClick={onCreateReceipt}>
                {t('documents.newReceipt')}
              </Button>
            </Can>
          </>
        }
      />
      <Tabs
        label={t('documents.tabsLabel')}
        value={filters.type}
        onChange={(value) => {
          set({ type: isType(value) ? value : 'all' });
        }}
        items={[
          ...TYPES.map((value) => ({
            value,
            label: t(`documents.tabs.${value}`),
            content: table,
          })),
          { value: 'transfer', label: t('documents.tabs.transfer'), content: null, disabled: true },
        ]}
      />
      {creating ? (
        <StockIssueDialog
          kind={creating}
          onClose={() => {
            setCreating(null);
          }}
        />
      ) : null}
      {opened && opened.type !== 'goods_receipt' ? (
        <StockIssueDetailDialog
          kind={opened.type}
          id={opened.id}
          onClose={() => {
            setOpened(null);
          }}
        />
      ) : null}
    </div>
  );
}
