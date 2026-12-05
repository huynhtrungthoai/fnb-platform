import { useTranslation } from 'react-i18next';

import { useGoodsReceipt, useIngredients, useSuppliers, useWarehouses } from '@fnb/api-client';
import { Card, ErrorState, PageHeader, Skeleton, usePermission } from '@fnb/ui-web';

import { DocumentStatusBadge } from './document-status-badge';
import { GoodsReceiptForm } from './goods-receipt-form';
import { GoodsReceiptView } from './goods-receipt-view';

export interface GoodsReceiptPageProps {
  /** The receipt to open; null starts a new draft. */
  receiptId: string | null;
  onCreated: (id: string) => void;
  onDone: () => void;
}

/** K4 Goods receipt `PN-<branch>-<number>`: a draft to fill in, or a booked receipt to read. */
export function GoodsReceiptPage({ receiptId, onCreated, onDone }: GoodsReceiptPageProps) {
  const { t } = useTranslation(['inventory', 'common']);
  const canReceive = usePermission('inventory.receive');
  const receipt = useGoodsReceipt(receiptId);
  const ingredients = useIngredients({ includeInactive: true });
  const suppliers = useSuppliers();
  const warehouses = useWarehouses();
  const failed =
    (receiptId !== null && receipt.isError) || ingredients.isError || suppliers.isError;
  const loading =
    (receiptId !== null && receipt.isPending) || ingredients.isPending || suppliers.isPending;
  const data = receiptId === null ? null : (receipt.data ?? null);
  const status = data?.status ?? 'draft';
  const title = data ? t('receipts.title', { code: data.code }) : t('receipts.newTitle');

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[
          { label: t('crumb') },
          { label: t('documents.title'), onSelect: onDone },
          { label: data?.code ?? t('receipts.newTitle') },
        ]}
        title={title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <DocumentStatusBadge status={status} />
            <span>{t(`receipts.statusHint.${status}`)}</span>
          </span>
        }
      />
      {failed ? (
        <Card>
          <ErrorState
            onRetry={() => {
              void receipt.refetch();
              void ingredients.refetch();
              void suppliers.refetch();
            }}
          />
        </Card>
      ) : loading ? (
        <Skeleton shape="rect" />
      ) : data && data.status !== 'draft' ? (
        <GoodsReceiptView receipt={data} ingredients={ingredients.data ?? []} onDone={onDone} />
      ) : canReceive ? (
        <GoodsReceiptForm
          key={data?.id ?? 'new'}
          receipt={data}
          ingredients={ingredients.data ?? []}
          suppliers={suppliers.data ?? []}
          warehouse={(warehouses.data ?? []).find((row) => row.isDefault)}
          onCreated={onCreated}
          onDone={onDone}
        />
      ) : data ? (
        <GoodsReceiptView receipt={data} ingredients={ingredients.data ?? []} onDone={onDone} />
      ) : null}
    </div>
  );
}
