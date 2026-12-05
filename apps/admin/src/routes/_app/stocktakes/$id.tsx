import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { StocktakePage } from '../../../features/stocktakes/stocktake-page';
import { PermissionGate } from '../../../shared-components/permission-gate';

function StocktakeRoute() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  return (
    <PermissionGate permission="inventory.view">
      <StocktakePage key={id} countId={id} onBack={() => void navigate({ to: '/stocktakes' })} />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/stocktakes/$id')({ component: StocktakeRoute });
