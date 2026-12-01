import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCopyBranchMenu } from '@fnb/api-client';
import { Button, Checkbox, DangerButton, Dialog, Select, toast } from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';

export interface CopyBranchMenuDialogProps {
  open: boolean;
  onClose: () => void;
  /** The branch whose settings are replaced. */
  branch: { id: string; name: string };
  /** Branches the user may read the menu of, other than `branch`. */
  sources: readonly { id: string; name: string }[];
  /** After a copy; unsaved edits of the screen no longer apply. */
  onCopied: () => void;
}

/** MENU-33: replace this branch's prices and/or selling switches with another branch's. */
export function CopyBranchMenuDialog({
  open,
  onClose,
  branch,
  sources,
  onCopied,
}: CopyBranchMenuDialogProps) {
  const { t } = useTranslation(['menu', 'common']);
  const apiErrorMessage = useApiErrorMessage();
  const copy = useCopyBranchMenu();
  const [sourceId, setSourceId] = useState('');
  const [isPrices, setPrices] = useState(true);
  const [isEnabled, setEnabled] = useState(true);
  const source = sources.find((candidate) => candidate.id === sourceId);

  const confirm = () => {
    if (!source) {
      return;
    }
    copy.mutate(
      {
        branchId: branch.id,
        input: { sourceBranchId: source.id, prices: isPrices, isEnabled },
      },
      {
        onSuccess: () => {
          toast({
            tone: 'success',
            message: t('branchPrices.copy.done', { source: source.name, target: branch.name }),
          });
          onCopied();
          onClose();
        },
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('branchPrices.copy.title', { branch: branch.name })}
      description={t('branchPrices.copy.description')}
      footer={
        <>
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <DangerButton
            variant="solid"
            icon="copy"
            loading={copy.isPending}
            disabled={!source || (!isPrices && !isEnabled)}
            onClick={confirm}
          >
            {t('branchPrices.copy.confirm')}
          </DangerButton>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Select
          label={t('branchPrices.copy.source')}
          options={sources.map((candidate) => ({ value: candidate.id, label: candidate.name }))}
          value={sourceId}
          onChange={setSourceId}
          placeholder={t('branchPrices.copy.sourcePlaceholder')}
        />
        <Checkbox
          checked={isPrices}
          onChange={setPrices}
          label={t('branchPrices.copy.prices')}
          description={t('branchPrices.copy.pricesHint')}
        />
        <Checkbox
          checked={isEnabled}
          onChange={setEnabled}
          label={t('branchPrices.copy.switches')}
          description={t('branchPrices.copy.switchesHint')}
        />
      </div>
    </Dialog>
  );
}
