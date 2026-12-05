import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useUpdateSupplier } from '@fnb/api-client';
import { formatDate, localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  DataTable,
  EmptyState,
  Menu,
  IconButton,
  Money,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { SupplierDialog } from './supplier-dialog';
import { SupplierPricesDialog } from './supplier-prices-dialog';

import type { Ingredient, Supplier } from '@fnb/contract';
import type { Column, MenuItem } from '@fnb/ui-web';
import type { UseQueryResult } from '@tanstack/react-query';

export interface SuppliersTabProps {
  suppliers: UseQueryResult<Supplier[]>;
  ingredients: readonly Ingredient[];
  /** Supplier being edited, or `new`; owned by the page so its header button can open it. */
  editing: Supplier | 'new' | null;
  onEdit: (supplier: Supplier | 'new' | null) => void;
}

/** Suppliers (INV-03): contact, usual ingredients, last receipt and last prices. */
export function SuppliersTab({ suppliers, ingredients, editing, onEdit }: SuppliersTabProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const canManage = usePermission('supplier.manage');
  const update = useUpdateSupplier();
  const [pricesOf, setPricesOf] = useState<Supplier | null>(null);
  const nameOf = new Map(ingredients.map((row) => [row.id, localize(row.name, locale)]));

  const setActive = (supplier: Supplier, isActive: boolean) => {
    update.mutate(
      { id: supplier.id, input: { isActive } },
      {
        onSuccess: () => {
          toast({
            tone: 'success',
            message: t(isActive ? 'suppliers.toast.resumed' : 'suppliers.toast.stopped', {
              name: supplier.name,
            }),
          });
        },
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };

  const columns: Column<Supplier>[] = [
    {
      key: 'name',
      header: t('suppliers.columns.name'),
      cell: (row) => (
        <span className="flex flex-col items-start gap-1">
          <span className="font-semibold">{row.name}</span>
          {row.isActive ? null : <Badge icon="minus">{t('stockStatus.inactive')}</Badge>}
        </span>
      ),
    },
    {
      key: 'contact',
      header: t('suppliers.columns.contact'),
      hideOnMobile: true,
      cell: (row) => [row.contactName, row.phone].filter(Boolean).join(' · ') || '—',
    },
    {
      key: 'items',
      header: t('suppliers.columns.ingredients'),
      hideOnMobile: true,
      cell: (row) =>
        row.ingredientIds.length === 0
          ? '—'
          : row.ingredientIds
              .map((id) => nameOf.get(id) ?? '')
              .filter(Boolean)
              .join(', '),
    },
    {
      key: 'last',
      header: t('suppliers.columns.lastReceipt'),
      align: 'end',
      cell: (row) =>
        row.lastReceiptAt ? (
          <span className="flex flex-col items-end">
            {row.lastReceiptTotal === null ? null : <Money amount={row.lastReceiptTotal} />}
            <span className="text-text-muted text-xs">{formatDate(row.lastReceiptAt, locale)}</span>
          </span>
        ) : (
          '—'
        ),
    },
    {
      key: 'actions',
      header: t('suppliers.columns.actions'),
      align: 'end',
      cell: (row) => {
        const items: MenuItem[] = [
          {
            key: 'prices',
            label: t('suppliers.actions.prices'),
            icon: 'tag',
            onSelect: () => {
              setPricesOf(row);
            },
          },
          ...(canManage
            ? [
                {
                  key: 'edit',
                  label: t('common:actions.edit'),
                  icon: 'edit' as const,
                  onSelect: () => {
                    onEdit(row);
                  },
                },
                {
                  key: 'active',
                  label: row.isActive ? t('suppliers.actions.stop') : t('suppliers.actions.resume'),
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
              <IconButton icon="more" label={t('suppliers.actions.menu', { name: row.name })} />
            }
            items={items}
          />
        );
      },
    },
  ];

  return (
    <>
      <DataTable
        label={t('suppliers.listLabel')}
        columns={columns}
        rows={suppliers.data}
        rowKey={(row) => row.id}
        loading={suppliers.isPending}
        error={suppliers.isError}
        onRetry={() => {
          void suppliers.refetch();
        }}
        rowTone={(row) => (row.isActive ? 'default' : 'muted')}
        empty={<EmptyState title={t('suppliers.empty')} />}
      />
      {editing ? (
        <SupplierDialog
          supplier={editing === 'new' ? null : editing}
          ingredients={ingredients}
          onClose={() => {
            onEdit(null);
          }}
        />
      ) : null}
      {pricesOf ? (
        <SupplierPricesDialog
          supplier={pricesOf}
          ingredients={ingredients}
          onClose={() => {
            setPricesOf(null);
          }}
        />
      ) : null}
    </>
  );
}
