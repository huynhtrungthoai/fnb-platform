import { createFileRoute } from '@tanstack/react-router';

import { PaidPage } from '../../../features/payment/paid-page';

function PaidRoute() {
  const { id } = Route.useParams();
  return <PaidPage orderId={id} />;
}

export const Route = createFileRoute('/_app/paid/$id')({ component: PaidRoute });
