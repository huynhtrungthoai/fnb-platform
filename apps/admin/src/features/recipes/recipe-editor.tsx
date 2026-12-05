import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useIngredients, useProductCost, useProductRecipes, useStockLevels } from '@fnb/api-client';
import { formatDateTime, formatPercent, formatQuantity, localize, resolveLocale } from '@fnb/i18n';
import { Button, DataTable, ErrorState, Money, Select, Skeleton, usePermission } from '@fnb/ui-web';

import { useWorkingAccess } from '../../lib/use-working-branch';
import { Notice } from '../../shared-components/notice';
import { RecipeDraft } from './recipe-draft';
import { RecipeHistoryDialog } from './recipe-history-dialog';
import { recipeTargets } from './recipe-targets';

import type { RecipeTarget } from './recipe-targets';
import type { ModifierGroup, Product, ProductCost } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

export interface RecipeEditorProps {
  product: Product;
  groups: readonly ModifierGroup[];
}

type CostLine = ProductCost['lines'][number];

/**
 * Recipes of one product (INV-10 → 14): the product, each variant and each option it offers,
 * with waste per line, version history and, with `inventory.view_cost`, cost and gross margin at
 * the working branch. Saving makes a new version effective from now on.
 */
export function RecipeEditor({ product, groups }: RecipeEditorProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const canSeeCost = usePermission('inventory.view_cost');
  const canEdit = usePermission('inventory.manage_recipes');
  const workingId = useWorkingAccess().current?.branch.id ?? null;
  const recipes = useProductRecipes(product.id);
  const ingredients = useIngredients({ includeInactive: true });
  const stock = useStockLevels(workingId ? { branchId: workingId } : {}, {
    enabled: canSeeCost && workingId !== null,
  });
  const cost = useProductCost(product.id, { enabled: canSeeCost });
  const [selectedKey, setSelectedKey] = useState(`product:${product.id}`);
  const [historyOf, setHistoryOf] = useState<RecipeTarget | null>(null);

  if (recipes.isError || ingredients.isError) {
    return (
      <ErrorState
        onRetry={() => {
          void recipes.refetch();
          void ingredients.refetch();
        }}
      />
    );
  }
  if (recipes.isPending || ingredients.isPending) {
    return <Skeleton shape="rect" />;
  }

  const targets = recipeTargets(product, recipes.data, groups, locale, {
    product:
      product.variants.length > 0 ? t('recipes.target.productShared') : t('recipes.target.product'),
    variant: (name) => t('recipes.target.variant', { name }),
  });
  const target = targets.find((row) => row.key === selectedKey) ?? targets[0];
  if (!target) {
    return null;
  }
  const avgCost = new Map(
    (stock.data ?? []).map((row) => [
      row.ingredientId,
      row.levels.find((level) => level.branchId === workingId)?.avgCost ?? null,
    ]),
  );
  const variantName = new Map(product.variants.map((row) => [row.id, localize(row.name, locale)]));
  const modifierCost = new Map((cost.data?.modifiers ?? []).map((row) => [row.modifierId, row]));
  const ingredientById = new Map((ingredients.data ?? []).map((row) => [row.id, row]));
  const options = targets.filter((row) => row.type === 'modifier');

  const costColumns: Column<CostLine>[] = [
    {
      key: 'variant',
      header: t('recipes.cost.variant'),
      cell: (row) =>
        row.variantId ? (variantName.get(row.variantId) ?? '—') : t('recipes.target.product'),
    },
    {
      key: 'price',
      header: t('recipes.cost.price'),
      align: 'end',
      cell: (row) => <Money amount={row.price} />,
    },
    {
      key: 'cost',
      header: t('recipes.cost.cost'),
      align: 'end',
      cell: (row) => (row.hasRecipe ? <Money amount={row.cost} /> : t('recipes.cost.noRecipe')),
    },
    {
      key: 'percent',
      header: t('recipes.cost.percent'),
      align: 'end',
      cell: (row) => (row.costPercent === null ? '—' : formatPercent(row.costPercent, locale)),
    },
    {
      key: 'margin',
      header: t('recipes.cost.margin'),
      align: 'end',
      cell: (row) => <Money amount={row.grossMargin} />,
    },
  ];

  const optionColumns: Column<RecipeTarget>[] = [
    {
      key: 'option',
      header: t('recipes.options.option'),
      cell: (row) => (
        <span className="flex flex-col">
          <span>{row.label}</span>
          <span className="text-text-muted text-xs">{row.groupName}</span>
        </span>
      ),
    },
    {
      key: 'items',
      header: t('recipes.options.items'),
      cell: (row) =>
        (row.recipe?.items ?? []).length === 0
          ? t('recipes.options.none')
          : (row.recipe?.items ?? [])
              .map((item) => {
                const ingredient = ingredientById.get(item.ingredientId);
                return `${localize(ingredient?.name, locale)} +${formatQuantity(item.quantity, ingredient?.baseUnit ?? '', locale)}`;
              })
              .join(' · '),
    },
    ...(canSeeCost
      ? [
          {
            key: 'cost',
            header: t('recipes.options.cost'),
            align: 'end' as const,
            cell: (row: RecipeTarget) => {
              const line = modifierCost.get(row.id);
              return line?.hasRecipe ? <Money amount={line.cost} /> : '—';
            },
          },
        ]
      : []),
    {
      key: 'edit',
      header: t('recipes.options.edit'),
      align: 'end',
      cell: (row) => (
        <Button
          size="sm"
          variant="ghost"
          icon="edit"
          onClick={() => {
            setSelectedKey(row.key);
          }}
        >
          {canEdit ? t('recipes.options.editAction') : t('recipes.options.viewAction')}
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <p className="text-text-muted text-sm">{t('recipes.rule')}</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 grow">
          <Select
            label={t('recipes.target.label')}
            options={targets.map((row) => ({
              value: row.key,
              label:
                row.type === 'modifier'
                  ? t('recipes.target.option', { name: row.label, group: row.groupName ?? '' })
                  : row.label,
            }))}
            value={target.key}
            onChange={setSelectedKey}
          />
        </div>
        <Button
          icon="history"
          onClick={() => {
            setHistoryOf(target);
          }}
        >
          {t('recipes.historyAction')}
        </Button>
      </div>
      <p className="text-text-muted text-sm">
        {target.recipe
          ? t('recipes.versionMeta', {
              version: target.recipe.version,
              time: formatDateTime(target.recipe.effectiveFrom, locale),
            })
          : t('recipes.neverSaved')}
      </p>
      <RecipeDraft
        key={`${target.key}-${target.recipe?.id ?? 'none'}`}
        target={target}
        ingredients={ingredients.data}
        avgCostOf={(id) => (canSeeCost ? (avgCost.get(id) ?? null) : null)}
        canSeeCost={canSeeCost}
        canEdit={canEdit}
      />
      {options.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{t('recipes.options.title')}</h3>
          <DataTable
            label={t('recipes.options.title')}
            columns={optionColumns}
            rows={options}
            rowKey={(row) => row.key}
            rowTone={(row) => (row.key === target.key ? 'selected' : 'default')}
          />
        </section>
      ) : null}
      {canSeeCost ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">{t('recipes.cost.title')}</h3>
          {(cost.data?.uncostedIngredientIds ?? []).length > 0 ? (
            <Notice tone="warning">
              {t('recipes.cost.uncosted', {
                names: (cost.data?.uncostedIngredientIds ?? [])
                  .map((id) => localize(ingredientById.get(id)?.name, locale))
                  .join(', '),
              })}
            </Notice>
          ) : null}
          <DataTable
            label={t('recipes.cost.title')}
            columns={costColumns}
            rows={cost.data?.lines}
            rowKey={(row) => row.variantId ?? 'product'}
            loading={cost.isPending}
            error={cost.isError}
            onRetry={() => {
              void cost.refetch();
            }}
            footer={<p className="text-text-muted text-sm">{t('recipes.cost.hint')}</p>}
          />
        </section>
      ) : null}
      {historyOf ? (
        <RecipeHistoryDialog
          target={historyOf}
          ingredients={ingredients.data}
          onClose={() => {
            setHistoryOf(null);
          }}
        />
      ) : null}
    </div>
  );
}
