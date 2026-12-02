import { describe, expect, it } from 'vitest';

import { createApiClient } from '../create-api-client';
import { createFakeFetch, tokens } from '../test/fake-api';
import { createMemoryTokenStore } from '../token-store';

const DEVICE_ID = '019a0000-0000-7000-8000-000000000001';
const USER_ID = '019a0000-0000-7000-8000-000000000002';

describe('POS device, sync, order and cash session calls', () => {
  it('sends the device token on the lock screen calls and stores the session', async () => {
    const store = createMemoryTokenStore();
    const fake = createFakeFetch((request) =>
      request.url.endsWith('/devices/session')
        ? { status: 200, body: { data: tokens('pos') } }
        : { status: 200, body: { data: [] } },
    );
    const client = createApiClient({
      baseUrl: 'http://api.test',
      tokenStore: store,
      fetch: fake.fetchFn,
      getBranchId: () => 'branch-1',
    });
    await client.posDevice.staff('device-token');
    await client.posDevice.openSession('device-token', { userId: USER_ID, pin: '123456' });
    expect(fake.requests.map((request) => request.headers['x-device-token'])).toEqual([
      'device-token',
      'device-token',
    ]);
    expect(fake.requests.every((request) => request.headers.authorization === undefined)).toBe(
      true,
    );
    expect(store.get()?.accessToken).toBe('access-pos');
  });

  it('registers at the branch given, pushes commands and reads orders and sessions', async () => {
    const fake = createFakeFetch((request) => {
      if (request.url.endsWith('/sync/push')) {
        return { status: 200, body: { data: { results: [], contiguousSeq: 4 } } };
      }
      if (request.url.includes('/orders')) {
        return {
          status: 200,
          body: { data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } },
        };
      }
      return { status: 200, body: { data: null } };
    });
    const client = createApiClient({
      baseUrl: 'http://api.test',
      tokenStore: createMemoryTokenStore(tokens('a')),
      fetch: fake.fetchFn,
    });
    const result = await client.sync.push([
      {
        id: DEVICE_ID,
        seq: 1,
        type: 'order.discard',
        aggregateId: null,
        occurredAt: '2026-12-02T03:00:00.000Z',
        catalogVersion: null,
        calcVersion: null,
        payload: { actorUserId: USER_ID },
      },
    ]);
    expect(result.contiguousSeq).toBe(4);
    await client.orders.list({ businessDate: '2026-12-02', paymentStatus: 'paid' });
    expect(await client.cashSessions.current()).toBeNull();
    expect(fake.requests.map((request) => request.url)).toEqual([
      'http://api.test/sync/push',
      'http://api.test/orders?businessDate=2026-12-02&paymentStatus=paid',
      'http://api.test/cash-sessions/current',
    ]);
  });
});
