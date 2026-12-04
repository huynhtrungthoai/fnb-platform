import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatMoney, localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  ConfirmDialog,
  Dialog,
  Money,
  QuantityStepper,
  SegmentedControl,
  toast,
} from '@fnb/ui-pos';

import { useErrorCodeText } from '../../lib/error-message';
import { networkStore } from '../../lib/network';
import { useStore } from '../../lib/store';
import { useApproval } from '../approval/use-approval';
import { deviceStore } from '../device/device-store';
import { getLocalOrder } from '../payment/order-history';
import { refundSlipDocument } from '../printing/documents';
import { announceKitchenPrint } from '../printing/kitchen-print-toast';
import { printVoidTickets } from '../printing/kitchen-tickets';
import { announcePrint } from '../printing/print-toast';
import { printOnReceiptPrinter } from '../printing/printing';
import { sessionStore } from '../session/session-store';
import { openShift, shiftStore } from '../shift/shift-store';
import { snapshotStore } from '../sync/snapshot-store';
import { isSamePlan, refundPlanOf } from './refund';

import type { StaffSession } from '../session/session-store';
import type { RefundOutcome, RefundRequest, RefundTarget } from './refund';

type Scope = 'full' | 'lines';

/** Who gives the refund and from which drawer. */
export interface RefundGiveContext {
  session: StaffSession;
  /** Open shift of this device: the cash leaves its drawer (PAY-20). */
  cashSessionId: string;
  deviceCode: string | null;
}

export interface RefundDialogProps {
  target: RefundTarget;
  /**
   * An order of another device read from the server (M3-42, D-60): the refund needs the
   * network; offline the dialog explains it and cannot go on.
   */
  needsNetwork?: boolean;
  /** Records the refund and says how it ended; `refused` prints nothing (D-62). */
  give: (request: RefundRequest, context: RefundGiveContext) => Promise<RefundOutcome>;
  /**
   * Reads the order again from the server right before the refund is given (D-62); resolves
   * with the target to check against, or null when it must be read and cannot be.
   */
  refresh?: () => Promise<RefundTarget | null>;
  onClose: () => void;
}

/**
 * POS-23, PAY-20, 22 (M3-39, M3-42): gives money back on a paid order, the whole order or some
 * lines. The amount comes from `pos-core` (`planRefund`), as the server computes it. Needs an
 * open shift (the cash leaves its drawer), a reason, `order.refund` within `maxRefundAmount` or
 * a manager's PIN, and a danger confirmation. Works offline for orders of this device.
 */
export function RefundDialog({
  target,
  needsNetwork = false,
  give,
  refresh,
  onClose,
}: RefundDialogProps) {
  const { t, i18n } = useTranslation('pos');
  const codeText = useErrorCodeText();
  const locale = resolveLocale(i18n.language);
  const session = useStore(sessionStore);
  const snapshot = useStore(snapshotStore);
  const device = useStore(deviceStore);
  const shift = openShift(useStore(shiftStore));
  const network = useStore(networkStore);
  const isBlockedOffline = needsNetwork && network === 'offline';
  const approval = useApproval();
  const [scope, setScope] = useState<Scope>('full');
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  const [isBusy, setBusy] = useState(false);

  const { lines } = target;
  const selection =
    scope === 'full'
      ? null
      : Object.entries(picked)
          .filter(([, quantity]) => quantity > 0)
          .map(([lineId, quantity]) => ({ lineId, quantity }));
  const plan = refundPlanOf(target, selection);
  const reasons = (snapshot?.reasons ?? [])
    .filter((reason) => reason.kind === 'refund')
    .map((reason) => ({ id: reason.id, label: localize(reason.name, locale) }));
  const alreadyRefunded = target.refundedAmount;

  const commit = (reason: string, reasonId: string | null) => {
    if (!session || !shift) {
      return;
    }
    setConfirmOpen(false);
    approval.request(
      {
        permission: 'order.refund',
        limit: { kind: 'maxRefundAmount', value: alreadyRefunded + plan.amount },
      },
      t('refund.approvalAction', { number: target.invoiceNumber }),
      (approverUserId) => {
        setBusy(true);
        void (async () => {
          try {
            // D-62: another device may have refunded the order meanwhile; check what is left.
            const fresh = refresh ? await refresh() : target;
            if (!fresh) {
              toast({ tone: 'danger', message: t('refund.reloadFailed') });
              return;
            }
            const freshPlan = refundPlanOf(fresh, selection);
            if (!isSamePlan(freshPlan, plan)) {
              setPicked({});
              toast({ tone: 'danger', message: t('refund.changed') });
              return;
            }
            const approver = snapshot?.staff.find((person) => person.userId === approverUserId);
            const outcome = await give(
              {
                plan: freshPlan,
                reason,
                reasonId,
                approverUserId,
                approverName: approver?.fullName ?? null,
              },
              {
                session,
                cashSessionId: shift.id,
                deviceCode: snapshot?.device.code ?? null,
              },
            );
            if (outcome.status === 'refused') {
              // Nothing left the drawer: no slip; the order is read again.
              toast({
                tone: 'danger',
                message: outcome.errorCode
                  ? t('refund.refused', { reason: codeText(outcome.errorCode) })
                  : t('refund.notRecorded'),
              });
              void refresh?.();
            } else {
              toast({ tone: 'success', message: t('refund.done') });
              const { refund } = outcome;
              announcePrint(
                await printOnReceiptPrinter('refund', (paper) =>
                  refundSlipDocument(target, refund, {
                    snapshot,
                    deviceName: device?.name ?? '',
                    paper,
                  }),
                ),
                t,
              );
              // KDS-13: stations of this device's order get a void ticket on paper.
              const local = await getLocalOrder(target.orderId);
              if (local) {
                announceKitchenPrint(
                  await printVoidTickets(local, refund.items, {
                    snapshot,
                    isOffline: networkStore.get() === 'offline',
                  }),
                  t,
                );
              }
            }
            onClose();
          } catch {
            toast({ tone: 'danger', message: t('refund.failed') });
          } finally {
            setBusy(false);
          }
        })();
      },
    );
  };

  return (
    <>
      <Dialog
        open
        onClose={onClose}
        title={t('refund.title', { number: target.invoiceNumber })}
        size="lg"
        footer={
          <>
            <Button onClick={onClose}>{t('refund.cancel')}</Button>
            <Button
              variant="primary"
              icon="retry"
              loading={isBusy}
              disabled={!shift || plan.amount <= 0 || isBlockedOffline}
              onClick={() => {
                setConfirmOpen(true);
              }}
            >
              {t('refund.next')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          {shift ? null : (
            <p role="alert" className="text-danger-text">
              {t('refund.needsShift')}
            </p>
          )}
          {isBlockedOffline ? (
            <p role="alert" className="text-danger-text">
              {t('refund.needsNetwork')}
            </p>
          ) : null}
          <SegmentedControl
            label={t('refund.scope')}
            value={scope}
            options={[
              { value: 'full', label: t('refund.full') },
              { value: 'lines', label: t('refund.lines') },
            ]}
            onChange={setScope}
          />
          {scope === 'lines' ? (
            <ul className="flex flex-col gap-2">
              {lines.map((line) => {
                const name = localize(line.name, locale);
                const left = line.quantity - line.refundedQuantity;
                return (
                  <li
                    key={line.lineId}
                    className="border-border flex items-center justify-between gap-3 border-b pb-2"
                  >
                    <span className="flex flex-col">
                      <span className="font-semibold">{name}</span>
                      <span className="text-text-muted text-sm">
                        {t('refund.left', { left, quantity: line.quantity })}
                      </span>
                    </span>
                    <QuantityStepper
                      value={picked[line.lineId] ?? 0}
                      min={0}
                      max={left}
                      size="md"
                      label={name}
                      disabled={left <= 0}
                      onChange={(quantity) => {
                        setPicked((current) => ({ ...current, [line.lineId]: quantity }));
                      }}
                    />
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-text-muted">{t('refund.fullHint')}</p>
          )}
          <div className="text-text-muted flex justify-between">
            <span>{t('refund.remaining')}</span>
            <Money amount={plan.left} />
          </div>
          <div className="flex justify-between text-xl font-bold">
            <span>{t('refund.amount')}</span>
            <Money amount={plan.amount} />
          </div>
          <p className="text-text-muted text-sm">{t('refund.cashOnly')}</p>
        </div>
      </Dialog>
      <ConfirmDialog
        open={isConfirmOpen}
        tone="danger"
        title={t('refund.confirmTitle')}
        description={t('refund.confirmBody', {
          number: target.invoiceNumber,
          amount: formatMoney(plan.amount, locale),
        })}
        confirmLabel={t('refund.confirm')}
        confirmIcon="retry"
        reasons={reasons}
        reasonRequired
        reasonLabel={t('refund.reason')}
        onClose={() => {
          setConfirmOpen(false);
        }}
        onConfirm={({ reason, reasonId }) => {
          commit(reason, reasonId);
        }}
      />
      {approval.dialog}
    </>
  );
}
