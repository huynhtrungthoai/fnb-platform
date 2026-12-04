import { useTranslation } from 'react-i18next';

import { useFlaggedRefundAlerts } from '@fnb/api-client';
import { formatMoney, resolveLocale } from '@fnb/i18n';
import { toast } from '@fnb/ui-web';

/**
 * D-66: while signed in, a refund recorded with a flag to check (above what was left, or after
 * a rejection the device never got) raises an alert whose action opens the cashier sessions
 * (`onView`). The server only sends it to the holders of `cash.approve_session` at the branch.
 */
export function useFlaggedRefundToasts(onView: () => void): void {
  const { t, i18n } = useTranslation('sales');
  useFlaggedRefundAlerts((refund) => {
    toast({
      tone: 'danger',
      message: t('sessions.flaggedRefunds.alert', {
        code: refund.code,
        invoice: refund.invoiceNumber,
        amount: formatMoney(refund.amount, resolveLocale(i18n.language)),
      }),
      action: {
        label: t('sessions.flaggedRefunds.view'),
        onClick: onView,
      },
    });
  });
}
