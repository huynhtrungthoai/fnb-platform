import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useApi } from '@fnb/api-client';
import { resolveLocale } from '@fnb/i18n';
import { Button, toast, usePermission } from '@fnb/ui-web';

import { saveBlob } from '../../lib/download';
import { useApiErrorMessage } from '../../lib/form-errors';

import type { ReportExportInput } from '@fnb/contract';

export interface ReportExportButtonProps {
  /** The report and filters as shown on screen; the language is the app's. */
  query: Omit<ReportExportInput, 'lang'>;
}

/**
 * "Xuất Excel" of a report (RPT-51): the API writes the workbook with headers in the user's
 * language. Hidden without `report.export`; the API also checks the report's own permission.
 */
export function ReportExportButton({ query }: ReportExportButtonProps) {
  const { t, i18n } = useTranslation('reports');
  const api = useApi();
  const canExport = usePermission('report.export');
  const apiErrorMessage = useApiErrorMessage();
  const [isExporting, setIsExporting] = useState(false);
  if (!canExport) {
    return null;
  }
  const period = query.date ?? [query.from, query.to].filter(Boolean).join('_');
  return (
    <Button
      icon="download"
      loading={isExporting}
      onClick={() => {
        setIsExporting(true);
        api.reports
          .exportReport({ ...query, lang: resolveLocale(i18n.language) })
          .then((blob) => {
            saveBlob(blob, `${query.report}-${period}.xlsx`);
            toast({ tone: 'success', message: t('export.done') });
          })
          .catch((error: unknown) => {
            toast({ tone: 'danger', message: apiErrorMessage(error) });
          })
          .finally(() => {
            setIsExporting(false);
          });
      }}
    >
      {t('export.button')}
    </Button>
  );
}
