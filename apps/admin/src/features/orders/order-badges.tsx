import { useTranslation } from 'react-i18next';

import { Badge } from '@fnb/ui-web';

import type { OrderStatus, PaymentStatus } from '@fnb/contract';
import type { BadgeTone, IconName } from '@fnb/ui-web';

const PAYMENT: Record<PaymentStatus, { tone: BadgeTone; icon: IconName }> = {
  unpaid: { tone: 'warning', icon: 'clock' },
  partially_paid: { tone: 'warning', icon: 'clock' },
  paid: { tone: 'success', icon: 'check' },
  partially_refunded: { tone: 'info', icon: 'undo' },
  refunded: { tone: 'neutral', icon: 'undo' },
};

const STATUS: Record<OrderStatus, { tone: BadgeTone; icon: IconName }> = {
  draft: { tone: 'neutral', icon: 'clock' },
  sent: { tone: 'primary', icon: 'flame' },
  served: { tone: 'primary', icon: 'check' },
  completed: { tone: 'success', icon: 'check' },
  voided: { tone: 'danger', icon: 'x' },
};

/** Payment state of an order (D-23), with an icon so it never relies on colour alone. */
export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const { t } = useTranslation('sales');
  return (
    <Badge tone={PAYMENT[status].tone} icon={PAYMENT[status].icon}>
      {t(`paymentStatus.${status}`)}
    </Badge>
  );
}

/** Kitchen state of an order (D-23). */
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  const { t } = useTranslation('sales');
  return (
    <Badge tone={STATUS[status].tone} icon={STATUS[status].icon}>
      {t(`orderStatus.${status}`)}
    </Badge>
  );
}

/** Call number as printed: `045`, or `P01-015` when the device gave it offline (POS-09). */
export function formatQueue(queueNumber: number | null, prefix: string | null): string | null {
  if (queueNumber === null) {
    return null;
  }
  const number = String(queueNumber).padStart(3, '0');
  return prefix ? `${prefix}-${number}` : number;
}
