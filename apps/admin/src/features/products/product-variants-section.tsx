import { Controller, useFieldArray, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import { Button, Checkbox, IconButton, Input, MoneyInput } from '@fnb/ui-web';

import { useFieldErrorMessage } from '../../lib/form-errors';

import type { ProductFormInput, ProductFormOutput } from './product-form';
import type { Control, UseFormSetValue } from 'react-hook-form';

export interface ProductVariantsSectionProps {
  control: Control<ProductFormInput, unknown, ProductFormOutput>;
  setValue: UseFormSetValue<ProductFormInput>;
  /** Error on the whole list (for example, variants on an open-price product). */
  listError?: string | undefined;
}

const MAX_VARIANTS = 20;

/** Variants of a product (MENU-11): name in both languages, code, price, one default. */
export function ProductVariantsSection({
  control,
  setValue,
  listError,
}: ProductVariantsSectionProps) {
  const { t } = useTranslation(['menu', 'common']);
  const fieldError = useFieldErrorMessage();
  const { fields, append, remove } = useFieldArray({ control, name: 'variants', keyName: 'key' });
  const variants = useWatch({ control, name: 'variants' });
  const customErrors = {
    required: t('common:validation.required'),
    sku: t('productForm.errors.sku'),
  };

  const setDefault = (index: number, onChange: (value: boolean) => void, checked: boolean) => {
    if (!checked) {
      return;
    }
    // One default at most (MENU-11): ticking one clears the others.
    variants.forEach((variant, other) => {
      if (other !== index && variant.isDefault) {
        setValue(`variants.${other}.isDefault`, false, { shouldDirty: true });
      }
    });
    onChange(true);
  };

  return (
    <div className="flex flex-col gap-3">
      {fields.length === 0 ? (
        <p className="text-text-muted text-sm">{t('productForm.variants.none')}</p>
      ) : null}
      {fields.map((field, index) => (
        <div
          key={field.key}
          className="border-border grid grid-cols-1 items-start gap-3 rounded-md border p-3 md:grid-cols-12"
        >
          <Controller
            control={control}
            name={`variants.${index}.name`}
            render={({ field: name, fieldState }) => (
              <>
                <Input
                  className="md:col-span-3"
                  label={t('productForm.variants.nameVi')}
                  value={name.value.vi}
                  onChange={(vi) => {
                    name.onChange({ ...name.value, vi });
                  }}
                  error={fieldError(fieldState.error)}
                />
                <Input
                  className="md:col-span-3"
                  label={t('productForm.variants.nameEn')}
                  value={name.value.en ?? ''}
                  onChange={(en) => {
                    name.onChange(en.trim() === '' ? { vi: name.value.vi } : { ...name.value, en });
                  }}
                />
              </>
            )}
          />
          <Controller
            control={control}
            name={`variants.${index}.sku`}
            render={({ field: sku, fieldState }) => (
              <Input
                className="md:col-span-2"
                label={t('productForm.variants.sku')}
                value={sku.value}
                onChange={sku.onChange}
                error={fieldError(fieldState.error, customErrors)}
              />
            )}
          />
          <Controller
            control={control}
            name={`variants.${index}.price`}
            render={({ field: price, fieldState }) => (
              <MoneyInput
                className="md:col-span-2"
                label={t('productForm.variants.price')}
                value={price.value}
                onChange={price.onChange}
                error={fieldError(fieldState.error, customErrors)}
              />
            )}
          />
          <div className="flex items-center gap-1 md:col-span-2 md:pt-6">
            <Controller
              control={control}
              name={`variants.${index}.isDefault`}
              render={({ field: isDefault }) => (
                <Checkbox
                  className="grow"
                  checked={isDefault.value}
                  onChange={(checked) => {
                    setDefault(index, isDefault.onChange, checked);
                  }}
                  label={t('productForm.variants.default')}
                />
              )}
            />
            <IconButton
              icon="trash"
              label={t('productForm.variants.remove', {
                name: variants[index]?.name.vi ?? '',
              })}
              onClick={() => {
                remove(index);
              }}
            />
          </div>
        </div>
      ))}
      {listError ? <p className="text-danger-text text-sm">{listError}</p> : null}
      <div>
        <Button
          icon="plus"
          disabled={fields.length >= MAX_VARIANTS}
          onClick={() => {
            append({
              name: { vi: '' },
              sku: '',
              price: null,
              isDefault: fields.length === 0,
            });
          }}
        >
          {t('productForm.variants.add')}
        </Button>
      </div>
    </div>
  );
}
