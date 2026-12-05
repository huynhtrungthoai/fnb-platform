import { useNavigate } from '@tanstack/react-router';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useHandOver,
  usePickupBoard,
  useRealtimeEvent,
  useRealtimeStatus,
  useSetKitchenPriority,
} from '@fnb/api-client';
import { formatTime, localize, resolveLocale } from '@fnb/i18n';
import {
  ActionBar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Menu,
  Skeleton,
  toast,
  usePermission,
} from '@fnb/ui-pos';

import { chime } from '../../lib/chime';
import { useApiErrorMessage } from '../../lib/error-message';
import { networkStore } from '../../lib/network';
import { useStore } from '../../lib/store';
import { formatElapsed, useNow } from '../../lib/use-now';
import { formatQueueNumber } from '../payment/queue-number';
import { PosScreen } from '../shell/pos-screen';
import { snapshotStore } from '../sync/snapshot-store';

import type { KitchenPriority, PickupOrder } from '@fnb/contract';
import type { BadgeTone } from '@fnb/ui-pos';

const STATE_TONES: Record<'waiting' | 'preparing' | 'overdue', BadgeTone> = {
  waiting: 'warning',
  preparing: 'accent',
  overdue: 'danger',
};

/**
 * The counter's call screen (KDS-24, M4-09; mockup `pos-orders`): orders the kitchen finished,
 * to call by number and hand out, and orders still in the kitchen with their progress. Live
 * through the socket, reloading every 10 seconds while it is down; needs the network.
 */
export function PickupPage() {
  const { t, i18n } = useTranslation('pos');
  const locale = resolveLocale(i18n.language);
  const navigate = useNavigate();
  const network = useStore(networkStore);
  const snapshot = useStore(snapshotStore);
  const board = usePickupBoard();
  const socket = useRealtimeStatus();
  // M7-09: handing over and changing priority call endpoints that need `order.create`; a kitchen
  // account (only `kitchen.view`) watches the board.
  const canServe = usePermission('order.create');
  const handOver = useHandOver();
  const priority = useSetKitchenPriority();
  const codeText = useApiErrorMessage();
  const now = useNow(1_000);
  const announced = useRef(new Set<string>());
  const timeZone = snapshot?.settings.timezone;

  const numberOf = (order: Pick<PickupOrder, 'queueNumber' | 'queuePrefix'>) => {
    const value = formatQueueNumber(order.queueNumber, order.queuePrefix);
    return value ? `#${value}` : t('pickup.noNumber');
  };

  useRealtimeEvent('order.ready', (payload) => {
    if (announced.current.has(payload.orderId)) {
      return;
    }
    announced.current.add(payload.orderId);
    chime('ready');
    toast({ tone: 'success', message: t('pickup.readyToast', { number: numberOf(payload) }) });
  });

  const footer = (
    <ActionBar
      start={
        <>
          <Button
            icon="search"
            onClick={() => {
              void navigate({ to: '/orders' });
            }}
          >
            {t('pickup.findOrders')}
          </Button>
          <span className="text-text-muted text-base">
            {t('pickup.handedToday', { count: board.data?.handedOverToday ?? 0 })}
          </span>
        </>
      }
      end={
        <Button
          variant="primary"
          icon="plus"
          onClick={() => {
            void navigate({ to: '/sale' });
          }}
        >
          {t('pickup.newOrder')}
        </Button>
      }
    />
  );

  if (network === 'offline') {
    return (
      <PosScreen actionBar={footer}>
        <EmptyState title={t('pickup.needsNetwork')} description={t('pickup.needsNetworkHint')} />
      </PosScreen>
    );
  }

  const orders = board.data?.orders ?? [];
  const ready = orders.filter((order) => order.state === 'ready');
  const cooking = orders.filter((order) => order.state !== 'ready');
  const itemsText = (order: PickupOrder) =>
    order.items
      .map((item) => `${String(item.quantity)}× ${localize(item.name, locale)}`)
      .join(' · ');
  const orderType = (order: PickupOrder) => t(`sale.orderTypes.${order.orderType}`);
  const setPriority = (order: PickupOrder, value: KitchenPriority) => {
    priority.mutate(
      { orderId: order.orderId, priority: value },
      {
        onSuccess: () => {
          toast({
            tone: 'info',
            message: t('pickup.priorityDone', {
              state: value === 'normal' ? t('pickup.normalState') : t(`pickup.priority.${value}`),
            }),
          });
        },
        onError: (error) => {
          toast({ tone: 'danger', message: codeText(error) });
        },
      },
    );
  };

  const body = board.isPending ? (
    <Skeleton shape="rect" />
  ) : board.isError ? (
    <ErrorState
      onRetry={() => {
        void board.refetch();
      }}
    />
  ) : (
    <div className="grid min-h-0 flex-1 gap-4 overflow-auto p-4 lg:grid-cols-2">
      <section aria-labelledby="ready-title" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="ready-title" className="text-xl font-bold">
            {t('pickup.readyTitle')}
          </h2>
          <span className="text-text-muted">{t('pickup.orderCount', { count: ready.length })}</span>
        </div>
        {ready.length === 0 ? (
          <EmptyState title={t('pickup.readyEmpty')} description={t('pickup.readyEmptyHint')} />
        ) : (
          ready.map((order) => {
            const number = numberOf(order);
            return (
              <Card key={order.orderId}>
                <article aria-label={number} className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-primary-text text-3xl font-extrabold tabular-nums">
                      {number}
                    </span>
                    <Badge tone="success" icon="check">
                      {t('pickup.complete')}
                    </Badge>
                    <span className="text-text-muted">{orderType(order)}</span>
                    {order.readyAt ? (
                      <span className="text-text-muted tabular-nums">
                        {t('pickup.readyAt', { time: formatTime(order.readyAt, locale, timeZone) })}
                      </span>
                    ) : null}
                  </div>
                  <span className="text-base">{itemsText(order)}</span>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      icon="bell"
                      onClick={() => {
                        chime('ready');
                        toast({ tone: 'info', message: t('pickup.calling', { number }) });
                      }}
                    >
                      {t('pickup.callAgain')}
                    </Button>
                    {canServe ? (
                      <Button
                        variant="primary"
                        icon="check"
                        disabled={handOver.isPending}
                        onClick={() => {
                          handOver.mutate(order.orderId, {
                            onSuccess: () => {
                              toast({
                                tone: 'success',
                                message: t('pickup.handedOver', { number }),
                              });
                            },
                            onError: (error) => {
                              toast({ tone: 'danger', message: codeText(error) });
                            },
                          });
                        }}
                      >
                        {t('pickup.handOver')}
                      </Button>
                    ) : null}
                  </div>
                </article>
              </Card>
            );
          })
        )}
      </section>
      <section aria-labelledby="cooking-title" className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 id="cooking-title" className="text-xl font-bold">
            {t('pickup.cookingTitle')}
          </h2>
          <span className="text-text-muted">
            {t('pickup.orderCount', { count: cooking.length })}
          </span>
        </div>
        {cooking.length === 0 ? (
          <EmptyState title={t('pickup.cookingEmpty')} />
        ) : (
          <ul className="flex flex-col gap-2">
            {cooking.map((order) => {
              const number = numberOf(order);
              const isLate =
                order.overdueAt !== null && Date.parse(order.overdueAt) <= now.getTime();
              const state = isLate
                ? 'overdue'
                : order.state === 'preparing'
                  ? 'preparing'
                  : 'waiting';
              return (
                <li
                  key={order.orderId}
                  className="border-border bg-bg flex flex-wrap items-center gap-3 rounded-md border p-3"
                >
                  <span className="min-w-20 text-2xl font-extrabold tabular-nums">{number}</span>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-text-muted">{orderType(order)}</span>
                      <Badge tone={STATE_TONES[state]} icon={isLate ? 'triangle-alert' : 'clock'}>
                        {t(`pickup.states.${state}`)}
                      </Badge>
                      {order.priority === 'normal' ? null : (
                        <Badge
                          tone={order.priority === 'rush' ? 'danger' : 'info'}
                          icon={order.priority === 'rush' ? 'zap' : 'clock'}
                        >
                          {t(`pickup.priority.${order.priority}`)}
                        </Badge>
                      )}
                    </div>
                    {order.itemsTotal > 0 ? (
                      <div className="flex items-center gap-2">
                        <span aria-hidden="true" className="flex flex-1 gap-1">
                          {Array.from({ length: order.itemsTotal }, (_, index) => (
                            <span
                              key={index}
                              className={
                                index < order.itemsDone
                                  ? 'bg-success h-2 flex-1 rounded-full'
                                  : 'bg-bg-muted h-2 flex-1 rounded-full'
                              }
                            />
                          ))}
                        </span>
                        <span className="text-text-muted text-sm tabular-nums">
                          {t('pickup.progress', { done: order.itemsDone, total: order.itemsTotal })}
                        </span>
                      </div>
                    ) : (
                      <span className="text-text-muted text-sm">{t('pickup.paperOnly')}</span>
                    )}
                  </div>
                  <span
                    className={
                      isLate
                        ? 'text-danger-text text-lg font-bold tabular-nums'
                        : 'text-text-muted text-lg font-bold tabular-nums'
                    }
                  >
                    {formatElapsed(order.sentAt, now)}
                  </span>
                  {canServe ? (
                    <Menu
                      trigger={
                        <IconButton icon="more" label={t('pickup.actions.menu', { number })} />
                      }
                      items={[
                        {
                          key: 'rush',
                          label: t('pickup.actions.rush'),
                          icon: 'zap',
                          onSelect: () => {
                            setPriority(order, 'rush');
                          },
                        },
                        {
                          key: 'later',
                          label: t('pickup.actions.later'),
                          icon: 'clock',
                          onSelect: () => {
                            setPriority(order, 'later');
                          },
                        },
                        {
                          key: 'normal',
                          label: t('pickup.actions.normal'),
                          icon: 'x',
                          onSelect: () => {
                            setPriority(order, 'normal');
                          },
                        },
                        {
                          key: 'hand-over',
                          label: t('pickup.handOver'),
                          icon: 'check',
                          onSelect: () => {
                            handOver.mutate(order.orderId, {
                              onError: (error) => {
                                toast({ tone: 'danger', message: codeText(error) });
                              },
                            });
                          },
                        },
                      ]}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );

  return (
    <PosScreen actionBar={footer}>
      {socket === 'connected' ? null : (
        <p role="status" className="bg-warning-subtle text-warning-text px-4 py-2 font-semibold">
          {t('pickup.disconnected')}
        </p>
      )}
      {body}
    </PosScreen>
  );
}
