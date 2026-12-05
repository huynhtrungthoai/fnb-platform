import { useTranslation } from 'react-i18next';

import { Badge } from '@fnb/ui-web';

import type { BadgeTone, IconName } from '@fnb/ui-web';

/** State of any stock document: a draft receipt, a booked document, or a reversed one. */
export type StockDocumentState = 'draft' | 'completed' | 'reversed';

const LOOK: Record<StockDocumentState, { tone: BadgeTone; icon: IconName }> = {
  draft: { tone: 'neutral', icon: 'edit' },
  completed: { tone: 'success', icon: 'check' },
  reversed: { tone: 'danger', icon: 'undo' },
};

/** "Nháp", "Hoàn tất" or "Đã đảo" with its icon (INV-21, 25). */
export function DocumentStatusBadge({ status }: { status: StockDocumentState }) {
  const { t } = useTranslation('inventory');
  return (
    <Badge tone={LOOK[status].tone} icon={LOOK[status].icon}>
      {t(`documents.status.${status}`)}
    </Badge>
  );
}
