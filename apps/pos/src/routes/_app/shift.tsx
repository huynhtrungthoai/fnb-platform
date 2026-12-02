import { createFileRoute } from '@tanstack/react-router';

import { ShiftPage } from '../../features/shift/shift-page';

export const Route = createFileRoute('/_app/shift')({ component: ShiftPage });
