import { useTranslation } from 'react-i18next';

import { useModifierGroups, useProducts, useRecipeOverview } from '@fnb/api-client';
import { MAX_PAGE_SIZE } from '@fnb/contract';
import { localize, resolveLocale } from '@fnb/i18n';
import { Badge, Card, Checkbox, DataTable, EmptyState, FilterBar, PageHeader } from '@fnb/ui-web';

import { searchText } from '../../lib/search-text';
import { RecipeEditor } from './recipe-editor';

import type { Product, RecipeOverviewItem, RecipeStatus } from '@fnb/contract';
import type { BadgeTone, Column, IconName } from '@fnb/ui-web';

/** What the recipe screen shows, kept in the URL. */
export interface RecipeFilters {
  productId: string;
  search: string;
  missingOnly: boolean;
}

export interface RecipesPageProps {
  filters: RecipeFilters;
  onFiltersChange: (filters: RecipeFilters) => void;
}

const LOOK: Record<RecipeStatus, { tone: BadgeTone; icon: IconName }> = {
  complete: { tone: 'success', icon: 'check' },
  partial: { tone: 'warning', icon: 'triangle-alert' },
  missing: { tone: 'warning', icon: 'triangle-alert' },
};

interface Row {
  product: Product;
  overview: RecipeOverviewItem | undefined;
}

/**
 * K2 Recipes by product (INV-10 → 14): products with their recipe status, so the ones sold
 * without deducting stock stand out, and the recipe editor of the chosen product.
 */
export function RecipesPage({ filters, onFiltersChange }: RecipesPageProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const products = useProducts({ pageSize: MAX_PAGE_SIZE, status: 'active' });
  const overview = useRecipeOverview();
  const groups = useModifierGroups();
  const set = (patch: Partial<RecipeFilters>) => {
    onFiltersChange({ ...filters, ...patch });
  };
  const statusOf = new Map((overview.data ?? []).map((row) => [row.productId, row]));
  const all: Row[] = (products.data?.data ?? []).map((product) => ({
    product,
    overview: statusOf.get(product.id),
  }));
  const query = searchText(filters.search);
  const rows = all.filter(
    (row) =>
      (!filters.missingOnly || (row.overview?.status ?? 'missing') !== 'complete') &&
      (!query ||
        searchText(`${localize(row.product.name, locale)} ${row.product.sku ?? ''}`).includes(
          query,
        )),
  );
  const missing = all.filter((row) => (row.overview?.status ?? 'missing') === 'missing').length;
  const partial = all.filter((row) => row.overview?.status === 'partial').length;
  const selected = all.find((row) => row.product.id === filters.productId) ?? null;

  const columns: Column<Row>[] = [
    {
      key: 'product',
      header: t('recipes.list.product'),
      cell: (row) => (
        <button
          type="button"
          className="text-text focus-visible:outline-ring text-start font-semibold hover:underline focus-visible:outline-2"
          onClick={() => {
            set({ productId: row.product.id });
          }}
        >
          {localize(row.product.name, locale)}
          <span className="text-text-muted block text-xs font-normal">
            {[
              row.product.sku,
              row.product.variants.map((variant) => localize(variant.name, locale)).join(', '),
            ]
              .filter(Boolean)
              .join(' · ')}
          </span>
        </button>
      ),
    },
    {
      key: 'status',
      header: t('recipes.list.status'),
      align: 'end',
      cell: (row) => {
        const status = row.overview?.status ?? 'missing';
        return (
          <Badge tone={LOOK[status].tone} icon={LOOK[status].icon}>
            {t(`recipes.status.${status}`)}
          </Badge>
        );
      },
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('crumb') }, { label: t('recipes.crumb') }]}
        title={t('recipes.title')}
        description={t('recipes.summary', { missing, partial })}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-3">
          <FilterBar
            search={{
              label: t('recipes.list.search'),
              value: filters.search,
              onChange: (search) => {
                set({ search });
              },
            }}
            isFiltered={filters.search !== '' || filters.missingOnly}
            onClear={() => {
              set({ search: '', missingOnly: false });
            }}
          >
            <Checkbox
              checked={filters.missingOnly}
              label={t('recipes.list.missingOnly')}
              onChange={(missingOnly) => {
                set({ missingOnly });
              }}
            />
          </FilterBar>
          <DataTable
            label={t('recipes.list.label')}
            columns={columns}
            rows={products.data && overview.data ? rows : undefined}
            rowKey={(row) => row.product.id}
            loading={products.isPending || overview.isPending}
            error={products.isError || overview.isError}
            onRetry={() => {
              void products.refetch();
              void overview.refetch();
            }}
            rowTone={(row) => (row.product.id === filters.productId ? 'selected' : 'default')}
            empty={<EmptyState title={t('recipes.list.empty')} />}
          />
        </div>
        <div className="min-w-0 lg:col-span-2">
          {selected ? (
            <Card title={localize(selected.product.name, locale)}>
              <RecipeEditor
                key={selected.product.id}
                product={selected.product}
                groups={groups.data ?? []}
              />
            </Card>
          ) : (
            <Card>
              <EmptyState
                title={t('recipes.pickProduct')}
                description={t('recipes.pickProductHint')}
              />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
