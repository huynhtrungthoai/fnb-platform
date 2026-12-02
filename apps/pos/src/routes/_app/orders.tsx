import { createFileRoute } from '@tanstack/react-router';

import { OrderListPage } from '../../features/orders/order-list-page';

export const Route = createFileRoute('/_app/orders')({ component: OrderListPage });
