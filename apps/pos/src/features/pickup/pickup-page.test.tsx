import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { networkStore } from '../../lib/network';
import { id, makeSnapshot } from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { snapshotStore } from '../sync/snapshot-store';
import { PickupPage } from './pickup-page';

import type { FakeRequest } from '../../test/fake-api';
import type { PickupBoard, PickupOrder } from '@fnb/contract';

const order = (n: number, patch: Partial<PickupOrder>): PickupOrder => ({
  orderId: id(600 + n),
  queueNumber: n,
  queuePrefix: null,
  orderType: 'takeaway',
  priority: 'normal',
  state: 'waiting',
  sentAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  readyAt: null,
  overdueAt: new Date(Date.now() + 5 * 60_000).toISOString(),
  itemsDone: 0,
  itemsTotal: 2,
  items: [{ name: { vi: 'Hotdog phô mai' }, quantity: 2 }],
  ...patch,
});

let board: PickupBoard;

function api(request: FakeRequest) {
  if (request.method === 'GET' && request.path === '/kitchen/pickup') {
    return { status: 200, body: { data: board } };
  }
  if (request.method === 'POST' && request.path === `/orders/${id(635)}/hand-over`) {
    board = { orders: board.orders.slice(1), handedOverToday: 35 };
    return { status: 200, body: { data: { id: id(635), status: 'completed' } } };
  }
  return null;
}

beforeEach(() => {
  networkStore.set('online');
  snapshotStore.set(makeSnapshot());
  board = {
    handedOverToday: 34,
    orders: [
      order(35, { state: 'ready', readyAt: new Date().toISOString(), itemsDone: 2 }),
      order(38, {
        state: 'preparing',
        itemsDone: 1,
        priority: 'rush',
        overdueAt: new Date(Date.now() - 60_000).toISOString(),
      }),
      order(40, {}),
    ],
  };
});

describe('PickupPage (KDS-24, M4-09)', () => {
  it('shows ready orders to call and the kitchen progress of the others', async () => {
    await renderPage(PickupPage, {
      path: '/pickup',
      permissions: ['kitchen.view', 'order.create'],
      api,
    });
    const ready = await screen.findByRole('article', { name: '#035' });
    expect(within(ready).getByText('Đủ món')).toBeTruthy();
    expect(screen.getByText('Đã giao hôm nay: 34')).toBeTruthy();
    expect(screen.getByText('Quá giờ')).toBeTruthy();
    expect(screen.getByText('Gọi gấp')).toBeTruthy();
    expect(screen.getByText('1/2 món xong')).toBeTruthy();
    expect(screen.getByText('Chờ bếp')).toBeTruthy();
  });

  it('hands a ready order out', async () => {
    const user = userEvent.setup();
    await renderPage(PickupPage, {
      path: '/pickup',
      permissions: ['kitchen.view', 'order.create'],
      api,
    });
    const ready = await screen.findByRole('article', { name: '#035' });
    await user.click(within(ready).getByRole('button', { name: 'Đã giao cho khách' }));
    expect(await screen.findByText('Đã giao đơn #035')).toBeTruthy();
  });

  it('lets a kitchen account watch the board without serving (M7-09)', async () => {
    await renderPage(PickupPage, { path: '/pickup', permissions: ['kitchen.view'], api });
    const ready = await screen.findByRole('article', { name: '#035' });
    expect(within(ready).queryByRole('button', { name: 'Đã giao cho khách' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Thao tác/ })).toBeNull();
  });

  it('asks for the network when offline', async () => {
    networkStore.set('offline');
    await renderPage(PickupPage, { path: '/pickup', permissions: ['kitchen.view'] });
    expect(await screen.findByText('Cần mạng để xem bếp và gọi số')).toBeTruthy();
  });
});
