import { createFileRoute } from '@tanstack/react-router';

import { SalePage } from '../../features/sale/sale-page';

export const Route = createFileRoute('/_app/sale')({ component: SalePage });
