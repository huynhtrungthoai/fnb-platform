import { useNavigate } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useRealtimeStatus } from '@fnb/api-client';
import { formatTime, localize, resolveLocale } from '@fnb/i18n';
import { IconButton, KdsShell, Menu } from '@fnb/ui-pos';

import { chime } from '../../lib/chime';
import { changeLocale } from '../../lib/i18n';
import { networkStore } from '../../lib/network';
import { useStore } from '../../lib/store';
import { useNow } from '../../lib/use-now';
import { SettingsBar } from '../../shared-components/settings-bar';
import { deviceStore } from '../device/device-store';
import { lockDevice } from '../session/session-store';
import { snapshotStore } from '../sync/snapshot-store';
import { screenStations } from './ticket-view';

import type { KdsCounts, KdsStation, MenuItem } from '@fnb/ui-pos';
import type { ReactNode } from 'react';

/** Station filter of the kitchen screens: every screen station, or one of them. */
export const ALL_STATIONS = 'all';

export interface KitchenScreenProps {
  title: string;
  subtitle?: string;
  station: string;
  onStation: (id: string) => void;
  /** Open tickets per station id, for the tab badges. */
  stationCounts?: Record<string, number>;
  counts?: KdsCounts;
  /** Buttons before the device menu. */
  actions?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}

/** Plan 04 "Realtime": the kitchen rings when the link has been down this long. */
const LOST_ALERT_MS = 10_000;

/**
 * `KdsShell` wired to the device, the socket and the station filter (M4-15). The status shows
 * "disconnected" as soon as the socket or the network drops, and the screen rings after ten
 * seconds without a link (04 "Realtime").
 */
export function KitchenScreen({
  title,
  subtitle,
  station,
  onStation,
  stationCounts,
  counts,
  actions,
  aside,
  children,
}: KitchenScreenProps) {
  const { t, i18n } = useTranslation('kitchen');
  const locale = resolveLocale(i18n.language);
  const navigate = useNavigate();
  const snapshot = useStore(snapshotStore);
  const device = useStore(deviceStore);
  const network = useStore(networkStore);
  const socket = useRealtimeStatus();
  const now = useNow(1_000);
  const isOnline = network === 'online' && socket === 'connected';
  const lostSince = useRef<number | null>(null);
  const hasRung = useRef(false);

  useEffect(() => {
    if (isOnline) {
      lostSince.current = null;
      hasRung.current = false;
      return;
    }
    lostSince.current ??= now.getTime();
    if (!hasRung.current && now.getTime() - lostSince.current >= LOST_ALERT_MS) {
      hasRung.current = true;
      chime('alert');
    }
  }, [isOnline, now]);

  const stations: KdsStation[] = [
    {
      id: ALL_STATIONS,
      label: t('board.all'),
      ...(stationCounts
        ? { count: Object.values(stationCounts).reduce((sum, value) => sum + value, 0) }
        : {}),
    },
    ...screenStations(snapshot?.kitchen.stations ?? []).map((item) => ({
      id: item.id,
      label: localize(item.name, locale),
      ...(stationCounts ? { count: stationCounts[item.id] ?? 0 } : {}),
    })),
  ];
  const menu: MenuItem[] = [
    {
      key: 'lock',
      label: t('board.lock'),
      icon: 'lock',
      onSelect: () => {
        lockDevice();
        void navigate({ to: '/lock' });
      },
    },
  ];
  return (
    <KdsShell
      title={title}
      {...(subtitle ? { subtitle } : {})}
      stations={stations}
      activeStation={station}
      onStation={onStation}
      stationsLabel={t('board.stations')}
      {...(counts ? { counts } : {})}
      isOnline={isOnline}
      clock={formatTime(now.toISOString(), locale, snapshot?.settings.timezone)}
      end={
        <>
          {actions}
          <Menu
            trigger={<IconButton icon="menu" label={t('board.menu')} />}
            header={<span className="font-semibold">{device?.code ?? ''}</span>}
            items={menu}
            footer={<SettingsBar onLocaleChange={(next) => void changeLocale(next)} />}
          />
        </>
      }
      {...(aside ? { aside } : {})}
    >
      {children}
    </KdsShell>
  );
}
