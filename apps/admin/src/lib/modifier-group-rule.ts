import { useTranslation } from 'react-i18next';

import type { ModifierGroup } from '@fnb/contract';

/**
 * One-line summary of a modifier group's selection rules (TD2): "Required · pick 1 · Options: 3".
 * Shared by the product form and the modifier groups screen.
 */
export function useModifierGroupRule() {
  const { t } = useTranslation('menu');
  return (group: Pick<ModifierGroup, 'minSelect' | 'maxSelect' | 'modifiers'>): string => {
    const pick =
      group.minSelect >= 1
        ? group.minSelect === group.maxSelect
          ? t('modifierGroups.rule.requiredExact', { min: group.minSelect })
          : t('modifierGroups.rule.requiredRange', { min: group.minSelect, max: group.maxSelect })
        : t('modifierGroups.rule.optional', { max: group.maxSelect });
    return `${pick} · ${t('modifierGroups.rule.options', { total: group.modifiers.length })}`;
  };
}
