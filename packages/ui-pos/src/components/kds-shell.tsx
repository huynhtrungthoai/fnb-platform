import { useTranslation } from 'react-i18next';

import { cn } from '../lib/cn';
import { Icon } from './icon';

import type { ReactNode } from 'react';

/** A station tab of the kitchen screen, with how many open tickets it has. */
export interface KdsStation {
  id: string;
  label: string;
  count?: number;
}

/** Counts shown in the top bar: waiting, preparing, late. */
export interface KdsCounts {
  waiting: number;
  preparing: number;
  late: number;
}

export interface KdsShellProps {
  /** "Màn hình bếp · Quận 1". */
  title: string;
  /** Second line, for example "Cảnh báo quá giờ sau 12 phút". */
  subtitle?: string;
  stations: readonly KdsStation[];
  activeStation: string;
  onStation: (id: string) => void;
  /** Accessible name of the station tabs. */
  stationsLabel: string;
  counts?: KdsCounts;
  /** Connected to the server; offline the screen gets no new ticket (13). */
  isOnline: boolean;
  /** Replaces the default "disconnected" line. */
  offlineMessage?: string;
  /** "19:32". */
  clock: string;
  /** Buttons at the end of the bar: history, sold out, device menu. */
  end?: ReactNode;
  /** A column on the right, for example `ItemTotals`. */
  aside?: ReactNode;
  children: ReactNode;
}

/**
 * Frame of the kitchen screen (plans/03-design-system.md section 9, mockup `kds-board`, theme
 * `kds`): station tabs and counts on top, the ticket grid, an optional totals column. Large text
 * read from a distance; a lost connection is shown plainly, never as a frozen board.
 */
export function KdsShell({
  title,
  subtitle,
  stations,
  activeStation,
  onStation,
  stationsLabel,
  counts,
  isOnline,
  offlineMessage,
  clock,
  end,
  aside,
  children,
}: KdsShellProps) {
  const { t } = useTranslation('common');
  return (
    <div className="bg-bg text-text text-body flex h-dvh flex-col">
      <header className="border-border bg-bg-subtle flex flex-wrap items-center gap-4 border-b px-6 py-3">
        <div className="flex min-w-0 flex-col">
          <span className="truncate text-lg font-bold">{title}</span>
          {subtitle ? <span className="text-text-muted text-sm">{subtitle}</span> : null}
        </div>
        <div role="tablist" aria-label={stationsLabel} className="flex flex-wrap gap-2">
          {stations.map((station) => {
            const isActive = station.id === activeStation;
            return (
              <button
                key={station.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  onStation(station.id);
                }}
                className={cn(
                  'min-h-touch-pos focus-visible:outline-ring inline-flex items-center gap-2 rounded-full border px-5 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-2',
                  isActive
                    ? 'border-text bg-text text-bg'
                    : 'border-border text-text-muted bg-transparent',
                )}
              >
                {station.label}
                {station.count === undefined ? null : (
                  <span
                    className={cn(
                      'inline-flex min-w-7 items-center justify-center rounded-full px-2 text-base font-bold tabular-nums',
                      isActive ? 'bg-bg text-text' : 'bg-bg-muted text-text',
                    )}
                  >
                    {station.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="flex-1" />
        {counts ? (
          <div className="text-text-muted flex flex-wrap gap-4 text-base">
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="bg-warning size-3 rounded-full" />
              {t('posUi.kds.waiting')}
              <strong className="text-text tabular-nums">{counts.waiting}</strong>
            </span>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="bg-accent size-3 rounded-full" />
              {t('posUi.kds.preparing')}
              <strong className="text-text tabular-nums">{counts.preparing}</strong>
            </span>
            <span className="inline-flex items-center gap-2">
              <span aria-hidden="true" className="bg-danger size-3 rounded-full" />
              {t('posUi.kds.late')}
              <strong className="text-text tabular-nums">{counts.late}</strong>
            </span>
          </div>
        ) : null}
        {end}
        <span
          className={cn(
            'inline-flex items-center gap-2 rounded-full px-3 py-1 text-base font-semibold',
            isOnline ? 'bg-success-subtle text-success-text' : 'bg-danger-subtle text-danger-text',
          )}
        >
          <Icon name={isOnline ? 'wifi' : 'wifi-off'} size={20} />
          {t(isOnline ? 'posUi.network.online' : 'posUi.kds.disconnected')}
        </span>
        <span className="text-2xl font-bold tabular-nums">{clock}</span>
      </header>
      {isOnline ? null : (
        <div
          role="alert"
          className="bg-danger-subtle text-danger-text flex items-center gap-3 px-6 py-2 text-lg font-semibold"
        >
          <Icon name="wifi-off" size={24} />
          {offlineMessage ?? t('posUi.kds.offline')}
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <main className="min-w-0 flex-1 overflow-auto p-5">{children}</main>
        {aside}
      </div>
    </div>
  );
}
