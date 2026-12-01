import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useModifierGroups } from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Can,
  DataTable,
  EmptyState,
  FilterBar,
  Icon,
  PageHeader,
  usePermission,
} from '@fnb/ui-web';

import { useModifierGroupRule } from '../../lib/modifier-group-rule';
import { searchText } from '../../lib/search-text';
import { ModifierGroupPanel } from './modifier-group-panel';

import type { ModifierGroup } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

/** What the side panel shows: the id of the group being edited, `new`, or nothing. */
export type ModifierGroupSelection = string | null;

export interface ModifierGroupsPageProps {
  selection: ModifierGroupSelection;
  onSelectionChange: (selection: ModifierGroupSelection) => void;
  /** Opens a product that offers a group. */
  onOpenProduct: (id: string) => void;
}

/** TD2 Modifier groups (MENU-20 → 25): sauces, toppings, sizes… shared by many products. */
export function ModifierGroupsPage({
  selection,
  onSelectionChange,
  onOpenProduct,
}: ModifierGroupsPageProps) {
  const { t, i18n } = useTranslation(['menu', 'common']);
  const locale = resolveLocale(i18n.language);
  const rule = useModifierGroupRule();
  const groups = useModifierGroups();
  const canManage = usePermission('menu.manage');
  const [search, setSearch] = useState('');
  const rows = groups.data ?? [];
  const query = searchText(search);
  const shown = query
    ? rows.filter((group) => searchText(`${group.name.vi} ${group.name.en ?? ''}`).includes(query))
    : rows;
  const selected = rows.find((group) => group.id === selection) ?? null;
  const isPanelOpen = (selection === 'new' && canManage) || selected !== null;

  const columns: Column<ModifierGroup>[] = [
    {
      key: 'name',
      header: t('modifierGroups.columns.name'),
      cell: (group) => (
        <span className="flex min-w-0 flex-col">
          <button
            type="button"
            onClick={() => {
              onSelectionChange(group.id);
            }}
            className="text-text focus-visible:outline-ring self-start rounded-sm text-start font-semibold hover:underline focus-visible:outline-2"
          >
            {localize(group.name, locale)}
          </button>
          <span className="text-text-muted text-xs">
            {group.modifiers.map((option) => localize(option.name, locale)).join(', ')}
          </span>
        </span>
      ),
    },
    {
      key: 'rule',
      header: t('modifierGroups.columns.rule'),
      cell: (group) =>
        group.isRequired ? (
          <Badge tone="warning" icon="info">
            {rule(group, { withOptions: false })}
          </Badge>
        ) : (
          <Badge icon="check">{rule(group, { withOptions: false })}</Badge>
        ),
    },
    {
      key: 'used',
      header: t('modifierGroups.columns.used'),
      align: 'end',
      cell: (group) => (
        <span className="text-text-muted whitespace-nowrap">
          {t('modifierGroups.usedBy', { total: group.usedByCount })}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('categories.crumb') }, { label: t('modifierGroups.title') }]}
        title={t('modifierGroups.title')}
        description={t('modifierGroups.summary')}
        actions={
          <Can permission="menu.manage">
            <Button
              icon="plus"
              onClick={() => {
                onSelectionChange('new');
              }}
            >
              {t('modifierGroups.add')}
            </Button>
          </Can>
        }
      />
      {canManage ? null : (
        <p className="text-text-muted flex items-center gap-2 text-sm">
          <Icon name="info" size={16} />
          {t('categories.readOnly')}
        </p>
      )}
      <div className="flex flex-col items-start gap-4 lg:flex-row">
        <div className="flex w-full min-w-0 flex-col gap-3 lg:flex-2">
          <FilterBar
            search={{
              label: t('modifierGroups.searchLabel'),
              value: search,
              onChange: setSearch,
              placeholder: t('modifierGroups.searchLabel'),
            }}
            isFiltered={search !== ''}
            onClear={() => {
              setSearch('');
            }}
          />
          <DataTable
            label={t('modifierGroups.listLabel')}
            columns={columns}
            rows={groups.data ? shown : undefined}
            rowKey={(group) => group.id}
            loading={groups.isPending}
            error={groups.isError}
            onRetry={() => {
              void groups.refetch();
            }}
            rowTone={(group) => (isPanelOpen && group.id === selection ? 'selected' : 'default')}
            empty={
              <EmptyState
                title={
                  search ? t('modifierGroups.empty.filtered') : t('modifierGroups.empty.title')
                }
                {...(search ? {} : { description: t('modifierGroups.empty.description') })}
              />
            }
          />
        </div>
        {isPanelOpen ? (
          <ModifierGroupPanel
            key={selection ?? 'none'}
            group={selected}
            onClose={() => {
              onSelectionChange(null);
            }}
            onSaved={(id) => {
              onSelectionChange(id);
            }}
            onOpenProduct={onOpenProduct}
          />
        ) : null}
      </div>
    </div>
  );
}
