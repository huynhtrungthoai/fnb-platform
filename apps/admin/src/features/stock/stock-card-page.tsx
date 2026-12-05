import { useTranslation } from 'react-i18next';

import { useIngredients, useStockCard } from '@fnb/api-client';
import {
  formatDate,
  formatDateTime,
  formatQuantity,
  formatUnitCost,
  localize,
  resolveLocale,
} from '@fnb/i18n';
import {
  Badge,
  Card,
  Checkbox,
  DataTable,
  EmptyState,
  FilterBar,
  Input,
  Money,
  PageHeader,
  Select,
  StatCard,
} from '@fnb/ui-web';

import { useWorkingAccess } from '../../lib/use-working-branch';

import type { StockCardLine, StockMovementKind } from '@fnb/contract';
import type { BadgeTone, Column, IconName } from '@fnb/ui-web';

/** What the stock card shows, kept in the URL. */
export interface StockCardFilters {
  ingredientId: string;
  from: string;
  to: string;
  groupSales: boolean;
}

const KIND: Record<StockMovementKind, { tone: BadgeTone; icon: IconName }> = {
  receipt: { tone: 'success', icon: 'arrow-in' },
  sale: { tone: 'info', icon: 'receipt' },
  issue: { tone: 'warning', icon: 'trash' },
  adjustment: { tone: 'neutral', icon: 'sliders' },
  refund_return: { tone: 'success', icon: 'restore' },
  reversal: { tone: 'danger', icon: 'undo' },
};

const SCALE = 1000;
const sum = (values: readonly number[]) =>
  values.reduce((total, value) => total + Math.round(value * SCALE), 0) / SCALE;

export interface StockCardPageProps {
  filters: StockCardFilters;
  onFiltersChange: (filters: StockCardFilters) => void;
  onBack: () => void;
}

/**
 * K7 Stock card (INV-43): every movement of one ingredient at the working branch over business
 * days, with a running balance. Sales sit on their sale day even when synced late; reversals are
 * opposite lines, the original stays.
 */
export function StockCardPage({ filters, onFiltersChange, onBack }: StockCardPageProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const branch = useWorkingAccess().current?.branch;
  const ingredients = useIngredients({ includeInactive: true });
  const card = useStockCard(
    filters.ingredientId
      ? {
          ingredientId: filters.ingredientId,
          from: filters.from,
          to: filters.to,
          groupSales: filters.groupSales,
        }
      : null,
  );
  const ingredient = (ingredients.data ?? []).find((row) => row.id === filters.ingredientId);
  const unit = ingredient?.baseUnit ?? '';
  const set = (patch: Partial<StockCardFilters>) => {
    onFiltersChange({ ...filters, ...patch });
  };
  const lines = card.data?.lines ?? [];
  const sales = sum(lines.filter((line) => line.kind === 'sale').map((line) => line.quantity));
  const others = sum(
    lines.filter((line) => line.kind !== 'sale' && line.quantity < 0).map((line) => line.quantity),
  );

  const columns: Column<StockCardLine>[] = [
    {
      key: 'at',
      header: t('card.columns.at'),
      cell: (line) =>
        line.groupedCount > 1 || (line.kind === 'sale' && line.sourceId === null)
          ? formatDate(line.businessDate, locale)
          : formatDateTime(line.occurredAt, locale),
    },
    {
      key: 'kind',
      header: t('card.columns.kind'),
      cell: (line) => (
        <Badge tone={KIND[line.kind].tone} icon={KIND[line.kind].icon}>
          {t(`card.kinds.${line.kind}`)}
        </Badge>
      ),
    },
    {
      key: 'doc',
      header: t('card.columns.doc'),
      cell: (line) =>
        line.sourceCode ? (
          <code>{line.sourceCode}</code>
        ) : line.kind === 'sale' ? (
          t('card.saleDay', { date: formatDate(line.businessDate, locale) })
        ) : (
          '—'
        ),
    },
    {
      key: 'desc',
      header: t('card.columns.desc'),
      hideOnMobile: true,
      cell: (line) =>
        line.groupedCount > 1
          ? t('card.groupedSales', { count: line.groupedCount })
          : (line.note ?? '—'),
    },
    {
      key: 'in',
      header: t('card.columns.in'),
      align: 'end',
      cell: (line) =>
        line.quantity > 0 ? formatQuantity(line.quantity, unit, locale, { signed: true }) : '',
    },
    {
      key: 'out',
      header: t('card.columns.out'),
      align: 'end',
      cell: (line) =>
        line.quantity < 0 ? formatQuantity(line.quantity, unit, locale, { signed: true }) : '',
    },
    {
      key: 'balance',
      header: t('card.columns.balance'),
      align: 'end',
      cell: (line) => (
        <span className={line.isNegative ? 'text-danger-text font-semibold' : 'font-semibold'}>
          {formatQuantity(line.balance, unit, locale)}
        </span>
      ),
    },
    {
      key: 'cost',
      header: t('card.columns.unitCost'),
      align: 'end',
      hideOnMobile: true,
      cell: (line) => (line.unitCost === null ? '—' : formatUnitCost(line.unitCost, unit, locale)),
    },
    {
      key: 'value',
      header: t('card.columns.value'),
      align: 'end',
      hideOnMobile: true,
      cell: (line) => (line.value === null ? '—' : <Money amount={line.value} />),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[
          { label: t('crumb') },
          { label: t('stock.crumb'), onSelect: onBack },
          { label: t('card.crumb') },
        ]}
        title={
          ingredient
            ? t('card.title', { name: localize(ingredient.name, locale) })
            : t('card.crumb')
        }
        description={
          ingredient
            ? t('card.description', {
                code: ingredient.code,
                branch: branch?.name ?? '',
                unit: localize(ingredient.baseUnit, locale),
              })
            : t('card.pickHint')
        }
      />
      <FilterBar
        isFiltered={filters.groupSales}
        onClear={() => {
          set({ groupSales: false });
        }}
      >
        <Select
          label={t('card.ingredient')}
          options={(ingredients.data ?? []).map((row) => ({
            value: row.id,
            label: `${localize(row.name, locale)} · ${row.code}`,
          }))}
          value={filters.ingredientId}
          placeholder={t('recipes.pickIngredient')}
          onChange={(ingredientId) => {
            set({ ingredientId });
          }}
        />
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
        <Checkbox
          checked={filters.groupSales}
          label={t('card.groupSales')}
          onChange={(groupSales) => {
            set({ groupSales });
          }}
        />
      </FilterBar>
      {!filters.ingredientId ? (
        <Card>
          <EmptyState title={t('card.pick')} description={t('card.pickHint')} />
        </Card>
      ) : (
        <>
          {card.data ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              <StatCard
                label={t('card.stats.opening')}
                value={formatQuantity(card.data.openingQuantity, unit, locale)}
              />
              <StatCard
                label={t('card.stats.in')}
                value={formatQuantity(card.data.totalIn, unit, locale, { signed: true })}
              />
              <StatCard
                label={t('card.stats.sales')}
                value={formatQuantity(sales, unit, locale, { signed: true })}
              />
              <StatCard
                label={t('card.stats.others')}
                value={formatQuantity(others, unit, locale, { signed: true })}
              />
              <StatCard
                label={t('card.stats.closing')}
                value={formatQuantity(card.data.closingQuantity, unit, locale)}
                note={
                  card.data.currentAvgCost === null
                    ? undefined
                    : t('card.stats.avgNow', {
                        cost: formatUnitCost(card.data.currentAvgCost, unit, locale),
                      })
                }
              />
            </div>
          ) : null}
          <DataTable
            label={t('card.listLabel')}
            columns={columns}
            rows={card.data?.lines}
            rowKey={(line) => line.id}
            loading={card.isPending}
            error={card.isError}
            onRetry={() => {
              void card.refetch();
            }}
            rowTone={(line) => (line.kind === 'reversal' ? 'muted' : 'default')}
            empty={<EmptyState title={t('card.empty')} />}
            footer={<p className="text-text-muted text-sm">{t('card.footer')}</p>}
          />
        </>
      )}
    </div>
  );
}
