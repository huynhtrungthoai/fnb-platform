import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Can, Dialog, Input, toast } from '@fnb/ui-pos';

import { useStore } from '../../lib/store';
import { sessionStore } from '../session/session-store';
import { openShift, shiftStore } from '../shift/shift-store';
import { recordDrawerOpening } from './print-records';
import { openCashDrawer } from './printing';

/**
 * PRINT-07: opens the drawer without a sale (`order.open_drawer`, hidden without it). The
 * cashier gives a reason; the opening is recorded on the server's audit log through the outbox
 * (D-53), so it works offline too.
 */
export function OpenDrawerButton() {
  const { t } = useTranslation('pos');
  const session = useStore(sessionStore);
  const shift = openShift(useStore(shiftStore));
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const close = () => {
    setIsOpen(false);
    setReason('');
  };

  const open = async () => {
    const text = reason.trim();
    if (!session || text === '') {
      return;
    }
    setIsBusy(true);
    try {
      const result = await openCashDrawer();
      if (!result.ok) {
        toast({ tone: 'danger', message: t('printing.noDrawer') });
        return;
      }
      await recordDrawerOpening(text, shift?.id ?? null, { actorUserId: session.userId });
      toast({ tone: 'success', message: t('printing.drawerOpened') });
      close();
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Can permission="order.open_drawer">
      <Button
        icon="wallet"
        onClick={() => {
          setIsOpen(true);
        }}
      >
        {t('printing.openDrawer')}
      </Button>
      <Dialog
        open={isOpen}
        onClose={close}
        title={t('printing.openDrawerTitle')}
        description={t('printing.openDrawerHint')}
        size="sm"
        footer={
          <>
            <Button onClick={close}>{t('printing.cancel')}</Button>
            <Button
              variant="primary"
              icon="wallet"
              loading={isBusy}
              disabled={reason.trim() === ''}
              onClick={() => {
                void open();
              }}
            >
              {t('printing.openDrawerConfirm')}
            </Button>
          </>
        }
      >
        <Input
          label={t('printing.openDrawerReason')}
          value={reason}
          maxLength={200}
          onChange={setReason}
        />
      </Dialog>
    </Can>
  );
}
