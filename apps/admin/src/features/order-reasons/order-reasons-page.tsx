import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useCreateOrderReason,
  useDeleteOrderReason,
  useMe,
  useOrderReasons,
  useUpdateOrderReason,
} from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  ConfirmDialog,
  DataTable,
  Dialog,
  EmptyState,
  IconButton,
  LocalizedInput,
  PageHeader,
  SegmentedControl,
  Select,
  Switch,
  toast,
} from '@fnb/ui-web';

import { resolveWorkingAccess } from '../../lib/access';
import { useSelectedBranchId } from '../../lib/branch-store';
import { useApiErrorMessage } from '../../lib/form-errors';

import type { LocalizedText, Me, OrderReason, ReasonKind } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

const KINDS: readonly ReasonKind[] = ['void', 'discount', 'refund'];
const CODE = 'order.manage_reasons';
/** Value of the scope picker for a reason shared by every branch. */
const SHARED = 'shared';

type ScopeFilter = 'all' | 'shared' | 'branch';

/**
 * Where the caller may manage reasons (M3-40, D-57): the shared ones need `order.manage_reasons`
 * from the all-branches assignment, a branch's own ones need it at that branch. The API checks
 * the same rule.
 */
export function reasonReach(me: Me | null | undefined): {
  canManageShared: boolean;
  branchIds: ReadonlySet<string>;
} {
  const branches = me?.branches ?? [];
  return {
    canManageShared: branches.some(
      (entry) => entry.isAllBranches && entry.permissions.includes(CODE),
    ),
    branchIds: new Set(
      branches.filter((entry) => entry.permissions.includes(CODE)).map((entry) => entry.branch.id),
    ),
  };
}

/**
 * Reasons for voids, discounts and refunds (POS-24, M3-29, M3-40): the shared ones and the
 * working branch's own, filtered by scope. The POS offers them in its dialogs (from the snapshot)
 * next to a typed reason. A branch manager edits their branch's reasons, the shared ones need
 * an all-branches grant; deleting keeps old orders' text.
 */
export function OrderReasonsPage() {
  const { t, i18n } = useTranslation(['sales', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const me = useMe().data;
  const access = resolveWorkingAccess(me, useSelectedBranchId());
  const working = access.current;
  const reach = reasonReach(me);
  const canManage = reach.canManageShared || reach.branchIds.size > 0;
  const canManageReason = (reason: OrderReason) =>
    reason.branchId === null ? reach.canManageShared : reach.branchIds.has(reason.branchId);
  const [kind, setKind] = useState<ReasonKind>('void');
  const [scope, setScope] = useState<ScopeFilter>('all');
  const reasons = useOrderReasons(kind);
  const rows = (reasons.data ?? []).filter((reason) =>
    scope === 'all'
      ? true
      : scope === 'shared'
        ? reason.branchId === null
        : reason.branchId !== null,
  );
  const remove = useDeleteOrderReason();
  const [editing, setEditing] = useState<OrderReason | 'new' | null>(null);
  const [deleting, setDeleting] = useState<OrderReason | null>(null);

  const columns: Column<OrderReason>[] = [
    {
      key: 'name',
      header: t('reasons.columns.name'),
      cell: (reason) => (
        <span className="flex flex-col">
          <span className="font-semibold">{reason.name.vi}</span>
          <span className="text-text-muted text-xs">
            {reason.name.en ?? t('reasons.missingEn')}
          </span>
        </span>
      ),
    },
    {
      key: 'scope',
      header: t('reasons.columns.scope'),
      cell: (reason) =>
        reason.branchId ? (
          <Badge icon="store">
            {t('reasons.thisBranch', { branch: working?.branch.name ?? '' })}
          </Badge>
        ) : (
          <Badge tone="info" icon="check">
            {t('reasons.everyBranch')}
          </Badge>
        ),
    },
    ...(kind === 'refund'
      ? [
          {
            key: 'stock',
            header: t('reasons.columns.stock'),
            cell: (reason: OrderReason) =>
              reason.returnsToStock ? (
                <Badge tone="success" icon="restore">
                  {t('reasons.returnsToStock')}
                </Badge>
              ) : (
                <span className="text-text-muted text-sm">{t('reasons.keepsWaste')}</span>
              ),
          },
        ]
      : []),
    ...(canManage
      ? [
          {
            key: 'actions',
            header: t('reasons.columns.actions'),
            align: 'end' as const,
            cell: (reason: OrderReason) =>
              canManageReason(reason) ? (
                <span className="flex justify-end gap-1">
                  <IconButton
                    icon="edit"
                    label={t('reasons.edit', { name: localize(reason.name, locale) })}
                    onClick={() => {
                      setEditing(reason);
                    }}
                  />
                  <IconButton
                    icon="trash"
                    label={t('reasons.delete', { name: localize(reason.name, locale) })}
                    onClick={() => {
                      setDeleting(reason);
                    }}
                  />
                </span>
              ) : null,
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('crumb') }, { label: t('reasons.title') }]}
        title={t('reasons.title')}
        description={t('reasons.description')}
        actions={
          canManage ? (
            <Button
              variant="primary"
              icon="plus"
              onClick={() => {
                setEditing('new');
              }}
            >
              {t('reasons.add')}
            </Button>
          ) : undefined
        }
      />
      <div className="flex flex-wrap gap-3">
        <SegmentedControl
          label={t('reasons.kindLabel')}
          value={kind}
          options={KINDS.map((value) => ({ value, label: t(`reasons.kinds.${value}`) }))}
          onChange={setKind}
        />
        <SegmentedControl
          label={t('reasons.scopeFilter')}
          value={scope}
          options={[
            { value: 'all', label: t('reasons.scopes.all') },
            { value: 'shared', label: t('reasons.everyBranch') },
            {
              value: 'branch',
              label: t('reasons.thisBranch', { branch: working?.branch.name ?? '' }),
            },
          ]}
          onChange={setScope}
        />
      </div>
      <DataTable
        label={t('reasons.listLabel', { kind: t(`reasons.kinds.${kind}`) })}
        columns={columns}
        rows={reasons.data ? rows : undefined}
        rowKey={(reason) => reason.id}
        loading={reasons.isPending}
        error={reasons.isError}
        onRetry={() => {
          void reasons.refetch();
        }}
        empty={<EmptyState title={t('reasons.empty')} />}
      />
      {editing ? (
        <ReasonDialog
          kind={kind}
          reason={editing === 'new' ? null : editing}
          workingBranchId={working?.branch.id ?? null}
          scopes={[
            ...(reach.canManageShared ? [{ value: SHARED, label: t('reasons.everyBranch') }] : []),
            ...access.branches
              .filter((entry) => reach.branchIds.has(entry.branch.id))
              .map((entry) => ({
                value: entry.branch.id,
                label: t('reasons.thisBranch', { branch: entry.branch.name }),
              })),
          ]}
          onClose={() => {
            setEditing(null);
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          open
          tone="danger"
          title={t('reasons.confirmDelete.title', { name: localize(deleting.name, locale) })}
          description={t('reasons.confirmDelete.body')}
          confirmLabel={t('reasons.confirmDelete.confirm')}
          confirmIcon="trash"
          loading={remove.isPending}
          onClose={() => {
            setDeleting(null);
          }}
          onConfirm={() => {
            remove.mutate(deleting.id, {
              onSuccess: () => {
                setDeleting(null);
                toast({ tone: 'success', message: t('reasons.deleted') });
              },
              onError: (error) => {
                setDeleting(null);
                toast({ tone: 'danger', message: apiErrorMessage(error) });
              },
            });
          }}
        />
      ) : null}
    </div>
  );
}

interface ReasonDialogProps {
  kind: ReasonKind;
  reason: OrderReason | null;
  workingBranchId: string | null;
  /** Where the caller may add a reason: shared (`SHARED`) and the branches they manage. */
  scopes: readonly { value: string; label: string }[];
  onClose: () => void;
}

function ReasonDialog({ kind, reason, workingBranchId, scopes, onClose }: ReasonDialogProps) {
  const { t } = useTranslation(['sales', 'common']);
  const apiErrorMessage = useApiErrorMessage();
  const create = useCreateOrderReason();
  const update = useUpdateOrderReason();
  const [name, setName] = useState<LocalizedText>(reason?.name ?? { vi: '' });
  const [returnsToStock, setReturnsToStock] = useState(reason?.returnsToStock ?? false);
  const [scope, setScope] = useState<string>(
    scopes.find((option) => option.value === workingBranchId)?.value ?? scopes[0]?.value ?? '',
  );
  const done = () => {
    toast({ tone: 'success', message: t('reasons.saved') });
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
        reason
          ? t('reasons.editTitle')
          : t('reasons.addTitle', { kind: t(`reasons.kinds.${kind}`) })
      }
      footer={
        <>
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button
            variant="primary"
            icon="check"
            disabled={name.vi.trim() === '' || (!reason && scope === '')}
            loading={create.isPending || update.isPending}
            onClick={() => {
              if (reason) {
                update.mutate(
                  {
                    id: reason.id,
                    input: { name, ...(kind === 'refund' ? { returnsToStock } : {}) },
                  },
                  { onSuccess: done, onError: failed },
                );
              } else {
                create.mutate(
                  {
                    kind,
                    name,
                    returnsToStock: kind === 'refund' && returnsToStock,
                    branchId: scope === SHARED ? null : scope,
                  },
                  { onSuccess: done, onError: failed },
                );
              }
            }}
          >
            {t('common:actions.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <LocalizedInput label={t('reasons.columns.name')} value={name} onChange={setName} />
        {kind === 'refund' ? (
          <Switch
            checked={returnsToStock}
            onChange={setReturnsToStock}
            label={t('reasons.returnsToStockLabel')}
            description={t('reasons.returnsToStockHint')}
          />
        ) : null}
        {reason ? null : (
          <Select
            label={t('reasons.columns.scope')}
            options={scopes}
            value={scope}
            onChange={setScope}
            {...(scope !== SHARED && scope !== workingBranchId
              ? { hint: t('reasons.otherBranchHint') }
              : {})}
          />
        )}
      </div>
    </Dialog>
  );
}
