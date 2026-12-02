import { useTranslation } from 'react-i18next';

import { Money } from './money';
import { QuantityStepper } from './quantity-stepper';

export interface CashCountInputProps {
  /** Notes in the drawer, largest first, for example 500.000 … 1.000. */
  denominations: readonly number[];
  /** Count of each note by its value. */
  counts: Readonly<Record<number, number>>;
  onChange: (counts: Record<number, number>) => void;
  disabled?: boolean;
}

/** Counting the drawer by note (CASH-01, CASH-05); the total adds up as the cashier counts. */
export function CashCountInput({
  denominations,
  counts,
  onChange,
  disabled = false,
}: CashCountInputProps) {
  const { t } = useTranslation('common');
  const total = denominations.reduce((sum, note) => sum + note * (counts[note] ?? 0), 0);
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {denominations.map((note) => {
          const count = counts[note] ?? 0;
          return (
            <li
              key={note}
              className="border-border bg-bg flex items-center justify-between gap-4 rounded-md border px-4 py-1"
            >
              <Money amount={note} className="text-lg font-semibold" />
              <QuantityStepper
                value={count}
                max={9999}
                size="md"
                disabled={disabled}
                label={t('posUi.cashCount.noteLabel', { note: String(note) })}
                onChange={(value) => {
                  onChange({ ...counts, [note]: value });
                }}
              />
              <Money amount={note * count} className="text-text-muted min-w-28 text-right" />
            </li>
          );
        })}
      </ul>
      <p className="flex items-center justify-between px-4 text-xl font-bold">
        <span>{t('posUi.cashCount.total')}</span>
        <Money amount={total} />
      </p>
    </div>
  );
}
