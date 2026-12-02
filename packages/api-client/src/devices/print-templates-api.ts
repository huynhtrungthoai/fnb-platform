import { printTemplateSchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { PrintTemplate, ReceiptTemplateSettings } from '@fnb/contract';

/** Receipt template of the working branch (PRINT-21 → 23, M3-32). */
export interface PrintTemplatesApi {
  receipt(signal?: AbortSignal): Promise<PrintTemplate>;
  saveReceipt(settings: ReceiptTemplateSettings): Promise<PrintTemplate>;
}

/** Binds the print template calls to an HTTP client. */
export function createPrintTemplatesApi(http: HttpClient): PrintTemplatesApi {
  return {
    receipt: (signal) =>
      http.get('/print-templates/receipt', printTemplateSchema, signal ? { signal } : {}),
    saveReceipt: (settings) =>
      http.put('/print-templates/receipt', printTemplateSchema, { body: settings }),
  };
}
