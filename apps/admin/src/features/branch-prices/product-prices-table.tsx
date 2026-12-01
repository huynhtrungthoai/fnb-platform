import { useTranslation } from 'react-i18next';

import { localize, resolveLocale } from '@fnb/i18n';
import { Badge, DataTable, Money, MoneyInput, Switch } from '@fnb/ui-web';

import { OtherBranchValue } from './branch-columns';
import { SoldOutControl } from './sold-out-control';

import type { BranchPriceDraft, SavedBranchMenu } from './branch-price-draft';
import type { BranchMenu, Product, ProductVariant } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';
import type { ReactNode } from 'react';

/** A product, or one of its variants under it. */
type PriceRow =
  | { kind: 'product'; product: Product }
  | { kind: 'variant'; product: Product; variant: ProductVariant };

export interface ProductPricesTableProps {
  products: readonly Product[] | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  branchName: string;
  saved: SavedBranchMenu;
  /** Sold-out marks at the working branch, by product id. */
  soldOut: BranchMenu['products'];
  draft: BranchPriceDraft;
  canPrice: boolean;
  canAvailability: boolean;
  busyId: string | null;
  onPrice: (row: PriceRow, price: number | null) => void;
  onEnabled: (productId: string, isEnabled: boolean) => void;
  onSoldOut: (productId: string, until: 'next_business_day' | 'manual' | null) => void;
  /** Read-only columns of the other branches. */
  others: readonly { id: string; name: string; saved: SavedBranchMenu; menu?: BranchMenu }[];
  empty: ReactNode;
  footer: ReactNode;
}

export type { PriceRow };

/** TD3 products tab: shared price, the working branch's editable price and switch, others. */
export function ProductPricesTable({
  products,
  loading,
  error,
  onRetry,
  branchName,
  saved,
  soldOut,
  draft,
  canPrice,
  canAvailability,
  busyId,
  onPrice,
  onEnabled,
  onSoldOut,
  others,
  empty,
  footer,
}: ProductPricesTableProps) {
  const { t, i18n } = useTranslation('menu');
  const locale = resolveLocale(i18n.language);
  const rows: PriceRow[] | undefined = products?.flatMap((product) => [
    { kind: 'product' as const, product },
    ...product.variants.map((variant) => ({ kind: 'variant' as const, product, variant })),
  ]);
  const soldOutOf = new Map(soldOut.map((row) => [row.productId, row.soldOut]));

  const isEnabledNow = (productId: string) =>
    draft.productEnabled[productId] ?? saved.isEnabled(productId);
  const priceNow = (row: PriceRow): number | null =>
    row.kind === 'product'
      ? row.product.id in draft.productPrices
        ? (draft.productPrices[row.product.id] ?? null)
        : saved.productPrice(row.product.id)
      : row.variant.id in draft.variantPrices
        ? (draft.variantPrices[row.variant.id] ?? null)
        : saved.variantPrice(row.variant.id);
  const isChanged = (row: PriceRow) =>
    row.kind === 'product'
      ? row.product.id in draft.productPrices || row.product.id in draft.productEnabled
      : row.variant.id in draft.variantPrices;
  /** Products with variants are priced per variant; open-price ones at sale (MENU-31). */
  const hasOwnPrice = (row: PriceRow) =>
    row.kind === 'variant' ||
    (row.product.variants.length === 0 && row.product.kind !== 'open_price');
  const rowName = (row: PriceRow) =>
    row.kind === 'product'
      ? localize(row.product.name, locale)
      : `${localize(row.product.name, locale)} · ${localize(row.variant.name, locale)}`;

  const columns: Column<PriceRow>[] = [
    {
      key: 'name',
      header: t('branchPrices.columns.item'),
      cell: (row) =>
        row.kind === 'product' ? (
          <span className="text-text font-semibold">{localize(row.product.name, locale)}</span>
        ) : (
          <span className="text-text-muted ps-4">{localize(row.variant.name, locale)}</span>
        ),
    },
    {
      key: 'shared',
      header: t('branchPrices.columns.shared'),
      align: 'end',
      cell: (row) =>
        row.kind === 'variant' ? (
          <Money amount={row.variant.price} />
        ) : row.product.kind === 'open_price' ? (
          <span className="text-text-muted">{t('products.openPrice')}</span>
        ) : row.product.price === null ? (
          <span className="text-text-muted">{t('branchPrices.byVariant')}</span>
        ) : (
          <Money amount={row.product.price} />
        ),
    },
    {
      key: 'working',
      header: canPrice ? t('branchPrices.columns.editable', { branch: branchName }) : branchName,
      align: 'end',
      cell: (row) => {
        const price = priceNow(row);
        return (
          <div className="flex items-center justify-end gap-2">
            {isChanged(row) ? <Badge tone="primary">{t('branchPrices.changed')}</Badge> : null}
            {!hasOwnPrice(row) ? null : canPrice ? (
              <MoneyInput
                className="w-40"
                label={t('branchPrices.priceLabel', { name: rowName(row), branch: branchName })}
                hideLabel
                value={price}
                placeholder={t('branchPrices.sharedPrice')}
                onChange={(value) => {
                  onPrice(row, value);
                }}
                disabled={!isEnabledNow(row.product.id)}
              />
            ) : price === null ? (
              <span className="text-text-subtle">{t('branchPrices.sharedPrice')}</span>
            ) : (
              <Money amount={price} className="font-semibold" />
            )}
          </div>
        );
      },
    },
    {
      key: 'status',
      header: t('branchPrices.columns.status'),
      cell: (row) => {
        if (row.kind === 'variant') {
          return null;
        }
        const name = rowName(row);
        const productId = row.product.id;
        return (
          <div className="flex flex-wrap items-center gap-2">
            <Switch
              checked={isEnabledNow(productId)}
              onChange={(checked) => {
                onEnabled(productId, checked);
              }}
              label={t('branchPrices.enabledLabel', { name, branch: branchName })}
              hideLabel
              disabled={!canPrice}
            />
            <SoldOutControl
              name={name}
              soldOut={soldOutOf.get(productId) ?? null}
              canChange={canAvailability}
              isBusy={busyId === productId}
              onMark={(until) => {
                onSoldOut(productId, until);
              }}
              onReopen={() => {
                onSoldOut(productId, null);
              }}
            />
          </div>
        );
      },
    },
    ...others.map((other) => ({
      key: `branch-${other.id}`,
      header: other.name,
      align: 'end' as const,
      hideOnMobile: true,
      cell: (row: PriceRow) => (
        <OtherBranchValue
          cell={{
            price:
              row.kind === 'product'
                ? other.saved.productPrice(row.product.id)
                : other.saved.variantPrice(row.variant.id),
            isEnabled: other.saved.isEnabled(row.product.id),
            soldOut:
              row.kind === 'product'
                ? ((other.menu?.products ?? []).find((item) => item.productId === row.product.id)
                    ?.soldOut ?? null)
                : null,
            hasNoPrice: !hasOwnPrice(row),
          }}
        />
      ),
    })),
  ];

  return (
    <DataTable
      label={t('branchPrices.tabs.products')}
      columns={columns}
      rows={rows}
      rowKey={(row) => (row.kind === 'product' ? row.product.id : row.variant.id)}
      loading={loading}
      error={error}
      onRetry={onRetry}
      rowTone={(row) => (isEnabledNow(row.product.id) ? 'default' : 'muted')}
      empty={empty}
      footer={footer}
    />
  );
}
