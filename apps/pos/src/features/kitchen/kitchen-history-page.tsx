import { useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useKitchenTickets, useUndoTicket } from '@fnb/api-client';
import { formatTime, localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  EmptyState,
  ErrorState,
  SegmentedControl,
  Skeleton,
  TicketCard,
  toast,
  usePermission,
} from '@fnb/ui-pos';

import { useApiErrorMessage } from '../../lib/error-message';
import { useStore } from '../../lib/store';
import { deviceStore } from '../device/device-store';
import { snapshotStore } from '../sync/snapshot-store';
import { ALL_STATIONS, KitchenScreen } from './kitchen-screen';
import { optionsText, screenStations, ticketNumber } from './ticket-view';

import type { KitchenTicket } from '@fnb/contract';
import type { ReactNode } from 'react';

const RANGES = { '15m': 15, '1h': 60, '24h': 24 * 60 } as const;

type Range = keyof typeof RANGES;

const RANGE_KEYS: readonly Range[] = ['15m', '1h', '24h'];

/**
 * Finished tickets (KDS-25, M4-16; mockup `kds-history`): the tickets the kitchen finished in the
 * last 15 minutes, hour or day, newest first, with "Undo" to put one finished by mistake back on
 * the board; the counter stops calling its number. Undo needs `kitchen.update`.
 */
export function KitchenHistoryPage() {
  const { t, i18n } = useTranslation(['kitchen', 'pos']);
  const locale = resolveLocale(i18n.language);
  const navigate = useNavigate();
  const device = useStore(deviceStore);
  const snapshot = useStore(snapshotStore);
  const canUpdate = usePermission('kitchen.update');
  const apiErrorMessage = useApiErrorMessage();
  const [station, setStation] = useState(ALL_STATIONS);
  const [range, setRange] = useState<Range>('1h');
  // Fixed for the chosen range, so the query key stays stable between renders.
  const since = useMemo(() => new Date(Date.now() - RANGES[range] * 60_000).toISOString(), [range]);
  const query = useKitchenTickets({ state: 'done', since });
  const undo = useUndoTicket();
  const stations = screenStations(snapshot?.kitchen.stations ?? []);
  const stationOf = (id: string) => stations.find((item) => item.id === id);
  const shown = (query.data ?? []).filter(
    (ticket) =>
      stationOf(ticket.stationId) && (station === ALL_STATIONS || ticket.stationId === station),
  );
  const timeZone = snapshot?.settings.timezone;

  const card = (ticket: KitchenTicket) => {
    const number = ticketNumber(ticket) ?? t('board.noNumber');
    const doneAt = ticket.doneAt ?? ticket.sentAt;
    const minutes = Math.max(
      Math.round((Date.parse(doneAt) - Date.parse(ticket.sentAt)) / 60_000),
      0,
    );
    const isLate =
      minutes >= (stationOf(ticket.stationId)?.overdueMinutes ?? Number.POSITIVE_INFINITY);
    return (
      <TicketCard
        key={ticket.id}
        label={t('history.ticketLabel', { number })}
        number={number}
        meta={t(`pos:sale.orderTypes.${ticket.orderType}`)}
        elapsed={formatTime(doneAt, locale, timeZone)}
        tone="done"
        stateLabel={isLate ? t('history.doneLate') : t('history.done')}
        {...(isLate ? { flag: { kind: 'warn' as const, label: t('history.doneLate') } } : {})}
        noteLabel={(note) => t('board.note', { note })}
        cancelledLabel={t('board.cancelled')}
        busy={undo.isPending && undo.variables === ticket.id}
        items={ticket.items.map((item) => {
          const options = optionsText(item, locale);
          return {
            id: item.id,
            quantity: item.quantity,
            name: localize(item.name, locale),
            ...(options ? { options } : {}),
            state: item.status,
            label: t('board.itemLabel', {
              quantity: String(item.quantity),
              name: localize(item.name, locale),
              state: t(`board.itemStates.${item.status}`),
            }),
          };
        })}
        {...(canUpdate
          ? {
              action: {
                label: t('history.undo'),
                kind: 'undo' as const,
                onClick: () => {
                  undo.mutate(ticket.id, {
                    onSuccess: () => {
                      toast({ tone: 'success', message: t('history.undone', { number }) });
                    },
                    onError: (error) => {
                      toast({ tone: 'danger', message: apiErrorMessage(error) });
                    },
                  });
                },
              },
            }
          : {})}
      />
    );
  };

  let body: ReactNode;
  if (query.isPending) {
    body = <Skeleton shape="rect" />;
  } else if (query.isError) {
    body = (
      <ErrorState
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  } else if (shown.length === 0) {
    body = <EmptyState title={t('history.empty')} />;
  } else {
    body = (
      <div className="grid grid-cols-1 content-start gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
        {shown.map(card)}
      </div>
    );
  }

  return (
    <KitchenScreen
      title={t('history.title', { branch: device?.branchName ?? '' })}
      subtitle={t('history.subtitle')}
      station={station}
      onStation={setStation}
      actions={
        <>
          <SegmentedControl
            label={t('history.range')}
            value={range}
            options={RANGE_KEYS.map((value) => ({
              value,
              label: t(`history.ranges.${value}`),
            }))}
            onChange={setRange}
          />
          <Button
            variant="primary"
            onClick={() => {
              void navigate({ to: '/kitchen' });
            }}
          >
            {t('history.back')}
          </Button>
        </>
      }
    >
      {body}
    </KitchenScreen>
  );
}
