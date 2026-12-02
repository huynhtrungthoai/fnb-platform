import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCreateCashVoucher } from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  Dialog,
  Input,
  MoneyInput,
  SegmentedControl,
  Select,
  Textarea,
  toast,
} from '@fnb/ui-web';
import { uuidv7 } from '@fnb/utils';

import { useApiErrorMessage } from '../../lib/form-errors';

import type { CashAccount, CashCategory, CashVoucherKind } from '@fnb/contract';

export interface VoucherDialogProps {
  kind: CashVoucherKind;
  accounts: readonly CashAccount[];
  categories: readonly CashCategory[];
  /** Fund picked on the page; the voucher starts on it. */
  accountId: string | null;
  onClose: () => void;
}

/**
 * A receipt, a payment or a transfer between funds (CASH-20, 23). The id is made here, so a
 * request sent twice records the voucher once. The ledger is append-only: a mistake is fixed by
 * voiding the voucher (CASH-26), never by editing it.
 */
export function VoucherDialog({
  kind: initialKind,
  accounts,
  categories,
  accountId,
  onClose,
}: VoucherDialogProps) {
  const { t, i18n } = useTranslation(['sales', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const create = useCreateCashVoucher();
  const [id] = useState(() => uuidv7());
  const active = accounts.filter((account) => account.isActive);
  const [kind, setKind] = useState<CashVoucherKind>(initialKind);
  const [fromId, setFromId] = useState(accountId ?? active[0]?.id ?? '');
  const [toId, setToId] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState('');
  const [counterparty, setCounterparty] = useState('');
  const [note, setNote] = useState('');
  const [isSubmitted, setSubmitted] = useState(false);

  const wanted = kind === 'receipt' ? 'income' : 'expense';
  const categoryOptions = categories
    .filter((category) => category.isActive && category.code === null && category.kind === wanted)
    .map((category) => ({ value: category.id, label: localize(category.name, locale) }));
  const accountOptions = active.map((account) => ({ value: account.id, label: account.name }));
  const problems = {
    from: fromId === '' ? t('cashBook.voucher.errors.fund') : undefined,
    to:
      kind === 'transfer' && (toId === '' || toId === fromId)
        ? t('cashBook.voucher.errors.toFund')
        : undefined,
    amount: amount === null || amount <= 0 ? t('cashBook.voucher.errors.amount') : undefined,
    category:
      kind !== 'transfer' && categoryId === '' ? t('cashBook.voucher.errors.category') : undefined,
  };
  const isValid = Object.values(problems).every((problem) => problem === undefined);
  const show = (problem: string | undefined) => (isSubmitted ? problem : undefined);

  const submit = () => {
    setSubmitted(true);
    if (!isValid || amount === null) {
      return;
    }
    create.mutate(
      {
        id,
        kind,
        accountId: fromId,
        toAccountId: kind === 'transfer' ? toId : null,
        amount,
        categoryId: kind === 'transfer' ? null : categoryId,
        counterparty,
        note,
      },
      {
        onSuccess: () => {
          toast({ tone: 'success', message: t(`cashBook.voucher.saved.${kind}`) });
          onClose();
        },
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('cashBook.voucher.title')}
      description={t('cashBook.voucher.description')}
      footer={
        <>
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button variant="primary" icon="check" loading={create.isPending} onClick={submit}>
            {t('cashBook.voucher.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <SegmentedControl
          label={t('cashBook.voucher.kind')}
          value={kind}
          options={(['receipt', 'payment', 'transfer'] as const).map((value) => ({
            value,
            label: t(`cashBook.voucher.kinds.${value}`),
          }))}
          onChange={(value) => {
            setKind(value);
            setCategoryId('');
          }}
        />
        <Select
          label={kind === 'transfer' ? t('cashBook.voucher.fromFund') : t('cashBook.voucher.fund')}
          options={accountOptions}
          value={fromId}
          onChange={setFromId}
          error={show(problems.from)}
        />
        {kind === 'transfer' ? (
          <Select
            label={t('cashBook.voucher.toFund')}
            options={accountOptions.filter((option) => option.value !== fromId)}
            value={toId}
            placeholder={t('cashBook.voucher.pickFund')}
            onChange={setToId}
            error={show(problems.to)}
          />
        ) : (
          <Select
            label={t('cashBook.voucher.category')}
            options={categoryOptions}
            value={categoryId}
            placeholder={t('cashBook.voucher.pickCategory')}
            onChange={setCategoryId}
            error={show(problems.category)}
          />
        )}
        <MoneyInput
          label={t('cashBook.voucher.amount')}
          value={amount}
          onChange={setAmount}
          error={show(problems.amount)}
        />
        {kind === 'transfer' ? null : (
          <Input
            label={kind === 'receipt' ? t('cashBook.voucher.payer') : t('cashBook.voucher.payee')}
            value={counterparty}
            maxLength={120}
            onChange={setCounterparty}
          />
        )}
        <Textarea
          label={t('cashBook.voucher.note')}
          value={note}
          maxLength={300}
          onChange={setNote}
        />
      </div>
    </Dialog>
  );
}
