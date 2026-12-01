import { useTranslation } from 'react-i18next';

import { localize, resolveLocale } from '@fnb/i18n';
import { Button, IconButton, Menu, SortableList } from '@fnb/ui-web';

import { useModifierGroupRule } from '../../lib/modifier-group-rule';

import type { ModifierGroup } from '@fnb/contract';

export interface ProductModifierGroupsSectionProps {
  /** Every modifier group, to offer the ones not assigned yet. */
  groups: readonly ModifierGroup[];
  /** Ids of the groups the product offers, in order (MENU-23). */
  value: readonly string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}

/** Modifier groups offered with a product: add, drag to reorder, remove. */
export function ProductModifierGroupsSection({
  groups,
  value,
  onChange,
  disabled = false,
}: ProductModifierGroupsSectionProps) {
  const { t, i18n } = useTranslation('menu');
  const locale = resolveLocale(i18n.language);
  const rule = useModifierGroupRule();
  const byId = new Map(groups.map((group) => [group.id, group]));
  // A group deleted meanwhile is dropped from the list; saving removes it.
  const assigned = value.flatMap((id) => {
    const group = byId.get(id);
    return group ? [group] : [];
  });
  const available = groups.filter((group) => !value.includes(group.id));

  return (
    <div className="flex flex-col gap-3">
      {assigned.length === 0 ? (
        <p className="text-text-muted text-sm">{t('productForm.groups.none')}</p>
      ) : (
        <SortableList
          label={t('productForm.groups.title')}
          items={assigned}
          getId={(group) => group.id}
          getLabel={(group) => localize(group.name, locale)}
          onReorder={(ids) => {
            onChange(ids);
          }}
          disabled={disabled}
          renderItem={(group, row) => (
            <div className="border-border bg-bg mb-2 flex items-center gap-3 rounded-md border px-3 py-2">
              {row.handle}
              <span className="flex min-w-0 grow flex-col">
                <span className="text-text text-sm font-semibold">
                  {localize(group.name, locale)}
                </span>
                <span className="text-text-muted text-sm">{rule(group)}</span>
              </span>
              <IconButton
                icon="x"
                label={t('productForm.groups.remove', { name: localize(group.name, locale) })}
                disabled={disabled}
                onClick={() => {
                  onChange(value.filter((id) => id !== group.id));
                }}
              />
            </div>
          )}
        />
      )}
      <div>
        <Menu
          trigger={
            <Button icon="plus" disabled={disabled || available.length === 0}>
              {t('productForm.groups.add')}
            </Button>
          }
          items={available.map((group) => ({
            key: group.id,
            label: `${localize(group.name, locale)} · ${rule(group)}`,
            onSelect: () => {
              onChange([...value, group.id]);
            },
          }))}
        />
      </div>
    </div>
  );
}
