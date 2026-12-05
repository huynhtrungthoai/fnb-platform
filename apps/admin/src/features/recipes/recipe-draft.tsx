import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useSaveRecipe } from '@fnb/api-client';
import { saveRecipeSchema } from '@fnb/contract';
import { formatUnitCost, localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  DataTable,
  EmptyState,
  IconButton,
  Input,
  Money,
  Select,
  toast,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { Notice } from '../../shared-components/notice';
import { QuantityInput } from '../../shared-components/quantity-input';
import { draftOf, isSameAsSaved, lineCost } from './recipe-targets';

import type { DraftLine, RecipeTarget } from './recipe-targets';
import type { Ingredient } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

export interface RecipeDraftProps {
  target: RecipeTarget;
  ingredients: readonly Ingredient[];
  /** Average cost per base unit at the working branch; null without `inventory.view_cost`. */
  avgCostOf: (ingredientId: string) => number | null;
  canSeeCost: boolean;
  canEdit: boolean;
}

/**
 * The lines of one recipe being edited (INV-10 → 12). Mounted again (by `key`) when the target
 * or its saved version changes, so the draft always starts from what is saved.
 */
export function RecipeDraft({
  target,
  ingredients,
  avgCostOf,
  canSeeCost,
  canEdit,
}: RecipeDraftProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const save = useSaveRecipe();
  const [lines, setLines] = useState<DraftLine[]>(() => draftOf(target.recipe));
  const [note, setNote] = useState('');
  const [isSubmitted, setSubmitted] = useState(false);
  const byId = new Map(ingredients.map((row) => [row.id, row]));
  const body = {
    targetType: target.type,
    targetId: target.id,
    items: lines.map((line) => ({
      ingredientId: line.ingredientId,
      quantity: line.quantity ?? 0,
      wastePercent: line.wastePercent ?? 0,
    })),
    note: note.trim() === '' ? null : note.trim(),
  };
  const parsed = saveRecipeSchema.safeParse(body);
  const isUnchanged = isSameAsSaved(lines, target.recipe);
  const total = lines.reduce<number | null>((sum, line) => {
    const cost = lineCost(line, avgCostOf(line.ingredientId));
    return sum === null || cost === null ? null : sum + cost;
  }, 0);

  const setLine = (key: string, patch: Partial<DraftLine>) => {
    setLines((rows) => rows.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };
  const submit = () => {
    setSubmitted(true);
    if (!parsed.success) {
      return;
    }
    save.mutate(parsed.data, {
      onSuccess: (version) => {
        toast({
          tone: 'success',
          message: t('recipes.saved', { name: target.label, version: version.version }),
        });
      },
      onError: (error) => {
        toast({ tone: 'danger', message: apiErrorMessage(error) });
      },
    });
  };

  const options = (current: string) =>
    ingredients
      .filter((row) => row.isActive || row.id === current)
      .map((row) => ({ value: row.id, label: `${localize(row.name, locale)} · ${row.code}` }));

  const columns: Column<DraftLine>[] = [
    {
      key: 'ingredient',
      header: t('recipes.columns.ingredient'),
      cell: (line) => (
        <Select
          label={t('recipes.columns.ingredient')}
          hideLabel
          options={options(line.ingredientId)}
          value={line.ingredientId}
          placeholder={t('recipes.pickIngredient')}
          disabled={!canEdit}
          onChange={(ingredientId) => {
            setLine(line.key, { ingredientId });
          }}
        />
      ),
    },
    {
      key: 'quantity',
      header: t('recipes.columns.quantity'),
      cell: (line) => (
        <QuantityInput
          label={t('recipes.columns.quantity')}
          hideLabel
          value={line.quantity}
          unit={localize(byId.get(line.ingredientId)?.baseUnit, locale)}
          disabled={!canEdit}
          onChange={(quantity) => {
            setLine(line.key, { quantity });
          }}
        />
      ),
    },
    {
      key: 'waste',
      header: t('recipes.columns.waste'),
      cell: (line) => (
        <QuantityInput
          label={t('recipes.columns.waste')}
          hideLabel
          value={line.wastePercent}
          unit="%"
          disabled={!canEdit}
          onChange={(wastePercent) => {
            setLine(line.key, { wastePercent });
          }}
        />
      ),
    },
    ...(canSeeCost
      ? [
          {
            key: 'cost',
            header: t('recipes.columns.avgCost'),
            align: 'end' as const,
            hideOnMobile: true,
            cell: (line: DraftLine) => {
              const cost = avgCostOf(line.ingredientId);
              const ingredient = byId.get(line.ingredientId);
              return cost === null || !ingredient
                ? '—'
                : formatUnitCost(cost, ingredient.baseUnit, locale);
            },
          },
          {
            key: 'total',
            header: t('recipes.columns.lineCost'),
            align: 'end' as const,
            cell: (line: DraftLine) => {
              const cost = lineCost(line, avgCostOf(line.ingredientId));
              return cost === null ? '—' : <Money amount={cost} />;
            },
          },
        ]
      : []),
    ...(canEdit
      ? [
          {
            key: 'remove',
            header: t('recipes.columns.remove'),
            align: 'end' as const,
            cell: (line: DraftLine) => (
              <IconButton
                icon="x"
                label={t('recipes.removeLine', {
                  name: localize(byId.get(line.ingredientId)?.name, locale),
                })}
                onClick={() => {
                  setLines((rows) => rows.filter((row) => row.key !== line.key));
                }}
              />
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-3">
      <DataTable
        label={t('recipes.linesLabel', { name: target.label })}
        columns={columns}
        rows={lines}
        rowKey={(line) => line.key}
        empty={
          <EmptyState
            title={t('recipes.emptyLines')}
            description={
              target.type === 'variant' ? t('recipes.variantFallback') : t('recipes.noDeduction')
            }
          />
        }
        footer={
          canSeeCost && total !== null && lines.length > 0 ? (
            <p className="text-sm">
              {t('recipes.draftCost')} <Money amount={total} />
            </p>
          ) : null
        }
      />
      {isSubmitted && !parsed.success ? (
        <Notice tone="danger">{t('recipes.errors.lines')}</Notice>
      ) : null}
      {canEdit ? (
        <div className="flex flex-col gap-3">
          <div>
            <Button
              icon="plus"
              size="sm"
              onClick={() => {
                setLines((rows) => [
                  ...rows,
                  {
                    key: `new-${String(Date.now())}-${String(rows.length)}`,
                    ingredientId: '',
                    quantity: null,
                    wastePercent: 0,
                  },
                ]);
              }}
            >
              {t('recipes.addLine')}
            </Button>
          </div>
          <Input
            label={t('recipes.note')}
            value={note}
            maxLength={300}
            onChange={setNote}
            hint={t('recipes.noteHint')}
          />
          <div className="flex flex-wrap items-center justify-end gap-2">
            {lines.length === 0 && target.recipe && target.recipe.items.length > 0 ? (
              <span className="text-warning-text text-sm">{t('recipes.clearWarning')}</span>
            ) : null}
            <Button
              variant="primary"
              icon="check"
              loading={save.isPending}
              disabled={isUnchanged}
              onClick={submit}
            >
              {t('recipes.save')}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
