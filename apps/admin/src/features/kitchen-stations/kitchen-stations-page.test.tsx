import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { setSelectedBranchId } from '../../lib/branch-store';
import { IDS, makeMe, makeMeBranch } from '../../test/fixtures';
import { errorBody, renderWithApp } from '../../test/render-app';
import { KitchenStationsPage } from './kitchen-stations-page';

import type { FakeRequest } from '../../test/render-app';
import type { KitchenRouting, KitchenStation, MenuSnapshot } from '@fnb/contract';

const HOTDOG = '01930000-0000-7000-8000-0000000000c1';
const DRINKS = '01930000-0000-7000-8000-0000000000c2';
const CLASSIC = '01930000-0000-7000-8000-0000000000d1';
const FRIES = '01930000-0000-7000-8000-0000000000d2';
const COLA = '01930000-0000-7000-8000-0000000000d3';

const station = (id: string, vi: string, patch: Partial<KitchenStation> = {}): KitchenStation => ({
  id,
  branchId: IDS.branchQ1,
  name: { vi },
  receiveMode: 'both',
  warnMinutes: 8,
  overdueMinutes: 12,
  sortOrder: 0,
  isActive: true,
  updatedAt: '2026-12-04T00:00:00.000Z',
  ...patch,
});
const HOT = station('01930000-0000-7000-8000-0000000000a1', 'Bếp nóng');
const BAR = station('01930000-0000-7000-8000-0000000000a2', 'Bar', {
  receiveMode: 'screen',
  sortOrder: 1,
});

const product = (id: string, categoryId: string, vi: string, sortOrder: number) => ({
  id,
  categoryId,
  sku: null,
  name: { vi },
  nameSearch: vi.toLowerCase(),
  description: null,
  imageMediaId: null,
  kind: 'standard' as const,
  price: 30_000,
  unit: null,
  taxRatePercent: null,
  sortOrder,
  variants: [],
  modifierGroupIds: [],
  soldOut: null,
});

const MENU: MenuSnapshot = {
  branchId: IDS.branchQ1,
  version: 3,
  generatedAt: '2026-12-04T00:00:00.000Z',
  categories: [
    {
      id: HOTDOG,
      parentId: null,
      name: { vi: 'Hotdog' },
      imageMediaId: null,
      color: null,
      sortOrder: 0,
    },
    {
      id: DRINKS,
      parentId: null,
      name: { vi: 'Đồ uống' },
      imageMediaId: null,
      color: null,
      sortOrder: 1,
    },
  ],
  products: [
    product(CLASSIC, HOTDOG, 'Hotdog cổ điển', 0),
    product(FRIES, HOTDOG, 'Khoai tây chiên', 1),
    product(COLA, DRINKS, 'Coca-Cola lon', 0),
  ],
  modifierGroups: [],
  notePresets: [],
};

const ROUTING: KitchenRouting = {
  stations: [HOT, BAR],
  routes: [{ stationId: HOT.id, categoryId: HOTDOG, productId: null }],
};

function api(request: FakeRequest) {
  if (request.path === '/auth/me') {
    return {
      status: 200,
      body: {
        data: makeMe({
          branches: [
            makeMeBranch({ id: IDS.branchQ1, code: 'Q1', name: 'Quận 1' }, [
              'menu.view',
              'kitchen.view',
              'kitchen.manage_stations',
            ]),
          ],
        }),
      },
    };
  }
  if (request.path === `/branches/${IDS.branchQ1}/menu/snapshot`) {
    return { status: 200, body: { data: MENU } };
  }
  if (request.method === 'GET' && request.path === '/kitchen/routing') {
    return { status: 200, body: { data: ROUTING } };
  }
  if (request.method === 'PUT' && request.path === '/kitchen/routes') {
    return { status: 200, body: { data: { ...ROUTING, ...(request.body as object) } } };
  }
  return { status: 404, body: errorBody('NOT_FOUND') };
}

describe('KitchenStationsPage (M4-11)', () => {
  it('shows the stations, warns about a screen-only one and saves a product override', async () => {
    setSelectedBranchId(IDS.branchQ1);
    const { requests } = renderWithApp(<KitchenStationsPage />, {
      handler: api,
      permissions: ['menu.view', 'kitchen.view', 'kitchen.manage_stations'],
    });
    const table = await screen.findByRole('table', { name: 'Định tuyến món về trạm' });
    expect(await screen.findByText('Món về trạm: 2')).toBeTruthy();
    expect(screen.getByRole('note').textContent).toMatch(/chỉ nhận bằng màn hình/);
    expect(within(table).getAllByText('Về Bếp nóng')).toHaveLength(2);
    // The drinks category picks no station, so cola is not sent to the kitchen.
    expect(within(table).getAllByText('Không xuống bếp')).toHaveLength(2);
    expect(screen.getByText('Món chưa về trạm nào: 1')).toBeTruthy();

    const user = userEvent.setup();
    await user.click(screen.getByRole('combobox', { name: 'Trạm của Khoai tây chiên' }));
    await user.click(await screen.findByRole('option', { name: 'Bar' }));
    expect(within(table).getByText('Về Bar')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Lưu định tuyến' }));
    expect(await screen.findByText('Đã lưu định tuyến')).toBeTruthy();
    const put = requests.find((request) => request.method === 'PUT');
    expect(put?.body).toEqual({
      routes: [
        { stationId: HOT.id, categoryId: HOTDOG, productId: null },
        { stationId: BAR.id, categoryId: null, productId: FRIES },
      ],
    });
  });

  it('only shows the routing without the station permission', async () => {
    setSelectedBranchId(IDS.branchQ1);
    renderWithApp(<KitchenStationsPage />, {
      handler: api,
      permissions: ['menu.view', 'kitchen.view'],
    });
    await screen.findByRole('table', { name: 'Định tuyến món về trạm' });
    expect(screen.queryByRole('button', { name: 'Thêm trạm' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lưu định tuyến' })).toBeNull();
    expect(screen.getByText(/Bạn chỉ xem được/)).toBeTruthy();
  });
});
