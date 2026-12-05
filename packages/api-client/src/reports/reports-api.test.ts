import { describe, expect, it } from 'vitest';

import { createApiClient } from '../create-api-client';
import { createFakeFetch, tokens } from '../test/fake-api';
import { createMemoryTokenStore } from '../token-store';

describe('reports api', () => {
  it('reads the dashboard of the branch or of every branch, and exports a workbook', async () => {
    const fake = createFakeFetch((request) =>
      request.url.includes('/export')
        ? { status: 200, body: 'xlsx' }
        : { status: 401, body: { error: { code: 'TOKEN_EXPIRED', requestId: 'r' } } },
    );
    const client = createApiClient({
      baseUrl: 'http://api.test',
      tokenStore: createMemoryTokenStore(tokens('a')),
      fetch: fake.fetchFn,
    });
    const file = await client.reports.exportReport({
      report: 'control',
      from: '2026-12-01',
      to: '2026-12-03',
      lang: 'en',
    });
    expect(file).toBeInstanceOf(Blob);
    await expect(client.reports.dashboard('all')).rejects.toBeTruthy();
    expect(fake.requests.map((request) => request.url)).toEqual(
      expect.arrayContaining([
        'http://api.test/reports/export?report=control&from=2026-12-01&to=2026-12-03&lang=en',
        'http://api.test/reports/dashboard/all-branches',
      ]),
    );
  });

  it('sends compare only when asked', async () => {
    const fake = createFakeFetch(() => ({
      status: 401,
      body: { error: { code: 'UNAUTHENTICATED', requestId: 'r' } },
    }));
    const client = createApiClient({
      baseUrl: 'http://api.test',
      tokenStore: createMemoryTokenStore(tokens('a')),
      fetch: fake.fetchFn,
    });
    await expect(
      client.reports.sales({ from: '2026-12-01', to: '2026-12-03', compare: true }),
    ).rejects.toBeTruthy();
    await expect(
      client.reports.sales({ from: '2026-12-01', to: '2026-12-03', compare: false }),
    ).rejects.toBeTruthy();
    expect(fake.requests.map((request) => request.url)).toEqual([
      'http://api.test/reports/sales?from=2026-12-01&to=2026-12-03&compare=true',
      'http://api.test/reports/sales?from=2026-12-01&to=2026-12-03',
    ]);
  });
});
