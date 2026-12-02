import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useCreateCashAccount,
  useCreateCashCategory,
  useUpdateCashAccount,
  useUpdateCashCategory,
} from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Card,
  DataTable,
  Dialog,
  EmptyState,
  IconButton,
  Input,
  LocalizedInput,
  Money,
  SegmentedControl,
  Switch,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';

import type { CashAccount, CashCategory, CashCategoryKind, LocalizedText } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

interface AccountEdit {
  account: CashAccount | null;
}
interface CategoryEdit {
  category: CashCategory | null;
}

export interface FundsAndCategoriesProps {
  accounts: readonly CashAccount[];
  categories: readonly CashCategory[];
}

/**
 * BH4 "Quỹ và loại thu chi" (CASH-21, 22): funds of the branch and the business-wide categories.
 * Changing them needs `cashbook.manage_accounts`; drawers come with their device and system
 * categories (sale, refund, tip…) are written by the system, so neither is edited here.
 */
export function FundsAndCategories({ accounts, categories }: FundsAndCategoriesProps) {
  const { t, i18n } = useTranslation(['sales', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const canManage = usePermission('cashbook.manage_accounts');
  const updateAccount = useUpdateCashAccount();
  const updateCategory = useUpdateCashCategory();
  const [accountEdit, setAccountEdit] = useState<AccountEdit | null>(null);
  const [categoryEdit, setCategoryEdit] = useState<CategoryEdit | null>(null);
  const failed = (error: unknown) => {
    toast({ tone: 'danger', message: apiErrorMessage(error) });
  };

  const accountColumns: Column<CashAccount>[] = [
    {
      key: 'name',
      header: t('cashBook.funds.columns.name'),
      cell: (account) => <span className="font-semibold">{account.name}</span>,
    },
    {
      key: 'kind',
      header: t('cashBook.funds.columns.kind'),
      cell: (account) => t(`cashBook.funds.kinds.${account.kind}`),
    },
    {
      key: 'balance',
      header: t('cashBook.funds.columns.balance'),
      align: 'end',
      cell: (account) => <Money amount={account.balance} />,
    },
    {
      key: 'active',
      header: t('cashBook.funds.columns.active'),
      cell: (account) =>
        canManage ? (
          <Switch
            label={t('cashBook.funds.activeLabel', { name: account.name })}
            hideLabel
            checked={account.isActive}
            onChange={(isActive) => {
              updateAccount.mutate({ id: account.id, input: { isActive } }, { onError: failed });
            }}
          />
        ) : account.isActive ? (
          <Badge tone="success" icon="check">
            {t('cashBook.active')}
          </Badge>
        ) : (
          <Badge icon="ban">{t('cashBook.inactive')}</Badge>
        ),
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: t('cashBook.columns.actions'),
            align: 'end' as const,
            cell: (account: CashAccount) =>
              account.kind === 'drawer' ? null : (
                <IconButton
                  icon="edit"
                  label={t('cashBook.funds.rename', { name: account.name })}
                  onClick={() => {
                    setAccountEdit({ account });
                  }}
                />
              ),
          },
        ]
      : []),
  ];

  const categoryColumns: Column<CashCategory>[] = [
    {
      key: 'name',
      header: t('cashBook.categories.columns.name'),
      cell: (category) => (
        <span className="flex flex-col">
          <span className="font-semibold">{localize(category.name, locale)}</span>
          {category.code ? (
            <span className="text-text-muted text-xs">{t('cashBook.categories.system')}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'kind',
      header: t('cashBook.categories.columns.kind'),
      cell: (category) => t(`cashBook.categories.kinds.${category.kind}`),
    },
    {
      key: 'active',
      header: t('cashBook.categories.columns.active'),
      cell: (category) =>
        canManage && category.code === null ? (
          <Switch
            label={t('cashBook.categories.activeLabel', {
              name: localize(category.name, locale),
            })}
            hideLabel
            checked={category.isActive}
            onChange={(isActive) => {
              updateCategory.mutate({ id: category.id, input: { isActive } }, { onError: failed });
            }}
          />
        ) : category.isActive ? (
          <Badge tone="success" icon="check">
            {t('cashBook.active')}
          </Badge>
        ) : (
          <Badge icon="ban">{t('cashBook.inactive')}</Badge>
        ),
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: t('cashBook.columns.actions'),
            align: 'end' as const,
            cell: (category: CashCategory) =>
              category.code === null ? (
                <IconButton
                  icon="edit"
                  label={t('cashBook.categories.edit', { name: localize(category.name, locale) })}
                  onClick={() => {
                    setCategoryEdit({ category });
                  }}
                />
              ) : null,
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <Card
        title={t('cashBook.funds.title')}
        padding="none"
        actions={
          canManage ? (
            <Button
              icon="plus"
              onClick={() => {
                setAccountEdit({ account: null });
              }}
            >
              {t('cashBook.funds.add')}
            </Button>
          ) : undefined
        }
      >
        <DataTable
          label={t('cashBook.funds.title')}
          columns={accountColumns}
          rows={accounts}
          rowKey={(account) => account.id}
          rowTone={(account) => (account.isActive ? 'default' : 'muted')}
          empty={<EmptyState title={t('cashBook.funds.empty')} />}
        />
      </Card>
      <Card
        title={t('cashBook.categories.title')}
        padding="none"
        actions={
          canManage ? (
            <Button
              icon="plus"
              onClick={() => {
                setCategoryEdit({ category: null });
              }}
            >
              {t('cashBook.categories.add')}
            </Button>
          ) : undefined
        }
      >
        <DataTable
          label={t('cashBook.categories.title')}
          columns={categoryColumns}
          rows={categories}
          rowKey={(category) => category.id}
          rowTone={(category) => (category.isActive ? 'default' : 'muted')}
          empty={<EmptyState title={t('cashBook.categories.empty')} />}
        />
      </Card>
      {accountEdit ? (
        <AccountDialog
          account={accountEdit.account}
          onClose={() => {
            setAccountEdit(null);
          }}
        />
      ) : null}
      {categoryEdit ? (
        <CategoryDialog
          category={categoryEdit.category}
          onClose={() => {
            setCategoryEdit(null);
          }}
        />
      ) : null}
    </div>
  );
}

function AccountDialog({ account, onClose }: { account: CashAccount | null; onClose: () => void }) {
  const { t } = useTranslation(['sales', 'common']);
  const apiErrorMessage = useApiErrorMessage();
  const create = useCreateCashAccount();
  const update = useUpdateCashAccount();
  const [name, setName] = useState(account?.name ?? '');
  const [kind, setKind] = useState<'safe' | 'bank'>('safe');
  const isBlank = name.trim() === '';
  const done = () => {
    toast({ tone: 'success', message: t('cashBook.funds.saved', { name: name.trim() }) });
    onClose();
  };
  const failed = (error: unknown) => {
    toast({ tone: 'danger', message: apiErrorMessage(error) });
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={account ? t('cashBook.funds.rename', { name: account.name }) : t('cashBook.funds.add')}
      footer={
        <>
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button
            variant="primary"
            icon="check"
            disabled={isBlank}
            loading={create.isPending || update.isPending}
            onClick={() => {
              if (account) {
                update.mutate(
                  { id: account.id, input: { name: name.trim() } },
                  { onSuccess: done, onError: failed },
                );
              } else {
                create.mutate({ kind, name: name.trim() }, { onSuccess: done, onError: failed });
              }
            }}
          >
            {t('common:actions.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {account ? null : (
          <SegmentedControl
            label={t('cashBook.funds.columns.kind')}
            value={kind}
            options={[
              { value: 'safe', label: t('cashBook.funds.kinds.safe') },
              { value: 'bank', label: t('cashBook.funds.kinds.bank') },
            ]}
            onChange={setKind}
          />
        )}
        <Input
          label={t('cashBook.funds.columns.name')}
          value={name}
          maxLength={120}
          onChange={setName}
        />
      </div>
    </Dialog>
  );
}

function CategoryDialog({
  category,
  onClose,
}: {
  category: CashCategory | null;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation(['sales', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const create = useCreateCashCategory();
  const update = useUpdateCashCategory();
  const [name, setName] = useState<LocalizedText>(category?.name ?? { vi: '' });
  const [kind, setKind] = useState<CashCategoryKind>(category?.kind ?? 'expense');
  const isBlank = name.vi.trim() === '';
  const done = () => {
    toast({
      tone: 'success',
      message: t('cashBook.categories.saved', { name: localize(name, locale) }),
    });
    onClose();
  };
  const failed = (error: unknown) => {
    toast({ tone: 'danger', message: apiErrorMessage(error) });
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={
        category
          ? t('cashBook.categories.edit', { name: localize(category.name, locale) })
          : t('cashBook.categories.add')
      }
      footer={
        <>
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button
            variant="primary"
            icon="check"
            disabled={isBlank}
            loading={create.isPending || update.isPending}
            onClick={() => {
              if (category) {
                update.mutate(
                  { id: category.id, input: { name } },
                  { onSuccess: done, onError: failed },
                );
              } else {
                create.mutate({ kind, name, sortOrder: 0 }, { onSuccess: done, onError: failed });
              }
            }}
          >
            {t('common:actions.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {category ? null : (
          <SegmentedControl
            label={t('cashBook.categories.columns.kind')}
            value={kind}
            options={[
              { value: 'expense', label: t('cashBook.categories.kinds.expense') },
              { value: 'income', label: t('cashBook.categories.kinds.income') },
            ]}
            onChange={setKind}
          />
        )}
        <LocalizedInput
          label={t('cashBook.categories.columns.name')}
          value={name}
          onChange={setName}
        />
      </div>
    </Dialog>
  );
}
