import { useTranslation } from 'react-i18next';

import { localize, resolveLocale } from '@fnb/i18n';
import { Badge, Icon, IconButton, Menu, SortableList } from '@fnb/ui-web';

import { CategoryColorDot } from '../../shared-components/category-color';

import type { Category, Locale } from '@fnb/contract';
import type { BadgeTone } from '@fnb/ui-web';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';

export interface CategoryListProps {
  categories: readonly Category[];
  selectedId: string | null;
  canManage: boolean;
  isSaving: boolean;
  onSelect: (id: string) => void;
  /** New order of the categories under one parent (`null`: top level). */
  onReorder: (parentId: string | null, ids: string[]) => void;
}

type VisibilityKey = 'visible' | 'posOnly' | 'onlineOnly' | 'hidden';

function visibility(category: Category): { tone: BadgeTone; key: VisibilityKey } {
  if (category.showOnPos && category.showOnline) {
    return { tone: 'success', key: 'visible' };
  }
  if (category.showOnPos) {
    return { tone: 'info', key: 'posOnly' };
  }
  if (category.showOnline) {
    return { tone: 'info', key: 'onlineOnly' };
  }
  return { tone: 'neutral', key: 'hidden' };
}

/** Second line of a row: where it sits, or what is missing (TD1). */
function subtitle(
  category: Category,
  parent: Category | undefined,
  childCount: number,
  t: TFunction<'menu'>,
  locale: Locale,
): string {
  if (parent) {
    return t('categories.sub.childOf', { name: localize(parent.name, locale) });
  }
  const other = locale === 'vi' ? category.name.en : category.name.vi;
  if (!category.name.en) {
    return t('categories.sub.missingEn');
  }
  return childCount > 0
    ? `${other ?? ''} · ${t('categories.sub.children', { count: childCount })}`
    : (other ?? '');
}

interface RowProps {
  category: Category;
  parent?: Category;
  childCount: number;
  handle: ReactNode;
  isDragging: boolean;
  isSelected: boolean;
  canManage: boolean;
  onSelect: (id: string) => void;
}

function CategoryRow({
  category,
  parent,
  childCount,
  handle,
  isDragging,
  isSelected,
  canManage,
  onSelect,
}: RowProps) {
  const { t, i18n } = useTranslation('menu');
  const locale = resolveLocale(i18n.language);
  const name = localize(category.name, locale);
  const state = visibility(category);
  return (
    <div
      className={[
        'border-border flex min-h-16 items-center gap-3 border-b px-4 py-2',
        parent ? 'ps-12' : '',
        isSelected ? 'bg-primary-subtle' : 'bg-bg',
        isDragging ? 'shadow-md' : '',
      ].join(' ')}
    >
      {canManage ? handle : <span className="w-6 shrink-0" />}
      <button
        type="button"
        onClick={() => {
          onSelect(category.id);
        }}
        className="focus-visible:outline-ring flex min-w-0 grow items-center gap-3 rounded-sm text-left focus-visible:outline-2"
      >
        <span className="bg-bg-muted text-text-subtle flex size-10 shrink-0 items-center justify-center rounded-md">
          <Icon name="utensils" size={20} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-text truncate text-sm font-semibold">{name}</span>
          <span
            className={
              category.name.en || parent
                ? 'text-text-muted truncate text-xs'
                : 'text-warning-text truncate text-xs'
            }
          >
            {subtitle(category, parent, childCount, t, locale)}
          </span>
        </span>
      </button>
      <span className="hidden w-28 shrink-0 md:inline-flex">
        <CategoryColorDot color={category.color} />
      </span>
      <span className="text-text w-16 shrink-0 text-right text-sm font-semibold tabular-nums">
        {category.productCount}
      </span>
      <span className="hidden w-32 shrink-0 sm:inline-flex">
        <Badge tone={state.tone}>{t(`categories.state.${state.key}`)}</Badge>
      </span>
      <Menu
        align="end"
        trigger={<IconButton icon="more" label={t('categories.rowActions', { name })} />}
        items={[
          {
            key: 'edit',
            label: t('categories.edit'),
            icon: canManage ? 'edit' : 'info',
            onSelect: () => {
              onSelect(category.id);
            },
          },
        ]}
      />
    </div>
  );
}

/**
 * TD1 list: top-level categories, each followed by its sub-categories. Rows are dragged within
 * their own level only, since one level of nesting is all the menu allows (MENU-03).
 */
export function CategoryList({
  categories,
  selectedId,
  canManage,
  isSaving,
  onSelect,
  onReorder,
}: CategoryListProps) {
  const { t, i18n } = useTranslation('menu');
  const locale = resolveLocale(i18n.language);
  const byOrder = (a: Category, b: Category) => a.sortOrder - b.sortOrder;
  const topLevel = categories.filter((row) => row.parentId === null).sort(byOrder);
  const childrenOf = (id: string) => categories.filter((row) => row.parentId === id).sort(byOrder);
  const nameOf = (row: Category) => localize(row.name, locale);

  return (
    <SortableList
      label={t('categories.listLabel')}
      items={topLevel}
      getId={(row) => row.id}
      getLabel={nameOf}
      disabled={!canManage || isSaving}
      onReorder={(ids) => {
        onReorder(null, ids);
      }}
      renderItem={(parent, row) => {
        const children = childrenOf(parent.id);
        return (
          <>
            <CategoryRow
              category={parent}
              childCount={children.length}
              handle={row.handle}
              isDragging={row.isDragging}
              isSelected={parent.id === selectedId}
              canManage={canManage}
              onSelect={onSelect}
            />
            {children.length > 0 ? (
              <SortableList
                label={t('categories.childListLabel', { name: nameOf(parent) })}
                items={children}
                getId={(child) => child.id}
                getLabel={nameOf}
                disabled={!canManage || isSaving}
                onReorder={(ids) => {
                  onReorder(parent.id, ids);
                }}
                renderItem={(child, childRow) => (
                  <CategoryRow
                    category={child}
                    parent={parent}
                    childCount={0}
                    handle={childRow.handle}
                    isDragging={childRow.isDragging}
                    isSelected={child.id === selectedId}
                    canManage={canManage}
                    onSelect={onSelect}
                  />
                )}
              />
            ) : null}
          </>
        );
      }}
    />
  );
}
