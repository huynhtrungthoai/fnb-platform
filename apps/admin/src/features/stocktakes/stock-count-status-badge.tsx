import { useTranslation } from 'react-i18next';

import { Badge } from '@fnb/ui-web';

import type { StockCountStatus } from '@fnb/contract';
import type { BadgeTone, IconName } from '@fnb/ui-web';

const LOOK: Record<StockCountStatus, { tone: BadgeTone; icon: IconName }> = {
  open: { tone: 'info', icon: 'list-check' },
  closed: { tone: 'success', icon: 'check' },
  cancelled: { tone: 'neutral', icon: 'ban' },
};

/** "Đang đếm", "Đã chốt" or "Đã huỷ" (INV-40, 41). */
export function StockCountStatusBadge({ status }: { status: StockCountStatus }) {
  const { t } = useTranslation('inventory');
  return (
    <Badge tone={LOOK[status].tone} icon={LOOK[status].icon}>
      {t(`counts.status.${status}`)}
    </Badge>
  );
}
