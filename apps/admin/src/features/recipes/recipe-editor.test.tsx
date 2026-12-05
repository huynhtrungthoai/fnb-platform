import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { IDS, makeMe } from '../../test/fixtures';
import { renderWithApp } from '../../test/render-app';
import { RecipeEditor } from './recipe-editor';
import { RecipesPage } from './recipes-page';

import type { FakeRequest } from '../../test/render-app';
import type { Product } from '@fnb/contract';

const PRODUCT: Product = {
  id: '01930000-0000-7000-8000-000000000101',
  categoryId: '01930000-0000-7000-8000-000000000102',
  sku: 'HD-002',
  name: { vi: 'Hotdog phô mai' },
  description: null,
  imageMediaId: null,
  kind: 'standard',
  price: 45_000,
  unit: null,
  taxRatePercent: null,
  isActive: true,
  sortOrder: 0,
  variants: [],
  modifierGroupIds: [],
  atBranch: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const BUN = {
  id: '01930000-0000-7000-8000-000000000201',
  code: 'NL-002',
  name: { vi: 'Bánh mì hotdog' },
  groupId: null,
  baseUnit: { vi: 'cái' },
  minStock: 0,
  note: null,
  isActive: true,
  units: [],
  supplierIds: [],
  updatedAt: '2026-12-01T00:00:00.000Z',
};
const CHEESE = {
  ...BUN,
  id: '01930000-0000-7000-8000-000000000202',
  code: 'NL-003',
  name: { vi: 'Phô mai lát' },
  baseUnit: { vi: 'g' },
};
const VERSION = {
  id: '01930000-0000-7000-8000-000000000301',
  targetType: 'product',
  targetId: PRODUCT.id,
  version: 2,
  effectiveFrom: '2026-11-20T00:00:00.000Z',
  createdBy: null,
  note: null,
  items: [{ ingredientId: BUN.id, quantity: 1, wastePercent: 0 }],
};
const level = (ingredientId: string, avgCost: number) => ({
  ingredientId,
  code: 'X',
  name: { vi: 'x' },
  groupId: null,
  baseUnit: { vi: 'x' },
  minStock: 0,
  isActive: true,
  levels: [
    {
      branchId: IDS.branchQ1,
      quantity: 10,
      minStock: 0,
      isBranchMinStock: false,
      status: 'ok',
      avgCost,
      value: 0,
      lastMovementAt: null,
    },
  ],
});

function api(request: FakeRequest) {
  const path = request.path.split('?')[0] ?? '';
  if (path === '/auth/me') {
    return { status: 200, body: { data: makeMe() } };
  }
  if (path === `/inventory/recipes/products/${PRODUCT.id}`) {
    return {
      status: 200,
      body: { data: { productId: PRODUCT.id, product: VERSION, variants: [], modifiers: [] } },
    };
  }
  if (path === `/inventory/recipes/products/${PRODUCT.id}/cost`) {
    return {
      status: 200,
      body: {
        data: {
          productId: PRODUCT.id,
          branchId: IDS.branchQ1,
          lines: [
            {
              variantId: null,
              price: 45_000,
              cost: 2_800,
              hasRecipe: true,
              costPercent: 6.2,
              grossMargin: 42_200,
            },
          ],
          modifiers: [],
          uncostedIngredientIds: [],
        },
      },
    };
  }
  if (path === '/inventory/recipes' && request.method === 'PUT') {
    return { status: 200, body: { data: { ...VERSION, version: 3 } } };
  }
  if (path === '/inventory/recipes') {
    return {
      status: 200,
      body: {
        data: [
          {
            productId: PRODUCT.id,
            status: 'missing',
            missingVariantIds: [],
            version: 0,
            effectiveFrom: null,
          },
        ],
      },
    };
  }
  if (path === '/inventory/ingredients') {
    return { status: 200, body: { data: [BUN, CHEESE] } };
  }
  if (path === '/inventory/stock') {
    return { status: 200, body: { data: [level(BUN.id, 2800), level(CHEESE.id, 310)] } };
  }
  if (path === '/products') {
    return {
      status: 200,
      body: { data: [PRODUCT], meta: { page: 1, pageSize: 100, total: 1, totalPages: 1 } },
    };
  }
  if (path === '/modifier-groups') {
    return { status: 200, body: { data: [] } };
  }
  return { status: 404, body: {} };
}

describe('RecipeEditor (M6-12)', () => {
  it('edits the product recipe with waste and saves a new version', async () => {
    const { requests } = renderWithApp(<RecipeEditor product={PRODUCT} groups={[]} />, {
      handler: api,
      permissions: ['inventory.view', 'inventory.manage_recipes', 'inventory.view_cost'],
    });
    expect(await screen.findByText(/Phiên bản 2, hiệu lực từ/)).toBeTruthy();
    const costTable = await screen.findByRole('table', {
      name: 'Giá vốn và lãi gộp ở chi nhánh đang làm việc',
    });
    expect(await within(costTable).findByText('6,2%')).toBeTruthy();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Thêm nguyên liệu' }));
    const lines = screen.getByRole('table', { name: 'Nguyên liệu của Món' });
    const selects = within(lines).getAllByRole('combobox', { name: 'Nguyên liệu' });
    await user.click(selects[1] ?? selects[0] ?? lines);
    await user.click(await screen.findByRole('option', { name: 'Phô mai lát · NL-003' }));
    const quantities = within(lines).getAllByLabelText('Số lượng');
    await user.type(quantities[1] ?? lines, '25');
    const wastes = within(lines).getAllByLabelText('Hao hụt');
    await user.clear(wastes[1] ?? lines);
    await user.type(wastes[1] ?? lines, '2');
    // 25 g × 1.02 × 310 ₫ = 7.905 ₫
    expect(within(lines).getByText(/7\.905/)).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Lưu định lượng' }));
    expect(await screen.findByText('Đã lưu định lượng Món, phiên bản 3.')).toBeTruthy();
    const saved = requests.find((request) => request.method === 'PUT');
    expect(saved?.body).toEqual({
      targetType: 'product',
      targetId: PRODUCT.id,
      items: [
        { ingredientId: BUN.id, quantity: 1, wastePercent: 0 },
        { ingredientId: CHEESE.id, quantity: 25, wastePercent: 2 },
      ],
      note: null,
    });
  });

  it('is read-only without inventory.manage_recipes and hides costs without view_cost', async () => {
    renderWithApp(<RecipeEditor product={PRODUCT} groups={[]} />, {
      handler: api,
      permissions: ['inventory.view'],
    });
    expect(await screen.findByText(/Phiên bản 2/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lưu định lượng' })).toBeNull();
    expect(screen.queryByText('Giá vốn và lãi gộp ở chi nhánh đang làm việc')).toBeNull();
  });
});

describe('RecipesPage (M6-12)', () => {
  it('flags products sold without a recipe', async () => {
    renderWithApp(
      <RecipesPage
        filters={{ productId: '', search: '', missingOnly: true }}
        onFiltersChange={vi.fn()}
      />,
      { handler: api, permissions: ['inventory.view'] },
    );
    const table = await screen.findByRole('table', { name: 'Món và trạng thái định lượng' });
    expect(await within(table).findByText('Hotdog phô mai')).toBeTruthy();
    expect(within(table).getByText('Chưa có')).toBeTruthy();
    expect(screen.getByText(/1 món chưa có định lượng/)).toBeTruthy();
  });
});
