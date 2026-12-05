import { useTranslation } from 'react-i18next';

import { formatQuantity, localize, resolveLocale } from '@fnb/i18n';
import { Button, DataTable, EmptyState, IconButton, Money, MoneyInput, Select } from '@fnb/ui-web';

import { QuantityInput } from '../../shared-components/quantity-input';

import type { GoodsReceipt, Ingredient } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

const BASE = 'base';

/** A goods receipt line as typed (INV-20). */
export interface ReceiptLineDraft {
  key: string;
  ingredientId: string;
  /** Purchase unit id, or `base` for the base unit. */
  unitId: string;
  quantity: number | null;
  /** Price of one purchase unit, whole VND. */
  unitPrice: number | null;
  discount: number | null;
}

/** Lines of a saved receipt, ready to edit. */
export function receiptDraftLines(receipt: GoodsReceipt | null): ReceiptLineDraft[] {
  return (receipt?.lines ?? []).map((line) => ({
    key: line.id,
    ingredientId: line.ingredientId,
    unitId: line.unitId ?? BASE,
    quantity: line.quantity,
    unitPrice: line.unitPrice,
    discount: line.discount,
  }));
}

/** Line as the API takes it. */
export function receiptLineInput(line: ReceiptLineDraft) {
  return {
    ingredientId: line.ingredientId,
    unitId: line.unitId === BASE ? null : line.unitId,
    quantity: line.quantity ?? 0,
    unitPrice: line.unitPrice ?? -1,
    discount: line.discount ?? 0,
  };
}

/** Preview of a line total (the API works it out again): round(quantity × price) − discount. */
export function previewLineTotal(line: ReceiptLineDraft): number | null {
  if (line.quantity === null || line.unitPrice === null) {
    return null;
  }
  return Math.max(0, Math.round(line.quantity * line.unitPrice) - (line.discount ?? 0));
}

export interface ReceiptLinesProps {
  lines: readonly ReceiptLineDraft[];
  onChange: (lines: ReceiptLineDraft[]) => void;
  ingredients: readonly Ingredient[];
}

/** Editable lines of a draft goods receipt: purchase unit, quantity, conversion, price, discount. */
export function ReceiptLines({ lines, onChange, ingredients }: ReceiptLinesProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const byId = new Map(ingredients.map((row) => [row.id, row]));
  const set = (key: string, patch: Partial<ReceiptLineDraft>) => {
    onChange(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };
  const factorOf = (line: ReceiptLineDraft) =>
    line.unitId === BASE
      ? 1
      : (byId.get(line.ingredientId)?.units.find((unit) => unit.id === line.unitId)?.factor ?? 1);

  const columns: Column<ReceiptLineDraft>[] = [
    {
      key: 'ingredient',
      header: t('receipts.columns.ingredient'),
      cell: (line) => (
        <Select
          label={t('receipts.columns.ingredient')}
          hideLabel
          options={ingredients
            .filter((row) => row.isActive || row.id === line.ingredientId)
            .map((row) => ({
              value: row.id,
              label: `${localize(row.name, locale)} · ${row.code}`,
            }))}
          value={line.ingredientId}
          placeholder={t('recipes.pickIngredient')}
          onChange={(ingredientId) => {
            set(line.key, { ingredientId, unitId: BASE });
          }}
        />
      ),
    },
    {
      key: 'unit',
      header: t('receipts.columns.unit'),
      cell: (line) => {
        const ingredient = byId.get(line.ingredientId);
        return (
          <Select
            label={t('receipts.columns.unit')}
            hideLabel
            options={[
              { value: BASE, label: localize(ingredient?.baseUnit, locale) || '—' },
              ...(ingredient?.units ?? []).map((unit) => ({
                value: unit.id,
                label: `${localize(unit.name, locale)} (${formatQuantity(unit.factor, ingredient?.baseUnit ?? '', locale)})`,
              })),
            ]}
            value={line.unitId}
            disabled={!ingredient}
            onChange={(unitId) => {
              set(line.key, { unitId });
            }}
          />
        );
      },
    },
    {
      key: 'quantity',
      header: t('receipts.columns.quantity'),
      cell: (line) => (
        <QuantityInput
          label={t('receipts.columns.quantity')}
          hideLabel
          value={line.quantity}
          onChange={(quantity) => {
            set(line.key, { quantity });
          }}
        />
      ),
    },
    {
      key: 'base',
      header: t('receipts.columns.base'),
      align: 'end',
      hideOnMobile: true,
      cell: (line) =>
        line.quantity === null || !byId.get(line.ingredientId)
          ? '—'
          : formatQuantity(
              Math.round(line.quantity * factorOf(line) * 1000) / 1000,
              byId.get(line.ingredientId)?.baseUnit ?? '',
              locale,
            ),
    },
    {
      key: 'price',
      header: t('receipts.columns.price'),
      cell: (line) => (
        <MoneyInput
          label={t('receipts.columns.price')}
          hideLabel
          value={line.unitPrice}
          onChange={(unitPrice) => {
            set(line.key, { unitPrice });
          }}
        />
      ),
    },
    {
      key: 'discount',
      header: t('receipts.columns.discount'),
      cell: (line) => (
        <MoneyInput
          label={t('receipts.columns.discount')}
          hideLabel
          value={line.discount}
          onChange={(discount) => {
            set(line.key, { discount });
          }}
        />
      ),
    },
    {
      key: 'total',
      header: t('receipts.columns.total'),
      align: 'end',
      cell: (line) => {
        const total = previewLineTotal(line);
        return total === null ? '—' : <Money amount={total} />;
      },
    },
    {
      key: 'remove',
      header: t('receipts.columns.remove'),
      align: 'end',
      cell: (line) => (
        <IconButton
          icon="x"
          label={t('recipes.removeLine', {
            name: localize(byId.get(line.ingredientId)?.name, locale),
          })}
          onClick={() => {
            onChange(lines.filter((row) => row.key !== line.key));
          }}
        />
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <DataTable
        label={t('receipts.linesLabel')}
        columns={columns}
        rows={lines}
        rowKey={(line) => line.key}
        empty={<EmptyState title={t('receipts.noLines')} />}
      />
      <div>
        <Button
          size="sm"
          icon="plus"
          onClick={() => {
            onChange([
              ...lines,
              {
                key: `new-${String(Date.now())}-${String(lines.length)}`,
                ingredientId: '',
                unitId: BASE,
                quantity: null,
                unitPrice: null,
                discount: 0,
              },
            ]);
          }}
        >
          {t('recipes.addLine')}
        </Button>
      </div>
    </div>
  );
}
