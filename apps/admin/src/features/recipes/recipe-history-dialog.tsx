import { useTranslation } from 'react-i18next';

import { useRecipeHistory } from '@fnb/api-client';
import { formatDateTime, formatPercent, formatQuantity, localize, resolveLocale } from '@fnb/i18n';
import { Button, DataTable, Dialog, EmptyState } from '@fnb/ui-web';

import type { RecipeTarget } from './recipe-targets';
import type { Ingredient, RecipeVersion } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

export interface RecipeHistoryDialogProps {
  target: RecipeTarget;
  ingredients: readonly Ingredient[];
  onClose: () => void;
}

/** "Xem lịch sử phiên bản": every saved version of one recipe, newest first (16). */
export function RecipeHistoryDialog({ target, ingredients, onClose }: RecipeHistoryDialogProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const history = useRecipeHistory({ targetType: target.type, targetId: target.id });
  const byId = new Map(ingredients.map((row) => [row.id, row]));
  const columns: Column<RecipeVersion>[] = [
    {
      key: 'version',
      header: t('recipes.history.version'),
      cell: (row) => t('recipes.versionNumber', { version: row.version }),
    },
    {
      key: 'from',
      header: t('recipes.history.effectiveFrom'),
      cell: (row) => formatDateTime(row.effectiveFrom, locale),
    },
    {
      key: 'items',
      header: t('recipes.history.items'),
      cell: (row) =>
        row.items.length === 0
          ? t('recipes.history.noItems')
          : row.items
              .map((item) => {
                const ingredient = byId.get(item.ingredientId);
                const quantity = formatQuantity(item.quantity, ingredient?.baseUnit ?? '', locale);
                const waste =
                  item.wastePercent > 0 ? ` (+${formatPercent(item.wastePercent, locale)})` : '';
                return `${localize(ingredient?.name, locale)} ${quantity}${waste}`;
              })
              .join(' · '),
    },
    {
      key: 'note',
      header: t('recipes.history.note'),
      hideOnMobile: true,
      cell: (row) => row.note ?? '—',
    },
  ];
  return (
    <Dialog
      open
      size="lg"
      onClose={onClose}
      title={t('recipes.history.title', { name: target.label })}
      description={t('recipes.history.description')}
      footer={<Button onClick={onClose}>{t('common:actions.close')}</Button>}
    >
      <DataTable
        label={t('recipes.history.title', { name: target.label })}
        columns={columns}
        rows={history.data}
        rowKey={(row) => row.id}
        loading={history.isPending}
        error={history.isError}
        onRetry={() => {
          void history.refetch();
        }}
        empty={<EmptyState title={t('recipes.history.empty')} />}
      />
    </Dialog>
  );
}
