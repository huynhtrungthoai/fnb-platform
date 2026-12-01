import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { ProductFormPage } from '../../../features/products/product-form-page';
import { PermissionGate } from '../../../shared-components/permission-gate';

function NewProductRoute() {
  const navigate = useNavigate();
  return (
    <PermissionGate permission="menu.manage">
      <ProductFormPage productId={null} onDone={() => void navigate({ to: '/products' })} />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/products/new')({ component: NewProductRoute });
