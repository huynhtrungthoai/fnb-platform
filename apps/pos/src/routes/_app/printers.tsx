import { createFileRoute } from '@tanstack/react-router';

import { PrintersPage } from '../../features/printing/printers-page';

export const Route = createFileRoute('/_app/printers')({ component: PrintersPage });
