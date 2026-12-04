import { createFileRoute } from '@tanstack/react-router';

import { Can, NoPermission } from '@fnb/ui-pos';

import { KitchenBoardPage } from '../../../features/kitchen/kitchen-board-page';

function KitchenRoute() {
  return (
    <Can permission="kitchen.view" fallback={<NoPermission permission="kitchen.view" />}>
      <KitchenBoardPage />
    </Can>
  );
}

export const Route = createFileRoute('/_app/kitchen/')({ component: KitchenRoute });
