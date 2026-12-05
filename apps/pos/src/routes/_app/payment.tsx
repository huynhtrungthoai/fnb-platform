import { createFileRoute } from '@tanstack/react-router';

import { Can, NoPermission } from '@fnb/ui-pos';

import { PaymentPage } from '../../features/payment/payment-page';

// M7-09: payments are synced like orders (only flagged offline), so the screen needs
// `payment.take` as well as `order.create`.
function PaymentRoute() {
  return (
    <Can permission="order.create" fallback={<NoPermission permission="order.create" />}>
      <Can permission="payment.take" fallback={<NoPermission permission="payment.take" />}>
        <PaymentPage />
      </Can>
    </Can>
  );
}

export const Route = createFileRoute('/_app/payment')({ component: PaymentRoute });
