import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Dialog, MoneyInput } from '@fnb/ui-pos';

export interface OpenPriceDialogProps {
  productName: string;
  onClose: () => void;
  onAdd: (price: number) => void;
}

/** Price typed at sale for a product sold by weight or market price (POS-08). */
export function OpenPriceDialog({ productName, onClose, onAdd }: OpenPriceDialogProps) {
  const { t } = useTranslation('pos');
  const [price, setPrice] = useState(0);
  return (
    <Dialog
      open
      onClose={onClose}
      title={productName}
      description={t('openPrice.hint')}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>{t('sale.cancel')}</Button>
          <Button
            variant="primary"
            disabled={price <= 0}
            onClick={() => {
              onAdd(price);
            }}
          >
            {t('openPrice.add')}
          </Button>
        </>
      }
    >
      <MoneyInput label={t('openPrice.label')} value={price} onChange={setPrice} showPad />
    </Dialog>
  );
}
