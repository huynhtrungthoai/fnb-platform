import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { GoodsReceiptPage } from '../../../../features/stock-documents/goods-receipt-page';
import { PermissionGate } from '../../../../shared-components/permission-gate';

function GoodsReceiptRoute() {
  const { id } = Route.useParams();
  const navigate = useNavigate();
  return (
    <PermissionGate permission="inventory.view">
      <GoodsReceiptPage
        key={id}
        receiptId={id}
        onCreated={() => undefined}
        onDone={() => void navigate({ to: '/stock-documents' })}
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/stock-documents/receipts/$id')({
  component: GoodsReceiptRoute,
});
