import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useApproveCashSession, useCashSessionReport } from '@fnb/api-client';
import { formatDate, formatDateTime, resolveLocale } from '@fnb/i18n';
import {
  Button,
  Can,
  Card,
  ConfirmDialog,
  ErrorState,
  Icon,
  IconButton,
  Input,
  Money,
  Skeleton,
  toast,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';
import { CashSessionBadge } from './cash-session-badge';

import type { CashSessionListItem } from '@fnb/contract';
import type { ReactNode } from 'react';

function Line({
  label,
  children,
  strong = false,
}: {
  label: string;
  children: ReactNode;
  strong?: boolean;
}) {
  return (
    <div
      className={
        strong ? 'flex justify-between gap-3 py-1 font-semibold' : 'flex justify-between gap-3 py-1'
      }
    >
      <dt className={strong ? 'text-text' : 'text-text-muted'}>{label}</dt>
      <dd className="text-end">{children}</dd>
    </div>
  );
}

export interface CashSessionPanelProps {
  session: CashSessionListItem;
  onClose: () => void;
}

/**
 * BH3 side panel: the report of one session (CASH-07), the count by denomination and the
 * cashier's note; a session waiting for approval is approved and locked here (CASH-09).
 */
export function CashSessionPanel({ session, onClose }: CashSessionPanelProps) {
  const { t, i18n } = useTranslation(['sales', 'common', 'errors']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const report = useCashSessionReport(session.id);
  const approve = useApproveCashSession();
  const [note, setNote] = useState('');
  const [isConfirmOpen, setConfirmOpen] = useState(false);
  const data = report.data;
  const cashSales = data?.byMethod.find((item) => item.method === 'cash')?.amount ?? 0;
  const difference = data?.session.difference ?? null;
  const flaggedRefunds = data?.flaggedRefunds ?? [];
  // D-66: refunds to check need an acknowledgment note before the session is approved.
  const needsNote = flaggedRefunds.length > 0;

  const title = t('sessions.panelTitle', {
    date: formatDate(session.businessDate, locale),
    device: session.deviceCode ?? '—',
  });

  return (
    <Card padding="none" className="w-full shrink-0 shadow-md lg:w-112">
      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <h2 className="text-text text-base font-semibold">{session.code}</h2>
            <span className="text-text-muted text-sm">{title}</span>
            <span className="text-text-muted text-sm">
              {t('sessions.panelPeople', {
                opened: session.openedByName ?? '—',
                openedAt: formatDateTime(session.openedAt, locale),
                closed: session.closedAt
                  ? `${session.closedByName ?? '—'} · ${formatDateTime(session.closedAt, locale)}`
                  : t('sessions.stillOpen'),
              })}
            </span>
            <span>
              <CashSessionBadge status={session.status} />
            </span>
          </div>
          <IconButton icon="x" label={t('sessions.closePanel')} onClick={onClose} />
        </div>
        {report.isPending ? (
          <Skeleton shape="rect" />
        ) : report.isError || !data ? (
          <ErrorState
            onRetry={() => {
              void report.refetch();
            }}
          />
        ) : (
          <>
            <dl className="flex flex-col text-sm">
              <Line label={t('sessions.report.orders')}>{data.orderCount}</Line>
              <Line label={t('sessions.report.revenue')}>
                <Money amount={data.revenue} />
              </Line>
              {data.byMethod.map((item) => (
                <Line key={item.method} label={t(`method.${item.method}`)}>
                  <Money amount={item.amount} />
                </Line>
              ))}
              <Line label={t('sessions.report.discounts')}>
                <Money amount={data.discounts} />
              </Line>
              <Line label={t('sessions.report.voided')}>{data.voidedOrders}</Line>
              <Line label={t('sessions.report.unpaid')}>{data.unpaidOrders}</Line>
            </dl>
            <dl className="border-border flex flex-col border-t pt-2 text-sm">
              <Line label={t('sessions.report.openingFloat')}>
                <Money amount={data.session.openingFloat} />
              </Line>
              <Line label={t('sessions.report.cashSales')}>
                <Money amount={cashSales} />
              </Line>
              {data.tips > 0 ? (
                <Line label={t('sessions.report.tips')}>
                  <Money amount={data.tips} />
                </Line>
              ) : null}
              <Line label={t('sessions.report.cashRefunds')}>
                <Money amount={-data.cashRefunds} />
              </Line>
              <Line label={t('sessions.report.payIn')}>
                <Money amount={data.payIn} />
              </Line>
              <Line label={t('sessions.report.payOut')}>
                <Money amount={-data.payOut} />
              </Line>
              <Line label={t('sessions.report.expected')} strong>
                {data.expectedCash === null ? '—' : <Money amount={data.expectedCash} />}
              </Line>
              <Line label={t('sessions.report.counted')} strong>
                {data.session.countedAmount === null ? (
                  '—'
                ) : (
                  <Money amount={data.session.countedAmount} />
                )}
              </Line>
              <Line label={t('sessions.report.difference')} strong>
                {difference === null ? '—' : <Money amount={difference} />}
              </Line>
            </dl>
            {data.counts.length > 0 ? (
              <div className="flex flex-col gap-1 text-sm">
                <span className="font-semibold">{t('sessions.report.counts')}</span>
                <dl className="flex flex-col">
                  {data.counts.map((count) => (
                    <Line
                      key={count.denomination}
                      label={t('sessions.report.countLine', {
                        quantity: count.quantity,
                      })}
                    >
                      <span className="flex gap-2">
                        <Money amount={count.denomination} />
                        <span aria-hidden="true">→</span>
                        <Money amount={count.denomination * count.quantity} />
                      </span>
                    </Line>
                  ))}
                </dl>
              </div>
            ) : null}
            {data.session.closeNote ? (
              <p role="note" className="bg-warning-subtle text-warning-text rounded-md p-3 text-sm">
                {t('sessions.closeNote', { note: data.session.closeNote })}
              </p>
            ) : null}
            {data.session.approvalNote ? (
              <p className="text-text-muted text-sm">
                {t('sessions.approvalNote', {
                  name: session.approvedByName ?? '—',
                  note: data.session.approvalNote,
                })}
              </p>
            ) : null}
            {needsNote ? (
              <div
                role="alert"
                className="bg-danger-subtle text-danger-text flex flex-col gap-2 rounded-md p-3 text-sm"
              >
                <span className="flex items-center gap-2 font-semibold">
                  <Icon name="triangle-alert" size={16} />
                  {t('sessions.flaggedRefunds.title')}
                </span>
                <span>{t('sessions.flaggedRefunds.body')}</span>
                <ul className="flex flex-col gap-1">
                  {flaggedRefunds.map((refund) => (
                    <li key={refund.id} className="flex flex-col">
                      <span className="flex justify-between gap-3 font-semibold">
                        <span>
                          {t('sessions.flaggedRefunds.line', {
                            code: refund.code,
                            invoice: refund.invoiceNumber,
                          })}
                        </span>
                        <Money amount={-refund.amount} />
                      </span>
                      <span>
                        {refund.flags
                          .map((flag) => t(`errors:${flag}`, { defaultValue: flag }))
                          .join(' ')}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {session.status === 'pending_approval' ? (
              <Can permission="cash.approve_session">
                <div className="flex flex-col gap-3">
                  <Input
                    label={
                      needsNote ? t('sessions.flaggedRefunds.noteLabel') : t('sessions.approveNote')
                    }
                    value={note}
                    maxLength={300}
                    placeholder={
                      needsNote
                        ? t('sessions.flaggedRefunds.notePlaceholder')
                        : t('sessions.approveNotePlaceholder')
                    }
                    onChange={setNote}
                  />
                  <Button
                    variant="primary"
                    icon="lock"
                    disabled={needsNote && note.trim() === ''}
                    onClick={() => {
                      setConfirmOpen(true);
                    }}
                  >
                    {t('sessions.approve')}
                  </Button>
                </div>
              </Can>
            ) : null}
            {session.status === 'syncing' ? (
              <p className="text-text-muted text-sm">{t('sessions.syncingHint')}</p>
            ) : null}
          </>
        )}
      </div>
      <ConfirmDialog
        open={isConfirmOpen}
        onClose={() => {
          setConfirmOpen(false);
        }}
        title={t('sessions.confirmApprove.title')}
        description={t('sessions.confirmApprove.body')}
        confirmLabel={t('sessions.approve')}
        confirmIcon="lock"
        loading={approve.isPending}
        onConfirm={() => {
          approve.mutate(
            { id: session.id, input: { note: note.trim() === '' ? null : note.trim() } },
            {
              onSuccess: () => {
                setConfirmOpen(false);
                setNote('');
                toast({ tone: 'success', message: t('sessions.approved') });
              },
              onError: (error) => {
                setConfirmOpen(false);
                toast({ tone: 'danger', message: apiErrorMessage(error) });
              },
            },
          );
        }}
      />
    </Card>
  );
}
