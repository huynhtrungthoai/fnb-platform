import { buildTestPageDocument } from '@fnb/pos-core';

import { createPrintQueue } from './print-queue';
import { createPrintText } from './print-text';
import { billPrinters, paperOf, printersStore } from './printer-store';

import type { PrintJob } from './print-queue';
import type { Printer } from './printer-store';
import type { PaperSettings, PrintDocument } from '@fnb/pos-core';

/** The print queue of the running app. */
export const printQueue = createPrintQueue({ getPrinters: () => printersStore.get() });

/** Result of a print request: queued on a printer, or no printer set up for it. */
export type PrintRequest = { ok: true; printer: Printer } | { ok: false; reason: 'no_printer' };

/**
 * Queues a document on the receipt printer of the device (PRINT-13), laid out for its paper.
 * `build` receives the paper so K57 and K80 get their own layout.
 */
export async function printOnReceiptPrinter(
  kind: PrintJob['kind'],
  build: (paper: PaperSettings) => PrintDocument,
  options: { openDrawer?: boolean } = {},
): Promise<PrintRequest> {
  const [printer] = billPrinters(printersStore.get());
  if (!printer) {
    return { ok: false, reason: 'no_printer' };
  }
  await printQueue.enqueue({
    printerId: printer.id,
    kind,
    document: build(paperOf(printer)),
    openDrawer: (options.openDrawer ?? false) && printer.hasDrawer,
  });
  return { ok: true, printer };
}

/** Result of opening the drawer: sent to a printer with a drawer, or none is wired. */
export type DrawerRequest = { ok: true; printer: Printer } | { ok: false; reason: 'no_drawer' };

/** PRINT-07: opens the drawer without a sale, on the first receipt printer that has one. */
export async function openCashDrawer(): Promise<DrawerRequest> {
  const printer = billPrinters(printersStore.get()).find((item) => item.hasDrawer);
  if (!printer) {
    return { ok: false, reason: 'no_drawer' };
  }
  await printQueue.enqueue({
    printerId: printer.id,
    kind: 'drawer',
    document: null,
    openDrawer: true,
  });
  return { ok: true, printer };
}

/** PRINT-14: the test page of one printer. */
export async function printTestPage(printer: Printer, timeZone?: string): Promise<void> {
  await printQueue.enqueue({
    printerId: printer.id,
    kind: 'test',
    document: buildTestPageDocument(
      {
        printerName: printer.name,
        printedAt: new Date().toISOString(),
        qrData: 'https://fnb.test',
      },
      paperOf(printer),
      createPrintText('vi', timeZone),
    ),
  });
}
