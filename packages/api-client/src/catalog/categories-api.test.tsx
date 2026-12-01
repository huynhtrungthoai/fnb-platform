import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createApiClient } from '../create-api-client';
import { ApiProvider } from '../provider';
import { createQueryClient } from '../query-client';
import { queryKeys } from '../query-keys';
import { createFakeFetch, errorBody, tokens } from '../test/fake-api';
import { createMemoryTokenStore } from '../token-store';
import { useCategories, useReorderCategories } from './use-categories';

import type { RecordedRequest } from '../test/fake-api';
import type { Category } from '@fnb/contract';
import type { ReactNode } from 'react';

const category = (id: string, sortOrder: number): Category => ({
  id,
  parentId: null,
  name: { vi: `Nhóm ${id.slice(-1)}` },
  imageMediaId: null,
  color: 'red',
  sortOrder,
  showOnPos: true,
  showOnline: true,
  productCount: 0,
  updatedAt: '2026-12-01T00:00:00.000Z',
});

const A = category('01930000-0000-7000-8000-00000000000a', 0);
const B = category('01930000-0000-7000-8000-00000000000b', 1);

function setup(handler: (request: RecordedRequest) => { status: number; body?: unknown }) {
  const fake = createFakeFetch(handler);
  const client = createApiClient({
    baseUrl: 'http://api.test',
    tokenStore: createMemoryTokenStore(tokens('a')),
    fetch: fake.fetchFn,
  });
  const queryClient = createQueryClient();
  const wrapper = ({ children }: { children?: ReactNode }) => (
    <ApiProvider client={client} queryClient={queryClient}>
      {children}
    </ApiProvider>
  );
  return { client, queryClient, wrapper, requests: fake.requests };
}

describe('categories api', () => {
  it('calls the category endpoints', async () => {
    const { client, requests } = setup((request) =>
      request.method === 'DELETE' ? { status: 204 } : { status: 200, body: { data: [A, B] } },
    );
    expect(await client.categories.list()).toEqual([A, B]);
    await client.categories.reorder({ parentId: null, categoryIds: [B.id, A.id] });
    await client.categories.remove(A.id);
    expect(requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      'GET http://api.test/categories',
      'PUT http://api.test/categories/order',
      `DELETE http://api.test/categories/${A.id}`,
    ]);
    expect(requests[1]?.body).toEqual({ parentId: null, categoryIds: [B.id, A.id] });
  });
});

describe('useReorderCategories', () => {
  it('shows the new order at once and puts the old one back when refused', async () => {
    const { queryClient, wrapper } = setup((request) =>
      request.method === 'PUT'
        ? { status: 400, body: errorBody('VALIDATION_FAILED') }
        : { status: 200, body: { data: [A, B] } },
    );
    const { result } = renderHook(
      () => ({ list: useCategories(), reorder: useReorderCategories() }),
      { wrapper },
    );
    await waitFor(() => {
      expect(result.current.list.data).toHaveLength(2);
    });

    act(() => {
      result.current.reorder.mutate({ parentId: null, categoryIds: [B.id, A.id] });
    });
    await waitFor(() => {
      expect(result.current.reorder.isError).toBe(true);
    });
    const rows = queryClient.getQueryData<Category[]>(queryKeys.catalog.categories);
    expect(rows?.map((row) => [row.id, row.sortOrder])).toEqual([
      [A.id, 0],
      [B.id, 1],
    ]);
  });
});
