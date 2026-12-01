import { describe, expect, it } from 'vitest';

import { createApiClient } from '../create-api-client';
import { createFakeFetch, tokens } from '../test/fake-api';
import { createMemoryTokenStore } from '../token-store';

import type { BranchMenu } from '@fnb/contract';

const BRANCH = '01930000-0000-7000-8000-0000000000b1';
const SOURCE = '01930000-0000-7000-8000-0000000000b2';
const PRODUCT = '01930000-0000-7000-8000-0000000000d1';
const MENU: BranchMenu = { branchId: BRANCH, products: [], variants: [], modifiers: [] };

describe('branch menu api', () => {
  it('calls the branch menu endpoints', async () => {
    const fake = createFakeFetch(() => ({ status: 200, body: { data: MENU } }));
    const client = createApiClient({
      baseUrl: 'http://api.test',
      tokenStore: createMemoryTokenStore(tokens('a')),
      fetch: fake.fetchFn,
    });
    await client.branchMenu.get(BRANCH);
    await client.branchMenu.update(BRANCH, {
      products: [{ productId: PRODUCT, price: 39_000 }],
      variants: [],
      modifiers: [],
    });
    await client.branchMenu.markSoldOut(BRANCH, {
      productIds: [PRODUCT],
      modifierIds: [],
      until: 'manual',
    });
    await client.branchMenu.markBackInStock(BRANCH, { productIds: [PRODUCT], modifierIds: [] });
    await client.branchMenu.copy(BRANCH, {
      sourceBranchId: SOURCE,
      prices: true,
      isEnabled: false,
    });
    const base = `http://api.test/branches/${BRANCH}/menu`;
    expect(fake.requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      `GET ${base}`,
      `PATCH ${base}`,
      `POST ${base}/sold-out`,
      `POST ${base}/back-in-stock`,
      `POST ${base}/copy`,
    ]);
    expect(fake.requests[4]?.body).toEqual({
      sourceBranchId: SOURCE,
      prices: true,
      isEnabled: false,
    });
  });
});
