import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useApi,
  useCategories,
  useDeleteProduct,
  useDuplicateProduct,
  useMe,
  useMenuVersion,
  useProducts,
  useSetProductActive,
} from '@fnb/api-client';
import { formatDateTime, localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  EmptyState,
  FilterBar,
  IconButton,
  Menu,
  Money,
  PageHeader,
  Pagination,
  Select,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { resolveWorkingAccess } from '../../lib/access';
import { useSelectedBranchId } from '../../lib/branch-store';
import { saveBlob } from '../../lib/download';
import { useApiErrorMessage } from '../../lib/form-errors';
import { useDebouncedValue } from '../../lib/use-debounced-value';
import { MenuImportDialog } from './menu-import-dialog';
import { productPriceRange, productStatus } from './product-display';

import type { ProductStatus } from './product-display';
import type { Product, ProductListQuery } from '@fnb/contract';
import type { BadgeTone, Column, IconName } from '@fnb/ui-web';

/** Status filter of the list: everything, or one status at the working branch. */
export type ProductStatusFilter = 'all' | ProductStatus;

/** Filters of the product list, kept in the URL. */
export interface ProductFilters {
  page: number;
  search: string;
  categoryId: string;
  status: ProductStatusFilter;
}

export const DEFAULT_PRODUCT_FILTERS: ProductFilters = {
  page: 1,
  search: '',
  categoryId: '',
  status: 'all',
};

const PAGE_SIZE = 20;
const ALL = 'all';

const STATUS_BADGE: Record<ProductStatus, { tone: BadgeTone; icon: IconName }> = {
  available: { tone: 'success', icon: 'check' },
  soldOut: { tone: 'warning', icon: 'triangle-alert' },
  disabled: { tone: 'neutral', icon: 'ban' },
  inactive: { tone: 'neutral', icon: 'ban' },
};

const STATUS_FILTERS: readonly ProductStatusFilter[] = [
  'all',
  'available',
  'soldOut',
  'disabled',
  'inactive',
];

function isStatusFilter(value: string): value is ProductStatusFilter {
  return (STATUS_FILTERS as readonly string[]).includes(value);
}

/** Query of a status filter: a product state, or an availability at the working branch. */
function statusQuery(status: ProductStatusFilter): Partial<ProductListQuery> {
  switch (status) {
    case 'all':
      return {};
    case 'inactive':
      return { status: 'inactive' };
    case 'available':
      return { availability: 'available' };
    case 'soldOut':
      return { availability: 'sold_out' };
    case 'disabled':
      return { availability: 'disabled' };
  }
}

export interface ProductsListPageProps {
  filters: ProductFilters;
  onFiltersChange: (filters: ProductFilters) => void;
  /** Opens the form of a new product. */
  onCreate: () => void;
  /** Opens the form of a product. */
  onOpen: (id: string) => void;
}

/**
 * TD Products (MENU-18): search without accents, filter by category and by how the working
 * branch sells each product. Same list pattern as Staff: `PageHeader` → `FilterBar` →
 * `DataTable` → `Pagination`.
 */
export function ProductsListPage({
  filters,
  onFiltersChange,
  onCreate,
  onOpen,
}: ProductsListPageProps) {
  const { t, i18n } = useTranslation(['menu', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const me = useMe();
  const working = resolveWorkingAccess(me.data, useSelectedBranchId()).current;
  const branchId = working?.branch.id ?? null;
  const canManage = usePermission('menu.manage');
  // MENU-17: workbook import and export of the shared menu.
  const canImportExport = usePermission('menu.import_export');
  const api = useApi();
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const exportMenu = () => {
    setIsExporting(true);
    api.menuExcel
      .exportMenu(locale)
      .then((blob) => {
        saveBlob(blob, 'menu.xlsx');
      })
      .catch((error: unknown) => {
        toast({ tone: 'danger', message: apiErrorMessage(error) });
      })
      .finally(() => {
        setIsExporting(false);
      });
  };
  const [searchText, setSearchText] = useState(filters.search);
  const debouncedSearch = useDebouncedValue(searchText);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [stopTarget, setStopTarget] = useState<Product | null>(null);
  const duplicate = useDuplicateProduct();
  const setActive = useSetProductActive();
  const remove = useDeleteProduct();

  useEffect(() => {
    if (debouncedSearch !== filters.search) {
      onFiltersChange({ ...filters, search: debouncedSearch, page: 1 });
    }
  }, [debouncedSearch, filters, onFiltersChange]);

  const query: Partial<ProductListQuery> = {
    page: filters.page,
    pageSize: PAGE_SIZE,
    ...(filters.search ? { search: filters.search } : {}),
    ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    ...(branchId ? { branchId } : {}),
    ...statusQuery(filters.status),
  };
  // Wait for the working branch, so the first request already carries it.
  const products = useProducts(query, { enabled: me.data !== undefined });
  const categories = useCategories();
  const version = useMenuVersion(branchId);
  const categoryName = new Map(
    (categories.data ?? []).map((row) => [row.id, localize(row.name, locale)]),
  );
  const isFiltered = filters.search !== '' || filters.categoryId !== '' || filters.status !== 'all';
  const set = (patch: Partial<ProductFilters>) => {
    onFiltersChange({ ...filters, page: 1, ...patch });
  };

  const done = (message: string) => () => {
    toast({ tone: 'success', message });
  };
  const failed = (error: unknown) => {
    toast({ tone: 'danger', message: apiErrorMessage(error) });
  };

  const columns: Column<Product>[] = [
    {
      key: 'product',
      header: t('products.columns.product'),
      cell: (product) => (
        <span className="flex min-w-0 flex-col">
          <button
            type="button"
            onClick={() => {
              onOpen(product.id);
            }}
            className="text-text focus-visible:outline-ring self-start text-start font-semibold hover:underline focus-visible:outline-2"
          >
            {localize(product.name, locale)}
          </button>
          {product.name.en ? (
            <span className="text-text-muted text-xs">
              {locale === 'vi' ? product.name.en : product.name.vi}
            </span>
          ) : (
            <span className="text-warning-text text-xs">{t('products.missingEn')}</span>
          )}
        </span>
      ),
    },
    {
      key: 'sku',
      header: t('products.columns.sku'),
      hideOnMobile: true,
      cell: (product) => <code className="text-text-muted">{product.sku ?? '—'}</code>,
    },
    {
      key: 'category',
      header: t('products.columns.category'),
      hideOnMobile: true,
      cell: (product) => (
        <span className="flex flex-wrap items-center gap-2">
          {categoryName.get(product.categoryId) ?? ''}
          {product.kind === 'addon' ? <Badge>{t('products.kind.addon')}</Badge> : null}
        </span>
      ),
    },
    {
      key: 'price',
      header: t('products.columns.price'),
      align: 'end',
      cell: (product) => {
        const range = productPriceRange(product);
        return range ? (
          <Money amount={range.min} to={range.max} className="font-semibold" />
        ) : (
          <span className="text-text-muted">{t('products.openPrice')}</span>
        );
      },
    },
    {
      key: 'variants',
      header: t('products.columns.variants'),
      hideOnMobile: true,
      cell: (product) =>
        product.variants.length > 0
          ? product.variants.map((variant) => localize(variant.name, locale)).join(', ')
          : t('products.noVariants'),
    },
    {
      key: 'status',
      header: t('products.columns.status'),
      cell: (product) => {
        const status = productStatus(product);
        return (
          <Badge tone={STATUS_BADGE[status].tone} icon={STATUS_BADGE[status].icon}>
            {t(`products.status.${status}`)}
          </Badge>
        );
      },
    },
    {
      key: 'updated',
      header: t('products.columns.updated'),
      align: 'end',
      hideOnMobile: true,
      cell: (product) => formatDateTime(product.updatedAt, locale),
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: t('products.columns.actions'),
            align: 'end' as const,
            cell: (product: Product) => {
              const name = localize(product.name, locale);
              return (
                <Menu
                  align="end"
                  trigger={<IconButton icon="more" label={t('products.actions.more', { name })} />}
                  items={[
                    {
                      key: 'edit',
                      label: t('products.actions.edit'),
                      icon: 'edit',
                      onSelect: () => {
                        onOpen(product.id);
                      },
                    },
                    {
                      key: 'duplicate',
                      label: t('products.actions.duplicate'),
                      icon: 'copy',
                      onSelect: () => {
                        duplicate.mutate(product.id, {
                          onSuccess: done(t('products.toast.duplicated', { name })),
                          onError: failed,
                        });
                      },
                    },
                    product.isActive
                      ? {
                          key: 'deactivate',
                          label: t('products.actions.deactivate'),
                          icon: 'ban',
                          onSelect: () => {
                            setStopTarget(product);
                          },
                        }
                      : {
                          key: 'activate',
                          label: t('products.actions.activate'),
                          icon: 'restore',
                          onSelect: () => {
                            setActive.mutate(
                              { id: product.id, isActive: true },
                              {
                                onSuccess: done(t('products.toast.activated', { name })),
                                onError: failed,
                              },
                            );
                          },
                        },
                    {
                      key: 'delete',
                      label: t('products.actions.delete'),
                      icon: 'trash',
                      tone: 'danger',
                      onSelect: () => {
                        setDeleteTarget(product);
                      },
                    },
                  ]}
                />
              );
            },
          },
        ]
      : []),
  ];

  const total = products.data?.meta.total ?? 0;
  const description =
    branchId && version.data?.updatedAt
      ? t('products.summaryVersion', {
          count: total,
          branch: working?.branch.name ?? '',
          version: version.data.version,
          time: formatDateTime(version.data.updatedAt, locale),
        })
      : t('products.summary', { count: total });

  const categoryOptions = [
    { value: ALL, label: t('products.filters.allCategories') },
    ...(categories.data ?? []).map((row) => ({
      value: row.id,
      label: row.parentId
        ? `${categoryName.get(row.parentId) ?? ''} › ${localize(row.name, locale)}`
        : localize(row.name, locale),
    })),
  ];
  const statusOptions = [
    { value: ALL, label: t('products.filters.allStatuses') },
    { value: 'available', label: t('products.filters.available') },
    { value: 'soldOut', label: t('products.filters.soldOut') },
    { value: 'disabled', label: t('products.filters.disabled') },
    { value: 'inactive', label: t('products.filters.inactive') },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('categories.crumb') }, { label: t('products.title') }]}
        title={t('products.title')}
        description={description}
        actions={
          <>
            {canImportExport ? (
              <>
                <Button icon="download" loading={isExporting} onClick={exportMenu}>
                  {t('excel.export')}
                </Button>
                <Button
                  icon="upload"
                  onClick={() => {
                    setIsImporting(true);
                  }}
                >
                  {t('excel.import.open')}
                </Button>
              </>
            ) : null}
            {canManage ? (
              <Button variant="primary" icon="plus" onClick={onCreate}>
                {t('products.add')}
              </Button>
            ) : null}
          </>
        }
      />
      <MenuImportDialog
        open={isImporting}
        onClose={() => {
          setIsImporting(false);
        }}
      />
      <FilterBar
        search={{
          label: t('products.searchLabel'),
          value: searchText,
          onChange: setSearchText,
          placeholder: t('products.searchPlaceholder'),
        }}
        isFiltered={isFiltered}
        onClear={() => {
          setSearchText('');
          onFiltersChange(DEFAULT_PRODUCT_FILTERS);
        }}
      >
        <Select
          label={t('products.filters.category')}
          hideLabel
          options={categoryOptions}
          value={filters.categoryId || ALL}
          onChange={(value) => {
            set({ categoryId: value === ALL ? '' : value });
          }}
        />
        <Select
          label={t('products.filters.status')}
          hideLabel
          options={statusOptions}
          value={filters.status}
          onChange={(value) => {
            set({ status: isStatusFilter(value) ? value : ALL });
          }}
        />
      </FilterBar>
      <DataTable
        label={t('products.listLabel')}
        columns={columns}
        rows={products.data?.data}
        rowKey={(product) => product.id}
        loading={products.isPending}
        error={products.isError}
        onRetry={() => {
          void products.refetch();
        }}
        rowTone={(product) => (productStatus(product) === 'available' ? 'default' : 'muted')}
        empty={
          <EmptyState
            title={isFiltered ? t('products.empty.filtered') : t('products.empty.title')}
          />
        }
        footer={
          <Pagination
            page={filters.page}
            pageSize={PAGE_SIZE}
            total={total}
            onChange={(page) => {
              onFiltersChange({ ...filters, page });
            }}
          />
        }
      />
      {deleteTarget ? (
        <ConfirmDialog
          open
          onClose={() => {
            setDeleteTarget(null);
          }}
          onConfirm={() => {
            const name = localize(deleteTarget.name, locale);
            remove.mutate(deleteTarget.id, {
              onSuccess: () => {
                setDeleteTarget(null);
                done(t('products.toast.deleted', { name }))();
              },
              onError: failed,
            });
          }}
          tone="danger"
          title={t('products.confirmDelete.title', { name: localize(deleteTarget.name, locale) })}
          description={t('products.confirmDelete.body')}
          confirmLabel={t('products.confirmDelete.confirm')}
          confirmIcon="trash"
          loading={remove.isPending}
        />
      ) : null}
      {stopTarget ? (
        <ConfirmDialog
          open
          onClose={() => {
            setStopTarget(null);
          }}
          onConfirm={() => {
            const name = localize(stopTarget.name, locale);
            setActive.mutate(
              { id: stopTarget.id, isActive: false },
              {
                onSuccess: () => {
                  setStopTarget(null);
                  done(t('products.toast.deactivated', { name }))();
                },
                onError: failed,
              },
            );
          }}
          tone="danger"
          title={t('products.confirmDeactivate.title', {
            name: localize(stopTarget.name, locale),
          })}
          description={t('products.confirmDeactivate.body')}
          confirmLabel={t('products.confirmDeactivate.confirm')}
          confirmIcon="ban"
          loading={setActive.isPending}
        />
      ) : null}
    </div>
  );
}
