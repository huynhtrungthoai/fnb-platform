import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';

export interface SyncStatusProps {
  /** Commands waiting to reach the server. */
  pending: number;
  /** Commands refused for good; a manager must look at them. */
  failed: number;
  onClick?: () => void;
  className?: string;
}

/** Synced, waiting or failed commands (SYNC-05); tap to open the sync screen. */
export function SyncStatus({ pending, failed, onClick, className }: SyncStatusProps) {
  const { t } = useTranslation('common');
  const state = failed > 0 ? 'failed' : pending > 0 ? 'pending' : 'synced';
  const text =
    state === 'failed'
      ? t('posUi.sync.failed', { failed: String(failed) })
      : state === 'pending'
        ? t('posUi.sync.pending', { pending: String(pending) })
        : t('posUi.sync.synced');
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'h-touch-min inline-flex items-center gap-2 rounded-full px-3 text-sm font-semibold',
        'focus-visible:outline-ring focus-visible:outline-2 focus-visible:outline-offset-2',
        state === 'failed'
          ? 'bg-danger-subtle text-danger-text'
          : state === 'pending'
            ? 'bg-warning-subtle text-warning-text'
            : 'bg-success-subtle text-success-text',
        className,
      )}
    >
      <Icon
        name={
          state === 'failed' ? 'circle-alert' : state === 'pending' ? 'refresh' : 'circle-check'
        }
        size={16}
      />
      <span>{text}</span>
    </button>
  );
}
