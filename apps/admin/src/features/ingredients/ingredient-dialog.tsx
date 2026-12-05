import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { isApiError, useCreateIngredient, useUpdateIngredient } from '@fnb/api-client';
import { createIngredientSchema, updateIngredientSchema } from '@fnb/contract';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  Dialog,
  IconButton,
  Input,
  LocalizedInput,
  Select,
  Textarea,
  toast,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { QuantityInput } from '../../shared-components/quantity-input';

import type { Ingredient, IngredientGroup, LocalizedText } from '@fnb/contract';

const NO_GROUP = 'none';

interface UnitRow {
  /** Stable key of the row on screen. */
  key: string;
  id?: string;
  name: LocalizedText;
  factor: number | null;
}

export interface IngredientDialogProps {
  /** The ingredient to edit; null adds one. */
  ingredient: Ingredient | null;
  groups: readonly IngredientGroup[];
  onClose: () => void;
}

/** Adds or edits an ingredient with its purchase units (INV-01, 02). */
export function IngredientDialog({ ingredient, groups, onClose }: IngredientDialogProps) {
  const { t, i18n } = useTranslation(['inventory', 'common', 'errors']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const create = useCreateIngredient();
  const update = useUpdateIngredient();
  const [code, setCode] = useState(ingredient?.code ?? '');
  const [name, setName] = useState<LocalizedText>(ingredient?.name ?? { vi: '' });
  const [groupId, setGroupId] = useState(ingredient?.groupId ?? NO_GROUP);
  const [baseUnit, setBaseUnit] = useState<LocalizedText>(ingredient?.baseUnit ?? { vi: '' });
  const [minStock, setMinStock] = useState<number | null>(ingredient?.minStock ?? 0);
  const [note, setNote] = useState(ingredient?.note ?? '');
  const [units, setUnits] = useState<UnitRow[]>(
    (ingredient?.units ?? []).map((unit) => ({
      key: unit.id,
      id: unit.id,
      name: unit.name,
      factor: unit.factor,
    })),
  );
  const [isSubmitted, setSubmitted] = useState(false);
  const [codeTaken, setCodeTaken] = useState(false);

  const body = {
    code,
    name,
    groupId: groupId === NO_GROUP ? null : groupId,
    baseUnit,
    minStock: minStock ?? -1,
    note: note.trim() === '' ? null : note,
    units: units.map((unit) => ({
      ...(unit.id ? { id: unit.id } : {}),
      name: unit.name,
      factor: unit.factor ?? 0,
    })),
  };
  const parsed = ingredient
    ? updateIngredientSchema.safeParse(body)
    : createIngredientSchema.safeParse(body);
  const issueAt = (path: string) =>
    isSubmitted && !parsed.success
      ? parsed.error.issues.some((issue) => issue.path.join('.').startsWith(path))
      : false;
  const busy = create.isPending || update.isPending;

  const submit = () => {
    setSubmitted(true);
    if (!parsed.success) {
      return;
    }
    const onSuccess = () => {
      toast({
        tone: 'success',
        message: t(ingredient ? 'ingredients.toast.updated' : 'ingredients.toast.created', {
          name: localize(name, locale),
        }),
      });
      onClose();
    };
    const onError = (error: unknown) => {
      if (isApiError(error) && error.code === 'INGREDIENT_CODE_TAKEN') {
        setCodeTaken(true);
        return;
      }
      toast({ tone: 'danger', message: apiErrorMessage(error) });
    };
    if (ingredient) {
      const input = updateIngredientSchema.safeParse(body);
      if (input.success) {
        update.mutate({ id: ingredient.id, input: input.data }, { onSuccess, onError });
      }
    } else {
      const input = createIngredientSchema.safeParse(body);
      if (input.success) {
        create.mutate(input.data, { onSuccess, onError });
      }
    }
  };

  const setUnit = (key: string, patch: Partial<UnitRow>) => {
    setUnits((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={ingredient ? t('ingredients.dialog.editTitle') : t('ingredients.dialog.createTitle')}
      description={t('ingredients.dialog.description')}
      footer={
        <>
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button variant="primary" icon="check" loading={busy} onClick={submit}>
            {t('common:actions.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Input
            label={t('ingredients.fields.code')}
            value={code}
            maxLength={20}
            hint={t('ingredients.fields.codeHint')}
            onChange={(value) => {
              setCode(value);
              setCodeTaken(false);
            }}
            error={
              codeTaken
                ? t('errors:INGREDIENT_CODE_TAKEN')
                : issueAt('code')
                  ? t('ingredients.errors.code')
                  : undefined
            }
          />
          <Select
            label={t('ingredients.fields.group')}
            options={[
              { value: NO_GROUP, label: t('ingredients.noGroup') },
              ...groups.map((group) => ({
                value: group.id,
                label: localize(group.name, locale),
              })),
            ]}
            value={groupId}
            onChange={setGroupId}
          />
        </div>
        <LocalizedInput
          label={t('ingredients.fields.name')}
          value={name}
          onChange={setName}
          error={issueAt('name') ? t('ingredients.errors.name') : undefined}
        />
        <div className="grid gap-4 md:grid-cols-2">
          <LocalizedInput
            label={t('ingredients.fields.baseUnit')}
            value={baseUnit}
            onChange={setBaseUnit}
            error={issueAt('baseUnit') ? t('ingredients.errors.baseUnit') : undefined}
          />
          <QuantityInput
            label={t('ingredients.fields.minStock')}
            value={minStock}
            onChange={setMinStock}
            unit={localize(baseUnit, locale)}
            hint={t('ingredients.fields.minStockHint')}
            error={issueAt('minStock') ? t('ingredients.errors.quantity') : undefined}
          />
        </div>
        <fieldset className="flex flex-col gap-3">
          <legend className="text-sm font-semibold">{t('ingredients.fields.units')}</legend>
          <p className="text-text-muted text-sm">{t('ingredients.fields.unitsHint')}</p>
          {units.map((unit, index) => (
            <div key={unit.key} className="flex flex-col gap-2 md:flex-row md:items-start">
              <div className="min-w-0 grow">
                <LocalizedInput
                  label={t('ingredients.fields.unitName', { index: index + 1 })}
                  value={unit.name}
                  onChange={(value) => {
                    setUnit(unit.key, { name: value });
                  }}
                  error={
                    issueAt(`units.${String(index)}.name`)
                      ? t('ingredients.errors.unitName')
                      : undefined
                  }
                />
              </div>
              <QuantityInput
                label={t('ingredients.fields.factor')}
                value={unit.factor}
                onChange={(factor) => {
                  setUnit(unit.key, { factor });
                }}
                unit={localize(baseUnit, locale)}
                error={
                  issueAt(`units.${String(index)}.factor`)
                    ? t('ingredients.errors.factor')
                    : undefined
                }
              />
              <IconButton
                icon="trash"
                label={t('ingredients.fields.removeUnit', { index: index + 1 })}
                onClick={() => {
                  setUnits((rows) => rows.filter((row) => row.key !== unit.key));
                }}
              />
            </div>
          ))}
          <div>
            <Button
              icon="plus"
              size="sm"
              onClick={() => {
                setUnits((rows) => [
                  ...rows,
                  {
                    key: `new-${String(rows.length)}-${String(Date.now())}`,
                    name: { vi: '' },
                    factor: null,
                  },
                ]);
              }}
            >
              {t('ingredients.fields.addUnit')}
            </Button>
          </div>
        </fieldset>
        <Textarea
          label={t('ingredients.fields.note')}
          value={note}
          maxLength={500}
          onChange={setNote}
        />
      </div>
    </Dialog>
  );
}
