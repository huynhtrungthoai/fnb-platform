import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { localize, resolveLocale } from '@fnb/i18n';
import { discountAmount } from '@fnb/pos-core';
import {
  Button,
  DangerButton,
  Dialog,
  Input,
  Money,
  MoneyInput,
  SegmentedControl,
} from '@fnb/ui-pos';

import type { Discount, OrderReason } from '@fnb/contract';

/** What the cashier chose in the discount dialog. */
export interface DiscountChoice {
  discount: Discount;
  reason: string;
  reasonId: string | null;
}

export interface DiscountDialogProps {
  title: string;
  /** Amount the discount applies to: the line before discount, or the subtotal. */
  base: number;
  current: Discount | null;
  reasons: readonly OrderReason[];
  onClose: () => void;
  onApply: (choice: DiscountChoice) => void;
  onRemove: () => void;
}

/** Discount as a percentage of `base`, for the limit check (06 section 5; 12 "API đơn hàng"). */
export function discountPercent(discount: Discount, base: number): number {
  if (discount.kind === 'percent') {
    return discount.percent;
  }
  return base > 0 ? (discount.amount * 100) / base : 100;
}

const PERCENTS = ['5', '10', '15', '20', '50', '100'] as const;

/** Line discount (POS-10) or order discount (POS-11) with a reason (POS-24). */
export function DiscountDialog({
  title,
  base,
  current,
  reasons,
  onClose,
  onApply,
  onRemove,
}: DiscountDialogProps) {
  const { t, i18n } = useTranslation('pos');
  const locale = resolveLocale(i18n.language);
  const [kind, setKind] = useState<Discount['kind']>(current?.kind ?? 'percent');
  const [percent, setPercent] = useState(
    current?.kind === 'percent' ? String(current.percent) : '',
  );
  const [amount, setAmount] = useState(current?.kind === 'amount' ? current.amount : 0);
  const [reasonId, setReasonId] = useState<string | null>(null);
  const [reasonText, setReasonText] = useState('');
  const percentValue = Number(percent.replace(',', '.'));
  const discount: Discount | null =
    kind === 'percent'
      ? Number.isFinite(percentValue) && percentValue > 0 && percentValue <= 100
        ? { kind: 'percent', percent: Math.round(percentValue * 100) / 100 }
        : null
      : amount > 0 && amount <= base
        ? { kind: 'amount', amount }
        : null;
  const picked = reasons.find((reason) => reason.id === reasonId);
  const reason = picked ? localize(picked.name, locale) : reasonText.trim();
  const canApply = discount !== null && reason !== '';

  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      size="md"
      footer={
        <>
          {current ? (
            <DangerButton icon="trash" onClick={onRemove}>
              {t('discount.remove')}
            </DangerButton>
          ) : null}
          <Button onClick={onClose}>{t('sale.cancel')}</Button>
          <Button
            variant="primary"
            disabled={!canApply}
            onClick={() => {
              if (discount) {
                onApply({ discount, reason, reasonId: picked?.id ?? null });
              }
            }}
          >
            {t('discount.apply')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <SegmentedControl
          label={t('discount.kind')}
          value={kind}
          options={[
            { value: 'percent', label: t('discount.percent'), icon: 'percent' },
            { value: 'amount', label: t('discount.amount'), icon: 'banknote' },
          ]}
          onChange={setKind}
        />
        {kind === 'percent' ? (
          <div className="flex flex-col gap-2">
            <SegmentedControl
              label={t('discount.quickPercent')}
              value={PERCENTS.find((value) => value === percent) ?? ''}
              options={PERCENTS.map((value) => ({ value, label: `${value}%` }))}
              onChange={setPercent}
              className="flex-wrap"
            />
            <Input
              label={t('discount.percentLabel')}
              value={percent}
              inputMode="decimal"
              onChange={setPercent}
            />
          </div>
        ) : (
          <MoneyInput label={t('discount.amountLabel')} value={amount} onChange={setAmount} />
        )}
        <div className="text-text-muted flex justify-between">
          <span>{t('discount.preview')}</span>
          <Money amount={-discountAmount(discount, base)} />
        </div>
        {reasons.length > 0 ? (
          <SegmentedControl
            label={t('discount.reason')}
            value={reasonId ?? ''}
            options={reasons.map((item) => ({
              value: item.id,
              label: localize(item.name, locale),
            }))}
            onChange={(id) => {
              setReasonId(id);
            }}
            className="flex-wrap"
          />
        ) : null}
        <Input
          label={t('discount.reasonText')}
          value={picked ? reason : reasonText}
          maxLength={200}
          onChange={(value) => {
            setReasonId(null);
            setReasonText(value);
          }}
        />
      </div>
    </Dialog>
  );
}
