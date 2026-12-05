import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useBranchSettings,
  useMe,
  useReceiptTemplate,
  useSaveReceiptTemplate,
} from '@fnb/api-client';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Input,
  LocalizedInput,
  PageHeader,
  ReceiptPreview,
  SegmentedControl,
  Skeleton,
  Switch,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { resolveWorkingAccess } from '../../lib/access';
import { useSelectedBranchId } from '../../lib/branch-store';
import { useApiErrorMessage } from '../../lib/form-errors';
import { previewReceipt } from './preview-documents';

import type { ReceiptTemplateSettings } from '@fnb/contract';

type BlockKey = keyof ReceiptTemplateSettings['blocks'];

const BLOCKS: readonly BlockKey[] = [
  'logo',
  'storeInfo',
  'taxCode',
  'vat',
  'queueNumber',
  'wifi',
  'transferQr',
  'greeting',
];

/** Templates of PRINT-20; only the receipt is set per branch for now. */
const TEMPLATES = [
  'receipt',
  'kitchen',
  'void',
  'shiftReport',
  'cashMovement',
  'testPage',
] as const;

/**
 * HT8 Print templates (PRINT-20 → 23, M3-32): blocks on or off, bilingual greeting, wifi line,
 * size, copies and language of the branch's receipt, previewed on K57 and K80 with sample data
 * by the same `pos-core` layout the POS prints with. Needs `printer.manage`.
 */
export function PrintTemplatesPage() {
  const { t } = useTranslation(['devices', 'common']);
  const apiErrorMessage = useApiErrorMessage();
  const working = resolveWorkingAccess(useMe().data, useSelectedBranchId()).current;
  const branchId = working?.branch.id ?? null;
  const stored = useReceiptTemplate();
  // M7-09: the preview's header reads the branch settings, which need `branch.view`.
  const canViewBranch = usePermission('branch.view');
  const settings = useBranchSettings(canViewBranch ? branchId : null);
  const save = useSaveReceiptTemplate();
  const [draft, setDraft] = useState<ReceiptTemplateSettings | null>(null);

  useEffect(() => {
    if (stored.data) {
      setDraft(stored.data.template);
    }
  }, [stored.data]);

  if (stored.isPending || !draft) {
    return stored.isError ? (
      <ErrorState
        onRetry={() => {
          void stored.refetch();
        }}
      />
    ) : (
      <Skeleton shape="rect" />
    );
  }

  const set = (patch: Partial<ReceiptTemplateSettings>) => {
    setDraft({ ...draft, ...patch });
  };
  const setBlock = (key: BlockKey, value: boolean) => {
    setDraft({ ...draft, blocks: { ...draft.blocks, [key]: value } });
  };
  const isDirty = JSON.stringify(draft) !== JSON.stringify(stored.data?.template ?? null);
  const branchName = working?.branch.name ?? '';

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('templates.crumb') }, { label: t('templates.title') }]}
        title={t('templates.title')}
        description={t('templates.description', { branch: branchName })}
        actions={
          <Button
            variant="primary"
            icon="check"
            disabled={!isDirty}
            loading={save.isPending}
            onClick={() => {
              save.mutate(draft, {
                onSuccess: () => {
                  toast({ tone: 'success', message: t('templates.saved') });
                },
                onError: (error) => {
                  toast({ tone: 'danger', message: apiErrorMessage(error) });
                },
              });
            }}
          >
            {t('templates.save')}
          </Button>
        }
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <Card title={t('templates.listTitle')}>
          <ul aria-label={t('templates.listTitle')} className="flex flex-col gap-2">
            {TEMPLATES.map((template) => (
              <li
                key={template}
                aria-current={template === 'receipt' ? 'true' : undefined}
                className={
                  template === 'receipt'
                    ? 'bg-primary-subtle text-text flex flex-col rounded-md p-3 font-semibold'
                    : 'text-text-muted flex flex-col rounded-md p-3'
                }
              >
                {t(`templates.names.${template}`)}
                <span className="text-xs font-normal">{t(`templates.notes.${template}`)}</span>
              </li>
            ))}
          </ul>
        </Card>
        <Card title={t('templates.blocksTitle')}>
          <div className="flex flex-col gap-3">
            {BLOCKS.map((key) => (
              <Switch
                key={key}
                label={t(`templates.blocks.${key}`)}
                description={t(`templates.blockNotes.${key}`)}
                checked={draft.blocks[key]}
                onChange={(value) => {
                  setBlock(key, value);
                }}
              />
            ))}
            <LocalizedInput
              label={t('templates.greeting')}
              value={draft.greeting ?? { vi: '' }}
              onChange={(value) => {
                set({ greeting: value.vi.trim() === '' && !value.en ? null : value });
              }}
            />
            <Input
              label={t('templates.wifi')}
              value={draft.wifi ?? ''}
              maxLength={80}
              placeholder={t('templates.wifiPlaceholder')}
              onChange={(value) => {
                set({ wifi: value.trim() === '' ? null : value });
              }}
            />
            <SegmentedControl
              label={t('templates.fontSize')}
              value={draft.fontSize}
              options={[
                { value: 'normal', label: t('templates.sizes.normal') },
                { value: 'large', label: t('templates.sizes.large') },
              ]}
              onChange={(fontSize) => {
                set({ fontSize });
              }}
            />
            <SegmentedControl
              label={t('templates.copies')}
              value={String(draft.copies)}
              options={['1', '2', '3'].map((value) => ({ value, label: value }))}
              onChange={(value) => {
                set({ copies: Number(value) });
              }}
            />
            <SegmentedControl
              label={t('templates.language')}
              value={draft.language}
              options={[
                { value: 'vi', label: t('templates.languages.vi') },
                { value: 'en', label: t('templates.languages.en') },
                { value: 'both', label: t('templates.languages.both') },
              ]}
              onChange={(language) => {
                set({ language });
              }}
            />
            <p className="text-text-muted text-xs">{t('templates.languageHint')}</p>
          </div>
        </Card>
        <Card
          title={t('templates.previewTitle')}
          actions={
            isDirty ? (
              <Badge tone="warning" icon="edit">
                {t('templates.unsaved')}
              </Badge>
            ) : null
          }
        >
          <p className="text-text-muted mb-3 text-xs">{t('templates.previewHint')}</p>
          <div className="flex flex-col gap-4">
            {(['k57', 'k80'] as const).map((paper) => (
              <ReceiptPreview
                key={paper}
                paper={paper}
                caption={t(`templates.papers.${paper}`)}
                text={previewReceipt(draft, settings.data, branchName, paper)}
              />
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
