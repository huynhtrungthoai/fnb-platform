import { useEffect, useState } from 'react';

import { Input } from '@fnb/ui-web';

import type { InputProps } from '@fnb/ui-web';

export interface QuantityInputProps extends Omit<
  InputProps,
  'value' | 'onChange' | 'inputMode' | 'type' | 'suffix'
> {
  /** Quantity in the unit shown as the suffix; null while empty or not a number. */
  value: number | null;
  onChange: (value: number | null) => void;
  /** Unit label shown after the number, for example `cái` or `g`. */
  unit?: string;
  /** Allows a minus sign, for adjustments. */
  allowNegative?: boolean;
}

/** Reads what the user typed: comma or dot as the decimal mark, at most three decimals. */
export function parseQuantity(text: string, allowNegative = false): number | null {
  const cleaned = text.trim().replace(/\s/g, '').replace(',', '.');
  const pattern = allowNegative ? /^-?\d+(\.\d{1,3})?$/ : /^\d+(\.\d{1,3})?$/;
  if (!pattern.test(cleaned)) {
    return null;
  }
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function display(value: number | null): string {
  return value === null ? '' : String(value);
}

/**
 * A stock quantity (16: base or purchase unit, three decimals at most). Keeps the text as typed
 * and reports a number only when it parses, so "1," while typing does not jump.
 */
export function QuantityInput({
  value,
  onChange,
  unit,
  allowNegative = false,
  ...props
}: QuantityInputProps) {
  const [text, setText] = useState(display(value));
  useEffect(() => {
    setText((current) =>
      parseQuantity(current, allowNegative) === value ? current : display(value),
    );
  }, [value, allowNegative]);
  return (
    <Input
      {...props}
      inputMode="decimal"
      value={text}
      suffix={unit}
      onChange={(next) => {
        setText(next);
        onChange(parseQuantity(next, allowNegative));
      }}
    />
  );
}
