import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';

export interface ReceiptPreviewProps {
  /**
   * The document as plain text, one paper line per text line (`printDocumentToText` of
   * `pos-core`; the component set does not import `pos-core`).
   */
  text: string;
  paper: 'k57' | 'k80';
  /** Caption above the paper, for example "K57 · 32 ký tự/dòng". */
  caption?: string;
  className?: string;
}

/**
 * A receipt on screen in a monospace column as wide as the paper (PRINT-23): same name and
 * props as the POS one. Thermal paper is always white and prints one colour, so the paper keeps
 * the page background in both modes and only the text colour follows the theme.
 */
export function ReceiptPreview({ text, paper, caption, className }: ReceiptPreviewProps) {
  const { t } = useTranslation('common');
  return (
    <figure
      aria-label={t('receipt.label', { paper: paper.toUpperCase() })}
      className={cn('flex flex-col gap-2', className)}
    >
      {caption ? (
        <figcaption className="text-text-muted text-xs font-medium">{caption}</figcaption>
      ) : null}
      <div
        className={cn(
          'bg-bg border-border overflow-x-auto rounded-md border p-4 shadow-sm',
          paper === 'k57' ? 'max-w-xs' : 'max-w-md',
        )}
      >
        <pre className="text-text font-mono text-xs leading-tight whitespace-pre">{text}</pre>
      </div>
    </figure>
  );
}
