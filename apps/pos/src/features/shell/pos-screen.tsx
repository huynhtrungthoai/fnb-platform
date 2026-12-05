import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { Button, IconButton, Menu, PosShell } from '@fnb/ui-pos';

import { changeLocale } from '../../lib/i18n';
import { networkStore } from '../../lib/network';
import { useStore } from '../../lib/store';
import { SettingsBar } from '../../shared-components/settings-bar';
import { deviceStore } from '../device/device-store';
import { printersStore } from '../printing/printer-store';
import { printQueue } from '../printing/printing';
import { lockDevice, sessionStore } from '../session/session-store';
import { shiftStore } from '../shift/shift-store';
import { syncEngine } from '../sync/sync-engine';

import type { MenuItem } from '@fnb/ui-pos';
import type { ReactNode } from 'react';

export interface PosScreenProps {
  /** The bottom `ActionBar` of the screen. */
  actionBar?: ReactNode;
  children: ReactNode;
}

/** `PosShell` wired to the device, the staff session and the network; every signed-in screen. */
export function PosScreen({ actionBar, children }: PosScreenProps) {
  const { t } = useTranslation('pos');
  const navigate = useNavigate();
  const device = useStore(deviceStore);
  const session = useStore(sessionStore);
  const network = useStore(networkStore);
  const sync = useStore(syncEngine.state);
  const shift = useStore(shiftStore);
  const printers = useStore(printersStore);
  const printing = useStore(printQueue.state);
  const printerState =
    printers.length === 0
      ? 'none'
      : printing.failed > 0
        ? 'offline'
        : printing.queued > 0
          ? 'queued'
          : 'ready';

  const items: MenuItem[] = [
    ...(session?.permissions.includes('order.create')
      ? [
          {
            key: 'sale',
            label: t('app.sale'),
            icon: 'grid' as const,
            onSelect: () => {
              void navigate({ to: '/sale' });
            },
          },
        ]
      : []),
    {
      key: 'orders',
      label: t('app.orders'),
      icon: 'receipt',
      onSelect: () => {
        void navigate({ to: '/orders' });
      },
    },
    ...(session?.permissions.includes('kitchen.view')
      ? [
          {
            key: 'pickup',
            label: t('app.pickup'),
            icon: 'bell' as const,
            onSelect: () => {
              void navigate({ to: '/pickup' });
            },
          },
          {
            key: 'kitchen',
            label: t('app.kitchen'),
            icon: 'flame' as const,
            onSelect: () => {
              void navigate({ to: '/kitchen' });
            },
          },
        ]
      : []),
    {
      key: 'shift',
      label: t('app.shift'),
      icon: 'wallet',
      onSelect: () => {
        void navigate({ to: '/shift' });
      },
    },
    {
      key: 'printers',
      label: t('app.printers'),
      icon: 'printer',
      onSelect: () => {
        void navigate({ to: '/printers' });
      },
    },
    {
      key: 'sync',
      label: t('app.sync'),
      icon: 'refresh',
      onSelect: () => {
        void navigate({ to: '/sync' });
      },
    },
    {
      key: 'lock',
      label: t('app.lock'),
      icon: 'lock',
      onSelect: () => {
        lockDevice();
        void navigate({ to: '/lock' });
      },
    },
  ];

  return (
    <PosShell
      branch={`${device?.branchName ?? ''} · ${device?.code ?? ''}`}
      {...(session ? { staff: session.fullName } : {})}
      network={network}
      {...(shift?.status === 'open'
        ? {
            shift: t('app.shiftOpen', {
              name: shift.openedByName !== '' ? shift.openedByName : (session?.fullName ?? ''),
            }),
            onShiftClick: () => {
              void navigate({ to: '/shift' });
            },
          }
        : {})}
      sync={{ pending: sync.waiting, failed: sync.failed }}
      onSyncClick={() => {
        void navigate({ to: '/sync' });
      }}
      printer={{ state: printerState, queued: printing.queued }}
      onPrinterClick={() => {
        void navigate({ to: '/printers' });
      }}
      end={
        <Menu
          trigger={<IconButton icon="menu" label={t('app.menu')} />}
          items={items}
          footer={<SettingsBar onLocaleChange={(locale) => void changeLocale(locale)} />}
        />
      }
      {...(actionBar ? { actionBar } : {})}
    >
      {printing.kitchenFailed > 0 ? (
        // 18: a kitchen ticket that failed means the kitchen never got the order; say it loudly.
        <div
          role="alert"
          className="bg-danger-subtle text-danger-text flex flex-wrap items-center gap-3 px-4 py-2 font-semibold"
        >
          <span className="flex-1">{t('kitchenPrint.failed')}</span>
          <Button
            size="md"
            icon="printer"
            onClick={() => {
              void navigate({ to: '/printers' });
            }}
          >
            {t('kitchenPrint.openQueue')}
          </Button>
        </div>
      ) : null}
      {children}
    </PosShell>
  );
}
