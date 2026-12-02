import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Dialog, Input, QuantityStepper } from '@fnb/ui-pos';

import type { DraftOrder } from './draft-schema';

export interface CustomerDialogProps {
  draft: DraftOrder;
  onClose: () => void;
  onSave: (customer: {
    customerName: string | null;
    customerPhone: string | null;
    deliveryAddress: string | null;
    guestCount: number | null;
  }) => void;
}

const orNull = (value: string) => (value.trim() === '' ? null : value.trim());

/**
 * Customer of the order (POS-06) and guest count (POS-07), mockup `pos-customer`. Phase 1 keeps
 * the name and phone on the order; the customer list and vouchers come in phase 3.
 */
export function CustomerDialog({ draft, onClose, onSave }: CustomerDialogProps) {
  const { t } = useTranslation('pos');
  const [name, setName] = useState(draft.customerName ?? '');
  const [phone, setPhone] = useState(draft.customerPhone ?? '');
  const [address, setAddress] = useState(draft.deliveryAddress ?? '');
  const [guests, setGuests] = useState(draft.guestCount ?? 0);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('customer.title')}
      description={t('customer.hint')}
      size="md"
      footer={
        <>
          <Button onClick={onClose}>{t('sale.cancel')}</Button>
          <Button
            variant="primary"
            onClick={() => {
              onSave({
                customerName: orNull(name),
                customerPhone: orNull(phone),
                deliveryAddress: draft.orderType === 'delivery' ? orNull(address) : null,
                guestCount: guests > 0 ? guests : null,
              });
            }}
          >
            {t('customer.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input
          label={t('customer.phone')}
          value={phone}
          inputMode="tel"
          maxLength={30}
          onChange={setPhone}
        />
        <Input label={t('customer.name')} value={name} maxLength={120} onChange={setName} />
        {draft.orderType === 'delivery' ? (
          <Input
            label={t('customer.address')}
            value={address}
            maxLength={300}
            onChange={setAddress}
          />
        ) : null}
        <div className="flex items-center justify-between gap-3">
          <span className="font-medium">{t('customer.guests')}</span>
          <QuantityStepper
            value={guests}
            min={0}
            max={999}
            label={t('customer.guests')}
            onChange={setGuests}
          />
        </div>
      </div>
    </Dialog>
  );
}
