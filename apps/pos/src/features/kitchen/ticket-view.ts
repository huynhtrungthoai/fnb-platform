import { localize } from '@fnb/i18n';

import { formatQueueNumber } from '../payment/queue-number';

import type { KitchenStation, KitchenTicket, KitchenTicketStatus, Locale } from '@fnb/contract';

/** A ticket is "new" for this long after it reached the kitchen (KDS-27). */
export const NEW_TICKET_MS = 60_000;

/** Stations the kitchen screen shows: active ones that receive tickets on the screen (KDS-03). */
export function screenStations(stations: readonly KitchenStation[]): KitchenStation[] {
  return stations.filter((station) => station.isActive && station.receiveMode !== 'printer');
}

/** How late a ticket is by its station's two thresholds (KDS-22). */
export function ticketTiming(
  ticket: Pick<KitchenTicket, 'sentAt'>,
  station: Pick<KitchenStation, 'warnMinutes' | 'overdueMinutes'> | undefined,
  now: Date,
): 'ok' | 'warn' | 'late' {
  const minutes = (now.getTime() - Date.parse(ticket.sentAt)) / 60_000;
  if (station && minutes >= station.overdueMinutes) {
    return 'late';
  }
  return station && minutes >= station.warnMinutes ? 'warn' : 'ok';
}

/** The colour of a ticket head: late wins, then work in progress, then waiting. */
export function ticketTone(
  ticket: Pick<KitchenTicket, 'status' | 'items'>,
  timing: 'ok' | 'warn' | 'late',
): 'waiting' | 'preparing' | 'late' {
  if (timing === 'late') {
    return 'late';
  }
  const started = ticket.items.some(
    (item) => item.status === 'preparing' || item.status === 'done',
  );
  return started ? 'preparing' : 'waiting';
}

/** What tapping a line does (KDS-21): waiting → preparing → done → waiting. */
export function nextItemStatus(status: KitchenTicketStatus): 'waiting' | 'preparing' | 'done' {
  switch (status) {
    case 'waiting':
      return 'preparing';
    case 'preparing':
      return 'done';
    case 'done':
    case 'cancelled':
      return 'waiting';
  }
}

/** The main button of an open ticket: start while a line still waits, then finish. */
export function bumpOf(ticket: Pick<KitchenTicket, 'items'>): 'start' | 'done' {
  return ticket.items.some((item) => item.status === 'waiting') ? 'start' : 'done';
}

/** Call number as the kitchen reads it, "#045" or "#P01-012". */
export function ticketNumber(
  ticket: Pick<KitchenTicket, 'queueNumber' | 'queuePrefix'>,
): string | null {
  const value = formatQueueNumber(ticket.queueNumber, ticket.queuePrefix);
  return value ? `#${value}` : null;
}

/** Options of a line on one line, for example "Size L · Thêm phô mai ×2". */
export function optionsText(item: KitchenTicket['items'][number], locale: Locale): string {
  return [
    ...(item.variantName ? [localize(item.variantName, locale)] : []),
    ...item.modifiers.map(
      (modifier) =>
        localize(modifier.name, locale) +
        (modifier.quantity > 1 ? ` ×${String(modifier.quantity)}` : ''),
    ),
  ].join(' · ');
}

/** KDS-23: lines still to make, summed by name, most first. */
export function itemTotals(
  tickets: readonly KitchenTicket[],
  locale: Locale,
): { name: string; quantity: number }[] {
  const sums = new Map<string, number>();
  for (const ticket of tickets) {
    for (const item of ticket.items) {
      if (item.status === 'waiting' || item.status === 'preparing') {
        const name = [localize(item.name, locale), optionsText(item, locale)]
          .filter((part) => part !== '')
          .join(' · ');
        sums.set(name, (sums.get(name) ?? 0) + item.quantity - item.cancelledQuantity);
      }
    }
  }
  return [...sums.entries()]
    .map(([name, quantity]) => ({ name, quantity }))
    .filter((entry) => entry.quantity > 0)
    .sort((a, b) => b.quantity - a.quantity || a.name.localeCompare(b.name, 'vi'));
}
