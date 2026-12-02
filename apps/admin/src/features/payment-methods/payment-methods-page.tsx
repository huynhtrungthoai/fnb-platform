import { useTranslation } from 'react-i18next';

import { useCashAccounts, useMe, usePaymentMethods, useUpdatePaymentMethod } from '@fnb/api-client';
import {
  Card,
  DataTable,
  EmptyState,
  PageHeader,
  Select,
  Switch,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { resolveWorkingAccess } from '../../lib/access';
import { useSelectedBranchId } from '../../lib/branch-store';
import { useApiErrorMessage } from '../../lib/form-errors';

import type { BranchPaymentMethod } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

const DEFAULT_FUND = 'default';

/**
 * BH5 Payments, the methods part (PAY-01, 02; M3-29): each method on or off at the working
 * branch and the fund its money goes to. Cash always goes to the drawer of the session. The QR
 * gateway, reconciliation and transfer refunds come with M5. Needs `payment.manage_methods`.
 */
export function PaymentMethodsPage() {
  const { t } = useTranslation(['sales', 'common']);
  const apiErrorMessage = useApiErrorMessage();
  const working = resolveWorkingAccess(useMe().data, useSelectedBranchId()).current;
  const methods = usePaymentMethods();
  const canSeeFunds = usePermission('cashbook.view');
  const accounts = useCashAccounts({ enabled: canSeeFunds });
  const update = useUpdatePaymentMethod();
  const funds = (accounts.data ?? []).filter(
    (account) => account.kind !== 'drawer' && account.isActive,
  );
  const save = (row: BranchPaymentMethod, patch: Partial<BranchPaymentMethod>) => {
    update.mutate(
      {
        method: row.method,
        input: {
          isEnabled: patch.isEnabled ?? row.isEnabled,
          cashAccountId:
            patch.cashAccountId === undefined ? row.cashAccountId : patch.cashAccountId,
        },
      },
      {
        onSuccess: () => {
          toast({
            tone: 'success',
            message: t('payments.saved', { method: t(`method.${row.method}`) }),
          });
        },
        onError: (error) => {
          toast({ tone: 'danger', message: apiErrorMessage(error) });
        },
      },
    );
  };

  const columns: Column<BranchPaymentMethod>[] = [
    {
      key: 'method',
      header: t('payments.columns.method'),
      cell: (row) => (
        <span className="flex flex-col">
          <span className="font-semibold">{t(`method.${row.method}`)}</span>
          <span className="text-text-muted text-xs">{t(`payments.notes.${row.method}`)}</span>
        </span>
      ),
    },
    {
      key: 'fund',
      header: t('payments.columns.fund'),
      cell: (row) =>
        row.method === 'cash' ? (
          t('payments.drawerFund')
        ) : (
          <Select
            label={t('payments.fundLabel', { method: t(`method.${row.method}`) })}
            hideLabel
            disabled={!canSeeFunds}
            options={[
              { value: DEFAULT_FUND, label: t('payments.defaultFund') },
              ...funds.map((account) => ({ value: account.id, label: account.name })),
            ]}
            value={row.cashAccountId ?? DEFAULT_FUND}
            onChange={(value) => {
              save(row, { cashAccountId: value === DEFAULT_FUND ? null : value });
            }}
          />
        ),
    },
    {
      key: 'enabled',
      header: t('payments.columns.enabled', { branch: working?.branch.name ?? '' }),
      cell: (row) => (
        <Switch
          label={t('payments.enabledLabel', { method: t(`method.${row.method}`) })}
          hideLabel
          checked={row.isEnabled}
          onChange={(isEnabled) => {
            save(row, { isEnabled });
          }}
        />
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('crumb') }, { label: t('payments.title') }]}
        title={t('payments.title')}
        description={t('payments.description', { branch: working?.branch.name ?? '' })}
      />
      <Card title={t('payments.methodsTitle')} padding="none">
        <DataTable
          label={t('payments.methodsTitle')}
          columns={columns}
          rows={methods.data}
          rowKey={(row) => row.method}
          loading={methods.isPending}
          error={methods.isError}
          onRetry={() => {
            void methods.refetch();
          }}
          rowTone={(row) => (row.isEnabled ? 'default' : 'muted')}
          empty={<EmptyState title={t('payments.empty')} />}
        />
      </Card>
      <Card title={t('payments.laterTitle')}>
        <p className="text-text-muted text-sm">{t('payments.later')}</p>
      </Card>
    </div>
  );
}
