import { useTranslation } from 'react-i18next';

import { formatNumber, resolveLocale } from '@fnb/i18n';

import { Input } from './input';

import type { InputProps } from './input';

/** Largest amount the field accepts, in VND. */
const MAX_AMOUNT = 1_000_000_000;

export interface MoneyInputProps extends Omit<
  InputProps,
  'value' | 'onChange' | 'suffix' | 'prefix' | 'inputMode' | 'type'
> {
  /** Whole VND; null while the field is empty. */
  value: number | null;
  onChange: (value: number | null) => void;
}

/** Digits of a typed amount; anything else (separators, letters) is dropped. */
function parseAmount(text: string): number | null {
  const digits = text.replace(/\D/g, '');
  if (digits.length === 0) {
    return null;
  }
  return Math.min(Number(digits), MAX_AMOUNT);
}

/**
 * An amount of money in whole VND (MENU-10): digits grouped as the user types, aligned right,
 * the currency after the number. Screens never parse or format money themselves.
 */
export function MoneyInput({ value, onChange, className, ...rest }: MoneyInputProps) {
  const { t, i18n } = useTranslation('common');
  const locale = resolveLocale(i18n.language);
  return (
    <Input
      {...rest}
      className={className}
      inputMode="numeric"
      autoComplete="off"
      value={value === null ? '' : formatNumber(value, locale)}
      onChange={(text) => {
        onChange(parseAmount(text));
      }}
      suffix={t('money.symbol')}
      inputClassName="text-end tabular-nums"
    />
  );
}
