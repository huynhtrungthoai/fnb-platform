import { useTranslation } from 'react-i18next';

import { Icon } from './icon';

export interface OfflineBannerProps {
  /** Commands that will be sent when the network is back. */
  pendingCount?: number;
  /** Replaces the default line, for example when the offline snapshot is about to expire. */
  message?: string;
}

/** Shown under the status bar while the device is offline. Selling goes on (D-02). */
export function OfflineBanner({ pendingCount = 0, message }: OfflineBannerProps) {
  const { t } = useTranslation('common');
  return (
    <div
      role="status"
      className="bg-warning-subtle text-warning-text flex items-center gap-3 px-4 py-2 text-base font-medium"
    >
      <Icon name="wifi-off" size={20} />
      <span>
        {message ??
          (pendingCount > 0
            ? t('posUi.offline.withPending', { pending: String(pendingCount) })
            : t('posUi.offline.message'))}
      </span>
    </div>
  );
}
