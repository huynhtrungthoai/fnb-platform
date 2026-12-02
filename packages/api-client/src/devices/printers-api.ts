import { printerSchema } from '@fnb/contract';

import { emptySchema } from '../http-client';

import type { HttpClient } from '../http-client';
import type { CreatePrinterInput, Printer, UpdatePrinter } from '@fnb/contract';

/** Printers declared for the working branch (PRINT-12, M3-29). */
export interface PrintersApi {
  list(signal?: AbortSignal): Promise<Printer[]>;
  create(input: CreatePrinterInput): Promise<Printer>;
  update(id: string, input: UpdatePrinter): Promise<Printer>;
  remove(id: string): Promise<void>;
}

/** Binds the printer calls to an HTTP client. */
export function createPrintersApi(http: HttpClient): PrintersApi {
  const path = (id: string) => `/printers/${encodeURIComponent(id)}`;
  return {
    list: (signal) => http.get('/printers', printerSchema.array(), signal ? { signal } : {}),
    create: (input) => http.post('/printers', printerSchema, { body: input }),
    update: (id, input) => http.patch(path(id), printerSchema, { body: input }),
    remove: async (id) => {
      await http.delete(path(id), emptySchema);
    },
  };
}
