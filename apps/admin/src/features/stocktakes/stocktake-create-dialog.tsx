import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCreateStockCount, useIngredientGroups } from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import { Button, Checkbox, Dialog, SegmentedControl, Textarea, toast } from '@fnb/ui-web';
import { uuidv7 } from '@fnb/utils';

import { useApiErrorMessage } from '../../lib/form-errors';
import { Notice } from '../../shared-components/notice';

export interface StocktakeCreateDialogProps {
  onClose: () => void;
  onCreated: (id: string) => void;
}

/** Starts a stock count `KK-<branch>-<number>` of every ingredient or of some groups (INV-40). */
export function StocktakeCreateDialog({ onClose, onCreated }: StocktakeCreateDialogProps) {
  const { t, i18n } = useTranslation(['inventory', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const groups = useIngredientGroups();
  const create = useCreateStockCount();
  const [id] = useState(() => uuidv7());
  const [scope, setScope] = useState<'all' | 'groups'>('all');
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const isValid = scope === 'all' || groupIds.length > 0;

  const submit = () => {
    if (!isValid) {
      return;
    }
    create.mutate(
      { id, groupIds: scope === 'all' ? null : groupIds, note: note.trim() === '' ? null : note },
      {
        onSuccess: (count) => {
          toast({ tone: 'success', message: t('counts.created', { code: count.code }) });
          onCreated(count.id);
        },
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('counts.createTitle')}
      description={t('counts.createDescription')}
      footer={
        <>
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button
            variant="primary"
            icon="check"
            loading={create.isPending}
            disabled={!isValid}
            onClick={submit}
          >
            {t('counts.start')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Notice tone="warning">{t('counts.syncFirst')}</Notice>
        <SegmentedControl
          label={t('counts.scope')}
          value={scope}
          options={[
            { value: 'all', label: t('counts.scopeAll') },
            { value: 'groups', label: t('counts.scopeGroups') },
          ]}
          onChange={setScope}
        />
        {scope === 'groups' ? (
          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-semibold">{t('counts.groups')}</legend>
            {(groups.data ?? []).length === 0 ? (
              <p className="text-text-muted text-sm">{t('groups.empty')}</p>
            ) : (
              (groups.data ?? []).map((group) => (
                <Checkbox
                  key={group.id}
                  checked={groupIds.includes(group.id)}
                  label={`${localize(group.name, locale)} · ${String(group.ingredientCount)}`}
                  onChange={(checked) => {
                    setGroupIds((ids) =>
                      checked ? [...ids, group.id] : ids.filter((value) => value !== group.id),
                    );
                  }}
                />
              ))
            )}
          </fieldset>
        ) : null}
        <Textarea label={t('counts.note')} value={note} maxLength={500} onChange={setNote} />
      </div>
    </Dialog>
  );
}
