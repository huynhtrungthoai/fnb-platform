import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useBranchMenu,
  useBranchMenus,
  useCategories,
  useMe,
  useModifierGroups,
  useProducts,
  useSetSoldOut,
  useUpdateBranchMenu,
} from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  EmptyState,
  FilterBar,
  Icon,
  PageHeader,
  Pagination,
  Select,
  Tabs,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { permissionsAt, resolveWorkingAccess } from '../../lib/access';
import { useSelectedBranchId } from '../../lib/branch-store';
import { useApiErrorMessage } from '../../lib/form-errors';
import { searchText } from '../../lib/search-text';
import { useDebouncedValue } from '../../lib/use-debounced-value';
import {
  EMPTY_DRAFT,
  draftCount,
  draftToUpdate,
  savedBranchMenu,
  setDraftValue,
} from './branch-price-draft';
import { CopyBranchMenuDialog } from './copy-branch-menu-dialog';
import { OptionPricesTable } from './option-prices-table';
import { ProductPricesTable } from './product-prices-table';

import type { BranchPriceDraft } from './branch-price-draft';
import type { PriceRow } from './product-prices-table';

const PAGE_SIZE = 20;
const ALL = 'all';

/**
 * TD3 Branch prices (MENU-30 → 33): the working branch's own prices, selling switches and
 * sold-out marks, next to the other branches the user may see (read-only). Edits are kept as a
 * draft and saved together.
 */
export function BranchPricesPage() {
  const me = useMe();
  const working = resolveWorkingAccess(me.data, useSelectedBranchId()).current;
  if (!working) {
    return null;
  }
  // A new working branch starts a fresh draft.
  return <BranchPrices key={working.branch.id} branch={working.branch} />;
}

function BranchPrices({ branch }: { branch: { id: string; name: string } }) {
  const { t, i18n } = useTranslation(['menu', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const me = useMe();
  const canPrice = usePermission('menu.price');
  const canAvailability = usePermission('menu.availability');
  const [tab, setTab] = useState('products');
  const [searchInput, setSearchInput] = useState('');
  const search = useDebouncedValue(searchInput);
  const [categoryId, setCategoryId] = useState('');
  const [page, setPage] = useState(1);
  const [draft, setDraft] = useState<BranchPriceDraft>(EMPTY_DRAFT);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [isCopyOpen, setCopyOpen] = useState(false);

  const otherBranches = (me.data?.branches ?? [])
    .filter(
      (entry) =>
        entry.branch.id !== branch.id && permissionsAt(me.data, entry.branch.id).has('menu.view'),
    )
    .map((entry) => ({ id: entry.branch.id, name: entry.branch.name }));
  const menu = useBranchMenu(branch.id);
  const otherMenus = useBranchMenus(otherBranches.map((other) => other.id));
  const products = useProducts({
    page,
    pageSize: PAGE_SIZE,
    status: 'active',
    ...(search ? { search } : {}),
    ...(categoryId ? { categoryId } : {}),
  });
  const groups = useModifierGroups();
  const categories = useCategories();
  const update = useUpdateBranchMenu();
  const setSoldOut = useSetSoldOut();

  const saved = savedBranchMenu(menu.data);
  const others = otherBranches.map((other, index) => ({
    ...other,
    saved: savedBranchMenu(otherMenus[index]?.data),
    ...(otherMenus[index]?.data ? { menu: otherMenus[index].data } : {}),
  }));
  const count = draftCount(draft);

  const changePrice = (row: PriceRow, price: number | null) => {
    setDraft((current) =>
      row.kind === 'product'
        ? setDraftValue(
            current,
            'productPrices',
            row.product.id,
            price,
            saved.productPrice(row.product.id),
          )
        : setDraftValue(
            current,
            'variantPrices',
            row.variant.id,
            price,
            saved.variantPrice(row.variant.id),
          ),
    );
  };

  const changeSoldOut = (
    kind: 'product' | 'modifier',
    id: string,
    until: 'next_business_day' | 'manual' | null,
  ) => {
    const ids =
      kind === 'product'
        ? { productIds: [id], modifierIds: [] }
        : { productIds: [], modifierIds: [id] };
    setBusyId(id);
    setSoldOut.mutate(
      until === null
        ? { branchId: branch.id, isSoldOut: false, input: ids }
        : { branchId: branch.id, isSoldOut: true, input: { ...ids, until } },
      {
        onSuccess: () => {
          toast({
            tone: 'success',
            message:
              until === null ? t('branchPrices.toast.reopened') : t('branchPrices.toast.soldOut'),
          });
        },
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
        onSettled: () => {
          setBusyId(null);
        },
      },
    );
  };

  const save = () => {
    update.mutate(
      { branchId: branch.id, input: draftToUpdate(draft) },
      {
        onSuccess: () => {
          setDraft(EMPTY_DRAFT);
          toast({
            tone: 'success',
            message: t('branchPrices.toast.saved', { branch: branch.name }),
          });
        },
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };

  const categoryName = new Map(
    (categories.data ?? []).map((row) => [row.id, localize(row.name, locale)]),
  );
  const categoryOptions = [
    { value: ALL, label: t('products.filters.allCategories') },
    ...(categories.data ?? []).map((row) => ({
      value: row.id,
      label: row.parentId
        ? `${categoryName.get(row.parentId) ?? ''} › ${localize(row.name, locale)}`
        : localize(row.name, locale),
    })),
  ];
  const query = searchText(searchInput);
  const shownGroups = groups.data?.filter(
    (group) =>
      !query ||
      searchText(
        [
          group.name.vi,
          group.name.en ?? '',
          ...group.modifiers.map((option) => option.name.vi),
        ].join(' '),
      ).includes(query),
  );
  const isFiltered = searchInput !== '' || categoryId !== '';

  const productsTab = (
    <ProductPricesTable
      products={products.data?.data}
      loading={products.isPending || menu.isPending}
      error={products.isError || menu.isError}
      onRetry={() => {
        void products.refetch();
        void menu.refetch();
      }}
      branchName={branch.name}
      saved={saved}
      soldOut={menu.data?.products ?? []}
      draft={draft}
      canPrice={canPrice}
      canAvailability={canAvailability}
      busyId={busyId}
      onPrice={changePrice}
      onEnabled={(productId, isEnabled) => {
        setDraft((current) =>
          setDraftValue(
            current,
            'productEnabled',
            productId,
            isEnabled,
            saved.isEnabled(productId),
          ),
        );
      }}
      onSoldOut={(productId, until) => {
        changeSoldOut('product', productId, until);
      }}
      others={others}
      empty={
        <EmptyState title={isFiltered ? t('products.empty.filtered') : t('products.empty.title')} />
      }
      footer={
        <Pagination
          page={page}
          pageSize={PAGE_SIZE}
          total={products.data?.meta.total ?? 0}
          onChange={setPage}
        />
      }
    />
  );
  const optionsTab = (
    <OptionPricesTable
      groups={shownGroups}
      loading={groups.isPending || menu.isPending}
      error={groups.isError || menu.isError}
      onRetry={() => {
        void groups.refetch();
        void menu.refetch();
      }}
      branchName={branch.name}
      saved={saved}
      soldOut={menu.data?.modifiers ?? []}
      draft={draft}
      canPrice={canPrice}
      canAvailability={canAvailability}
      busyId={busyId}
      onPrice={(modifierId, price) => {
        setDraft((current) =>
          setDraftValue(
            current,
            'modifierPrices',
            modifierId,
            price,
            saved.modifierPrice(modifierId),
          ),
        );
      }}
      onSoldOut={(modifierId, until) => {
        changeSoldOut('modifier', modifierId, until);
      }}
      others={others}
      empty={
        <EmptyState
          title={searchInput ? t('modifierGroups.empty.filtered') : t('modifierGroups.empty.title')}
        />
      }
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('categories.crumb') }, { label: t('branchPrices.title') }]}
        title={t('branchPrices.title')}
        description={t('branchPrices.summary')}
        actions={
          canPrice && otherBranches.length > 0 ? (
            <Button
              icon="copy"
              onClick={() => {
                setCopyOpen(true);
              }}
            >
              {t('branchPrices.copy.open')}
            </Button>
          ) : undefined
        }
      />
      <p role="note" className="text-text-muted flex items-start gap-2 text-sm">
        <Icon name="info" size={16} className="mt-0.5" />
        {canPrice
          ? t('branchPrices.noteEditor', { branch: branch.name })
          : t('branchPrices.noteViewer', { branch: branch.name })}
      </p>
      <FilterBar
        search={{
          label: tab === 'products' ? t('products.searchLabel') : t('modifierGroups.searchLabel'),
          value: searchInput,
          onChange: (value) => {
            setSearchInput(value);
            setPage(1);
          },
          placeholder:
            tab === 'products' ? t('products.searchPlaceholder') : t('modifierGroups.searchLabel'),
        }}
        isFiltered={isFiltered}
        onClear={() => {
          setSearchInput('');
          setCategoryId('');
          setPage(1);
        }}
      >
        {tab === 'products' ? (
          <Select
            label={t('products.filters.category')}
            hideLabel
            options={categoryOptions}
            value={categoryId || ALL}
            onChange={(value) => {
              setCategoryId(value === ALL ? '' : value);
              setPage(1);
            }}
          />
        ) : null}
      </FilterBar>
      <Tabs
        label={t('branchPrices.tabs.label')}
        value={tab}
        onChange={setTab}
        items={[
          { value: 'products', label: t('branchPrices.tabs.products'), content: productsTab },
          { value: 'options', label: t('branchPrices.tabs.options'), content: optionsTab },
        ]}
      />
      {canPrice ? (
        <div className="border-border bg-bg-subtle sticky bottom-0 flex flex-wrap items-center gap-3 rounded-md border px-4 py-3">
          <span className="text-text-muted grow text-sm">
            {count > 0
              ? t('branchPrices.unsaved', { total: count, branch: branch.name })
              : t('branchPrices.noChanges')}
          </span>
          <Button
            disabled={count === 0 || update.isPending}
            onClick={() => {
              setDraft(EMPTY_DRAFT);
            }}
          >
            {t('branchPrices.discard')}
          </Button>
          <Button
            variant="primary"
            disabled={count === 0}
            loading={update.isPending}
            onClick={save}
          >
            {t('branchPrices.save', { branch: branch.name })}
          </Button>
        </div>
      ) : null}
      {canPrice ? (
        <CopyBranchMenuDialog
          open={isCopyOpen}
          onClose={() => {
            setCopyOpen(false);
          }}
          branch={branch}
          sources={otherBranches}
          onCopied={() => {
            setDraft(EMPTY_DRAFT);
          }}
        />
      ) : null}
    </div>
  );
}
