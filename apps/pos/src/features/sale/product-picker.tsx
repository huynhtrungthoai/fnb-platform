import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ORDER_NOTE_MAX_LENGTH } from '@fnb/contract';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  buildOrderLine,
  getDefaultSelection,
  getGroupState,
  getProductGroups,
  isModifierAvailable,
  lineGross,
  selectionFromLine,
  setModifierQuantity,
  toggleModifier,
} from '@fnb/pos-core';
import {
  Button,
  ChipGroup,
  Dialog,
  Input,
  Money,
  ModifierGroupPicker,
  MoneyInput,
  QuantityStepper,
} from '@fnb/ui-pos';

import { chosenNotePresets, toggleNotePreset } from './note-presets';

import type { OrderLine, SnapshotNotePreset } from '@fnb/contract';
import type { MenuIndex, MenuProduct, ProductSelection } from '@fnb/pos-core';
import type { ModifierGroupView } from '@fnb/ui-pos';

/** Id of the variant group in the dialog; it never collides with a UUID. */
const VARIANT_GROUP = 'variant';

export interface ProductPickerProps {
  menu: MenuIndex;
  product: MenuProduct;
  /** Set when editing a pending line (POS-04); the button then reads "Cập nhật". */
  line?: OrderLine | null;
  /** Preset notes of the snapshot, picked as chips next to the free-text note (D-55). */
  notePresets?: readonly SnapshotNotePreset[];
  onClose: () => void;
  onConfirm: (selection: ProductSelection) => void;
}

/**
 * The modifier dialog (POS-02, 04, 08; 12 "Thêm món vào đơn", mockup `pos-modifier`): variants as
 * a required first group, then the product's groups with their min/max; quantity, note and, for
 * a market-price product, the price. Nothing goes into the cart until the cashier confirms.
 */
export function ProductPicker({
  menu,
  product,
  line,
  notePresets = [],
  onClose,
  onConfirm,
}: ProductPickerProps) {
  const { t, i18n } = useTranslation('pos');
  const locale = resolveLocale(i18n.language);
  const [now] = useState(() => new Date());
  const [selection, setSelection] = useState<ProductSelection>(() =>
    line ? selectionFromLine(menu, line) : getDefaultSelection(menu, product, now),
  );
  const variants = [...(product.variants ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const groups = getProductGroups(menu, product);
  const cheapest = variants.length > 0 ? Math.min(...variants.map((item) => item.price)) : 0;

  const views: ModifierGroupView[] = [
    ...(variants.length > 1
      ? [
          {
            id: VARIANT_GROUP,
            name: t('picker.size'),
            min: 1,
            max: 1,
            maxRepeat: 1,
            missing: selection.variantId ? 0 : 1,
            isFull: selection.variantId !== null,
            options: variants.map((variant) => ({
              id: variant.id,
              name: localize(variant.name, locale),
              priceDelta: variant.price - cheapest,
              quantity: variant.id === selection.variantId ? 1 : 0,
            })),
          },
        ]
      : []),
    ...groups.map((group) => {
      const state = getGroupState(group, selection.modifiers);
      return {
        id: group.id,
        name: localize(group.name, locale),
        min: group.minSelect,
        max: group.maxSelect,
        maxRepeat: group.maxRepeat,
        missing: state.missing,
        isFull: state.isFull,
        options: [...group.modifiers]
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((modifier) => ({
            id: modifier.id,
            name: localize(modifier.name, locale),
            priceDelta: modifier.priceDelta,
            quantity:
              selection.modifiers.find((choice) => choice.modifierId === modifier.id)?.quantity ??
              0,
            isSoldOut: !isModifierAvailable(modifier, now),
          })),
      };
    }),
  ];

  const built = buildOrderLine(menu, selection, now, line?.id ?? 'preview');
  const amount = built.ok ? lineGross(built.line) : 0;

  return (
    <Dialog
      open
      onClose={onClose}
      title={localize(product.name, locale)}
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>{t('sale.cancel')}</Button>
          <Button
            variant="primary"
            disabled={!built.ok}
            trailing={<Money amount={amount} />}
            onClick={() => {
              onConfirm(selection);
            }}
          >
            {line ? t('picker.update') : t('picker.add')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <ModifierGroupPicker
          groups={views}
          onToggle={(groupId, optionId) => {
            if (groupId === VARIANT_GROUP) {
              setSelection((current) => ({ ...current, variantId: optionId }));
              return;
            }
            const group = menu.groups.get(groupId);
            if (group) {
              setSelection((current) => ({
                ...current,
                modifiers: toggleModifier(group, current.modifiers, optionId, now),
              }));
            }
          }}
          onQuantity={(groupId, optionId, quantity) => {
            const group = menu.groups.get(groupId);
            if (group) {
              setSelection((current) => ({
                ...current,
                modifiers: setModifierQuantity(group, current.modifiers, optionId, quantity, now),
              }));
            }
          }}
        />
        {product.kind === 'open_price' ? (
          <MoneyInput
            label={t('openPrice.label')}
            value={selection.openPrice ?? 0}
            onChange={(price) => {
              setSelection((current) => ({ ...current, openPrice: price > 0 ? price : null }));
            }}
          />
        ) : null}
        <ChipGroup
          label={t('picker.notePresets')}
          options={notePresets.map((preset) => ({
            value: preset.id,
            label: localize(preset.name, locale),
          }))}
          selected={chosenNotePresets(selection.note, notePresets)}
          onToggle={(id) => {
            const preset = notePresets.find((item) => item.id === id);
            if (preset) {
              setSelection((current) => ({
                ...current,
                note: toggleNotePreset(current.note, preset.name.vi),
              }));
            }
          }}
        />
        <Input
          label={t('picker.note')}
          value={selection.note ?? ''}
          maxLength={ORDER_NOTE_MAX_LENGTH}
          onChange={(note) => {
            setSelection((current) => ({ ...current, note: note === '' ? null : note }));
          }}
        />
        <div className="flex items-center justify-between gap-3">
          <span className="font-medium">{t('picker.quantity')}</span>
          <QuantityStepper
            value={selection.quantity}
            min={1}
            max={999}
            label={t('picker.quantity')}
            onChange={(quantity) => {
              setSelection((current) => ({ ...current, quantity }));
            }}
          />
        </div>
      </div>
    </Dialog>
  );
}
