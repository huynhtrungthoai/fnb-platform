import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { printDocumentToText } from '@fnb/pos-core';
import { Button, Dialog, ReceiptPreview } from '@fnb/ui-pos';

import { useStore } from '../../lib/store';
import { snapshotStore } from '../sync/snapshot-store';
import { sampleBillDocument } from './documents';

/**
 * PRINT-23 on the POS: the branch's receipt template (set on Admin, M3-32) with sample data on
 * K57 and K80, as the next bill will print it.
 */
export function TemplatePreviewButton() {
  const { t } = useTranslation('pos');
  const snapshot = useStore(snapshotStore);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button
        icon="receipt"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {t('printers.templatePreview')}
      </Button>
      <Dialog
        open={isOpen}
        onClose={() => {
          setIsOpen(false);
        }}
        title={t('printers.templatePreview')}
        description={t('printers.templatePreviewHint')}
        size="lg"
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-start">
          {(['k57', 'k80'] as const).map((paper) => (
            <ReceiptPreview
              key={paper}
              paper={paper}
              text={printDocumentToText(sampleBillDocument(snapshot, { paper }))}
            />
          ))}
        </div>
      </Dialog>
    </>
  );
}
