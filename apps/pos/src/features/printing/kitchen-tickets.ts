import { localize } from '@fnb/i18n';
import { buildKitchenTicketDocument, createKitchenRouter, splitByStation } from '@fnb/pos-core';
import { uuidv7 } from '@fnb/utils';

import { formatQueueNumber } from '../payment/queue-number';
import { createPrintText } from './print-text';
import { paperOf, printersStore } from './printer-store';
import { printQueue } from './printing';

import type { LocalKitchenTicket, LocalOrder } from '../payment/order-history';
import type { Printer } from './printer-store';
import type { KitchenStation, OrderLine, SyncSnapshot } from '@fnb/contract';
import type { KitchenTicketData, KitchenTicketLine } from '@fnb/pos-core';

/** Splits the lines of an order that is being paid in full, by the routing of the snapshot. */
export function kitchenTicketsFor(
  lines: readonly OrderLine[],
  snapshot: SyncSnapshot | null,
): LocalKitchenTicket[] {
  const routing = snapshot?.kitchen ?? { stations: [], routes: [] };
  const products = new Map((snapshot?.menu.products ?? []).map((product) => [product.id, product]));
  const categories = new Map(
    (snapshot?.menu.categories ?? []).map((category) => [category.id, category]),
  );
  const router = createKitchenRouter(routing, {
    categoryOf: (productId) => products.get(productId)?.categoryId ?? null,
    parentOf: (categoryId) => categories.get(categoryId)?.parentId ?? null,
  });
  const live = lines.filter((line) => line.status !== 'voided');
  return splitByStation(live, router).map((group) => ({
    id: uuidv7(),
    stationId: group.stationId,
    itemIds: group.lines.map((line) => line.id),
  }));
}

/** The printers of a station: main ones first, then its fallback ones (PRINT-13, M4-14). */
export function stationPrinters(
  printers: readonly Printer[],
  stationId: string,
): { main: Printer[]; fallback: Printer[] } {
  return {
    main: printers.filter((printer) => printer.stationIds.includes(stationId)),
    fallback: printers.filter((printer) => printer.fallbackStationIds.includes(stationId)),
  };
}

/**
 * Where a station's ticket prints (D-63, 13 "Quy tắc nghiệp vụ"): a station on paper prints on its
 * main printer, else its fallback; a screen-only station prints nothing, except on the fallback
 * printer while the device is offline, since the kitchen screen gets no ticket then. Null: no
 * paper needed. `missing`: paper needed but no printer is set up for it on this device.
 */
export function ticketTarget(
  station: KitchenStation | undefined,
  printers: readonly Printer[],
  isOffline: boolean,
): { printer: Printer; fallback: Printer | null } | 'missing' | null {
  if (!station) {
    return null;
  }
  const { main, fallback } = stationPrinters(printers, station.id);
  const onPaper = station.receiveMode !== 'screen';
  const candidates = onPaper ? [...main, ...fallback] : isOffline ? fallback : [];
  const [printer, next] = candidates;
  if (!printer) {
    return onPaper || isOffline ? 'missing' : null;
  }
  return { printer, fallback: next ?? null };
}

function ticketLines(order: LocalOrder, itemIds: readonly string[]): KitchenTicketLine[] {
  return itemIds.flatMap((itemId) => {
    const line = order.cart.lines.find((item) => item.id === itemId);
    return line ? [lineOf(line, line.quantity)] : [];
  });
}

function lineOf(line: OrderLine, quantity: number): KitchenTicketLine {
  // Kitchen tickets print in Vietnamese, like bills (40 section 6: default `vi`).
  return {
    quantity,
    name: localize(line.name, 'vi'),
    variantName: line.variantName ? localize(line.variantName, 'vi') : null,
    modifiers: line.modifiers.map((modifier) => ({
      name: localize(modifier.name, 'vi'),
      quantity: modifier.quantity,
    })),
    note: line.note,
  };
}

/** Result of printing an order's tickets: stations sent to paper, stations missing a printer. */
export interface KitchenPrintResult {
  printed: string[];
  missing: string[];
}

interface PrintContext {
  snapshot: SyncSnapshot | null;
  isOffline: boolean;
  /** Tests pass their own printers and queue. */
  printers?: readonly Printer[];
  queue?: Pick<typeof printQueue, 'enqueue'>;
}

async function printTicket(
  data: KitchenTicketData,
  station: KitchenStation | undefined,
  context: PrintContext,
  kind: 'kitchen' | 'kitchen_void',
  result: KitchenPrintResult,
): Promise<void> {
  const printers = context.printers ?? printersStore.get();
  const target = ticketTarget(station, printers, context.isOffline);
  const name = station ? localize(station.name, 'vi') : '';
  if (target === 'missing') {
    result.missing.push(name);
    return;
  }
  if (!target) {
    return;
  }
  await (context.queue ?? printQueue).enqueue({
    printerId: target.printer.id,
    kind,
    document: buildKitchenTicketDocument(
      { ...data, stationName: name.toUpperCase() },
      paperOf(target.printer),
      createPrintText('vi', context.snapshot?.settings.timezone),
    ),
    fallbackPrinterId: target.fallback?.id ?? null,
  });
  result.printed.push(name);
}

function baseData(order: LocalOrder): Omit<KitchenTicketData, 'kind' | 'stationName' | 'lines'> {
  return {
    queueNumber: formatQueueNumber(order.queueNumber, order.queuePrefix),
    orderType: order.orderType,
    createdAt: order.paidAt,
    invoiceNumber: order.invoiceNumber ?? '',
    cashierName: order.cashierName,
    priority: 'normal',
    reprintCount: 0,
  };
}

/**
 * KDS-10, 11, 14: prints the kitchen tickets of a paid order on the station printers of this
 * device, through the print queue, online or not. `reprintCount` marks copies printed again.
 */
export async function printKitchenTickets(
  order: LocalOrder,
  context: PrintContext & { reprintCount?: number },
): Promise<KitchenPrintResult> {
  const result: KitchenPrintResult = { printed: [], missing: [] };
  const stations = context.snapshot?.kitchen.stations ?? [];
  for (const ticket of order.kitchenTickets) {
    await printTicket(
      {
        ...baseData(order),
        kind: 'order',
        stationName: '',
        lines: ticketLines(order, ticket.itemIds),
        reprintCount: context.reprintCount ?? 0,
      },
      stations.find((station) => station.id === ticket.stationId),
      context,
      'kitchen',
      result,
    );
  }
  return result;
}

/**
 * KDS-13: a refund took lines back; their stations get a void ticket on paper. The device does not
 * know whether the kitchen already finished them, so it always prints: the kitchen ignores a void
 * of food already handed out (13 "Gửi bếp và phiếu huỷ").
 */
export async function printVoidTickets(
  order: LocalOrder,
  lines: readonly { lineId: string; quantity: number }[],
  context: PrintContext,
): Promise<KitchenPrintResult> {
  const result: KitchenPrintResult = { printed: [], missing: [] };
  const stations = context.snapshot?.kitchen.stations ?? [];
  for (const ticket of order.kitchenTickets) {
    const voided = lines.flatMap((entry) => {
      const line = order.cart.lines.find((item) => item.id === entry.lineId);
      return line && ticket.itemIds.includes(entry.lineId) ? [lineOf(line, entry.quantity)] : [];
    });
    if (voided.length === 0) {
      continue;
    }
    await printTicket(
      {
        ...baseData(order),
        kind: 'void',
        stationName: '',
        createdAt: new Date().toISOString(),
        lines: voided,
      },
      stations.find((station) => station.id === ticket.stationId),
      context,
      'kitchen_void',
      result,
    );
  }
  return result;
}

/** How many lines each station got, for the "Đã gửi bếp" line of the paid screen. */
export function kitchenSummary(
  order: LocalOrder,
  snapshot: SyncSnapshot | null,
  locale: 'vi' | 'en',
): { name: string; count: number }[] {
  const stations = snapshot?.kitchen.stations ?? [];
  return order.kitchenTickets.map((ticket) => {
    const station = stations.find((item) => item.id === ticket.stationId);
    return { name: station ? localize(station.name, locale) : '', count: ticket.itemIds.length };
  });
}
