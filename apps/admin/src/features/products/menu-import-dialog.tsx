import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useImportMenu } from '@fnb/api-client';
import {
  Badge,
  Button,
  DataTable,
  Dialog,
  EmptyState,
  FileButton,
  StatCard,
  toast,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { Notice } from '../../shared-components/notice';

import type { MenuImportResult, MenuImportRow } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

export interface MenuImportDialogProps {
  open: boolean;
  onClose: () => void;
}

/**
 * MENU-17 import: pick a workbook in the layout of "Xuất Excel", see what it would create,
 * update or refuse, then write it. Nothing is written while any product has an error.
 */
export function MenuImportDialog({ open, onClose }: MenuImportDialogProps) {
  const { t } = useTranslation(['menu', 'common']);
  const apiErrorMessage = useApiErrorMessage();
  const importMenu = useImportMenu();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<MenuImportResult | null>(null);
  const close = () => {
    setFile(null);
    setPreview(null);
    importMenu.reset();
    onClose();
  };
  const check = (picked: File) => {
    setFile(picked);
    setPreview(null);
    importMenu.mutate(
      { file: picked, mode: 'preview' },
      {
        onSuccess: setPreview,
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };
  const apply = () => {
    if (!file) {
      return;
    }
    importMenu.mutate(
      { file, mode: 'apply' },
      {
        onSuccess: (result) => {
          if (result.isApplied) {
            toast({
              tone: 'success',
              message: t('excel.import.done', {
                created: result.createCount,
                updated: result.updateCount,
              }),
            });
            close();
          } else {
            setPreview(result);
          }
        },
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };
  const columns: Column<MenuImportRow>[] = [
    { key: 'row', header: t('excel.import.columns.row'), align: 'end', cell: (row) => row.row },
    {
      key: 'name',
      header: t('excel.import.columns.product'),
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-semibold">{row.name}</span>
          <span className="text-text-muted text-xs">{row.key}</span>
        </span>
      ),
    },
    {
      key: 'action',
      header: t('excel.import.columns.action'),
      cell: (row) =>
        row.action === 'error' ? (
          <Badge tone="danger" icon="circle-alert">
            {t('excel.import.actions.error')}
          </Badge>
        ) : row.action === 'create' ? (
          <Badge tone="success" icon="plus">
            {t('excel.import.actions.create')}
          </Badge>
        ) : (
          <Badge tone="info" icon="edit">
            {t('excel.import.actions.update')}
          </Badge>
        ),
    },
    {
      key: 'variants',
      header: t('excel.import.columns.variants'),
      align: 'end',
      hideOnMobile: true,
      cell: (row) => row.variantCount,
    },
    {
      key: 'issues',
      header: t('excel.import.columns.issues'),
      cell: (row) =>
        row.issues.length === 0
          ? '—'
          : row.issues
              .map((issue) =>
                t('excel.import.issue', {
                  column: t(`excel.columns.${issue.column}`),
                  rule: t(`excel.import.rules.${issue.rule}`, {
                    defaultValue: t('excel.import.rules.invalid'),
                  }),
                }),
              )
              .join('; '),
    },
  ];
  const isChecking = importMenu.isPending && preview === null;
  return (
    <Dialog
      open={open}
      onClose={close}
      size="lg"
      title={t('excel.import.title')}
      description={t('excel.import.description')}
      footer={
        <>
          <Button onClick={close}>{t('common:actions.cancel')}</Button>
          <Button
            variant="primary"
            icon="upload"
            disabled={preview === null || preview.errorCount > 0 || preview.rows.length === 0}
            loading={importMenu.isPending && preview !== null}
            onClick={apply}
          >
            {t('excel.import.apply')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <FileButton
            label={file ? t('excel.import.pickAnother') : t('excel.import.pick')}
            accept=".xlsx"
            loading={isChecking}
            onSelect={check}
          />
          {file ? <span className="text-text-muted text-sm">{file.name}</span> : null}
        </div>
        {preview ? (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <StatCard label={t('excel.import.creates')} value={preview.createCount} />
              <StatCard label={t('excel.import.updates')} value={preview.updateCount} />
              <StatCard label={t('excel.import.errors')} value={preview.errorCount} />
            </div>
            {preview.errorCount > 0 ? (
              <Notice tone="danger">{t('excel.import.hasErrors')}</Notice>
            ) : null}
            {preview.newCategories.length > 0 ? (
              <Notice>
                {t('excel.import.newCategories', { names: preview.newCategories.join(', ') })}
              </Notice>
            ) : null}
            <DataTable
              label={t('excel.import.tableLabel')}
              columns={columns}
              rows={preview.rows}
              rowKey={(row) => `${String(row.row)}:${row.key}`}
              rowTone={(row) => (row.action === 'error' ? 'warning' : 'default')}
              empty={<EmptyState description={t('excel.import.empty')} />}
            />
          </>
        ) : (
          <Notice>{t('excel.import.hint')}</Notice>
        )}
      </div>
    </Dialog>
  );
}
