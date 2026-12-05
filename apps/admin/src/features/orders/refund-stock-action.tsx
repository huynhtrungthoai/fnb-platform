import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useReturnRefundToStock } from '@fnb/api-client';
import { formatDateTime, resolveLocale } from '@fnb/i18n';
import { Badge, Button, Can, ConfirmDialog, Money, Textarea, toast } from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';

import type { RefundStockState } from '@fnb/contract';

export interface RefundStockActionProps {
  /** Stock state of the refund; nothing is shown while it loads. */
  state: RefundStockState | undefined;
}

/**
 * Stock side of one refund (INV-31, 32, D-59, D-68): "Đã tự hoàn kho" when the refund reason
 * gave the unmade items back, "Đã hoàn kho" once a manager did, otherwise the "Hoàn kho" action
 * for what is left (`inventory.adjust`, confirmed as a danger action).
 */
export function RefundStockAction({ state }: RefundStockActionProps) {
  const { t, i18n } = useTranslation(['sales', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const returnToStock = useReturnRefundToStock();
  const [isConfirming, setConfirming] = useState(false);
  const [note, setNote] = useState('');
  if (!state) {
    return null;
  }
  return (
    <span className="flex flex-col items-start gap-1">
      {state.isAutoReturned ? (
        <Badge tone="success" icon="restore">
          {t('order.refunds.stock.auto')}
          {state.autoValue === null ? null : (
            <>
              {' · '}
              <Money amount={state.autoValue} />
            </>
          )}
        </Badge>
      ) : null}
      {state.isReturned ? (
        <Badge tone="success" icon="check">
          {t('order.refunds.stock.returned', {
            time: state.returnedAt ? formatDateTime(state.returnedAt, locale) : '',
          })}
          {state.value === null ? null : (
            <>
              {' · '}
              <Money amount={state.value} />
            </>
          )}
        </Badge>
      ) : null}
      {state.canReturn ? (
        <>
          <span className="text-text-muted text-xs">
            {state.hasUnservedItems && !state.isAutoReturned
              ? t('order.refunds.stock.unservedHint')
              : t('order.refunds.stock.wasteHint')}
          </span>
          <Can permission="inventory.adjust">
            <Button
              size="sm"
              icon="restore"
              onClick={() => {
                setConfirming(true);
              }}
            >
              {t('order.refunds.stock.action')}
            </Button>
          </Can>
        </>
      ) : null}
      <ConfirmDialog
        open={isConfirming}
        tone="danger"
        title={t('order.refunds.stock.confirmTitle', { code: state.refundCode })}
        description={t('order.refunds.stock.confirmBody')}
        confirmLabel={t('order.refunds.stock.action')}
        confirmIcon="restore"
        loading={returnToStock.isPending}
        onClose={() => {
          setConfirming(false);
        }}
        onConfirm={() => {
          returnToStock.mutate(
            { refundId: state.refundId, note: note.trim() === '' ? null : note.trim() },
            {
              onSuccess: () => {
                setConfirming(false);
                toast({
                  tone: 'success',
                  message: t('order.refunds.stock.done', { code: state.refundCode }),
                });
              },
              onError: (error) => {
                setConfirming(false);
                toast({ tone: 'danger', message: apiErrorMessage(error) });
              },
            },
          );
        }}
      >
        <Textarea
          label={t('order.refunds.stock.note')}
          value={note}
          maxLength={300}
          onChange={setNote}
        />
      </ConfirmDialog>
    </span>
  );
}
