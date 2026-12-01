import { useTranslation } from 'react-i18next';

import { formatMoney, resolveLocale } from '@fnb/i18n';

import { cn } from '../lib/cn';

export interface MoneyProps {
  /** Whole VND. */
  amount: number;
  /** Optional upper bound, shown as a range "59.000 – 69.000 ₫". */
  to?: number;
  className?: string;
}

/**
 * An amount of money in the current language's format (docs/ui-rules.md section 6). Screens
 * never join "đ" or format numbers themselves.
 */
export function Money({ amount, to, className }: MoneyProps) {
  const { i18n } = useTranslation();
  const locale = resolveLocale(i18n.language);
  const text =
    to === undefined || to === amount
      ? formatMoney(amount, locale)
      : `${formatMoney(amount, locale)} – ${formatMoney(to, locale)}`;
  return <span className={cn('whitespace-nowrap tabular-nums', className)}>{text}</span>;
}
