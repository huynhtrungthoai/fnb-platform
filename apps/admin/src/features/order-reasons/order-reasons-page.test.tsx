import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { IDS, makeMe, makeMeBranch } from '../../test/fixtures';
import { renderWithApp } from '../../test/render-app';
import { OrderReasonsPage } from './order-reasons-page';

import type { FakeRequest } from '../../test/render-app';
import type { Me } from '@fnb/contract';

const SHARED = {
  id: '01930000-0000-7000-8000-0000000000d7',
  branchId: null,
  kind: 'void',
  name: { vi: 'Khách đổi ý', en: 'Customer changed their mind' },
  sortOrder: 0,
};
const OWN = {
  id: '01930000-0000-7000-8000-0000000000d8',
  branchId: IDS.branchQ1,
  kind: 'void',
  name: { vi: 'Hết bánh', en: 'Out of bread' },
  sortOrder: 1,
};

const Q1 = { id: IDS.branchQ1, code: 'Q1', name: 'Quận 1' };

/** Owner: the all-branches assignment holds the permission. */
const OWNER: Me = makeMe({
  hasAllBranches: true,
  branches: [{ ...makeMeBranch(Q1, ['order.view', 'order.manage_reasons']), isAllBranches: true }],
});
/** Branch manager of Q1 only. */
const MANAGER: Me = makeMe({
  branches: [makeMeBranch(Q1, ['order.view', 'order.manage_reasons'])],
});
const CASHIER: Me = makeMe({ branches: [makeMeBranch(Q1, ['order.view'])] });

function apiFor(me: Me) {
  return (request: FakeRequest) => {
    const path = request.path.split('?')[0] ?? '';
    if (path === '/auth/me') {
      return { status: 200, body: { data: me } };
    }
    if (path === '/order-reasons' && request.method === 'GET') {
      return { status: 200, body: { data: [SHARED, OWN] } };
    }
    if (path === '/order-reasons' && request.method === 'POST') {
      return {
        status: 201,
        body: { data: { ...SHARED, ...(request.body as object), id: SHARED.id } },
      };
    }
    return { status: 404, body: {} };
  };
}

describe('OrderReasonsPage (POS-24, M3-40)', () => {
  it('lets the owner add a reason shared by every branch', async () => {
    const { requests } = renderWithApp(<OrderReasonsPage />, {
      handler: apiFor(OWNER),
      permissions: ['order.view', 'order.manage_reasons'],
    });
    expect(await screen.findByText('Khách đổi ý')).toBeTruthy();
    const user = userEvent.setup();
    expect(await screen.findAllByRole('button', { name: /Sửa lý do/ })).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Thêm lý do' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getAllByRole('textbox')[0] ?? document.body, 'Làm đổ');
    await user.click(within(dialog).getByRole('combobox', { name: 'Áp dụng' }));
    await user.click(await screen.findByRole('option', { name: 'Mọi chi nhánh' }));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect((await screen.findAllByText('Đã lưu lý do.')).length).toBeGreaterThan(0);
    expect(requests.find((request) => request.method === 'POST')?.body).toMatchObject({
      kind: 'void',
      name: { vi: 'Làm đổ' },
      branchId: null,
    });
  });

  it('lets a branch manager edit only the branch reasons and add one for the branch', async () => {
    const { requests } = renderWithApp(<OrderReasonsPage />, {
      handler: apiFor(MANAGER),
      permissions: ['order.view', 'order.manage_reasons'],
    });
    expect(await screen.findByText('Khách đổi ý')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Sửa lý do Hết bánh' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Sửa lý do Khách đổi ý' })).toBeNull();
    const user = userEvent.setup();
    await user.click(screen.getByRole('radio', { name: 'Mọi chi nhánh' }));
    expect(screen.queryByText('Hết bánh')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Thêm lý do' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getAllByRole('textbox')[0] ?? document.body, 'Hết sốt');
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect((await screen.findAllByText('Đã lưu lý do.')).length).toBeGreaterThan(0);
    expect(requests.find((request) => request.method === 'POST')?.body).toMatchObject({
      branchId: IDS.branchQ1,
    });
  });

  it('only lists without order.manage_reasons', async () => {
    renderWithApp(<OrderReasonsPage />, {
      handler: apiFor(CASHIER),
      permissions: ['order.view'],
    });
    expect(await screen.findByText('Khách đổi ý')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thêm lý do' })).toBeNull();
  });

  it('marks a refund reason that gives unmade items back to stock (D-68)', async () => {
    const { requests } = renderWithApp(<OrderReasonsPage />, {
      handler: apiFor(OWNER),
      permissions: ['order.view', 'order.manage_reasons'],
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('radio', { name: 'Hoàn tiền' }));
    await user.click(screen.getByRole('button', { name: 'Thêm lý do' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getAllByRole('textbox')[0] ?? document.body, 'Khách đổi ý');
    await user.click(within(dialog).getByRole('switch', { name: /Tự hoàn kho món bếp chưa làm/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    expect((await screen.findAllByText('Đã lưu lý do.')).length).toBeGreaterThan(0);
    expect(requests.find((request) => request.method === 'POST')?.body).toMatchObject({
      kind: 'refund',
      returnsToStock: true,
    });
  });
});
