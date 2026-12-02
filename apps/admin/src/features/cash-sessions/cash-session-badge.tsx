import { useTranslation } from 'react-i18next';

import { Badge } from '@fnb/ui-web';

import type { CashSessionStatus } from '@fnb/contract';
import type { BadgeTone, IconName } from '@fnb/ui-web';

const STATUS: Record<CashSessionStatus, { tone: BadgeTone; icon: IconName }> = {
  open: { tone: 'primary', icon: 'wallet' },
  syncing: { tone: 'info', icon: 'retry' },
  pending_approval: { tone: 'warning', icon: 'clock' },
  approved: { tone: 'success', icon: 'check' },
};

/** State of a cashier session (14: open → syncing → pending approval → approved). */
export function CashSessionBadge({ status }: { status: CashSessionStatus }) {
  const { t } = useTranslation('sales');
  return (
    <Badge tone={STATUS[status].tone} icon={STATUS[status].icon}>
      {t(`sessions.status.${status}`)}
    </Badge>
  );
}
