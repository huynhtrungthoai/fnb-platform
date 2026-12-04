import { createFileRoute } from '@tanstack/react-router';

import { Can, NoPermission } from '@fnb/ui-pos';

import { KitchenHistoryPage } from '../../../features/kitchen/kitchen-history-page';

function KitchenHistoryRoute() {
  return (
    <Can permission="kitchen.view" fallback={<NoPermission permission="kitchen.view" />}>
      <KitchenHistoryPage />
    </Can>
  );
}

export const Route = createFileRoute('/_app/kitchen/history')({ component: KitchenHistoryRoute });
