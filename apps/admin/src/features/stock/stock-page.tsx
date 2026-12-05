import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useIngredientGroups, useRecipeOverview, useStockLevels } from '@fnb/api-client';
import { formatDateTime, formatQuantity, formatUnitCost, localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  Can,
  Checkbox,
  DataTable,
  EmptyState,
  FilterBar,
  IconButton,
  Money,
  PageHeader,
  Select,
  StatCard,
  usePermission,
} from '@fnb/ui-web';

import { useWorkingAccess } from '../../lib/use-working-branch';
import { StockStatusBadge } from '../../shared-components/stock-status-badge';
import { BranchMinStockDialog } from './branch-min-stock-dialog';

import type { StockLevel, StockRow } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

/** What the stock screen shows, kept in the URL. */
export interface StockFilters {
  groupId: string;
  alertsOnly: boolean;
}

const ALL = 'all';

export interface StockPageProps {
  filters: StockFilters;
  onFiltersChange: (filters: StockFilters) => void;
  onOpenCard: (ingredientId: string) => void;
  onOpenStocktakes: () => void;
  /** Opens the stock movement report; the button is hidden without it. */
  onOpenReport?: () => void;
}

/**
 * K6 Stock on hand by branch (INV-42, 44): each ingredient at every branch the caller sees (D-40)
 * against that branch's minimum, with the average cost and value of the working branch for
 * `inventory.view_cost`. Stock may go negative; it is flagged for checking (INV-33).
 */
export function StockPage({
  filters,
  onFiltersChange,
  onOpenCard,
  onOpenStocktakes,
  onOpenReport,
}: StockPageProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const canSeeCost = usePermission('inventory.view_cost');
  // D-69: the branch's stock keeper or whoever manages the shared ingredients.
  const canReceive = usePermission('inventory.receive');
  const canManageItems = usePermission('inventory.manage_items');
  const canSetMin = canReceive || canManageItems;
  const access = useWorkingAccess();
  const workingId = access.current?.branch.id ?? null;
  const stock = useStockLevels({
    ...(filters.groupId ? { groupId: filters.groupId } : {}),
    ...(filters.alertsOnly ? { alertsOnly: true } : {}),
  });
  const groups = useIngredientGroups();
  const recipes = useRecipeOverview();
  const [editingMin, setEditingMin] = useState<{ row: StockRow; level: StockLevel } | null>(null);
  const set = (patch: Partial<StockFilters>) => {
    onFiltersChange({ ...filters, ...patch });
  };

  const rows = stock.data ?? [];
  const branchIds = rows[0]?.levels.map((level) => level.branchId) ?? [];
  const branchName = new Map(access.branches.map((entry) => [entry.branch.id, entry.branch.name]));
  const levels = rows.flatMap((row) => row.levels);
  const lowCount = rows.filter((row) =>
    row.levels.some((level) => level.status === 'low' || level.status === 'out'),
  ).length;
  const negative = rows.filter((row) => row.levels.some((level) => level.status === 'negative'));
  const value = levels.reduce(
    (sum, level) => sum + (level.quantity > 0 && level.value !== null ? level.value : 0),
    0,
  );
  const missingRecipes = (recipes.data ?? []).filter((row) => row.status === 'missing').length;
  const lastUpdate = levels
    .map((level) => level.lastMovementAt)
    .filter((at): at is string => at !== null)
    .sort()
    .at(-1);
  const working = (row: StockRow) => row.levels.find((level) => level.branchId === workingId);

  const branchColumn = (branchId: string): Column<StockRow> => ({
    key: `branch-${branchId}`,
    header: branchName.get(branchId) ?? '—',
    align: 'end',
    cell: (row) => {
      const level = row.levels.find((entry) => entry.branchId === branchId);
      if (!level) {
        return '—';
      }
      const canEdit = canSetMin && branchId === workingId;
      return (
        <span className="flex flex-col items-end gap-1">
          <span className="font-semibold">
            {formatQuantity(level.quantity, row.baseUnit, locale)}
          </span>
          {level.status === 'ok' ? null : <StockStatusBadge status={level.status} />}
          {canEdit ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setEditingMin({ row, level });
              }}
            >
              {t('stock.minimum', {
                quantity: formatQuantity(level.minStock, row.baseUnit, locale),
              })}
            </Button>
          ) : (
            <span className="text-text-muted text-xs">
              {t('stock.minimum', {
                quantity: formatQuantity(level.minStock, row.baseUnit, locale),
              })}
            </span>
          )}
        </span>
      );
    },
  });

  const columns: Column<StockRow>[] = [
    {
      key: 'name',
      header: t('stock.columns.ingredient'),
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-semibold">{localize(row.name, locale)}</span>
          <span className="text-text-muted text-xs">{row.code}</span>
        </span>
      ),
    },
    {
      key: 'unit',
      header: t('stock.columns.unit'),
      hideOnMobile: true,
      cell: (row) => localize(row.baseUnit, locale),
    },
    ...branchIds.map(branchColumn),
    ...(canSeeCost
      ? [
          {
            key: 'cost',
            header: t('stock.columns.avgCost'),
            align: 'end' as const,
            hideOnMobile: true,
            cell: (row: StockRow) => {
              const cost = working(row)?.avgCost ?? null;
              return cost === null ? '—' : formatUnitCost(cost, row.baseUnit, locale);
            },
          },
          {
            key: 'value',
            header: t('stock.columns.value'),
            align: 'end' as const,
            cell: (row: StockRow) => {
              const amount = working(row)?.value ?? null;
              return amount === null ? '—' : <Money amount={amount} />;
            },
          },
        ]
      : []),
    {
      key: 'card',
      header: t('stock.columns.card'),
      align: 'end',
      cell: (row) => (
        <IconButton
          icon="history"
          label={t('stock.openCard', { name: localize(row.name, locale) })}
          onClick={() => {
            onOpenCard(row.ingredientId);
          }}
        />
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('crumb') }, { label: t('stock.crumb') }]}
        title={t('stock.title')}
        description={
          lastUpdate
            ? t('stock.descriptionAt', { time: formatDateTime(lastUpdate, locale) })
            : t('stock.description')
        }
        actions={
          <>
            {onOpenReport ? (
              <Button icon="chart" onClick={onOpenReport}>
                {t('stock.report')}
              </Button>
            ) : null}
            <Can permission="inventory.count">
              <Button variant="primary" icon="list-check" onClick={onOpenStocktakes}>
                {t('counts.create')}
              </Button>
            </Can>
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {canSeeCost ? (
          <StatCard
            label={t('stock.stats.value', { count: branchIds.length })}
            value={<Money amount={value} />}
            icon="wallet"
          />
        ) : null}
        <StatCard
          label={t('stock.stats.low')}
          value={t('stock.stats.ingredients', { count: lowCount })}
          note={t('stock.stats.lowNote')}
          icon="triangle-alert"
        />
        <StatCard
          label={t('stock.stats.negative')}
          value={t('stock.stats.ingredients', { count: negative.length })}
          note={
            negative[0]
              ? t('stock.stats.negativeNote', { name: localize(negative[0].name, locale) })
              : undefined
          }
          icon="circle-alert"
        />
        <StatCard
          label={t('stock.stats.noRecipe')}
          value={t('stock.stats.products', { count: missingRecipes })}
          note={t('stock.stats.noRecipeNote')}
          icon="list"
        />
      </div>
      <FilterBar
        isFiltered={filters.groupId !== '' || filters.alertsOnly}
        onClear={() => {
          onFiltersChange({ groupId: '', alertsOnly: false });
        }}
      >
        <Select
          label={t('ingredients.filters.group')}
          hideLabel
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
        <Checkbox
          checked={filters.alertsOnly}
          label={t('stock.alertsOnly')}
          onChange={(alertsOnly) => {
            set({ alertsOnly });
          }}
        />
      </FilterBar>
      <DataTable
        label={t('stock.listLabel')}
        columns={columns}
        rows={stock.data}
        rowKey={(row) => row.ingredientId}
        loading={stock.isPending}
        error={stock.isError}
        onRetry={() => {
          void stock.refetch();
        }}
        rowTone={(row) =>
          row.levels.some((level) => level.status === 'negative') ? 'warning' : 'default'
        }
        empty={
          <EmptyState title={filters.alertsOnly ? t('stock.emptyAlerts') : t('stock.empty')} />
        }
        footer={<p className="text-text-muted text-sm">{t('stock.footer')}</p>}
      />
      {editingMin ? (
        <BranchMinStockDialog
          row={editingMin.row}
          level={editingMin.level}
          branchName={branchName.get(editingMin.level.branchId) ?? ''}
          onClose={() => {
            setEditingMin(null);
          }}
        />
      ) : null}
    </div>
  );
}
