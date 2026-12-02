import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useCashAccounts,
  useCashBook,
  useCashCategories,
  useVoidCashVoucher,
} from '@fnb/api-client';
import { formatDateTime, localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Can,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  FilterBar,
  IconButton,
  Input,
  Money,
  PageHeader,
  Select,
  Skeleton,
  StatCard,
  Tabs,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { FundsAndCategories } from './funds-and-categories';
import { VoucherDialog } from './voucher-dialog';

import type { CashBookEntry, CashVoucherKind } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

/** What the cash book shows, kept in the URL. */
export interface CashBookFilters {
  tab: 'book' | 'setup';
  accountId: string | null;
  from: string;
  to: string;
  categoryId: string;
}

const ALL = 'all';
/** Kinds a voucher was written with on Admin: these lines can be voided (CASH-26). */
const VOIDABLE = new Set(['receipt', 'payment', 'transfer_in', 'transfer_out']);

export interface CashBookPageProps {
  filters: CashBookFilters;
  onFiltersChange: (filters: CashBookFilters) => void;
}

/**
 * BH4 Cash book (CASH-20 → 26): funds of the working branch with balances, the book of one fund
 * over business days, vouchers and their voiding. The ledger is append-only: a voucher is never
 * edited, it is voided by reversal lines.
 */
export function CashBookPage({ filters, onFiltersChange }: CashBookPageProps) {
  const { t, i18n } = useTranslation(['sales', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const accounts = useCashAccounts();
  const categories = useCashCategories();
  const voidVoucher = useVoidCashVoucher();
  const canVoid = usePermission('cashbook.void');
  const [voucher, setVoucher] = useState<CashVoucherKind | null>(null);
  const [voiding, setVoiding] = useState<CashBookEntry | null>(null);
  const accountList = accounts.data ?? [];
  const accountId = filters.accountId ?? accountList[0]?.id ?? null;
  const book = useCashBook(
    accountId
      ? {
          accountId,
          from: filters.from,
          to: filters.to,
          ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
        }
      : null,
  );
  const categoryName = new Map(
    (categories.data ?? []).map((category) => [category.id, localize(category.name, locale)]),
  );
  const set = (patch: Partial<CashBookFilters>) => {
    onFiltersChange({ ...filters, ...patch });
  };

  // Running balance only makes sense over every line of the fund.
  const running = new Map<string, number>();
  if (book.data && filters.categoryId === '') {
    let balance = book.data.openingBalance;
    for (const entry of book.data.entries) {
      balance += entry.amount;
      running.set(entry.id, balance);
    }
  }

  const columns: Column<CashBookEntry>[] = [
    {
      key: 'time',
      header: t('cashBook.columns.time'),
      cell: (entry) => formatDateTime(entry.occurredAt, locale),
    },
    {
      key: 'doc',
      header: t('cashBook.columns.doc'),
      cell: (entry) => (
        <span className="flex flex-col items-start gap-1">
          <span>{t(`cashBook.entryKinds.${entry.kind}`)}</span>
          {entry.documentCode ? (
            <code className="text-text-muted text-xs">{entry.documentCode}</code>
          ) : null}
          {entry.isReversed ? <Badge icon="undo">{t('cashBook.reversed')}</Badge> : null}
          {entry.kind === 'reversal' ? (
            <Badge tone="info" icon="undo">
              {t('cashBook.reversal')}
            </Badge>
          ) : null}
        </span>
      ),
    },
    {
      key: 'desc',
      header: t('cashBook.columns.desc'),
      hideOnMobile: true,
      cell: (entry) => (
        <span className="flex flex-col">
          <span className={entry.isReversed ? 'text-text-muted line-through' : ''}>
            {[entry.counterparty, entry.note].filter(Boolean).join(' · ') || '—'}
          </span>
          <span className="text-text-muted text-xs">
            {[entry.createdByName, entry.isOffline ? t('cashBook.offline') : null]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </span>
      ),
    },
    {
      key: 'category',
      header: t('cashBook.columns.category'),
      hideOnMobile: true,
      cell: (entry) => (entry.categoryId ? (categoryName.get(entry.categoryId) ?? '—') : '—'),
    },
    {
      key: 'in',
      header: t('cashBook.columns.in'),
      align: 'end',
      cell: (entry) => (entry.amount > 0 ? <Money amount={entry.amount} /> : ''),
    },
    {
      key: 'out',
      header: t('cashBook.columns.out'),
      align: 'end',
      cell: (entry) => (entry.amount < 0 ? <Money amount={-entry.amount} /> : ''),
    },
    {
      key: 'balance',
      header: t('cashBook.columns.balance'),
      align: 'end',
      hideOnMobile: true,
      cell: (entry) => {
        const balance = running.get(entry.id);
        return balance === undefined ? '—' : <Money amount={balance} />;
      },
    },
    ...(canVoid
      ? [
          {
            key: 'actions',
            header: t('cashBook.columns.actions'),
            align: 'end' as const,
            cell: (entry: CashBookEntry) =>
              VOIDABLE.has(entry.kind) && !entry.isReversed ? (
                <IconButton
                  icon="undo"
                  label={t('cashBook.void.action', { id: entry.documentCode ?? '' })}
                  onClick={() => {
                    setVoiding(entry);
                  }}
                />
              ) : null,
          },
        ]
      : []),
  ];

  const bookTab = (
    <div className="flex flex-col gap-4">
      <FilterBar
        isFiltered={filters.categoryId !== ''}
        onClear={() => {
          set({ categoryId: '' });
        }}
      >
        <Input
          type="date"
          label={t('cashBook.from')}
          value={filters.from}
          onChange={(from) => {
            if (from !== '') {
              set({ from });
            }
          }}
        />
        <Input
          type="date"
          label={t('cashBook.to')}
          value={filters.to}
          onChange={(to) => {
            if (to !== '') {
              set({ to });
            }
          }}
        />
        <Select
          label={t('cashBook.category')}
          options={[
            { value: ALL, label: t('cashBook.allCategories') },
            ...(categories.data ?? []).map((category) => ({
              value: category.id,
              label: localize(category.name, locale),
            })),
          ]}
          value={filters.categoryId || ALL}
          onChange={(value) => {
            set({ categoryId: value === ALL ? '' : value });
          }}
        />
      </FilterBar>
      {book.data ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label={t('cashBook.opening')}
            value={<Money amount={book.data.openingBalance} />}
          />
          <StatCard label={t('cashBook.totalIn')} value={<Money amount={book.data.totalIn} />} />
          <StatCard label={t('cashBook.totalOut')} value={<Money amount={book.data.totalOut} />} />
          <StatCard
            label={t('cashBook.closing')}
            value={<Money amount={book.data.closingBalance} />}
          />
        </div>
      ) : null}
      <DataTable
        label={t('cashBook.listLabel')}
        columns={columns}
        rows={book.data?.entries}
        rowKey={(entry) => entry.id}
        loading={accountId !== null && book.isPending}
        error={book.isError}
        onRetry={() => {
          void book.refetch();
        }}
        rowTone={(entry) => (entry.isReversed ? 'muted' : 'default')}
        empty={<EmptyState title={t('cashBook.empty')} />}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('crumb') }, { label: t('cashBook.title') }]}
        title={t('cashBook.title')}
        description={t('cashBook.description')}
        actions={
          <Can permission="cashbook.create">
            <Button
              icon="transfer"
              onClick={() => {
                setVoucher('transfer');
              }}
            >
              {t('cashBook.transfer')}
            </Button>
            <Button
              variant="primary"
              icon="plus"
              onClick={() => {
                setVoucher('payment');
              }}
            >
              {t('cashBook.newVoucher')}
            </Button>
          </Can>
        }
      />
      {accounts.isPending ? (
        <Skeleton shape="rect" />
      ) : accounts.isError ? (
        <ErrorState
          onRetry={() => {
            void accounts.refetch();
          }}
        />
      ) : accountList.length === 0 ? (
        <EmptyState title={t('cashBook.noFunds')} description={t('cashBook.noFundsHint')} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {accountList.map((account) => (
            <StatCard
              key={account.id}
              label={account.name}
              icon="wallet"
              value={<Money amount={account.balance} />}
              note={
                account.isActive
                  ? t(`cashBook.funds.kinds.${account.kind}`)
                  : t('cashBook.inactive')
              }
              selected={account.id === accountId}
              onSelect={() => {
                set({ accountId: account.id });
              }}
            />
          ))}
        </div>
      )}
      <Tabs
        label={t('cashBook.tabsLabel')}
        value={filters.tab}
        onChange={(value) => {
          set({ tab: value === 'setup' ? 'setup' : 'book' });
        }}
        items={[
          { value: 'book', label: t('cashBook.tabs.book'), content: bookTab },
          {
            value: 'setup',
            label: t('cashBook.tabs.setup'),
            content: (
              <FundsAndCategories accounts={accountList} categories={categories.data ?? []} />
            ),
          },
        ]}
      />
      {voucher ? (
        <VoucherDialog
          kind={voucher}
          accounts={accountList}
          categories={categories.data ?? []}
          accountId={accountId}
          onClose={() => {
            setVoucher(null);
          }}
        />
      ) : null}
      {voiding ? (
        <ConfirmDialog
          open
          tone="danger"
          title={t('cashBook.void.title', { id: voiding.documentCode ?? '' })}
          description={t('cashBook.void.body')}
          confirmLabel={t('cashBook.void.confirm')}
          confirmIcon="undo"
          reasonRequired
          reasonLabel={t('cashBook.void.reason')}
          loading={voidVoucher.isPending}
          onClose={() => {
            setVoiding(null);
          }}
          onConfirm={(reason) => {
            voidVoucher.mutate(
              { id: voiding.voucherId, input: { reason } },
              {
                onSuccess: () => {
                  setVoiding(null);
                  toast({ tone: 'success', message: t('cashBook.void.done') });
                },
                onError: (error) => {
                  setVoiding(null);
                  toast({ tone: 'danger', message: apiErrorMessage(error) });
                },
              },
            );
          }}
        />
      ) : null}
    </div>
  );
}
