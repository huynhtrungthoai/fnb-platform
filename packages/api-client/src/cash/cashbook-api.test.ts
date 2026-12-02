import { describe, expect, it } from 'vitest';

import { createApiClient } from '../create-api-client';
import { createFakeFetch, tokens } from '../test/fake-api';
import { createMemoryTokenStore } from '../token-store';

const ACCOUNT = {
  id: '0190a000-0000-7000-8000-000000000001',
  branchId: '0190a000-0000-7000-8000-000000000002',
  kind: 'safe',
  name: 'Két chính',
  deviceId: null,
  isActive: true,
  balance: 500_000,
};

describe('cash book and session api', () => {
  it('reads the book of a fund and approves a session', async () => {
    const fake = createFakeFetch((request) => {
      if (request.url.includes('/cash-book')) {
        return {
          status: 200,
          body: {
            data: {
              account: ACCOUNT,
              from: '2026-12-01',
              to: '2026-12-02',
              openingBalance: 0,
              totalIn: 500_000,
              totalOut: 0,
              closingBalance: 500_000,
              entries: [],
            },
          },
        };
      }
      return {
        status: 200,
        body: { data: [], meta: { page: 1, pageSize: 20, total: 0, totalPages: 0 } },
      };
    });
    const client = createApiClient({
      baseUrl: 'http://api.test',
      tokenStore: createMemoryTokenStore(tokens('a')),
      fetch: fake.fetchFn,
    });
    const book = await client.cashbook.book({
      accountId: ACCOUNT.id,
      from: '2026-12-01',
      to: '2026-12-02',
    });
    expect(book.closingBalance).toBe(500_000);
    await client.cashSessions.list({ status: 'pending_approval' });
    expect(fake.requests.map((request) => request.url)).toEqual([
      `http://api.test/cash-book?accountId=${ACCOUNT.id}&from=2026-12-01&to=2026-12-02`,
      'http://api.test/cash-sessions?status=pending_approval',
    ]);
  });
});
