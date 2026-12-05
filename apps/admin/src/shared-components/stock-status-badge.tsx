import { useTranslation } from 'react-i18next';

import { Badge } from '@fnb/ui-web';

import type { StockStatus } from '@fnb/contract';
import type { BadgeTone, IconName } from '@fnb/ui-web';

const LOOK: Record<StockStatus | 'inactive', { tone: BadgeTone; icon: IconName }> = {
  ok: { tone: 'success', icon: 'check' },
  low: { tone: 'warning', icon: 'triangle-alert' },
  out: { tone: 'warning', icon: 'triangle-alert' },
  negative: { tone: 'danger', icon: 'circle-alert' },
  inactive: { tone: 'neutral', icon: 'minus' },
};

export interface StockStatusBadgeProps {
  /** INV-44 status, or `inactive` for a stopped ingredient. */
  status: StockStatus | 'inactive';
}

/** Status of an ingredient's stock against its minimum: icon and words, never colour alone. */
export function StockStatusBadge({ status }: StockStatusBadgeProps) {
  const { t } = useTranslation('inventory');
  const look = LOOK[status];
  return (
    <Badge tone={look.tone} icon={look.icon}>
      {t(`stockStatus.${status}`)}
    </Badge>
  );
}
