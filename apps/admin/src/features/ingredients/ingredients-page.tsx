import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useIngredientGroups,
  useIngredients,
  useStockLevels,
  useSuppliers,
  useUpdateIngredient,
} from '@fnb/api-client';
import { formatQuantity, formatUnitCost, localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  Can,
  Checkbox,
  DataTable,
  EmptyState,
  FilterBar,
  IconButton,
  Menu,
  PageHeader,
  Select,
  Tabs,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { searchText } from '../../lib/search-text';
import { useWorkingAccess } from '../../lib/use-working-branch';
import { Notice } from '../../shared-components/notice';
import { StockStatusBadge } from '../../shared-components/stock-status-badge';
import { IngredientDialog } from './ingredient-dialog';
import { totalQuantity, unitSummary, worstStatus } from './ingredient-display';
import { IngredientGroupsDialog } from './ingredient-groups-dialog';
import { SuppliersTab } from './suppliers-tab';

import type { Ingredient, StockRow, Supplier } from '@fnb/contract';
import type { Column, MenuItem } from '@fnb/ui-web';

/** What the ingredient screen shows, kept in the URL. */
export interface IngredientFilters {
  tab: 'ingredients' | 'suppliers';
  search: string;
  groupId: string;
  supplierId: string;
  lowOnly: boolean;
}

/** Filters of a fresh visit. */
export const DEFAULT_INGREDIENT_FILTERS: IngredientFilters = {
  tab: 'ingredients',
  search: '',
  groupId: '',
  supplierId: '',
  lowOnly: false,
};

const ALL = 'all';

export interface IngredientsPageProps {
  filters: IngredientFilters;
  onFiltersChange: (filters: IngredientFilters) => void;
  /** Opens the stock screen; the shortcut is hidden without it. */
  onOpenStock?: () => void;
  /** Opens the stock card of an ingredient; the action is hidden without it. */
  onOpenStockCard?: (ingredientId: string) => void;
}

/**
 * K1 Ingredients and suppliers (INV-01 → 03): shared by every branch. Stock and average cost are
 * read from the branches the caller sees; costs only with `inventory.view_cost`.
 */
export function IngredientsPage({
  filters,
  onFiltersChange,
  onOpenStock,
  onOpenStockCard,
}: IngredientsPageProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const canManage = usePermission('inventory.manage_items');
  const canSeeCost = usePermission('inventory.view_cost');
  const ingredients = useIngredients({ includeInactive: true });
  const groups = useIngredientGroups();
  const suppliers = useSuppliers({ includeInactive: true });
  const stock = useStockLevels();
  const update = useUpdateIngredient();
  const workingId = useWorkingAccess().current?.branch.id ?? null;
  const [editing, setEditing] = useState<Ingredient | 'new' | null>(null);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | 'new' | null>(null);
  const [isGroupsOpen, setGroupsOpen] = useState(false);
  const set = (patch: Partial<IngredientFilters>) => {
    onFiltersChange({ ...filters, ...patch });
  };

  const stockOf = new Map<string, StockRow>(
    (stock.data ?? []).map((row) => [row.ingredientId, row]),
  );
  const groupName = new Map(
    (groups.data ?? []).map((group) => [group.id, localize(group.name, locale)]),
  );
  const supplierName = new Map((suppliers.data ?? []).map((row) => [row.id, row.name]));
  const all = ingredients.data ?? [];
  const query = searchText(filters.search);
  const rows = all.filter((row) => {
    if (query && !searchText(`${localize(row.name, locale)} ${row.code}`).includes(query)) {
      return false;
    }
    if (filters.groupId && row.groupId !== filters.groupId) {
      return false;
    }
    if (filters.supplierId && !row.supplierIds.includes(filters.supplierId)) {
      return false;
    }
    return !filters.lowOnly || (row.isActive && worstStatus(stockOf.get(row.id)) !== 'ok');
  });
  const active = all.filter((row) => row.isActive);
  const lowCount = active.filter((row) => {
    const status = worstStatus(stockOf.get(row.id));
    return status === 'low' || status === 'out';
  }).length;
  const negativeCount = active.filter(
    (row) => worstStatus(stockOf.get(row.id)) === 'negative',
  ).length;
  const isFiltered =
    filters.search !== '' || filters.groupId !== '' || filters.supplierId !== '' || filters.lowOnly;

  const setActive = (row: Ingredient, isActive: boolean) => {
    update.mutate(
      { id: row.id, input: { isActive } },
      {
        onSuccess: () => {
          toast({
            tone: 'success',
            message: t(isActive ? 'ingredients.toast.resumed' : 'ingredients.toast.stopped', {
              name: localize(row.name, locale),
            }),
          });
        },
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };

  const columns: Column<Ingredient>[] = [
    {
      key: 'name',
      header: t('ingredients.columns.name'),
      cell: (row) => <span className="font-semibold">{localize(row.name, locale)}</span>,
    },
    { key: 'code', header: t('ingredients.columns.code'), cell: (row) => <code>{row.code}</code> },
    {
      key: 'group',
      header: t('ingredients.columns.group'),
      hideOnMobile: true,
      cell: (row) => (row.groupId ? (groupName.get(row.groupId) ?? '—') : '—'),
    },
    {
      key: 'unit',
      header: t('ingredients.columns.unit'),
      hideOnMobile: true,
      cell: (row) => unitSummary(row, locale),
    },
    ...(canSeeCost
      ? [
          {
            key: 'cost',
            header: t('ingredients.columns.avgCost'),
            align: 'end' as const,
            hideOnMobile: true,
            cell: (row: Ingredient) => {
              const cost =
                stockOf.get(row.id)?.levels.find((level) => level.branchId === workingId)
                  ?.avgCost ?? null;
              return cost === null ? '—' : formatUnitCost(cost, row.baseUnit, locale);
            },
          },
        ]
      : []),
    {
      key: 'min',
      header: t('ingredients.columns.minStock'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => formatQuantity(row.minStock, row.baseUnit, locale),
    },
    {
      key: 'stock',
      header: t('ingredients.columns.stock'),
      align: 'end',
      cell: (row) => formatQuantity(totalQuantity(stockOf.get(row.id)), row.baseUnit, locale),
    },
    {
      key: 'status',
      header: t('ingredients.columns.status'),
      cell: (row) => (
        <StockStatusBadge status={row.isActive ? worstStatus(stockOf.get(row.id)) : 'inactive'} />
      ),
    },
    {
      key: 'suppliers',
      header: t('ingredients.columns.suppliers'),
      hideOnMobile: true,
      cell: (row) =>
        row.supplierIds
          .map((id) => supplierName.get(id) ?? '')
          .filter(Boolean)
          .join(', ') || '—',
    },
    {
      key: 'actions',
      header: t('ingredients.columns.actions'),
      align: 'end',
      cell: (row) => {
        const items: MenuItem[] = [
          ...(onOpenStockCard
            ? [
                {
                  key: 'card',
                  label: t('ingredients.actions.stockCard'),
                  icon: 'history' as const,
                  onSelect: () => {
                    onOpenStockCard(row.id);
                  },
                },
              ]
            : []),
          ...(canManage
            ? [
                {
                  key: 'edit',
                  label: t('common:actions.edit'),
                  icon: 'edit' as const,
                  onSelect: () => {
                    setEditing(row);
                  },
                },
                {
                  key: 'active',
                  label: row.isActive
                    ? t('ingredients.actions.stop')
                    : t('ingredients.actions.resume'),
                  icon: row.isActive ? ('ban' as const) : ('restore' as const),
                  onSelect: () => {
                    setActive(row, !row.isActive);
                  },
                },
              ]
            : []),
        ];
        return (
          <Menu
            align="end"
            trigger={
              <IconButton
                icon="more"
                label={t('ingredients.actions.menu', { name: localize(row.name, locale) })}
              />
            }
            items={items}
          />
        );
      },
    },
  ];

  const ingredientsTab = (
    <div className="flex flex-col gap-4">
      {lowCount + negativeCount > 0 ? (
        <Notice
          tone={negativeCount > 0 ? 'danger' : 'warning'}
          action={
            onOpenStock ? (
              <Button size="sm" variant="ghost" icon="layers" onClick={onOpenStock}>
                {t('ingredients.alert.open')}
              </Button>
            ) : undefined
          }
        >
          {t('ingredients.alert.text', { low: lowCount, negative: negativeCount })}
        </Notice>
      ) : null}
      <FilterBar
        search={{
          label: t('ingredients.searchLabel'),
          value: filters.search,
          onChange: (search) => {
            set({ search });
          },
          placeholder: t('ingredients.searchPlaceholder'),
        }}
        isFiltered={isFiltered}
        onClear={() => {
          onFiltersChange({ ...DEFAULT_INGREDIENT_FILTERS, tab: filters.tab });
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
          onChange={(value) => {
            set({ groupId: value === ALL ? '' : value });
          }}
        />
        <Select
          label={t('ingredients.filters.supplier')}
          hideLabel
          options={[
            { value: ALL, label: t('ingredients.filters.allSuppliers') },
            ...(suppliers.data ?? []).map((row) => ({ value: row.id, label: row.name })),
          ]}
          value={filters.supplierId || ALL}
          onChange={(value) => {
            set({ supplierId: value === ALL ? '' : value });
          }}
        />
        <Checkbox
          checked={filters.lowOnly}
          label={t('ingredients.filters.lowOnly')}
          onChange={(lowOnly) => {
            set({ lowOnly });
          }}
        />
      </FilterBar>
      <DataTable
        label={t('ingredients.listLabel')}
        columns={columns}
        rows={ingredients.data ? rows : undefined}
        rowKey={(row) => row.id}
        loading={ingredients.isPending}
        error={ingredients.isError}
        onRetry={() => {
          void ingredients.refetch();
        }}
        rowTone={(row) => (row.isActive ? 'default' : 'muted')}
        empty={
          <EmptyState
            title={isFiltered ? t('ingredients.emptyFiltered') : t('ingredients.empty')}
          />
        }
        footer={
          canSeeCost ? null : (
            <p className="text-text-muted text-sm">{t('ingredients.costHidden')}</p>
          )
        }
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('crumb') }, { label: t('ingredients.crumb') }]}
        title={t('ingredients.title')}
        description={t('ingredients.summary', {
          ingredients: active.length,
          suppliers: (suppliers.data ?? []).filter((row) => row.isActive).length,
        })}
        actions={
          filters.tab === 'suppliers' ? (
            <Can permission="supplier.manage">
              <Button
                variant="primary"
                icon="plus"
                onClick={() => {
                  setEditingSupplier('new');
                }}
              >
                {t('suppliers.add')}
              </Button>
            </Can>
          ) : (
            <Can permission="inventory.manage_items">
              <Button
                icon="folder"
                onClick={() => {
                  setGroupsOpen(true);
                }}
              >
                {t('groups.open')}
              </Button>
              <Button
                variant="primary"
                icon="plus"
                onClick={() => {
                  setEditing('new');
                }}
              >
                {t('ingredients.add')}
              </Button>
            </Can>
          )
        }
      />
      <Tabs
        label={t('ingredients.tabsLabel')}
        value={filters.tab}
        onChange={(value) => {
          set({ tab: value === 'suppliers' ? 'suppliers' : 'ingredients' });
        }}
        items={[
          {
            value: 'ingredients',
            label: t('ingredients.tabs.ingredients', { count: active.length }),
            content: ingredientsTab,
          },
          {
            value: 'suppliers',
            label: t('ingredients.tabs.suppliers', {
              count: (suppliers.data ?? []).filter((row) => row.isActive).length,
            }),
            content: (
              <SuppliersTab
                suppliers={suppliers}
                ingredients={all}
                editing={editingSupplier}
                onEdit={setEditingSupplier}
              />
            ),
          },
        ]}
      />
      {editing ? (
        <IngredientDialog
          ingredient={editing === 'new' ? null : editing}
          groups={groups.data ?? []}
          onClose={() => {
            setEditing(null);
          }}
        />
      ) : null}
      {isGroupsOpen ? (
        <IngredientGroupsDialog
          groups={groups.data ?? []}
          onClose={() => {
            setGroupsOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
