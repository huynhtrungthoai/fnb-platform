import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCreateSupplier, useUpdateSupplier } from '@fnb/api-client';
import { createSupplierSchema } from '@fnb/contract';
import { localize, resolveLocale } from '@fnb/i18n';
import { Button, Checkbox, Dialog, Input, Textarea, toast } from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';

import type { Ingredient, Supplier } from '@fnb/contract';

export interface SupplierDialogProps {
  /** The supplier to edit; null adds one. */
  supplier: Supplier | null;
  ingredients: readonly Ingredient[];
  onClose: () => void;
}

const orNull = (value: string) => (value.trim() === '' ? null : value.trim());

/** Adds or edits a supplier with the ingredients it usually supplies (INV-03). */
export function SupplierDialog({ supplier, ingredients, onClose }: SupplierDialogProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const create = useCreateSupplier();
  const update = useUpdateSupplier();
  const [name, setName] = useState(supplier?.name ?? '');
  const [contactName, setContactName] = useState(supplier?.contactName ?? '');
  const [phone, setPhone] = useState(supplier?.phone ?? '');
  const [email, setEmail] = useState(supplier?.email ?? '');
  const [address, setAddress] = useState(supplier?.address ?? '');
  const [taxCode, setTaxCode] = useState(supplier?.taxCode ?? '');
  const [note, setNote] = useState(supplier?.note ?? '');
  const [ingredientIds, setIngredientIds] = useState<string[]>(supplier?.ingredientIds ?? []);
  const [isSubmitted, setSubmitted] = useState(false);
  const body = {
    name,
    contactName: orNull(contactName),
    phone: orNull(phone),
    email: orNull(email),
    address: orNull(address),
    taxCode: orNull(taxCode),
    note: orNull(note),
    ingredientIds,
  };
  const parsed = createSupplierSchema.safeParse(body);
  const choices = ingredients.filter(
    (ingredient) => ingredient.isActive || ingredientIds.includes(ingredient.id),
  );

  const submit = () => {
    setSubmitted(true);
    if (!parsed.success) {
      return;
    }
    const onSuccess = () => {
      toast({
        tone: 'success',
        message: t(supplier ? 'suppliers.toast.updated' : 'suppliers.toast.created', { name }),
      });
      onClose();
    };
    const onError = (error: unknown) => {
      toast({ tone: 'danger', message: apiErrorMessage(error) });
    };
    if (supplier) {
      update.mutate({ id: supplier.id, input: parsed.data }, { onSuccess, onError });
    } else {
      create.mutate(parsed.data, { onSuccess, onError });
    }
  };

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={supplier ? t('suppliers.dialog.editTitle') : t('suppliers.dialog.createTitle')}
      footer={
        <>
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button
            variant="primary"
            icon="check"
            loading={create.isPending || update.isPending}
            onClick={submit}
          >
            {t('common:actions.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input
          label={t('suppliers.fields.name')}
          value={name}
          maxLength={120}
          onChange={setName}
          error={isSubmitted && name.trim() === '' ? t('suppliers.errors.name') : undefined}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={t('suppliers.fields.contactName')}
            value={contactName}
            maxLength={120}
            onChange={setContactName}
          />
          <Input
            label={t('suppliers.fields.phone')}
            value={phone}
            maxLength={30}
            inputMode="tel"
            onChange={setPhone}
          />
          <Input
            label={t('suppliers.fields.email')}
            value={email}
            maxLength={120}
            type="email"
            onChange={setEmail}
          />
          <Input
            label={t('suppliers.fields.taxCode')}
            value={taxCode}
            maxLength={30}
            onChange={setTaxCode}
          />
        </div>
        <Input
          label={t('suppliers.fields.address')}
          value={address}
          maxLength={300}
          onChange={setAddress}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold">{t('suppliers.fields.ingredients')}</legend>
          {choices.length === 0 ? (
            <p className="text-text-muted text-sm">{t('suppliers.noIngredients')}</p>
          ) : (
            <div className="grid max-h-64 gap-1 overflow-y-auto sm:grid-cols-2">
              {choices.map((ingredient) => (
                <Checkbox
                  key={ingredient.id}
                  checked={ingredientIds.includes(ingredient.id)}
                  label={`${localize(ingredient.name, locale)} · ${ingredient.code}`}
                  onChange={(checked) => {
                    setIngredientIds((ids) =>
                      checked ? [...ids, ingredient.id] : ids.filter((id) => id !== ingredient.id),
                    );
                  }}
                />
              ))}
            </div>
          )}
        </fieldset>
        <Textarea
          label={t('suppliers.fields.note')}
          value={note}
          maxLength={500}
          onChange={setNote}
        />
      </div>
    </Dialog>
  );
}
