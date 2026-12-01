import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { createApiClient } from '../create-api-client';
import { ApiProvider } from '../provider';
import { createQueryClient } from '../query-client';
import { createFakeFetch, tokens } from '../test/fake-api';
import { createMemoryTokenStore } from '../token-store';
import { useSaveProduct } from './use-products';

import type { RecordedRequest } from '../test/fake-api';
import type { CreateProduct, Product } from '@fnb/contract';
import type { ReactNode } from 'react';

const GROUP = '01930000-0000-7000-8000-0000000000e1';
const PRODUCT: Product = {
  id: '01930000-0000-7000-8000-0000000000d1',
  categoryId: '01930000-0000-7000-8000-0000000000c1',
  sku: null,
  name: { vi: 'Hotdog' },
  description: null,
  imageMediaId: null,
  kind: 'standard',
  price: 35_000,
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
const INPUT: CreateProduct = {
  categoryId: PRODUCT.categoryId,
  sku: null,
  name: PRODUCT.name,
  description: null,
  imageMediaId: null,
  kind: 'standard',
  price: 35_000,
  unit: null,
  taxRatePercent: null,
  variants: [],
};

function setup(handler: (request: RecordedRequest) => { status: number; body?: unknown }) {
  const fake = createFakeFetch(handler);
  const client = createApiClient({
    baseUrl: 'http://api.test/',
    tokenStore: createMemoryTokenStore(tokens('a')),
    fetch: fake.fetchFn,
  });
  const queryClient = createQueryClient();
  const wrapper = ({ children }: { children?: ReactNode }) => (
    <ApiProvider client={client} queryClient={queryClient}>
      {children}
    </ApiProvider>
  );
  return { client, wrapper, requests: fake.requests };
}

describe('product saving', () => {
  it('creates a product, then sets its modifier groups', async () => {
    const { wrapper, requests } = setup((request) => ({
      status: 200,
      body: {
        data: request.url.endsWith('/modifier-groups')
          ? { ...PRODUCT, modifierGroupIds: [GROUP] }
          : PRODUCT,
      },
    }));
    const { result } = renderHook(() => useSaveProduct(), { wrapper });
    let saved: Product | undefined;
    await act(async () => {
      saved = await result.current.mutateAsync({
        id: null,
        input: INPUT,
        modifierGroupIds: [GROUP],
      });
    });
    expect(saved?.modifierGroupIds).toEqual([GROUP]);
    expect(requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      'POST http://api.test/products',
      `PUT http://api.test/products/${PRODUCT.id}/modifier-groups`,
    ]);
    expect(requests[1]?.body).toEqual({ groupIds: [GROUP] });
  });

  it('skips the groups call when they did not change', async () => {
    const { wrapper, requests } = setup(() => ({ status: 200, body: { data: PRODUCT } }));
    const { result } = renderHook(() => useSaveProduct(), { wrapper });
    await act(async () => {
      await result.current.mutateAsync({ id: PRODUCT.id, input: INPUT, modifierGroupIds: [] });
    });
    expect(requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      `PATCH http://api.test/products/${PRODUCT.id}`,
    ]);
  });
});

describe('media api', () => {
  it('uploads the raw image typed by the file and builds image addresses', async () => {
    const media = {
      id: '01930000-0000-7000-8000-0000000000f1',
      purpose: 'user_avatar',
      contentType: 'image/webp',
      width: 10,
      height: 10,
      sizeBytes: 100,
      url: '/media/x/content',
      thumbUrl: '/media/x/content?variant=thumb',
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    const { client, requests } = setup(() => ({ status: 201, body: { data: media } }));
    const file = new Blob(['bytes'], { type: 'image/png' });
    expect((await client.media.upload(file, 'user_avatar')).id).toBe(media.id);
    expect(requests[0]?.url).toBe('http://api.test/media?purpose=user_avatar');
    expect(requests[0]?.headers['content-type']).toBe('image/png');
    expect(requests[0]?.body).toBe(file);
    expect(client.media.contentUrl(media.id, 'thumb')).toBe(
      `http://api.test/media/${media.id}/content?variant=thumb`,
    );
  });
});
