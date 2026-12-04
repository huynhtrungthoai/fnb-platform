import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { networkStore } from '../../lib/network';
import { DEVICE, IDS, id, makeSnapshot, MENU } from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { deviceStore } from '../device/device-store';
import { snapshotStore } from '../sync/snapshot-store';
import { KitchenBoardPage } from './kitchen-board-page';
import { KitchenHistoryPage } from './kitchen-history-page';

import type { FakeRequest } from '../../test/fake-api';
import type { KitchenTicket } from '@fnb/contract';

const HOT = id(700);

const done: KitchenTicket = {
  id: id(836),
  branchId: IDS.branch,
  orderId: id(936),
  stationId: HOT,
  kind: 'order',
  voidsTicketId: null,
  status: 'done',
  priority: 'normal',
  queueNumber: 36,
  queuePrefix: null,
  orderType: 'takeaway',
  businessDate: '2026-12-04',
  sentAt: new Date(Date.now() - 20 * 60_000).toISOString(),
  startedAt: null,
  doneAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  items: [
    {
      id: id(1036),
      orderItemId: id(1136),
      productId: IDS.hotdog,
      name: { vi: 'Hotdog phô mai' },
      variantName: null,
      modifiers: [],
      note: null,
      quantity: 2,
      cancelledQuantity: 0,
      status: 'done',
    },
  ],
};

let requests: FakeRequest[];

function api(request: FakeRequest) {
  requests.push(request);
  if (request.method === 'GET' && request.path.startsWith('/kitchen/tickets?state=done')) {
    return { status: 200, body: { data: [done] } };
  }
  if (request.method === 'GET' && request.path.startsWith('/kitchen/tickets')) {
    return { status: 200, body: { data: [] } };
  }
  if (request.method === 'POST' && request.path === `/kitchen/tickets/${id(836)}/undo`) {
    return { status: 200, body: { data: { ...done, status: 'preparing', doneAt: null } } };
  }
  if (request.path === `/branches/${IDS.branch}/menu/snapshot`) {
    return { status: 200, body: { data: MENU } };
  }
  if (request.method === 'POST' && request.path === `/branches/${IDS.branch}/menu/sold-out`) {
    return { status: 200, body: { data: { branchId: IDS.branch, items: [] } } };
  }
  return null;
}

beforeEach(() => {
  requests = [];
  networkStore.set('online');
  deviceStore.set({ ...DEVICE, kind: 'kds' });
  snapshotStore.set(
    makeSnapshot({
      kitchen: {
        stations: [
          {
            id: HOT,
            branchId: IDS.branch,
            name: { vi: 'Bếp nóng' },
            receiveMode: 'both',
            warnMinutes: 8,
            overdueMinutes: 12,
            sortOrder: 0,
            isActive: true,
            updatedAt: '2026-12-04T00:00:00.000Z',
          },
        ],
        routes: [{ stationId: HOT, categoryId: IDS.category, productId: null }],
      },
    }),
  );
});

describe('KitchenHistoryPage (KDS-25, M4-16)', () => {
  it('lists finished tickets, flags late ones and puts one back on the board', async () => {
    const user = userEvent.setup();
    await renderPage(KitchenHistoryPage, {
      path: '/kitchen/history',
      permissions: ['kitchen.view', 'kitchen.update'],
      api,
    });
    const card = await screen.findByRole('article', { name: 'Phiếu #036 đã xong' });
    expect(within(card).getAllByText('Xong · quá giờ').length).toBeGreaterThan(0);
    await user.click(within(card).getByRole('button', { name: 'Hoàn tác' }));
    expect(await screen.findByText(/Đã đưa phiếu #036 về bảng/)).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: '15 phút' }));
    expect(requests.some((request) => request.path.includes('since='))).toBe(true);
  });
});

describe('KitchenBoardPage totals and sold out (KDS-23, 26, M4-16)', () => {
  it('marks a product of the shown stations sold out from the kitchen', async () => {
    const user = userEvent.setup();
    await renderPage(KitchenBoardPage, {
      path: '/kitchen',
      permissions: ['kitchen.view', 'menu.availability'],
      api,
    });
    expect(await screen.findByText('Không còn món nào cần làm')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Báo tạm hết món' }));
    const dialog = await screen.findByRole('dialog', { name: 'Báo tạm hết món' });
    const name = MENU.products.find((product) => product.id === IDS.hotdog)?.name.vi ?? '';
    await user.click(await within(dialog).findByRole('button', { name: `Báo hết ${name}` }));
    const post = requests.find((request) => request.path.endsWith('/menu/sold-out'));
    expect(post?.body).toEqual({
      productIds: [IDS.hotdog],
      modifierIds: [],
      until: 'next_business_day',
    });
  });
});
