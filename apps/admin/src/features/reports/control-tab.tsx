import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useControlReport } from '@fnb/api-client';
import { formatDate, formatDateTime, formatMoney, localize, resolveLocale } from '@fnb/i18n';
import { Badge, Card, DataTable, EmptyState, Money, StatCard, Tabs } from '@fnb/ui-web';

import { periodQuery } from './report-filters';

import type { ReportFilters } from './report-filters';
import type {
  CashDifferenceRow,
  DiscountRow,
  FlaggedRow,
  RefundRow,
  ReportPerson,
  VoidRow,
} from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

export interface ControlTabProps {
  filters: ReportFilters;
  /** Opens an order on its detail screen. */
  onOpenOrder?: (orderId: string) => void;
}

const CONTROL_SECTIONS = ['discounts', 'voids', 'refunds', 'cash', 'flagged'] as const;

type ControlSection = (typeof CONTROL_SECTIONS)[number];

/**
 * BC1 Control tab (RPT-30 → 34): discounts by who gave and approved them, voids before or after
 * the kitchen, refunds, cash differences of the sessions, and what an offline POS sent that the
 * server flagged (orders priced differently, D-66 refunds, flagged commands).
 */
export function ControlTab({ filters, onOpenOrder }: ControlTabProps) {
  const { t, i18n } = useTranslation(['reports', 'common']);
  const locale = resolveLocale(i18n.language);
  const report = useControlReport(periodQuery(filters));
  const [section, setSection] = useState<ControlSection>('discounts');
  const data = report.data;
  const hasBranches = (data?.branches.length ?? 0) > 1;
  const person = (value: ReportPerson | null) =>
    value === null ? '—' : (value.name ?? t('unknownPerson'));
  const when = (iso: string) => formatDateTime(iso, locale);
  const invoice = (orderId: string | null, label: string) =>
    orderId && onOpenOrder ? (
      <button
        type="button"
        className="text-primary-text font-semibold underline-offset-2 hover:underline"
        onClick={() => {
          onOpenOrder(orderId);
        }}
      >
        {label}
      </button>
    ) : (
      label
    );
  const branchColumn = <R extends { branch: { name: string } }>(): Column<R>[] =>
    hasBranches
      ? [{ key: 'branch', header: t('columns.branch'), cell: (row: R) => row.branch.name }]
      : [];
  const flags = (list: readonly string[]) => (
    <span className="flex flex-wrap gap-1">
      {list.map((flag) => (
        <Badge key={flag} tone="warning" icon="triangle-alert">
          {t(`errors:${flag}`, { defaultValue: flag })}
        </Badge>
      ))}
    </span>
  );
  const target = (row: DiscountRow | VoidRow) =>
    row.target === 'item' ? localize(row.itemName, locale) : t('control.wholeOrder');

  const discountColumns: Column<DiscountRow>[] = [
    { key: 'time', header: t('columns.time'), cell: (row) => when(row.occurredAt) },
    ...branchColumn<DiscountRow>(),
    {
      key: 'invoice',
      header: t('columns.invoice'),
      cell: (row) => invoice(row.orderId, row.invoiceNumber),
    },
    { key: 'target', header: t('columns.target'), hideOnMobile: true, cell: target },
    {
      key: 'amount',
      header: t('columns.amount'),
      align: 'end',
      cell: (row) => <Money amount={row.amount} />,
    },
    { key: 'actor', header: t('columns.actor'), cell: (row) => person(row.actor) },
    {
      key: 'approver',
      header: t('columns.approver'),
      cell: (row) => (
        <span className="flex flex-wrap items-center gap-1">
          {person(row.approver)}
          {row.isOffline ? (
            <Badge tone="info" icon="clock">
              {t('control.offline')}
            </Badge>
          ) : null}
        </span>
      ),
    },
    {
      key: 'reason',
      header: t('columns.reason'),
      hideOnMobile: true,
      cell: (row) => row.reason ?? '—',
    },
  ];
  const voidColumns: Column<VoidRow>[] = [
    { key: 'time', header: t('columns.time'), cell: (row) => when(row.occurredAt) },
    ...branchColumn<VoidRow>(),
    {
      key: 'invoice',
      header: t('columns.invoice'),
      cell: (row) => invoice(row.orderId, row.invoiceNumber),
    },
    {
      key: 'target',
      header: t('columns.target'),
      cell: (row) =>
        row.target === 'item' ? `${target(row)} × ${String(row.quantity)}` : target(row),
    },
    {
      key: 'amount',
      header: t('columns.amount'),
      align: 'end',
      cell: (row) => <Money amount={row.amount} />,
    },
    {
      key: 'kitchen',
      header: t('columns.kitchen'),
      cell: (row) =>
        row.isAfterKitchen ? (
          <Badge tone="warning" icon="flame">
            {t('control.afterKitchen')}
          </Badge>
        ) : (
          <Badge icon="check">{t('control.beforeKitchen')}</Badge>
        ),
    },
    {
      key: 'actor',
      header: t('columns.actor'),
      hideOnMobile: true,
      cell: (row) => person(row.actor),
    },
    {
      key: 'approver',
      header: t('columns.approver'),
      hideOnMobile: true,
      cell: (row) => person(row.approver),
    },
    { key: 'reason', header: t('columns.reason'), cell: (row) => row.reason ?? '—' },
  ];
  const refundColumns: Column<RefundRow>[] = [
    { key: 'time', header: t('columns.time'), cell: (row) => when(row.occurredAt) },
    ...branchColumn<RefundRow>(),
    { key: 'code', header: t('columns.code'), cell: (row) => row.code },
    {
      key: 'invoice',
      header: t('columns.invoice'),
      hideOnMobile: true,
      cell: (row) => invoice(row.orderId, row.invoiceNumber),
    },
    {
      key: 'amount',
      header: t('columns.amount'),
      align: 'end',
      cell: (row) => <Money amount={row.amount} />,
    },
    {
      key: 'actor',
      header: t('columns.actor'),
      hideOnMobile: true,
      cell: (row) => person(row.actor),
    },
    {
      key: 'approver',
      header: t('columns.approver'),
      hideOnMobile: true,
      cell: (row) => person(row.approver),
    },
    { key: 'reason', header: t('columns.reason'), cell: (row) => row.reason },
    {
      key: 'flags',
      header: t('columns.flags'),
      cell: (row) => (row.flags.length > 0 ? flags(row.flags) : '—'),
    },
  ];
  const cashColumns: Column<CashDifferenceRow>[] = [
    { key: 'code', header: t('columns.session'), cell: (row) => row.code },
    ...branchColumn<CashDifferenceRow>(),
    {
      key: 'date',
      header: t('columns.businessDate'),
      hideOnMobile: true,
      cell: (row) => formatDate(row.businessDate, locale),
    },
    { key: 'cashier', header: t('columns.cashier'), cell: (row) => person(row.openedBy) },
    {
      key: 'expected',
      header: t('columns.expected'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => <Money amount={row.expected} />,
    },
    {
      key: 'counted',
      header: t('columns.counted'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => <Money amount={row.counted} />,
    },
    {
      key: 'difference',
      header: t('columns.difference'),
      align: 'end',
      cell: (row) => (
        <span className={row.difference < 0 ? 'text-danger-text font-semibold' : ''}>
          <Money amount={row.difference} />
        </span>
      ),
    },
    {
      key: 'approver',
      header: t('columns.approver'),
      hideOnMobile: true,
      cell: (row) => person(row.approvedBy),
    },
    { key: 'note', header: t('columns.note'), hideOnMobile: true, cell: (row) => row.note ?? '—' },
  ];
  const flaggedColumns: Column<FlaggedRow>[] = [
    { key: 'time', header: t('columns.time'), cell: (row) => when(row.occurredAt) },
    ...branchColumn<FlaggedRow>(),
    {
      key: 'source',
      header: t('columns.source'),
      cell: (row) => t(`control.sources.${row.source}`),
    },
    {
      key: 'document',
      header: t('columns.document'),
      cell: (row) =>
        row.source === 'command'
          ? t(`control.commands.${row.label}`, { defaultValue: row.label })
          : invoice(row.orderId, row.label),
    },
    {
      key: 'actor',
      header: t('columns.actor'),
      hideOnMobile: true,
      cell: (row) => person(row.actor),
    },
    {
      key: 'amount',
      header: t('columns.amount'),
      align: 'end',
      cell: (row) =>
        row.amount === null ? (
          '—'
        ) : row.computedAmount !== null && row.computedAmount !== row.amount ? (
          <span className="flex flex-col items-end">
            <Money amount={row.amount} />
            <span className="text-text-muted text-xs">
              {t('control.computed')}
              <Money amount={row.computedAmount} />
            </span>
          </span>
        ) : (
          <Money amount={row.amount} />
        ),
    },
    { key: 'flags', header: t('columns.flags'), cell: (row) => flags(row.flags) },
  ];
  const table = <R,>(
    label: string,
    columns: Column<R>[],
    rows: R[] | undefined,
    rowKey: (row: R) => string,
  ) => (
    <DataTable
      label={label}
      columns={columns}
      rows={rows}
      rowKey={rowKey}
      loading={report.isPending}
      error={report.isError}
      onRetry={() => {
        void report.refetch();
      }}
      empty={<EmptyState description={t('control.empty')} />}
    />
  );
  const totals = data?.totals;

  return (
    <div className="flex flex-col gap-4">
      {totals ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard
            icon="tag"
            label={t('control.discount')}
            value={<Money amount={totals.discount} />}
          />
          <StatCard
            icon="ban"
            label={t('control.voided')}
            value={<Money amount={totals.voided} />}
            note={t('control.voidedAfterKitchen', {
              amount: formatMoney(totals.voidedAfterKitchen, locale),
            })}
          />
          <StatCard
            icon="undo"
            label={t('control.refund')}
            value={<Money amount={totals.refund} />}
          />
          <StatCard
            icon="wallet"
            label={t('control.cashShortage')}
            value={<Money amount={totals.cashShortage} />}
            note={t('control.cashDifferenceNote')}
          />
          <StatCard
            icon="triangle-alert"
            label={t('control.flagged')}
            value={totals.flaggedCount}
          />
        </div>
      ) : null}
      <Card padding="none">
        <Tabs
          label={t('control.sections')}
          value={section}
          onChange={(value) => {
            const next = CONTROL_SECTIONS.find((entry) => entry === value);
            if (next) {
              setSection(next);
            }
          }}
          items={[
            {
              value: 'discounts',
              label: t('control.discounts'),
              content: table(
                t('control.discounts'),
                discountColumns,
                data?.discounts,
                (row) => `${row.orderId}:${row.target}:${row.itemName?.vi ?? ''}`,
              ),
            },
            {
              value: 'voids',
              label: t('control.voids'),
              content: table(
                t('control.voids'),
                voidColumns,
                data?.voids,
                (row) => `${row.orderId}:${row.occurredAt}`,
              ),
            },
            {
              value: 'refunds',
              label: t('control.refunds'),
              content: table(
                t('control.refunds'),
                refundColumns,
                data?.refunds,
                (row) => row.refundId,
              ),
            },
            {
              value: 'cash',
              label: t('control.cashDifferences'),
              content: table(
                t('control.cashDifferences'),
                cashColumns,
                data?.cashDifferences,
                (row) => row.sessionId,
              ),
            },
            {
              value: 'flagged',
              label: t('control.flaggedSection', { value: totals?.flaggedCount ?? 0 }),
              content: table(
                t('control.flaggedSection', { value: totals?.flaggedCount ?? 0 }),
                flaggedColumns,
                data?.flagged,
                (row) => `${row.source}:${row.id}`,
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
