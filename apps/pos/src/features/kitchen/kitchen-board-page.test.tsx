import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';

import { networkStore } from '../../lib/network';
import { DEVICE, IDS, id, makeSnapshot } from '../../test/fixtures';
import { renderPage } from '../../test/render-page';
import { deviceStore } from '../device/device-store';
import { snapshotStore } from '../sync/snapshot-store';
import { KitchenBoardPage } from './kitchen-board-page';
import { itemTotals, nextItemStatus, ticketTiming, ticketTone } from './ticket-view';

import type { FakeRequest } from '../../test/fake-api';
import type { KitchenStation, KitchenTicket } from '@fnb/contract';

const HOT = id(700);
const BAR = id(701);
const PAPER = id(702);

const station = (
  stationId: string,
  vi: string,
  patch: Partial<KitchenStation> = {},
): KitchenStation => ({
  id: stationId,
  branchId: IDS.branch,
  name: { vi },
  receiveMode: 'both',
  warnMinutes: 8,
  overdueMinutes: 12,
  sortOrder: 0,
  isActive: true,
  updatedAt: '2026-12-04T00:00:00.000Z',
  ...patch,
});

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const ticket = (
  n: number,
  stationId: string,
  patch: Partial<KitchenTicket> = {},
): KitchenTicket => ({
  id: id(800 + n),
  branchId: IDS.branch,
  orderId: id(900 + n),
  stationId,
  kind: 'order',
  voidsTicketId: null,
  status: 'waiting',
  priority: 'normal',
  queueNumber: n,
  queuePrefix: null,
  orderType: 'dine_in',
  businessDate: '2026-12-04',
  sentAt: minutesAgo(2),
  startedAt: null,
  doneAt: null,
  items: [
    {
      id: id(1000 + n),
      orderItemId: id(1100 + n),
      productId: IDS.hotdog,
      name: { vi: 'Hotdog phô mai' },
      variantName: null,
      modifiers: [{ name: { vi: 'Sốt cay' }, quantity: 1 }],
      note: 'Không hành',
      quantity: 2,
      cancelledQuantity: 0,
      status: 'waiting',
    },
  ],
  ...patch,
});

let tickets: KitchenTicket[];
let requests: FakeRequest[];

function api(request: FakeRequest) {
  requests.push(request);
  if (request.method === 'GET' && request.path.startsWith('/kitchen/tickets')) {
    return { status: 200, body: { data: tickets } };
  }
  if (request.method === 'POST' && request.path.startsWith('/kitchen/tickets/')) {
    return { status: 200, body: { data: tickets[0] } };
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
          station(HOT, 'Bếp nóng'),
          station(BAR, 'Bar', { receiveMode: 'screen', sortOrder: 1 }),
          station(PAPER, 'Bếp nguội', { receiveMode: 'printer' }),
        ],
        routes: [],
      },
    }),
  );
  tickets = [
    ticket(38, HOT, { sentAt: minutesAgo(14) }),
    ticket(39, BAR, { priority: 'rush' }),
    ticket(40, PAPER),
  ];
});

describe('KitchenBoardPage (KDS-20 → 22, M4-15)', () => {
  it('shows the screen stations only, colours late tickets and filters by station', async () => {
    const user = userEvent.setup();
    await renderPage(KitchenBoardPage, {
      path: '/kitchen',
      permissions: ['kitchen.view', 'kitchen.update'],
      api,
    });
    const late = await screen.findByRole('article', { name: 'Phiếu #038, Quá giờ' });
    expect(within(late).getByText('Ghi chú: Không hành')).toBeTruthy();
    expect(within(late).getByText('Sốt cay')).toBeTruthy();
    expect(screen.getByRole('article', { name: 'Phiếu #039, Chờ' })).toBeTruthy();
    expect(screen.getByText('Gọi gấp')).toBeTruthy();
    expect(screen.queryByRole('article', { name: /#040/ })).toBeNull();
    expect(screen.queryByRole('tab', { name: /Bếp nguội/ })).toBeNull();

    await user.click(screen.getByRole('tab', { name: /Bar/ }));
    expect(screen.queryByRole('article', { name: /#038/ })).toBeNull();
    const bar = screen.getByRole('article', { name: /#039/ });
    await user.click(within(bar).getByRole('button', { name: 'Bắt đầu làm' }));
    await user.click(within(bar).getByRole('button', { name: '2 Hotdog phô mai, chờ' }));
    const posts = requests
      .filter((request) => request.method === 'POST')
      .map((request) => request.path);
    expect(posts).toEqual([
      `/kitchen/tickets/${id(839)}/start`,
      `/kitchen/tickets/${id(839)}/items/${id(1039)}/status`,
    ]);
  });

  it('is read only without the kitchen update permission', async () => {
    await renderPage(KitchenBoardPage, { path: '/kitchen', permissions: ['kitchen.view'], api });
    await screen.findByRole('article', { name: /#038/ });
    expect(screen.queryByRole('button', { name: 'Bắt đầu làm' })).toBeNull();
    expect(screen.getByText(/Chỉ xem/)).toBeTruthy();
  });
});

describe('ticket view rules', () => {
  it('turns a ticket amber then red by its station, and cycles a line', () => {
    const hot = station(HOT, 'Bếp nóng');
    const now = new Date();
    expect(ticketTiming({ sentAt: minutesAgo(5) }, hot, now)).toBe('ok');
    expect(ticketTiming({ sentAt: minutesAgo(9) }, hot, now)).toBe('warn');
    expect(ticketTiming({ sentAt: minutesAgo(13) }, hot, now)).toBe('late');
    const started = ticket(1, HOT);
    expect(ticketTone(started, 'ok')).toBe('waiting');
    expect(
      ticketTone(
        { ...started, items: started.items.map((item) => ({ ...item, status: 'done' })) },
        'warn',
      ),
    ).toBe('preparing');
    expect((['waiting', 'preparing', 'done'] as const).map(nextItemStatus)).toEqual([
      'preparing',
      'done',
      'waiting',
    ]);
  });

  it('sums what is left to make by name and options (KDS-23)', () => {
    const totals = itemTotals(
      [
        ticket(1, HOT),
        ticket(2, HOT, {
          items: ticket(2, HOT).items.map((item) => ({ ...item, cancelledQuantity: 1 })),
        }),
      ],
      'vi',
    );
    expect(totals).toEqual([{ name: 'Hotdog phô mai · Sốt cay', quantity: 3 }]);
  });
});
