import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';

/** State of the bill printer of the device. */
export type PrinterState = 'ready' | 'queued' | 'offline' | 'none';

export interface PrinterStatusProps {
  state: PrinterState;
  /** Jobs waiting in the print queue. */
  queued?: number;
  onClick?: () => void;
  className?: string;
}

/** Ready, jobs waiting, disconnected or no printer (PRINT-15); tap to open the print queue. */
export function PrinterStatus({ state, queued = 0, onClick, className }: PrinterStatusProps) {
  const { t } = useTranslation('common');
  const text =
    state === 'queued'
      ? t('posUi.printer.queued', { queued: String(queued) })
      : t(`posUi.printer.${state}`);
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'h-touch-min inline-flex items-center gap-2 rounded-full px-3 text-sm font-semibold',
        'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
        state === 'ready'
          ? 'bg-success-subtle text-success-text'
          : state === 'queued'
            ? 'bg-warning-subtle text-warning-text'
            : state === 'offline'
              ? 'bg-danger-subtle text-danger-text'
              : 'bg-bg-muted text-text-muted',
        className,
      )}
    >
      <Icon name="printer" size={16} />
      <span>{text}</span>
    </button>
  );
}
