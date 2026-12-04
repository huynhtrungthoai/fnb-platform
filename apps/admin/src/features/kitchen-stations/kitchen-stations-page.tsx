import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useDeleteKitchenStation,
  useKitchenRouting,
  useMe,
  useMenuSnapshot,
  useReplaceKitchenRoutes,
  useUpdateKitchenStation,
} from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  EmptyState,
  ErrorState,
  FormActions,
  IconButton,
  PageHeader,
  SegmentedControl,
  Select,
  Skeleton,
  toast,
  usePermission,
} from '@fnb/ui-web';

import { resolveWorkingAccess } from '../../lib/access';
import { useSelectedBranchId } from '../../lib/branch-store';
import { useApiErrorMessage } from '../../lib/form-errors';
import { draftOf, effectiveStations, INHERIT, NO_STATION, routesOf } from './routing-draft';
import { StationDialog } from './station-dialog';

import type { RoutingDraft } from './routing-draft';
import type { KitchenStation, MenuSnapshot, StationReceiveMode } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

const MODES: readonly StationReceiveMode[] = ['printer', 'screen', 'both'];

/** One row of the routing table: a category, a sub-category or a product. */
interface RoutingRow {
  id: string;
  kind: 'category' | 'child' | 'product';
  name: string;
}

/** Categories, their children, then their products, as the menu orders them. */
function routingRows(menu: MenuSnapshot, locale: ReturnType<typeof resolveLocale>): RoutingRow[] {
  const bySort = <T extends { sortOrder: number }>(a: T, b: T) => a.sortOrder - b.sortOrder;
  const rows: RoutingRow[] = [];
  const addProducts = (categoryId: string) => {
    for (const product of menu.products
      .filter((item) => item.categoryId === categoryId)
      .sort(bySort)) {
      rows.push({ id: product.id, kind: 'product', name: localize(product.name, locale) });
    }
  };
  for (const category of menu.categories.filter((item) => item.parentId === null).sort(bySort)) {
    rows.push({ id: category.id, kind: 'category', name: localize(category.name, locale) });
    addProducts(category.id);
    for (const child of menu.categories
      .filter((item) => item.parentId === category.id)
      .sort(bySort)) {
      rows.push({ id: child.id, kind: 'child', name: localize(child.name, locale) });
      addProducts(child.id);
    }
  }
  return rows;
}

/**
 * TD4 Kitchen stations and routing (KDS-01 → 03, M4-11; mockup `admin-stations`): the stations
 * of the working branch with how each receives tickets and its timers, and the routing of
 * categories and products to them. Editing needs `kitchen.manage_stations`; others only look.
 */
export function KitchenStationsPage() {
  const { t, i18n } = useTranslation(['kitchen', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const canManage = usePermission('kitchen.manage_stations');
  const working = resolveWorkingAccess(useMe().data, useSelectedBranchId()).current;
  const branchId = working?.branch.id ?? null;
  const routing = useKitchenRouting();
  const menu = useMenuSnapshot(branchId);
  const updateStation = useUpdateKitchenStation();
  const removeStation = useDeleteKitchenStation();
  const saveRoutes = useReplaceKitchenRoutes();
  const [editing, setEditing] = useState<KitchenStation | 'new' | null>(null);
  const [deleting, setDeleting] = useState<KitchenStation | null>(null);
  const [draft, setDraft] = useState<RoutingDraft>({});

  useEffect(() => {
    setDraft(draftOf(routing.data));
  }, [routing.data]);

  const stations = useMemo(() => routing.data?.stations ?? [], [routing.data]);
  const stationName = (id: string | null | undefined) => {
    const station = stations.find((item) => item.id === id);
    return station ? localize(station.name, locale) : '';
  };
  const effective = useMemo(
    () =>
      routing.data && menu.data
        ? effectiveStations(draft, routing.data, menu.data)
        : new Map<string, string | null>(),
    [draft, routing.data, menu.data],
  );
  const rows = useMemo(
    () => (menu.data ? routingRows(menu.data, locale) : []),
    [menu.data, locale],
  );
  const isDirty = JSON.stringify(draft) !== JSON.stringify(draftOf(routing.data));
  const unrouted = [...effective.values()].filter((value) => value === null).length;

  if (routing.isPending) {
    return <Skeleton shape="rect" />;
  }
  if (routing.isError) {
    return (
      <ErrorState
        onRetry={() => {
          void routing.refetch();
        }}
      />
    );
  }

  const stationOptions = stations.map((station) => ({
    value: station.id,
    label:
      localize(station.name, locale) +
      (station.isActive ? '' : ` · ${t('stations.card.inactive')}`),
  }));
  const columns: Column<RoutingRow>[] = [
    {
      key: 'target',
      header: t('stations.routing.target'),
      cell: (row) => (
        <span
          className={
            row.kind === 'category'
              ? 'text-text font-semibold'
              : row.kind === 'child'
                ? 'text-text ps-4 font-medium'
                : 'text-text-muted ps-8'
          }
        >
          {row.name}
        </span>
      ),
    },
    {
      key: 'station',
      header: t('stations.routing.station'),
      cell: (row) => (
        <Select
          label={t('stations.routing.stationOf', { name: row.name })}
          hideLabel
          disabled={!canManage}
          value={draft[row.id] ?? (row.kind === 'product' ? INHERIT : NO_STATION)}
          options={[
            {
              value: row.kind === 'product' ? INHERIT : NO_STATION,
              label:
                row.kind === 'product'
                  ? t('stations.routing.inherit')
                  : row.kind === 'child'
                    ? t('stations.routing.inheritParent')
                    : t('stations.routing.none'),
            },
            ...stationOptions,
          ]}
          onChange={(value) => {
            const next = Object.fromEntries(
              Object.entries(draft).filter(([target]) => target !== row.id),
            );
            setDraft(
              value === INHERIT || value === NO_STATION ? next : { ...next, [row.id]: value },
            );
          }}
        />
      ),
    },
    {
      key: 'result',
      header: t('stations.routing.result'),
      hideOnMobile: true,
      cell: (row) => {
        if (row.kind !== 'product') {
          return null;
        }
        const target = effective.get(row.id) ?? null;
        return target ? (
          <Badge tone="neutral" icon="flame">
            {t('stations.routing.goesTo', { station: stationName(target) })}
          </Badge>
        ) : (
          <Badge tone="warning" icon="ban">
            {t('stations.routing.goesNowhere')}
          </Badge>
        );
      },
    },
  ];

  const productCount = (stationId: string) =>
    [...effective.values()].filter((value) => value === stationId).length;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        breadcrumb={[{ label: t('stations.crumb') }, { label: t('stations.title') }]}
        title={t('stations.title')}
        description={t('stations.description', { branch: working?.branch.name ?? '' })}
        actions={
          canManage ? (
            <Button
              variant="primary"
              icon="plus"
              onClick={() => {
                setEditing('new');
              }}
            >
              {t('stations.add')}
            </Button>
          ) : undefined
        }
      />
      {canManage ? null : <p className="text-text-muted text-sm">{t('stations.readOnly')}</p>}
      {stations.length === 0 ? (
        <Card>
          <EmptyState
            title={t('stations.empty.title')}
            description={t('stations.empty.description')}
            action={
              canManage ? (
                <Button
                  icon="plus"
                  onClick={() => {
                    setEditing('new');
                  }}
                >
                  {t('stations.add')}
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {stations.map((station) => {
            const name = localize(station.name, locale);
            return (
              <Card
                key={station.id}
                title={name}
                actions={
                  canManage ? (
                    <>
                      <IconButton
                        icon="edit"
                        label={t('stations.actions.edit', { name })}
                        onClick={() => {
                          setEditing(station);
                        }}
                      />
                      <IconButton
                        icon="trash"
                        label={t('stations.actions.delete', { name })}
                        onClick={() => {
                          setDeleting(station);
                        }}
                      />
                    </>
                  ) : undefined
                }
              >
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-text-muted text-sm">
                      {t('stations.card.products', { count: productCount(station.id) })}
                    </span>
                    {station.isActive ? null : (
                      <Badge tone="neutral" icon="ban">
                        {t('stations.card.inactive')}
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-text-muted text-xs font-semibold">
                      {t('stations.card.mode')}
                    </span>
                    {canManage ? (
                      <SegmentedControl
                        label={t('stations.card.modeLabel', { name })}
                        value={station.receiveMode}
                        options={MODES.map((value) => ({
                          value,
                          label: t(`stations.modes.${value}`),
                        }))}
                        onChange={(receiveMode) => {
                          updateStation.mutate(
                            { id: station.id, input: { receiveMode } },
                            {
                              onSuccess: () => {
                                toast({
                                  tone: 'success',
                                  message: t('stations.toast.saved', { name }),
                                });
                              },
                              onError: (error) => {
                                toast({ tone: 'danger', message: apiErrorMessage(error) });
                              },
                            },
                          );
                        }}
                      />
                    ) : (
                      <span className="text-text text-sm">
                        {t(`stations.modes.${station.receiveMode}`)}
                      </span>
                    )}
                  </div>
                  <span className="text-text-muted text-sm">
                    {t('stations.card.timing', {
                      warn: station.warnMinutes,
                      over: station.overdueMinutes,
                    })}
                  </span>
                  {station.receiveMode === 'screen' ? (
                    <p
                      role="note"
                      className="bg-warning-subtle text-warning-text rounded-md p-2 text-sm"
                    >
                      {t('stations.card.screenOnly')}
                    </p>
                  ) : (
                    <p className="text-text-subtle text-xs">{t('stations.card.printers')}</p>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <Card
        title={t('stations.routing.title')}
        actions={
          unrouted > 0 ? (
            <Badge tone="warning" icon="circle-alert">
              {t('stations.routing.unrouted', { count: unrouted })}
            </Badge>
          ) : undefined
        }
        padding="none"
      >
        <p className="text-text-muted px-4 py-2 text-sm">
          {stations.length === 0
            ? t('stations.routing.noStations')
            : t('stations.routing.description')}
        </p>
        <DataTable
          label={t('stations.routing.table')}
          columns={columns}
          rows={menu.data ? rows : undefined}
          rowKey={(row) => row.id}
          loading={menu.isPending}
          error={menu.isError}
          onRetry={() => {
            void menu.refetch();
          }}
          rowTone={(row) => (row.kind === 'category' ? 'muted' : 'default')}
        />
      </Card>
      {canManage ? (
        <FormActions
          secondary={
            <Button
              disabled={!isDirty}
              onClick={() => {
                setDraft(draftOf(routing.data));
              }}
            >
              {t('stations.routing.reset')}
            </Button>
          }
          primary={
            <Button
              variant="primary"
              icon="check"
              disabled={!isDirty || !menu.data}
              loading={saveRoutes.isPending}
              onClick={() => {
                if (!menu.data) {
                  return;
                }
                const ids = new Set(stations.map((station) => station.id));
                saveRoutes.mutate(
                  { routes: routesOf(draft, menu.data, ids) },
                  {
                    onSuccess: () => {
                      toast({ tone: 'success', message: t('stations.toast.routesSaved') });
                    },
                    onError: (error) => {
                      toast({ tone: 'danger', message: apiErrorMessage(error) });
                    },
                  },
                );
              }}
            >
              {t('stations.routing.save')}
            </Button>
          }
        />
      ) : null}
      {editing ? (
        <StationDialog
          station={editing === 'new' ? null : editing}
          onClose={() => {
            setEditing(null);
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          open
          tone="danger"
          title={t('stations.confirmDelete.title', { name: localize(deleting.name, locale) })}
          description={t('stations.confirmDelete.body')}
          confirmLabel={t('stations.confirmDelete.confirm')}
          confirmIcon="trash"
          loading={removeStation.isPending}
          onClose={() => {
            setDeleting(null);
          }}
          onConfirm={() => {
            const name = localize(deleting.name, locale);
            removeStation.mutate(deleting.id, {
              onSuccess: () => {
                setDeleting(null);
                toast({ tone: 'success', message: t('stations.toast.deleted', { name }) });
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
