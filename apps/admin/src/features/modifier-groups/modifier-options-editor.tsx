import { Controller, useFieldArray, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { Button, Checkbox, IconButton, Input, MoneyInput, SortableList } from '@fnb/ui-web';

import { useFieldErrorMessage } from '../../lib/form-errors';

import type { ModifierGroupFormInput, ModifierGroupFormOutput } from './modifier-group-form';
import type { Control } from 'react-hook-form';

export interface ModifierOptionsEditorProps {
  control: Control<ModifierGroupFormInput, unknown, ModifierGroupFormOutput>;
  disabled: boolean;
}

const MAX_OPTIONS = 50;

/** Options of a group (MENU-21): name in both languages, extra price, picked in advance, order. */
export function ModifierOptionsEditor({ control, disabled }: ModifierOptionsEditorProps) {
  const { t } = useTranslation(['menu', 'common']);
  const fieldError = useFieldErrorMessage();
  const { fields, append, remove, move } = useFieldArray({
    control,
    name: 'modifiers',
    keyName: 'key',
  });
  const options = useWatch({ control, name: 'modifiers' });

  return (
    <div className="flex flex-col gap-2">
      <SortableList
        label={t('modifierGroups.panel.options')}
        items={fields}
        getId={(field) => field.key}
        getLabel={(field) => {
          const index = fields.findIndex((other) => other.key === field.key);
          return options[index]?.name.vi ?? '';
        }}
        disabled={disabled}
        onReorder={(keys) => {
          // Apply the new order as moves, so the rows keep their state.
          const order = fields.map((field) => field.key);
          keys.forEach((key, target) => {
            const from = order.indexOf(key);
            if (from !== target && from >= 0) {
              move(from, target);
              order.splice(target, 0, ...order.splice(from, 1));
            }
          });
        }}
        renderItem={(field, row) => {
          const index = fields.findIndex((other) => other.key === field.key);
          const name = options[index]?.name.vi ?? '';
          return (
            <div className="border-border bg-bg mb-2 grid grid-cols-1 items-start gap-3 rounded-md border p-3 md:grid-cols-12">
              <div className="flex items-center md:col-span-1 md:pt-6">{row.handle}</div>
              <Controller
                control={control}
                name={`modifiers.${index}.name`}
                render={({ field: value, fieldState }) => (
                  <>
                    <Input
                      className="md:col-span-3"
                      label={t('modifierGroups.panel.optionVi')}
                      value={value.value.vi}
                      onChange={(vi) => {
                        value.onChange({ ...value.value, vi });
                      }}
                      error={fieldError(fieldState.error)}
                    />
                    <Input
                      className="md:col-span-3"
                      label={t('modifierGroups.panel.optionEn')}
                      value={value.value.en ?? ''}
                      onChange={(en) => {
                        value.onChange(
                          en.trim() === '' ? { vi: value.value.vi } : { ...value.value, en },
                        );
                      }}
                    />
                  </>
                )}
              />
              <Controller
                control={control}
                name={`modifiers.${index}.priceDelta`}
                render={({ field: value, fieldState }) => (
                  <MoneyInput
                    className="md:col-span-2"
                    label={t('modifierGroups.panel.priceDelta')}
                    value={value.value}
                    onChange={value.onChange}
                    error={fieldError(fieldState.error)}
                  />
                )}
              />
              <div className="flex items-center gap-1 md:col-span-3 md:pt-6">
                <Controller
                  control={control}
                  name={`modifiers.${index}.isDefault`}
                  render={({ field: value }) => (
                    <Checkbox
                      className="grow"
                      checked={value.value}
                      onChange={value.onChange}
                      label={t('modifierGroups.panel.isDefault')}
                    />
                  )}
                />
                <IconButton
                  icon="trash"
                  label={t('modifierGroups.panel.removeOption', { name })}
                  disabled={disabled}
                  onClick={() => {
                    remove(index);
                  }}
                />
              </div>
            </div>
          );
        }}
      />
      <div>
        <Button
          icon="plus"
          disabled={disabled || fields.length >= MAX_OPTIONS}
          onClick={() => {
            append({ name: { vi: '' }, priceDelta: null, isDefault: false });
          }}
        >
          {t('modifierGroups.panel.addOption')}
        </Button>
      </div>
    </div>
  );
}
