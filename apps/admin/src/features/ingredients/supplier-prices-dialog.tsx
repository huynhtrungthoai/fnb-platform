import { useTranslation } from 'react-i18next';

import { useSupplierPrices } from '@fnb/api-client';
import { formatDate, formatQuantity, localize, resolveLocale } from '@fnb/i18n';
import { Button, DataTable, Dialog, EmptyState, Money } from '@fnb/ui-web';

import type { Ingredient, Supplier, SupplierPrice } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

export interface SupplierPricesDialogProps {
  supplier: Supplier;
  ingredients: readonly Ingredient[];
  onClose: () => void;
}

/** INV-03 "giá gần nhất": what was last paid to a supplier for each ingredient. */
export function SupplierPricesDialog({
  supplier,
  ingredients,
  onClose,
}: SupplierPricesDialogProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const prices = useSupplierPrices(supplier.id);
  const byId = new Map(ingredients.map((ingredient) => [ingredient.id, ingredient]));
  const columns: Column<SupplierPrice>[] = [
    {
      key: 'ingredient',
      header: t('suppliers.prices.ingredient'),
      cell: (row) => localize(byId.get(row.ingredientId)?.name, locale),
    },
    {
      key: 'unit',
      header: t('suppliers.prices.unit'),
      cell: (row) => {
        const base = byId.get(row.ingredientId)?.baseUnit ?? { vi: '' };
        return row.unitFactor === 1
          ? localize(row.unitName, locale)
          : `${localize(row.unitName, locale)} = ${formatQuantity(row.unitFactor, base, locale)}`;
      },
    },
    {
      key: 'price',
      header: t('suppliers.prices.price'),
      align: 'end',
      cell: (row) => <Money amount={row.unitPrice} />,
    },
    {
      key: 'receipt',
      header: t('suppliers.prices.receipt'),
      hideOnMobile: true,
      cell: (row) => (
        <span className="flex flex-col">
          <code className="text-xs">{row.receiptCode}</code>
          <span className="text-text-muted text-xs">{formatDate(row.receivedAt, locale)}</span>
        </span>
      ),
    },
  ];
  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={t('suppliers.prices.title', { name: supplier.name })}
      description={t('suppliers.prices.description')}
      footer={<Button onClick={onClose}>{t('common:actions.close')}</Button>}
    >
      <DataTable
        label={t('suppliers.prices.title', { name: supplier.name })}
        columns={columns}
        rows={prices.data}
        rowKey={(row) => row.ingredientId}
        loading={prices.isPending}
        error={prices.isError}
        onRetry={() => {
          void prices.refetch();
        }}
        empty={<EmptyState title={t('suppliers.prices.empty')} />}
      />
    </Dialog>
  );
}
