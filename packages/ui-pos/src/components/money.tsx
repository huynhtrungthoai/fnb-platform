import { useTranslation } from 'react-i18next';

import { formatMoney, resolveLocale } from '@fnb/i18n';

import { cn } from '../lib/cn';

export interface MoneyProps {
  /** Whole VND; negative amounts get a minus sign. */
  amount: number;
  className?: string;
}

/** An amount in the current language's format (docs/ui-rules.md section 6). */
export function Money({ amount, className }: MoneyProps) {
  const { i18n } = useTranslation();
  return (
    <span className={cn('whitespace-nowrap tabular-nums', className)}>
      {formatMoney(amount, resolveLocale(i18n.language))}
    </span>
  );
}
