import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';
import { OfflineBanner } from './offline-banner';
import { PrinterStatus } from './printer-status';
import { SyncStatus } from './sync-status';

import type { PrinterState } from './printer-status';
import type { ReactNode } from 'react';

export interface PosShellProps {
  /** Branch (and device) line of the status bar. */
  branch: string;
  /** Who is signed in, for example "Thu ngân: Nguyễn Lan". */
  staff?: string;
  /** The open cashier session, for example "Ca mở 08:02". Tap to see it (CASH-03). */
  shift?: string;
  onShiftClick?: () => void;
  network: 'online' | 'offline';
  sync: { pending: number; failed: number };
  onSyncClick?: () => void;
  printer?: { state: PrinterState; queued?: number };
  onPrinterClick?: () => void;
  /** Replaces the default offline line (expiry warnings). */
  offlineMessage?: string;
  /** Extra controls on the right: language, clock, device menu. */
  end?: ReactNode;
  /** The bottom `ActionBar`. */
  actionBar?: ReactNode;
  children: ReactNode;
}

/** Frame of every POS screen: status bar, work area, action bar (docs/ui-rules.md section 3). */
export function PosShell({
  branch,
  staff,
  shift,
  onShiftClick,
  network,
  sync,
  onSyncClick,
  printer,
  onPrinterClick,
  offlineMessage,
  end,
  actionBar,
  children,
}: PosShellProps) {
  const { t } = useTranslation('common');
  return (
    <div className="bg-bg-subtle text-text flex h-dvh flex-col">
      <header className="border-border bg-bg flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2">
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-base font-bold">{branch}</span>
          <span className="text-text-muted flex flex-wrap items-center gap-2 text-sm">
            {shift ? (
              <button
                type="button"
                onClick={onShiftClick}
                className="h-touch-min focus-visible:outline-ring inline-flex items-center gap-1 underline-offset-4 focus-visible:outline-2 active:underline"
              >
                <Icon name="clock" size={16} />
                {shift}
              </button>
            ) : null}
            {staff ? <span className="truncate">{staff}</span> : null}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              'h-touch-min inline-flex items-center gap-2 rounded-full px-3 text-sm font-semibold',
              network === 'online'
                ? 'bg-success-subtle text-success-text'
                : 'bg-warning-subtle text-warning-text',
            )}
          >
            <Icon name={network === 'online' ? 'wifi' : 'wifi-off'} size={16} />
            {t(`posUi.network.${network}`)}
          </span>
          <SyncStatus pending={sync.pending} failed={sync.failed} onClick={onSyncClick} />
          {printer ? (
            <PrinterStatus
              state={printer.state}
              {...(printer.queued === undefined ? {} : { queued: printer.queued })}
              onClick={onPrinterClick}
            />
          ) : null}
          {end}
        </div>
      </header>
      {network === 'offline' ? (
        <OfflineBanner
          pendingCount={sync.pending}
          {...(offlineMessage ? { message: offlineMessage } : {})}
        />
      ) : null}
      <main className="flex min-h-0 flex-1 flex-col">{children}</main>
      {actionBar}
    </div>
  );
}
