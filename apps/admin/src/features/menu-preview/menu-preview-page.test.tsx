import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { setSelectedBranchId } from '../../lib/branch-store';
import { IDS, makeMe, makeMeBranch } from '../../test/fixtures';
import { errorBody, renderWithApp } from '../../test/render-app';
import { MenuPreviewPage } from './menu-preview-page';

import type { FakeRequest } from '../../test/render-app';
import type { MenuSnapshot } from '@fnb/contract';

const HOTDOG = '01930000-0000-7000-8000-0000000000c1';
const SAUCE = '01930000-0000-7000-8000-0000000000e1';
const SNAPSHOT: MenuSnapshot = {
  branchId: IDS.branchQ1,
  version: 12,
  generatedAt: '2026-12-01T02:00:00.000Z',
  categories: [
    {
      id: HOTDOG,
      parentId: null,
      name: { vi: 'Hotdog' },
      imageMediaId: null,
      color: 'red',
      sortOrder: 0,
    },
  ],
  products: [
    {
      id: '01930000-0000-7000-8000-0000000000d1',
      categoryId: HOTDOG,
      sku: null,
      name: { vi: 'Hotdog cổ điển' },
      nameSearch: 'hotdog co dien',
      description: null,
      imageMediaId: null,
      kind: 'standard',
      price: 39_000,
      unit: null,
      taxRatePercent: null,
      sortOrder: 0,
      variants: [],
      modifierGroupIds: [SAUCE],
      soldOut: { since: '2026-12-01T01:00:00.000Z', until: null },
    },
  ],
  modifierGroups: [
    {
      id: SAUCE,
      name: { vi: 'Chọn sốt' },
      minSelect: 1,
      maxSelect: 1,
      maxRepeat: 1,
      modifiers: [
        {
          id: '01930000-0000-7000-8000-0000000000f1',
          name: { vi: 'Sốt cay' },
          priceDelta: 0,
          isDefault: true,
          sortOrder: 0,
          soldOut: null,
        },
      ],
    },
  ],
  notePresets: [],
};

function api(request: FakeRequest) {
  if (request.path === '/auth/me') {
    return {
      status: 200,
      body: {
        data: makeMe({
          branches: [makeMeBranch({ id: IDS.branchQ1, code: 'Q1', name: 'Quận 1' }, ['menu.view'])],
        }),
      },
    };
  }
  if (request.path === `/branches/${IDS.branchQ1}/menu/snapshot`) {
    return { status: 200, body: { data: SNAPSHOT } };
  }
  return { status: 404, body: errorBody('NOT_FOUND') };
}

describe('MenuPreviewPage', () => {
  it('shows the snapshot of the working branch with prices, sold-out marks and options', async () => {
    setSelectedBranchId(IDS.branchQ1);
    renderWithApp(<MenuPreviewPage />, { handler: api, permissions: ['menu.view'] });
    expect(await screen.findByText(/Quận 1 · phiên bản 12/)).toBeTruthy();
    expect(screen.getByRole('tab', { name: 'Hotdog' })).toBeTruthy();
    expect(screen.getByText(/39\.000/)).toBeTruthy();
    expect(screen.getByText('Tạm hết')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Hotdog cổ điển' }));
    const dialog = await screen.findByRole('dialog', { name: 'Hotdog cổ điển' });
    expect(within(dialog).getByText('Bắt buộc · chọn 1')).toBeTruthy();
    expect(within(dialog).getByText('Sốt cay')).toBeTruthy();
  });
});
