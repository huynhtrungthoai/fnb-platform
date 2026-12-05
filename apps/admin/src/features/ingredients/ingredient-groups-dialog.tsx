import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useCreateIngredientGroup,
  useDeleteIngredientGroup,
  useUpdateIngredientGroup,
} from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  ConfirmDialog,
  DataTable,
  Dialog,
  EmptyState,
  IconButton,
  LocalizedInput,
  toast,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';

import type { IngredientGroup, LocalizedText } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

export interface IngredientGroupsDialogProps {
  groups: readonly IngredientGroup[];
  onClose: () => void;
}

/** Ingredient groups (INV-01): add, rename, delete an empty one. Groups filter and scope counts. */
export function IngredientGroupsDialog({ groups, onClose }: IngredientGroupsDialogProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const create = useCreateIngredientGroup();
  const update = useUpdateIngredientGroup();
  const remove = useDeleteIngredientGroup();
  const [editing, setEditing] = useState<IngredientGroup | 'new' | null>(null);
  const [name, setName] = useState<LocalizedText>({ vi: '' });
  const [deleting, setDeleting] = useState<IngredientGroup | null>(null);
  const failed = (error: unknown) => {
    toast({ tone: 'danger', message: apiErrorMessage(error) });
  };

  const save = () => {
    if (name.vi.trim() === '') {
      return;
    }
    const done = () => {
      toast({ tone: 'success', message: t('groups.saved') });
      setEditing(null);
    };
    if (editing === 'new') {
      create.mutate({ name, sortOrder: groups.length }, { onSuccess: done, onError: failed });
    } else if (editing) {
      update.mutate({ id: editing.id, input: { name } }, { onSuccess: done, onError: failed });
    }
  };

  const columns: Column<IngredientGroup>[] = [
    { key: 'name', header: t('groups.columns.name'), cell: (row) => localize(row.name, locale) },
    {
      key: 'count',
      header: t('groups.columns.count'),
      align: 'end',
      cell: (row) => row.ingredientCount,
    },
    {
      key: 'actions',
      header: t('groups.columns.actions'),
      align: 'end',
      cell: (row) => (
        <span className="flex justify-end gap-1">
          <IconButton
            icon="edit"
            label={t('groups.edit', { name: localize(row.name, locale) })}
            onClick={() => {
              setName(row.name);
              setEditing(row);
            }}
          />
          <IconButton
            icon="trash"
            label={t('groups.delete', { name: localize(row.name, locale) })}
            onClick={() => {
              setDeleting(row);
            }}
          />
        </span>
      ),
    },
  ];

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('groups.title')}
      description={t('groups.description')}
      footer={<Button onClick={onClose}>{t('common:actions.close')}</Button>}
    >
      <div className="flex flex-col gap-4">
        <DataTable
          label={t('groups.title')}
          columns={columns}
          rows={groups}
          rowKey={(row) => row.id}
          empty={<EmptyState title={t('groups.empty')} />}
        />
        {editing ? (
          <div className="flex flex-col gap-2">
            <LocalizedInput
              label={editing === 'new' ? t('groups.newName') : t('groups.rename')}
              value={name}
              onChange={setName}
            />
            <div className="flex justify-end gap-2">
              <Button
                onClick={() => {
                  setEditing(null);
                }}
              >
                {t('common:actions.cancel')}
              </Button>
              <Button
                variant="primary"
                icon="check"
                loading={create.isPending || update.isPending}
                disabled={name.vi.trim() === ''}
                onClick={save}
              >
                {t('common:actions.save')}
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <Button
              icon="plus"
              onClick={() => {
                setName({ vi: '' });
                setEditing('new');
              }}
            >
              {t('groups.add')}
            </Button>
          </div>
        )}
      </div>
      {deleting ? (
        <ConfirmDialog
          open
          tone="danger"
          title={t('groups.confirmDelete.title', { name: localize(deleting.name, locale) })}
          description={t('groups.confirmDelete.body')}
          confirmLabel={t('groups.confirmDelete.confirm')}
          confirmIcon="trash"
          loading={remove.isPending}
          onClose={() => {
            setDeleting(null);
          }}
          onConfirm={() => {
            remove.mutate(deleting.id, {
              onSuccess: () => {
                setDeleting(null);
                toast({ tone: 'success', message: t('groups.deleted') });
              },
              onError: (error) => {
                setDeleting(null);
                failed(error);
              },
            });
          }}
        />
      ) : null}
    </Dialog>
  );
}
