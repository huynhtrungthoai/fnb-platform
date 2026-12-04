import { z } from 'zod';

import { uuidv7 } from '@fnb/utils';

import { db } from '../../lib/db';
import { createStore } from '../../lib/store';
import { ESC_POS, renderText } from './escpos';
import { renderRaster } from './raster';
import {
  createBluetoothTransport,
  createLanTransport,
  createPreviewTransport,
  TransportError,
} from './transport';

import type { PosDatabase } from '../../lib/db';
import type { Printer } from './printer-store';
import type { PrintTransport } from './transport';
import type { PrintDocument } from '@fnb/pos-core';

/** Tries before a job is marked failed and shown to the cashier (PRINT-06). */
export const PRINT_MAX_ATTEMPTS = 3;

/** What a job prints. */
export const printJobKindSchema = z.enum([
  'bill',
  'provisional',
  'shift_report',
  'cash_movement',
  'refund',
  'kitchen',
  'kitchen_void',
  'test',
  'drawer',
]);

/** A print job kept in the local database until printed (18: "Lệnh in … còn nguyên"). */
export const printJobSchema = z.object({
  id: z.string(),
  printerId: z.string(),
  kind: printJobKindSchema,
  /** Null for a drawer pulse alone. */
  document: z.unknown().nullable(),
  /** PRINT-07: open the drawer after printing. */
  openDrawer: z.boolean(),
  /** Kitchen tickets: the station's fallback printer, used once the main one keeps failing. */
  fallbackPrinterId: z.string().nullable().default(null),
  status: z.enum(['queued', 'printing', 'done', 'failed']),
  attempts: z.number().int().min(0),
  lastError: z.string().nullable(),
  createdAt: z.string(),
});

/** A print job. */
export type PrintJob = z.infer<typeof printJobSchema>;

/** Counts for `PrinterStatus` (PRINT-15). */
export interface PrintQueueState {
  queued: number;
  failed: number;
  /** 18: failed kitchen tickets, shown loudly because the kitchen did not get the order. */
  kitchenFailed: number;
}

export interface PrintQueueOptions {
  database?: PosDatabase;
  getPrinters: () => readonly Printer[];
  /** Picks the transport of a printer; tests pass their own. */
  transportFor?: (printer: Printer) => PrintTransport;
  /** Turns a document into bytes; image mode needs a canvas, so tests pass the text renderer. */
  render?: (document: PrintDocument, printer: Printer) => Uint8Array;
}

function defaultTransport(printer: Printer): PrintTransport {
  switch (printer.connection) {
    case 'preview':
      return createPreviewTransport(printer.id);
    case 'lan':
      return createLanTransport();
    case 'bluetooth':
      return createBluetoothTransport();
  }
}

function defaultRender(document: PrintDocument, printer: Printer): Uint8Array {
  return printer.renderMode === 'text' ? renderText(document) : renderRaster(document);
}

const isPrintDocument = (value: unknown): value is PrintDocument =>
  typeof value === 'object' && value !== null && 'blocks' in value && 'paper' in value;

/**
 * The local print queue (PRINT-06, 18 "Quy tắc nghiệp vụ"): printing never blocks a sale; a job
 * is stored first, then sent; a failing printer is retried up to three times, then the job
 * waits as failed for the cashier to print again, cancel or move it to the fallback printer.
 */
export function createPrintQueue(options: PrintQueueOptions) {
  const database = options.database ?? db;
  const transportFor = options.transportFor ?? defaultTransport;
  const render = options.render ?? defaultRender;
  const state = createStore<PrintQueueState>({ queued: 0, failed: 0, kitchenFailed: 0 });
  let running: Promise<void> | null = null;

  async function list(): Promise<PrintJob[]> {
    const rows = await database.printJobs.orderBy('createdAt').toArray();
    return rows.flatMap((row) => {
      const parsed = printJobSchema.safeParse(row);
      return parsed.success ? [parsed.data] : [];
    });
  }

  async function refresh(): Promise<void> {
    const jobs = await list();
    state.set({
      queued: jobs.filter((job) => job.status === 'queued' || job.status === 'printing').length,
      failed: jobs.filter((job) => job.status === 'failed').length,
      kitchenFailed: jobs.filter(
        (job) => job.status === 'failed' && (job.kind === 'kitchen' || job.kind === 'kitchen_void'),
      ).length,
    });
  }

  async function printOne(job: PrintJob): Promise<void> {
    const printer = options.getPrinters().find((item) => item.id === job.printerId);
    await database.printJobs.put({ ...job, status: 'printing' });
    try {
      if (!printer) {
        throw new TransportError('not_connected');
      }
      const body = isPrintDocument(job.document) ? render(job.document, printer) : new Uint8Array();
      const bytes = job.openDrawer ? Uint8Array.from([...body, ...ESC_POS.openDrawer]) : body;
      await transportFor(printer).send(bytes);
      await database.printJobs.put({ ...job, status: 'done', lastError: null });
    } catch (error) {
      const attempts = job.attempts + 1;
      const code = error instanceof TransportError ? error.code : 'send_failed';
      const isFinal = attempts >= PRINT_MAX_ATTEMPTS || code === 'not_supported';
      const fallback = job.fallbackPrinterId;
      if (isFinal && fallback !== null && fallback !== job.printerId) {
        // 18: a kitchen ticket must not wait on a broken printer; it moves to the fallback once.
        await database.printJobs.put({
          ...job,
          printerId: fallback,
          fallbackPrinterId: null,
          attempts: 0,
          lastError: code,
          status: 'queued',
        });
        return;
      }
      await database.printJobs.put({
        ...job,
        attempts,
        lastError: code,
        // A printer that cannot be reached at all is not retried in a loop.
        status: isFinal ? 'failed' : 'queued',
      });
    }
  }

  /** Sends every queued job, oldest first; concurrent calls share one run. */
  function run(): Promise<void> {
    running ??= (async () => {
      try {
        for (;;) {
          const next = (await list()).find((job) => job.status === 'queued');
          if (!next) {
            break;
          }
          await printOne(next);
        }
        // Done jobs are not kept: the order history keeps what matters.
        await database.printJobs.where('status').equals('done').delete();
      } finally {
        running = null;
        await refresh();
      }
    })();
    return running;
  }

  /** Adds a job and starts printing; resolves once it is stored, not once printed. */
  async function enqueue(job: {
    printerId: string;
    kind: PrintJob['kind'];
    document: PrintDocument | null;
    openDrawer?: boolean;
    fallbackPrinterId?: string | null;
  }): Promise<PrintJob> {
    const stored: PrintJob = {
      id: uuidv7(),
      printerId: job.printerId,
      kind: job.kind,
      document: job.document,
      openDrawer: job.openDrawer ?? false,
      fallbackPrinterId: job.fallbackPrinterId ?? null,
      status: 'queued',
      attempts: 0,
      lastError: null,
      createdAt: new Date().toISOString(),
    };
    await database.printJobs.add(stored);
    await refresh();
    void run();
    return stored;
  }

  /** PRINT-18: print a failed job again, optionally on another printer (the fallback). */
  async function retry(id: string, printerId?: string): Promise<void> {
    const parsed = printJobSchema.safeParse(await database.printJobs.get(id));
    if (!parsed.success) {
      return;
    }
    await database.printJobs.put({
      ...parsed.data,
      status: 'queued',
      attempts: 0,
      printerId: printerId ?? parsed.data.printerId,
    });
    await refresh();
    void run();
  }

  /** PRINT-18: drop a job. */
  async function cancel(id: string): Promise<void> {
    await database.printJobs.delete(id);
    await refresh();
  }

  /** After a reload, jobs left `printing` are sent again. */
  async function recover(): Promise<void> {
    for (const job of await list()) {
      if (job.status === 'printing') {
        await database.printJobs.put({ ...job, status: 'queued' });
      }
    }
    await refresh();
    void run();
  }

  return { state, list, enqueue, retry, cancel, run, recover, refresh };
}

/** The print queue of a device. */
export type PrintQueue = ReturnType<typeof createPrintQueue>;
