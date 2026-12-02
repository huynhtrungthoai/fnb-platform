import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Dialog, IconButton, Input, Money, MoneyInput } from '@fnb/ui-pos';
import { uuidv7 } from '@fnb/utils';

import type { Surcharge } from '@fnb/contract';

export interface SurchargeDialogProps {
  surcharges: readonly Surcharge[];
  onClose: () => void;
  onChange: (surcharges: Surcharge[]) => void;
}

/** Surcharges typed for the order, for example a box or a delivery fee (POS-14). */
export function SurchargeDialog({ surcharges, onClose, onChange }: SurchargeDialogProps) {
  const { t } = useTranslation('pos');
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState(0);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('surcharge.title')}
      size="md"
      footer={<Button onClick={onClose}>{t('surcharge.done')}</Button>}
    >
      <div className="flex flex-col gap-4">
        {surcharges.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {surcharges.map((surcharge) => (
              <li key={surcharge.id} className="flex items-center justify-between gap-3">
                <span>{surcharge.label}</span>
                <span className="flex items-center gap-2">
                  <Money amount={surcharge.amount} />
                  <IconButton
                    icon="trash"
                    size="md"
                    label={t('surcharge.remove', { label: surcharge.label })}
                    onClick={() => {
                      onChange(surcharges.filter((item) => item.id !== surcharge.id));
                    }}
                  />
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <Input label={t('surcharge.label')} value={label} maxLength={100} onChange={setLabel} />
        <MoneyInput label={t('surcharge.amount')} value={amount} onChange={setAmount} />
        <Button
          icon="plus"
          disabled={label.trim() === '' || amount <= 0}
          onClick={() => {
            onChange([
              ...surcharges,
              { id: uuidv7(), label: label.trim(), amount, isTaxable: false },
            ]);
            setLabel('');
            setAmount(0);
          }}
        >
          {t('surcharge.add')}
        </Button>
      </div>
    </Dialog>
  );
}
