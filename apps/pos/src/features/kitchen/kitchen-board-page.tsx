import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useKitchenTickets,
  useMoveTicket,
  useRealtimeEvent,
  useSetTicketItem,
} from '@fnb/api-client';
import { formatTime, localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  Can,
  EmptyState,
  ErrorState,
  ItemTotals,
  Skeleton,
  TicketCard,
  toast,
  usePermission,
} from '@fnb/ui-pos';

import { chime } from '../../lib/chime';
import { useApiErrorMessage } from '../../lib/error-message';
import { useStore } from '../../lib/store';
import { formatElapsed, useNow } from '../../lib/use-now';
import { deviceStore } from '../device/device-store';
import { snapshotStore } from '../sync/snapshot-store';
import { ALL_STATIONS, KitchenScreen } from './kitchen-screen';
import { SoldOutDialog } from './sold-out-dialog';
import {
  bumpOf,
  itemTotals,
  nextItemStatus,
  NEW_TICKET_MS,
  optionsText,
  screenStations,
  ticketNumber,
  ticketTiming,
  ticketTone,
} from './ticket-view';

import type { KitchenTicket } from '@fnb/contract';
import type { TicketCardProps } from '@fnb/ui-pos';
import type { ReactNode } from 'react';

/**
 * KDS board (KDS-20 → 23, 26, 27; M4-15, M4-16, mockup `kds-board`): open tickets of the stations that use
 * the screen, oldest first, filtered by station; head colour by state and by the station's two
 * timers; tap a line to move it, the big button starts or finishes the ticket; a chime for each
 * new ticket. Live through the socket, reloading every 10 seconds while it is down.
 */
export function KitchenBoardPage() {
  const { t, i18n } = useTranslation(['kitchen', 'pos']);
  const locale = resolveLocale(i18n.language);
  const snapshot = useStore(snapshotStore);
  const device = useStore(deviceStore);
  const canUpdate = usePermission('kitchen.update');
  const apiErrorMessage = useApiErrorMessage();
  const navigate = useNavigate();
  const [station, setStation] = useState(ALL_STATIONS);
  const [isSoldOutOpen, setSoldOutOpen] = useState(false);
  const query = useKitchenTickets({ state: 'open' });
  const move = useMoveTicket();
  const setItem = useSetTicketItem();
  const now = useNow(1_000);
  const stations = screenStations(snapshot?.kitchen.stations ?? []);
  const stationOf = (id: string) => stations.find((item) => item.id === id);

  useRealtimeEvent('ticket.created', (payload) => {
    // KDS-27: a new order ticket for a station this screen shows rings once.
    if (payload.kind === 'order' && stationOf(payload.stationId)) {
      chime('ticket');
    }
  });

  const onScreen = (query.data ?? []).filter((ticket) => stationOf(ticket.stationId));
  const shown = onScreen.filter(
    (ticket) => station === ALL_STATIONS || ticket.stationId === station,
  );
  const stationCounts: Record<string, number> = {};
  for (const ticket of onScreen) {
    stationCounts[ticket.stationId] = (stationCounts[ticket.stationId] ?? 0) + 1;
  }
  const counts = { waiting: 0, preparing: 0, late: 0 };
  for (const ticket of shown) {
    counts[ticketTone(ticket, ticketTiming(ticket, stationOf(ticket.stationId), now))] += 1;
  }
  const active = station === ALL_STATIONS ? undefined : stationOf(station);
  const fail = (error: unknown) => {
    toast({ tone: 'danger', message: apiErrorMessage(error) });
  };

  const card = (ticket: KitchenTicket) => {
    const ticketStation = stationOf(ticket.stationId);
    const timing = ticketTiming(ticket, ticketStation, now);
    const tone = ticketTone(ticket, timing);
    const number = ticketNumber(ticket) ?? t('board.noNumber');
    const isNew = now.getTime() - Date.parse(ticket.sentAt) < NEW_TICKET_MS;
    const flag: TicketCardProps['flag'] =
      ticket.priority === 'rush'
        ? { kind: 'rush', label: t('board.flags.rush') }
        : ticket.priority === 'later'
          ? { kind: 'later', label: t('board.flags.later') }
          : isNew
            ? { kind: 'new', label: t('board.flags.new') }
            : timing === 'warn'
              ? { kind: 'warn', label: t('board.flags.warn') }
              : undefined;
    const bump = bumpOf(ticket);
    const busy =
      (move.isPending && move.variables.id === ticket.id) ||
      (setItem.isPending && setItem.variables.id === ticket.id);
    const stateLabel = t(`board.states.${tone}`);
    return (
      <TicketCard
        key={ticket.id}
        label={t('board.ticketLabel', { number, state: stateLabel })}
        number={number}
        meta={t('board.meta', {
          type: t(`pos:sale.orderTypes.${ticket.orderType}`),
          time: formatTime(ticket.sentAt, locale, snapshot?.settings.timezone),
        })}
        elapsed={formatElapsed(ticket.sentAt, now)}
        tone={tone}
        stateLabel={stateLabel}
        {...(flag ? { flag } : {})}
        noteLabel={(note) => t('board.note', { note })}
        cancelledLabel={t('board.cancelled')}
        busy={busy}
        items={ticket.items.map((item) => {
          const options = optionsText(item, locale);
          const quantity = item.quantity - item.cancelledQuantity;
          return {
            id: item.id,
            quantity: item.status === 'cancelled' ? item.quantity : quantity,
            name: localize(item.name, locale),
            ...(options ? { options } : {}),
            note: item.note,
            state: item.status,
            label: t('board.itemLabel', {
              quantity: String(quantity),
              name: localize(item.name, locale),
              state: t(`board.itemStates.${item.status}`),
            }),
          };
        })}
        {...(canUpdate
          ? {
              onItemToggle: (itemId: string) => {
                const item = ticket.items.find((entry) => entry.id === itemId);
                if (!item) {
                  return;
                }
                setItem.mutate(
                  { id: ticket.id, itemId, input: { status: nextItemStatus(item.status) } },
                  { onError: fail },
                );
              },
              action: {
                label: bump === 'start' ? t('board.start') : t('board.done'),
                kind: bump,
                onClick: () => {
                  move.mutate({ id: ticket.id, to: bump }, { onError: fail });
                },
              },
            }
          : {})}
      />
    );
  };

  let body: ReactNode;
  if (stations.length === 0) {
    body = <EmptyState title={t('board.noStations')} description={t('board.noStationsHint')} />;
  } else if (query.isPending) {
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
    body = <EmptyState title={t('board.empty')} description={t('board.emptyHint')} />;
  } else {
    body = (
      <div className="grid grid-cols-1 content-start gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
        {shown.map(card)}
      </div>
    );
  }

  return (
    <KitchenScreen
      title={t('board.title', { branch: device?.branchName ?? '' })}
      subtitle={
        active ? t('board.subtitle', { minutes: active.overdueMinutes }) : t('board.subtitleAll')
      }
      station={station}
      onStation={setStation}
      stationCounts={stationCounts}
      counts={counts}
      actions={
        <Button
          icon="history"
          onClick={() => {
            void navigate({ to: '/kitchen/history' });
          }}
        >
          {t('board.history')}
        </Button>
      }
      aside={
        // KDS-23: what is left to make on the shown tickets; KDS-26: sold out from here.
        <ItemTotals
          title={t('totals.title')}
          description={t('totals.description')}
          emptyLabel={t('totals.empty')}
          items={itemTotals(shown, locale)}
          footer={
            <Can permission="menu.availability">
              <Button
                icon="ban"
                fullWidth
                onClick={() => {
                  setSoldOutOpen(true);
                }}
              >
                {t('soldOut.action')}
              </Button>
            </Can>
          }
        />
      }
    >
      {canUpdate ? null : <p className="text-text-muted pb-3">{t('board.readOnly')}</p>}
      {body}
      {isSoldOutOpen ? (
        <SoldOutDialog
          stationIds={station === ALL_STATIONS ? stations.map((item) => item.id) : [station]}
          onClose={() => {
            setSoldOutOpen(false);
          }}
        />
      ) : null}
    </KitchenScreen>
  );
}
