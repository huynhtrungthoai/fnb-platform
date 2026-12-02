import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';

export interface ReceiptPreviewProps {
  /**
   * The document as plain text, one paper line per text line (`printDocumentToText` of
   * `pos-core`; the component set does not import `pos-core`).
   */
  text: string;
  paper: 'k57' | 'k80';
  className?: string;
}

/** A receipt on screen, in a monospace column as wide as the paper (PRINT-23). */
export function ReceiptPreview({ text, paper, className }: ReceiptPreviewProps) {
  const { t } = useTranslation('common');
  return (
    <figure
      aria-label={t('posUi.receipt.label', { paper: paper.toUpperCase() })}
      className={cn(
        'bg-bg border-border mx-auto overflow-x-auto rounded-md border p-4 shadow-sm',
        paper === 'k57' ? 'max-w-sm' : 'max-w-md',
        className,
      )}
    >
      <pre className="text-text font-mono text-xs leading-tight whitespace-pre">{text}</pre>
    </figure>
  );
}
