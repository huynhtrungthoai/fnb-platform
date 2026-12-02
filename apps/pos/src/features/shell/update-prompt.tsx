import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useRegisterSW } from 'virtual:pwa-register/react';

import { Button, toast } from '@fnb/ui-pos';

/**
 * Registers the service worker (SYNC-08). A new version waits until the cashier chooses to
 * reload, so an update never interrupts a sale.
 */
export function UpdatePrompt() {
  const { t } = useTranslation('pos');
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  useEffect(() => {
    if (offlineReady) {
      toast({ tone: 'success', message: t('pwa.offlineReady') });
      setOfflineReady(false);
    }
  }, [offlineReady, setOfflineReady, t]);

  if (!needRefresh) {
    return null;
  }
  return (
    <div
      role="status"
      className="border-border bg-bg fixed right-4 bottom-4 flex items-center gap-3 rounded-md border p-3 shadow-lg"
    >
      <span>{t('pwa.newVersion')}</span>
      <Button
        size="md"
        onClick={() => {
          setNeedRefresh(false);
        }}
      >
        {t('pwa.later')}
      </Button>
      <Button size="md" variant="primary" onClick={() => void updateServiceWorker(true)}>
        {t('pwa.reload')}
      </Button>
    </div>
  );
}
