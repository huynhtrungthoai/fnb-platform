import { useTranslation } from 'react-i18next';

import { useCategories, useReorderCategories } from '@fnb/api-client';
import {
  Button,
  Can,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  PageHeader,
  Skeleton,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { CategoryList } from './category-list';
import { CategoryPanel } from './category-panel';

/** What the side panel shows: the id of the category being edited, `new`, or nothing. */
export type CategorySelection = string | null;

export interface CategoriesPageProps {
  selection: CategorySelection;
  onSelectionChange: (selection: CategorySelection) => void;
}

/** TD1 Categories (MENU-01 → 03): the shared menu's categories, ordered by dragging. */
export function CategoriesPage({ selection, onSelectionChange }: CategoriesPageProps) {
  const { t } = useTranslation(['menu', 'common']);
  const apiErrorMessage = useApiErrorMessage();
  const categories = useCategories();
  const reorder = useReorderCategories();
  // D-41: the shared menu is edited by all-branches groups only; others just look.
  const canManage = usePermission('menu.manage');
  const rows = categories.data ?? [];
  const childCount = rows.filter((row) => row.parentId !== null).length;
  const selected = rows.find((row) => row.id === selection) ?? null;
  const isPanelOpen = canManage && (selection === 'new' || selected !== null);

  const handleReorder = (parentId: string | null, ids: string[]) => {
    reorder.mutate(
      { parentId, categoryIds: ids },
      {
        onSuccess: () => {
          toast({ tone: 'success', message: t('categories.toast.reordered') });
        },
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };

  const body = categories.isPending ? (
    <div className="flex flex-col gap-2 p-4">
      {[0, 1, 2, 3].map((index) => (
        <Skeleton key={index} shape="row" />
      ))}
    </div>
  ) : categories.isError ? (
    <ErrorState
      onRetry={() => {
        void categories.refetch();
      }}
    />
  ) : rows.length === 0 ? (
    <EmptyState
      title={t('categories.empty.title')}
      description={t('categories.empty.description')}
      action={
        <Can permission="menu.manage">
          <Button
            icon="plus"
            onClick={() => {
              onSelectionChange('new');
            }}
          >
            {t('categories.add')}
          </Button>
        </Can>
      }
    />
  ) : (
    <>
      <div className="border-border bg-bg-subtle text-text-muted hidden items-center gap-3 border-b px-4 py-2.5 text-xs font-semibold tracking-wide uppercase sm:flex">
        <span className="w-6" />
        <span className="grow">{t('categories.columns.name')}</span>
        <span className="hidden w-28 md:inline">{t('categories.columns.color')}</span>
        <span className="w-16 text-right">{t('categories.columns.count')}</span>
        <span className="w-32">{t('categories.columns.visibility')}</span>
        <span className="w-touch-min" />
      </div>
      <CategoryList
        categories={rows}
        selectedId={isPanelOpen ? selection : null}
        canManage={canManage}
        isSaving={reorder.isPending}
        onSelect={(id) => {
          onSelectionChange(id);
        }}
        onReorder={handleReorder}
      />
      <p className="border-border text-text-muted border-t px-4 py-3 text-xs">
        {t('categories.footer')}
      </p>
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('categories.crumb') }, { label: t('categories.title') }]}
        title={t('categories.title')}
        description={t('categories.summary', {
          groups: rows.length - childCount,
          children: childCount,
        })}
        actions={
          <Can permission="menu.manage">
            <Button
              variant="secondary"
              icon="plus"
              onClick={() => {
                onSelectionChange('new');
              }}
            >
              {t('categories.add')}
            </Button>
          </Can>
        }
      />
      {!canManage ? (
        <p className="text-text-muted flex items-center gap-2 text-sm">
          <Icon name="info" size={16} />
          {t('categories.readOnly')}
        </p>
      ) : null}
      <div className="flex flex-col items-start gap-4 lg:flex-row">
        <Card padding="none" className="w-full min-w-0 overflow-hidden lg:flex-1">
          {body}
        </Card>
        {isPanelOpen ? (
          <CategoryPanel
            key={selection ?? 'none'}
            category={selected}
            categories={rows}
            onClose={() => {
              onSelectionChange(null);
            }}
            onSaved={(id) => {
              onSelectionChange(id);
            }}
          />
        ) : null}
      </div>
    </div>
  );
}
