import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { printDocumentToText } from '@fnb/pos-core';
import {
  Button,
  Can,
  Card,
  CashCountInput,
  ConfirmDialog,
  DangerButton,
  DateTime,
  Dialog,
  Input,
  Money,
  MoneyInput,
  ReceiptPreview,
  SegmentedControl,
  toast,
  usePermission,
} from '@fnb/ui-pos';

import { useStore } from '../../lib/store';
import { DocumentCode } from '../../shared-components/document-code';
import { useApproval } from '../approval/use-approval';
import { deviceStore } from '../device/device-store';
import { DEFAULT_PAPER, methodName } from '../printing/documents';
import { OpenDrawerButton } from '../printing/open-drawer-button';
import { announcePrint } from '../printing/print-toast';
import { printOnReceiptPrinter } from '../printing/printing';
import { parkedStore, loadParked } from '../sale/parked-drafts';
import { sessionStore } from '../session/session-store';
import { PosScreen } from '../shell/pos-screen';
import { isFinalCode } from '../sync/document-codes';
import { snapshotStore } from '../sync/snapshot-store';
import {
  carryOverOrders,
  closeShiftOnDevice,
  countTotal,
  DENOMINATIONS,
  loadShiftSummary,
  openShiftOnDevice,
  recordMovement,
} from './shift-actions';
import { movementDocument, shiftReportDocument } from './shift-documents';
import { shiftStore } from './shift-store';

import type { ShiftSummary } from './shift-actions';
import type { LocalShift, ShiftMovement } from './shift-store';
import type { PaperSettings, PrintDocument } from '@fnb/pos-core';

type Mode = 'view' | 'close';

/**
 * Cashier shift on the device (14 "Luồng trên POS"; mockups `pos-open-shift`,
 * `pos-shift-summary`, `pos-cash-inout`, `pos-close-shift`). Works offline: every step goes
 * through the outbox. The expected cash shows only with `cash.view_expected` (D-47).
 */
export function ShiftPage() {
  const { t, i18n } = useTranslation('pos');
  const locale = i18n.language === 'en' ? 'en' : 'vi';
  const shift = useStore(shiftStore);
  const session = useStore(sessionStore);
  const device = useStore(deviceStore);
  const snapshot = useStore(snapshotStore);
  const parked = useStore(parkedStore);
  const canViewExpected = usePermission('cash.view_expected');
  const approval = useApproval();
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [summary, setSummary] = useState<ShiftSummary | null>(null);
  const [mode, setMode] = useState<Mode>('view');
  const [note, setNote] = useState('');
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isMovementOpen, setIsMovementOpen] = useState(false);
  const [movementKind, setMovementKind] = useState<ShiftMovement['kind']>('pay_in');
  const [movementAmount, setMovementAmount] = useState(0);
  const [movementReason, setMovementReason] = useState('');
  const [preview, setPreview] = useState<{ title: string; document: PrintDocument } | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isOpen = shift?.status === 'open';

  useEffect(() => {
    void loadParked();
  }, []);

  useEffect(() => {
    if (shift) {
      void loadShiftSummary(shift).then(setSummary);
    }
  }, [shift]);

  const run = async (step: () => Promise<void>) => {
    setIsBusy(true);
    try {
      await step();
    } catch {
      toast({ tone: 'danger', message: t('sale.saveFailed') });
    } finally {
      setIsBusy(false);
    }
  };

  const reportOf = (target: LocalShift, figures: ShiftSummary, paper?: PaperSettings) =>
    shiftReportDocument(target, figures, {
      snapshot,
      cashierName: session?.fullName ?? '',
      deviceName: device?.name ?? '',
      canViewExpected,
      ...(paper ? { paper } : {}),
    });

  /** Shows the document and queues it on the receipt printer (CASH-07, PRINT-20). */
  const showAndPrint = (
    title: string,
    kind: 'shift_report' | 'cash_movement',
    build: (paper?: PaperSettings) => PrintDocument,
  ) => {
    setPreview({ title, document: build() });
    void printOnReceiptPrinter(kind, (paper) => build(paper)).then((result) => {
      announcePrint(result, t);
    });
  };

  const counted = countTotal(counts);
  const expected = summary?.expectedCash ?? null;
  const difference = expected === null ? null : counted - expected;
  // D-47: every difference needs a note; a blind count learns there is one, not how much.
  const needsNote = difference !== null && difference !== 0;

  const open = () =>
    run(async () => {
      if (!session) {
        return;
      }
      await openShiftOnDevice(counted, { session });
      setCounts({});
      toast({ tone: 'success', message: t('shift.opened') });
    });

  const addMovement = () => {
    if (!shift || !session) {
      return;
    }
    const movement = { kind: movementKind, amount: movementAmount, reason: movementReason.trim() };
    setIsMovementOpen(false);
    approval.request(
      {
        permission: 'cash.pay_in_out',
        ...(movementKind === 'pay_out'
          ? { limit: { kind: 'maxPayOutAmount' as const, value: movementAmount } }
          : {}),
      },
      t('shift.movementApproval'),
      (approverUserId) => {
        void run(async () => {
          const next = await recordMovement(shift, { ...movement, approverUserId }, { session });
          const added = next.movements.at(-1);
          setMovementAmount(0);
          setMovementReason('');
          if (added) {
            const approver = snapshot?.staff.find((person) => person.userId === approverUserId);
            showAndPrint(
              added.kind === 'pay_in' ? t('shift.payIn') : t('shift.payOut'),
              'cash_movement',
              (paper) =>
                movementDocument(added, {
                  snapshot,
                  deviceName: device?.name ?? '',
                  approverName: approver?.fullName ?? null,
                  ...(paper ? { paper } : {}),
                }),
            );
          }
        });
      },
    );
  };

  const close = () =>
    run(async () => {
      if (!shift || !session) {
        return;
      }
      setIsConfirmOpen(false);
      const closed = await closeShiftOnDevice(
        shift,
        { counts, note: note.trim() === '' ? null : note.trim() },
        { session },
      );
      setMode('view');
      setCounts({});
      setNote('');
      const figures = await loadShiftSummary(closed);
      showAndPrint(t('shift.report'), 'shift_report', (paper) => reportOf(closed, figures, paper));
      toast({ tone: 'success', message: t('shift.closed') });
    });

  if (!isOpen) {
    return (
      <PosScreen>
        <div className="max-w-dialog-md mx-auto flex w-full flex-col gap-4 p-4">
          <h1 className="text-2xl font-bold">{t('shift.openTitle')}</h1>
          <p className="text-text-muted">{t('shift.openHint')}</p>
          <Can permission="cash.open_session" fallback={<p>{t('shift.noPermission')}</p>}>
            <Card>
              <CashCountInput denominations={DENOMINATIONS} counts={counts} onChange={setCounts} />
              <div className="mt-4 flex items-center justify-between text-xl font-bold">
                <span>{t('shift.openingFloat')}</span>
                <Money amount={counted} />
              </div>
              <div className="mt-4 flex justify-end">
                <Button variant="primary" icon="lock" loading={isBusy} onClick={() => void open()}>
                  {t('shift.open')}
                </Button>
              </div>
            </Card>
          </Can>
        </div>
      </PosScreen>
    );
  }

  return (
    <PosScreen>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 lg:flex-row">
        <section className="flex flex-1 flex-col gap-4">
          <div>
            <h1 className="text-2xl font-bold">{t('shift.title')}</h1>
            {shift.code ? (
              <DocumentCode code={shift.code} isProvisional={!isFinalCode(shift.code)} />
            ) : null}
            <p className="text-text-muted">
              {t('shift.openedBy', {
                name: shift.openedByName !== '' ? shift.openedByName : (session?.fullName ?? ''),
              })}{' '}
              · <DateTime value={shift.openedAt} />
            </p>
          </div>
          <Card>
            <dl className="grid grid-cols-2 gap-2">
              <dt className="text-text-muted">{t('shift.orders')}</dt>
              <dd className="text-right font-semibold">{summary?.orderCount ?? 0}</dd>
              <dt className="text-text-muted">{t('shift.revenue')}</dt>
              <dd className="text-right font-semibold">
                <Money amount={summary?.revenue ?? 0} />
              </dd>
              {(summary?.byMethod ?? []).map((item) => (
                <div key={item.method} className="contents">
                  <dt className="text-text-muted">{methodName(item.method, locale)}</dt>
                  <dd className="text-right">
                    <Money amount={item.amount} />
                  </dd>
                </div>
              ))}
              {(summary?.tips ?? 0) > 0 ? (
                <>
                  <dt className="text-text-muted">{t('shift.tips')}</dt>
                  <dd className="text-right">
                    <Money amount={summary?.tips ?? 0} />
                  </dd>
                </>
              ) : null}
              <dt className="text-text-muted">{t('shift.openingFloat')}</dt>
              <dd className="text-right">
                {shift.openingFloat === null ? '—' : <Money amount={shift.openingFloat} />}
              </dd>
              {(summary?.cashRefunds ?? 0) > 0 ? (
                <>
                  <dt className="text-text-muted">{t('shift.cashRefunds')}</dt>
                  <dd className="text-right">
                    <Money amount={-(summary?.cashRefunds ?? 0)} />
                  </dd>
                </>
              ) : null}
              <dt className="text-text-muted">{t('shift.payIns')}</dt>
              <dd className="text-right">
                <Money amount={summary?.payIns ?? 0} />
              </dd>
              <dt className="text-text-muted">{t('shift.payOuts')}</dt>
              <dd className="text-right">
                <Money amount={-(summary?.payOuts ?? 0)} />
              </dd>
              {canViewExpected ? (
                <>
                  <dt className="font-semibold">{t('shift.expected')}</dt>
                  <dd className="text-right font-bold">
                    {expected === null ? '—' : <Money amount={expected} />}
                  </dd>
                </>
              ) : null}
            </dl>
          </Card>
          <div className="flex flex-wrap gap-3">
            <Can permission="cash.pay_in_out">
              <Button
                icon="pay-in"
                onClick={() => {
                  setIsMovementOpen(true);
                }}
              >
                {t('shift.movement')}
              </Button>
            </Can>
            <Button
              icon="printer"
              onClick={() => {
                if (summary) {
                  showAndPrint(t('shift.report'), 'shift_report', (paper) =>
                    reportOf(shift, summary, paper),
                  );
                }
              }}
            >
              {t('shift.provisionalReport')}
            </Button>
            <OpenDrawerButton />
            <Can permission="cash.close_session">
              <DangerButton
                icon="lock"
                onClick={() => {
                  setMode('close');
                }}
              >
                {t('shift.close')}
              </DangerButton>
            </Can>
          </div>
        </section>
        {mode === 'close' ? (
          <section className="flex flex-1 flex-col gap-4">
            <h2 className="text-xl font-bold">{t('shift.closeTitle')}</h2>
            {parked.length > 0 ? (
              <div
                role="alert"
                className="bg-warning-subtle text-warning-text flex flex-col gap-2 rounded-md p-3"
              >
                <span>{t('shift.unpaidOrders', { count: String(parked.length) })}</span>
                <Can permission="cash.carry_over_orders">
                  <Button
                    size="md"
                    onClick={() => {
                      if (session) {
                        void run(async () => {
                          await carryOverOrders(shift, { session }, null);
                          toast({ tone: 'success', message: t('shift.carriedOver') });
                        });
                      }
                    }}
                  >
                    {t('shift.carryOver')}
                  </Button>
                </Can>
              </div>
            ) : null}
            <CashCountInput denominations={DENOMINATIONS} counts={counts} onChange={setCounts} />
            <dl className="grid grid-cols-2 gap-2 text-lg">
              <dt>{t('shift.counted')}</dt>
              <dd className="text-right font-bold">
                <Money amount={counted} />
              </dd>
              {canViewExpected && expected !== null ? (
                <>
                  <dt>{t('shift.expected')}</dt>
                  <dd className="text-right">
                    <Money amount={expected} />
                  </dd>
                  <dt>{t('shift.difference')}</dt>
                  <dd
                    className={
                      difference === 0 ? 'text-right' : 'text-danger-text text-right font-bold'
                    }
                  >
                    <Money amount={difference ?? 0} />
                  </dd>
                </>
              ) : null}
            </dl>
            <Input
              label={needsNote ? t('shift.noteRequired') : t('shift.note')}
              value={note}
              maxLength={300}
              onChange={setNote}
              {...(needsNote && note.trim() === '' ? { error: t('shift.noteHint') } : {})}
            />
            <div className="flex justify-end gap-3">
              <Button
                onClick={() => {
                  setMode('view');
                }}
              >
                {t('sale.cancel')}
              </Button>
              <DangerButton
                icon="lock"
                disabled={isBusy || (needsNote && note.trim() === '')}
                onClick={() => {
                  setIsConfirmOpen(true);
                }}
              >
                {t('shift.close')}
              </DangerButton>
            </div>
          </section>
        ) : null}
      </div>
      <ConfirmDialog
        open={isConfirmOpen}
        tone="danger"
        title={t('shift.closeConfirm')}
        description={t('shift.closeConfirmHint')}
        confirmLabel={t('shift.close')}
        confirmIcon="lock"
        loading={isBusy}
        onClose={() => {
          setIsConfirmOpen(false);
        }}
        onConfirm={() => void close()}
      />
      <Dialog
        open={isMovementOpen}
        onClose={() => {
          setIsMovementOpen(false);
        }}
        title={t('shift.movement')}
        size="md"
        footer={
          <>
            <Button
              onClick={() => {
                setIsMovementOpen(false);
              }}
            >
              {t('sale.cancel')}
            </Button>
            <Button
              variant="primary"
              disabled={movementAmount <= 0 || movementReason.trim() === ''}
              onClick={addMovement}
            >
              {t('shift.saveMovement')}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <SegmentedControl
            label={t('shift.movementKind')}
            value={movementKind}
            options={[
              { value: 'pay_in', label: t('shift.payIn'), icon: 'pay-in' },
              { value: 'pay_out', label: t('shift.payOut'), icon: 'pay-out' },
            ]}
            onChange={setMovementKind}
          />
          <MoneyInput
            label={t('shift.amount')}
            value={movementAmount}
            onChange={setMovementAmount}
          />
          <Input
            label={t('shift.reason')}
            value={movementReason}
            maxLength={200}
            onChange={setMovementReason}
          />
        </div>
      </Dialog>
      {preview ? (
        <Dialog
          open
          onClose={() => {
            setPreview(null);
          }}
          title={preview.title}
          size="md"
        >
          <ReceiptPreview
            paper={DEFAULT_PAPER.paper}
            text={printDocumentToText(preview.document)}
          />
        </Dialog>
      ) : null}
      {approval.dialog}
    </PosScreen>
  );
}
