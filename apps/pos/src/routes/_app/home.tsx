import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

import { EmptyState } from '@fnb/ui-pos';

import { PosScreen } from '../../features/shell/pos-screen';

function HomePage() {
  const { t } = useTranslation('pos');
  return (
    <PosScreen>
      <EmptyState title={t('app.loading')} />
    </PosScreen>
  );
}

export const Route = createFileRoute('/_app/home')({ component: HomePage });
