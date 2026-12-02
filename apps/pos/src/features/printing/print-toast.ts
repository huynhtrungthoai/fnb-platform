import { toast } from '@fnb/ui-pos';

import type { PrintRequest } from './printing';
import type { TFunction } from 'i18next';

/** Tells the cashier where a print went, or that no printer is set up (PRINT-06). */
export function announcePrint(result: PrintRequest, t: TFunction<'pos'>): void {
  if (result.ok) {
    toast({ tone: 'info', message: t('printing.sent', { name: result.printer.name }) });
  } else {
    toast({ tone: 'danger', message: t('printing.noPrinter') });
  }
}
