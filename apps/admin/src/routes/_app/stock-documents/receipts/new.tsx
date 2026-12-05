import { createFileRoute, useNavigate } from '@tanstack/react-router';

import { GoodsReceiptPage } from '../../../../features/stock-documents/goods-receipt-page';
import { PermissionGate } from '../../../../shared-components/permission-gate';

function NewGoodsReceiptRoute() {
  const navigate = useNavigate();
  return (
    <PermissionGate permission="inventory.receive">
      <GoodsReceiptPage
        receiptId={null}
        onCreated={(id) =>
          void navigate({ to: '/stock-documents/receipts/$id', params: { id }, replace: true })
        }
        onDone={() => void navigate({ to: '/stock-documents' })}
      />
    </PermissionGate>
  );
}

export const Route = createFileRoute('/_app/stock-documents/receipts/new')({
  component: NewGoodsReceiptRoute,
});
