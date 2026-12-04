import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { printDocumentToText } from '@fnb/pos-core';
import {
  ActionBar,
  Button,
  Can,
  Dialog,
  EmptyState,
  Input,
  Money,
  MoneyInput,
  PaymentMethodTile,
  ReceiptPreview,
  toast,
} from '@fnb/ui-pos';

import { networkStore } from '../../lib/network';
import { useStore } from '../../lib/store';
import { deviceStore } from '../device/device-store';
import { sendDraft } from '../orders/order-commands';
import { billDocument, DEFAULT_PAPER, methodName } from '../printing/documents';
import { announceKitchenPrint } from '../printing/kitchen-print-toast';
import { printKitchenTickets } from '../printing/kitchen-tickets';
import { recordOrderPrint } from '../printing/print-records';
import { announcePrint } from '../printing/print-toast';
import { printOnReceiptPrinter } from '../printing/printing';
import { createDraft, draftStore } from '../sale/draft-store';
import { sessionStore } from '../session/session-store';
import { PosScreen } from '../shell/pos-screen';
import { openShift, shiftStore } from '../shift/shift-store';
import { snapshotStore } from '../sync/snapshot-store';
import { fetchServerQueueNumber } from './server-queue-number';
import { paymentFigures, takePayment } from './take-payment';

import type { PaymentProblem } from './take-payment';
import type { PaymentMethod } from '@fnb/contract';
import type { IconName } from '@fnb/ui-pos';

const METHODS: readonly { method: PaymentMethod; icon: IconName }[] = [
  { method: 'cash', icon: 'banknote' },
  { method: 'qr', icon: 'qr' },
  { method: 'card', icon: 'card' },
  { method: 'bank_transfer', icon: 'wallet' },
];

/** Cash notes suggested above the amount to collect (POS-30). */
const NOTES = [50_000, 100_000, 200_000, 500_000];
/** Quick tip amounts (PAY-05); any amount can be typed. */
const TIP_AMOUNTS = [5_000, 10_000, 20_000, 50_000];

/** Quick cash amounts: the exact amount, then round notes above it. */
export function quickCashAmounts(toCollect: number): number[] {
  const amounts = new Set<number>([toCollect]);
  for (const note of NOTES) {
    const rounded = Math.ceil(toCollect / note) * note;
    if (rounded > toCollect) {
      amounts.add(rounded);
    }
  }
  return [...amounts].sort((a, b) => a - b).slice(0, 5);
}

/** Payment screen (POS-30, 31, 32; mockups `pos-payment`, `pos-split-pay`). */
export function PaymentPage() {
  const { t, i18n } = useTranslation('pos');
  const navigate = useNavigate();
  const snapshot = useStore(snapshotStore);
  const draft = useStore(draftStore);
  const device = useStore(deviceStore);
  const session = useStore(sessionStore);
  const shift = openShift(useStore(shiftStore));
  const network = useStore(networkStore);
  const [method, setMethod] = useState<PaymentMethod>('cash');
  const [isSplit, setIsSplit] = useState(false);
  const [partAmount, setPartAmount] = useState(0);
  const [tendered, setTendered] = useState<number | null>(null);
  const [reference, setReference] = useState('');
  const [hasTip, setHasTip] = useState(false);
  const [tip, setTip] = useState(0);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const locale = i18n.language === 'en' ? 'en' : 'vi';

  const base = paymentFigures(draft, snapshot, { method, amount: 0, tendered: null });
  const amount = isSplit ? Math.min(partAmount, base.due) : base.due;
  const tipAmount = hasTip ? tip : 0;
  const figures = paymentFigures(draft, snapshot, { method, amount, tendered, tip: tipAmount });
  const cashGiven = tendered ?? figures.toCollect;
  const enabled = new Map(
    (snapshot?.paymentMethods ?? []).map((item) => [item.method, item.isEnabled]),
  );

  const problemText = (problem: PaymentProblem): string => {
    switch (problem) {
      case 'no_shift':
        return t('payment.errors.noShift');
      case 'invalid_amount':
        return t('payment.errors.invalidAmount');
      case 'invalid_tip':
        return t('payment.errors.invalidTip');
      case 'tendered_too_low':
        return t('payment.errors.tenderedTooLow');
      case 'method_unavailable':
        return t('payment.errors.methodUnavailable');
    }
  };

  /**
   * POS-32: the provisional bill. The order goes to the outbox first so the server can record
   * the print against it (D-53).
   */
  const printProvisional = async () => {
    if (!device || !session) {
      return;
    }
    const sent = await sendDraft(draft, {
      snapshot,
      deviceCode: device.code,
      actorUserId: session.userId,
    });
    draftStore.set(sent);
    announcePrint(
      await printOnReceiptPrinter('provisional', (paper) =>
        billDocument(sent, { kind: 'provisional', snapshot, cashierName: session.fullName, paper }),
      ),
      t,
    );
    await recordOrderPrint(sent.id, 'provisional', false, { actorUserId: session.userId });
  };

  const confirm = async () => {
    if (!device || !session) {
      return;
    }
    setIsBusy(true);
    try {
      const result = await takePayment(
        draft,
        {
          method,
          amount,
          tendered: method === 'cash' ? cashGiven : null,
          tip: tipAmount,
          reference: reference.trim() === '' ? null : reference.trim(),
        },
        { snapshot, device, session, shift },
      );
      if (!result.ok) {
        toast({ tone: 'danger', message: problemText(result.problem) });
        return;
      }
      if (result.paidOrder) {
        const paid = result.paidOrder;
        if (session.permissions.includes('order.print_bill')) {
          // PRINT-07: the drawer opens with the receipt of a cash sale.
          const withCash = paid.payments.some((payment) => payment.method === 'cash');
          void printOnReceiptPrinter(
            'bill',
            (paper) =>
              billDocument(paid, { kind: 'bill', snapshot, cashierName: paid.cashierName, paper }),
            { openDrawer: withCash },
          ).then((printed) =>
            recordOrderPrint(paid.id, 'bill', printed.ok && withCash && printed.printer.hasDrawer, {
              actorUserId: session.userId,
            }),
          );
        }
        // KDS-10, 11: kitchen tickets print whatever the permissions, online or not (D-63); online
        // they wait a moment for the call number the server gives (POS-09).
        void (async () => {
          const isOffline = networkStore.get() === 'offline';
          const withNumber = isOffline ? paid : await fetchServerQueueNumber(paid);
          announceKitchenPrint(await printKitchenTickets(withNumber, { snapshot, isOffline }), t);
        })();
        draftStore.set(createDraft(draft.orderType));
        await navigate({ to: '/paid/$id', params: { id: result.paidOrder.id } });
        return;
      }
      draftStore.set(result.draft);
      setIsSplit(false);
      setPartAmount(0);
      setTendered(null);
      setReference('');
      setHasTip(false);
      setTip(0);
      toast({ tone: 'success', message: t('payment.partTaken') });
    } catch {
      toast({ tone: 'danger', message: t('sale.saveFailed') });
    } finally {
      setIsBusy(false);
    }
  };

  const back = () => {
    void navigate({ to: '/sale' });
  };

  if (draft.cart.lines.length === 0) {
    return (
      <PosScreen>
        <EmptyState
          title={t('payment.emptyTitle')}
          action={<Button onClick={back}>{t('payment.back')}</Button>}
        />
      </PosScreen>
    );
  }

  if (!shift) {
    return (
      <PosScreen>
        <EmptyState
          title={t('payment.errors.noShift')}
          description={t('payment.noShiftHint')}
          action={
            <Button
              variant="primary"
              onClick={() => {
                void navigate({ to: '/shift' });
              }}
            >
              {t('shift.openTitle')}
            </Button>
          }
        />
      </PosScreen>
    );
  }

  const canConfirm =
    !isBusy &&
    amount > 0 &&
    amount <= figures.due &&
    (method !== 'cash' || cashGiven >= figures.toCollect);

  return (
    <PosScreen
      actionBar={
        <ActionBar
          start={
            <>
              <Button icon="chevron-left" onClick={back} disabled={isBusy}>
                {t('payment.back')}
              </Button>
              <Can permission="order.print_bill">
                <Button
                  icon="receipt"
                  disabled={isBusy}
                  onClick={() => {
                    setIsPreviewOpen(true);
                    void printProvisional();
                  }}
                >
                  {t('payment.provisional')}
                </Button>
              </Can>
            </>
          }
          end={
            <Button
              variant="primary"
              loading={isBusy}
              disabled={!canConfirm}
              onClick={() => void confirm()}
              trailing={<Money amount={figures.toCollect} />}
            >
              {t('payment.confirm', { method: methodName(method, locale) })}
            </Button>
          }
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 lg:flex-row">
        <section className="flex flex-1 flex-col gap-4">
          <div>
            <h1 className="text-2xl font-bold">
              {t('payment.title', { type: t(`sale.orderTypes.${draft.orderType}`) })}
            </h1>
            <p className="text-text-muted">{t('payment.queueHint')}</p>
          </div>
          <div className="border-border bg-bg flex flex-col gap-1 rounded-lg border p-4">
            <span className="text-text-muted">{t('payment.due')}</span>
            <Money amount={figures.due} className="text-4xl font-bold" />
            {figures.paid > 0 ? (
              <span className="text-text-muted">
                {t('payment.alreadyPaid')} <Money amount={figures.paid} />
              </span>
            ) : null}
            {figures.rounding > 0 ? (
              <span className="text-text-muted">
                {t('payment.rounding')} <Money amount={figures.rounding} />
              </span>
            ) : null}
            {figures.tip > 0 ? (
              <span className="text-text-muted">
                {t('payment.tipLine')} <Money amount={figures.tip} />
              </span>
            ) : null}
          </div>
          <div
            role="radiogroup"
            aria-label={t('payment.method')}
            className="grid grid-cols-2 gap-3"
          >
            {METHODS.map((item) => {
              const disabledReason =
                item.method === 'qr'
                  ? network === 'offline'
                    ? t('payment.needsNetwork')
                    : t('payment.qrLater')
                  : enabled.get(item.method) === false
                    ? t('payment.methodOff')
                    : null;
              return (
                <PaymentMethodTile
                  key={item.method}
                  label={methodName(item.method, locale)}
                  icon={item.icon}
                  selected={method === item.method}
                  disabledReason={disabledReason}
                  onSelect={() => {
                    setMethod(item.method);
                  }}
                />
              );
            })}
          </div>
          <Button
            icon="list"
            onClick={() => {
              setIsSplit((current) => !current);
              setPartAmount(base.due);
            }}
          >
            {isSplit ? t('payment.payAll') : t('payment.split')}
          </Button>
          <Button
            icon={hasTip ? 'x' : 'plus'}
            onClick={() => {
              setHasTip((current) => !current);
              setTip(0);
            }}
          >
            {hasTip ? t('payment.removeTip') : t('payment.addTip')}
          </Button>
          {draft.payments.length > 0 ? (
            <ul className="flex flex-col gap-1" aria-label={t('payment.parts')}>
              {draft.payments.map((payment) => (
                <li key={payment.id} className="flex justify-between">
                  <span>{methodName(payment.method, locale)}</span>
                  <Money amount={payment.amount} />
                </li>
              ))}
            </ul>
          ) : null}
        </section>
        <section className="flex flex-1 flex-col gap-4">
          {isSplit ? (
            <MoneyInput
              label={t('payment.partAmount')}
              value={partAmount}
              onChange={setPartAmount}
              showPad={method !== 'cash'}
              error={partAmount > figures.due}
            />
          ) : null}
          {hasTip ? (
            <MoneyInput
              label={t('payment.tip')}
              value={tip}
              onChange={setTip}
              quickAmounts={TIP_AMOUNTS}
              showPad={method !== 'cash'}
              hint={t('payment.tipHint')}
            />
          ) : null}
          {method === 'cash' ? (
            <>
              <MoneyInput
                label={t('payment.tendered')}
                value={cashGiven}
                quickAmounts={quickCashAmounts(figures.toCollect)}
                onChange={setTendered}
                error={cashGiven < figures.toCollect}
                hint={
                  cashGiven < figures.toCollect
                    ? t('payment.errors.tenderedTooLow')
                    : t('payment.changeHint')
                }
              />
              <div className="flex items-center justify-between text-2xl font-bold">
                <span>{t('payment.change')}</span>
                <Money amount={figures.change} />
              </div>
            </>
          ) : (
            <Input
              label={t('payment.reference')}
              value={reference}
              maxLength={120}
              onChange={setReference}
            />
          )}
          <p className="text-text-muted text-sm">{t('payment.kitchenHint')}</p>
        </section>
      </div>
      <Dialog
        open={isPreviewOpen}
        onClose={() => {
          setIsPreviewOpen(false);
        }}
        title={t('payment.provisional')}
        size="md"
      >
        <ReceiptPreview
          paper={DEFAULT_PAPER.paper}
          text={printDocumentToText(
            billDocument(draft, {
              kind: 'provisional',
              snapshot,
              cashierName: session?.fullName ?? '',
            }),
          )}
        />
      </Dialog>
    </PosScreen>
  );
}
