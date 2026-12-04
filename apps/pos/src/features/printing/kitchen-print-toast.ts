import { toast } from '@fnb/ui-pos';

import type { KitchenPrintResult } from './kitchen-tickets';
import type { TFunction } from 'i18next';

/** Tells the cashier when a station that prints on paper has no printer on this device (18). */
export function announceKitchenPrint(result: KitchenPrintResult, t: TFunction<'pos'>): void {
  if (result.missing.length > 0) {
    toast({
      tone: 'danger',
      message: t('kitchenPrint.missing', { stations: result.missing.join(', ') }),
    });
  }
}
