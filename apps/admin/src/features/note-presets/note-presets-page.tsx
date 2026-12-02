import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useDeleteNotePreset, useNotePresets, useReorderNotePresets } from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  PageHeader,
  Skeleton,
  SortableList,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { NotePresetDialog } from './note-preset-dialog';

import type { NotePreset } from '@fnb/contract';

/**
 * TD Preset notes (POS-03, D-55): "ít cay", "không hành", picked as chips in the POS product
 * picker. Shared by every branch and edited with `menu.manage`; the order here is the order of
 * the chips. Others only look.
 */
export function NotePresetsPage() {
  const { t, i18n } = useTranslation(['menu', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const canManage = usePermission('menu.manage');
  const presets = useNotePresets();
  const reorder = useReorderNotePresets();
  const remove = useDeleteNotePreset();
  const [editing, setEditing] = useState<NotePreset | 'new' | null>(null);
  const [deleting, setDeleting] = useState<NotePreset | null>(null);
  const rows = presets.data ?? [];

  const body = presets.isPending ? (
    <div className="flex flex-col gap-2 p-4">
      {[0, 1, 2].map((index) => (
        <Skeleton key={index} shape="row" />
      ))}
    </div>
  ) : presets.isError ? (
    <ErrorState
      onRetry={() => {
        void presets.refetch();
      }}
    />
  ) : rows.length === 0 ? (
    <EmptyState
      title={t('notePresets.empty.title')}
      description={t('notePresets.empty.description')}
      action={
        canManage ? (
          <Button
            icon="plus"
            onClick={() => {
              setEditing('new');
            }}
          >
            {t('notePresets.add')}
          </Button>
        ) : undefined
      }
    />
  ) : (
    <SortableList
      label={t('notePresets.listLabel')}
      items={rows}
      getId={(row) => row.id}
      getLabel={(row) => localize(row.name, locale)}
      disabled={!canManage || reorder.isPending}
      onReorder={(ids) => {
        reorder.mutate(
          { presetIds: ids },
          {
            onSuccess: () => {
              toast({ tone: 'success', message: t('notePresets.toast.reordered') });
            },
            onError: (error) => {
              toast({ tone: 'danger', message: apiErrorMessage(error) });
            },
          },
        );
      }}
      renderItem={(preset, item) => {
        const name = localize(preset.name, locale);
        return (
          <div className="border-border flex items-center gap-3 border-b px-4 py-2">
            {canManage ? item.handle : null}
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-text truncate font-semibold">{preset.name.vi}</span>
              {preset.name.en ? (
                <span className="text-text-muted truncate text-xs">{preset.name.en}</span>
              ) : (
                <span className="text-warning-text text-xs">{t('notePresets.missingEn')}</span>
              )}
            </span>
            {preset.isActive ? (
              <Badge tone="success" icon="check">
                {t('notePresets.status.active')}
              </Badge>
            ) : (
              <Badge tone="neutral" icon="ban">
                {t('notePresets.status.hidden')}
              </Badge>
            )}
            {canManage ? (
              <>
                <IconButton
                  icon="edit"
                  label={t('notePresets.actions.edit', { name })}
                  onClick={() => {
                    setEditing(preset);
                  }}
                />
                <IconButton
                  icon="trash"
                  label={t('notePresets.actions.delete', { name })}
                  onClick={() => {
                    setDeleting(preset);
                  }}
                />
              </>
            ) : null}
          </div>
        );
      }}
    />
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('categories.crumb') }, { label: t('notePresets.title') }]}
        title={t('notePresets.title')}
        description={t('notePresets.summary', { count: rows.length })}
        actions={
          canManage ? (
            <Button
              variant="primary"
              icon="plus"
              onClick={() => {
                setEditing('new');
              }}
            >
              {t('notePresets.add')}
            </Button>
          ) : undefined
        }
      />
      <Card padding="none">{body}</Card>
      {editing ? (
        <NotePresetDialog
          preset={editing === 'new' ? null : editing}
          onClose={() => {
            setEditing(null);
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          open
          tone="danger"
          title={t('notePresets.confirmDelete.title', { name: localize(deleting.name, locale) })}
          description={t('notePresets.confirmDelete.body')}
          confirmLabel={t('notePresets.confirmDelete.confirm')}
          confirmIcon="trash"
          loading={remove.isPending}
          onClose={() => {
            setDeleting(null);
          }}
          onConfirm={() => {
            const name = localize(deleting.name, locale);
            remove.mutate(deleting.id, {
              onSuccess: () => {
                setDeleting(null);
                toast({ tone: 'success', message: t('notePresets.toast.deleted', { name }) });
              },
              onError: (error) => {
                setDeleting(null);
                toast({ tone: 'danger', message: apiErrorMessage(error) });
              },
            });
          }}
        />
      ) : null}
    </div>
  );
}
