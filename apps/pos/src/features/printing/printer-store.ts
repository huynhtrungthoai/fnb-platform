import { z } from 'zod';

import { db } from '../../lib/db';
import { createStore } from '../../lib/store';

import type { PosDatabase } from '../../lib/db';
import type { PaperSettings } from '@fnb/pos-core';

/** A printer set up on this device (PRINT-10 → 13, 17). */
export const printerSchema = z.object({
  id: z.string(),
  name: z.string(),
  connection: z.enum(['preview', 'lan', 'bluetooth']),
  /** `ip:port` for LAN (default port 9100); the device address for Bluetooth. */
  address: z.string().nullable(),
  paper: z.enum(['k57', 'k80']),
  /** PRINT-08: image (default) or text when the printer has a Vietnamese code page. */
  renderMode: z.enum(['raster', 'text']),
  charsPerLine: z.number().int().min(16).max(64).nullable(),
  /** PRINT-13: what this printer prints on this device. */
  roles: z.array(z.enum(['bill'])),
  /** Bill role only: the fallback of the receipt printer. */
  isFallback: z.boolean(),
  /** M4-14: kitchen stations whose tickets it prints; older records have none. */
  stationIds: z.array(z.string()).default([]),
  /** M4-14: stations it is the fallback printer of (13: offline, screen-only stations print here). */
  fallbackStationIds: z.array(z.string()).default([]),
  /** PRINT-07: a cash drawer is wired to it. */
  hasDrawer: z.boolean(),
});

/** A printer set up on this device. */
export type Printer = z.infer<typeof printerSchema>;

const KEY = 'printers';

/** Printers of this device. */
export const printersStore = createStore<Printer[]>([]);

/** Reads the printers of the device; damaged data counts as none. */
export async function loadPrinters(database: PosDatabase = db): Promise<Printer[]> {
  const parsed = z.array(printerSchema).safeParse((await database.kv.get(KEY))?.value);
  const printers = parsed.success ? parsed.data : [];
  printersStore.set(printers);
  return printers;
}

/** Saves the printers of the device. */
export async function savePrinters(printers: Printer[], database: PosDatabase = db): Promise<void> {
  await database.kv.put({ key: KEY, value: printers });
  printersStore.set(printers);
}

/** The printer that prints receipts: the main one first, then a fallback (PRINT-13). */
export function billPrinters(printers: readonly Printer[]): Printer[] {
  return printers
    .filter((printer) => printer.roles.includes('bill'))
    .sort((a, b) => Number(a.isFallback) - Number(b.isFallback));
}

/** Paper settings of a printer for `pos-core` templates. */
export function paperOf(printer: Printer | null | undefined): PaperSettings {
  return printer ? { paper: printer.paper, charsPerLine: printer.charsPerLine } : { paper: 'k80' };
}
