import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { ProductFormPage } from '../../../features/products/product-form-page';
import { PermissionGate } from '../../../shared-components/permission-gate';

function ProductRoute() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  return (
    <PermissionGate permission="menu.view">
      <ProductFormPage key={id} productId={id} onDone={() => void navigate({ to: '/products' })} />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/products/$id')({ component: ProductRoute });
