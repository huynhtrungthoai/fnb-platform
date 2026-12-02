import { createApiClient, createMemoryTokenStore } from '@fnb/api-client';

import type { ApiClient } from '@fnb/api-client';
import type { AuthTokens } from '@fnb/contract';

/** One request the fake API received. */
export interface FakeRequest {
  method: string;
  path: string;
  headers: Record<string, string>;
  body: unknown;
}

/** Answers a request; `null` simulates no network. */
export type FakeHandler = (request: FakeRequest) => { status: number; body?: unknown } | null;

/** Tokens of a staff session on the device. */
export function tokens(mustChangePin = false): AuthTokens {
  return {
    accessToken: 'access',
    accessTokenExpiresAt: '2026-12-02T10:15:00.000Z',
    refreshToken: 'refresh-0123456789abcdef-0123',
    refreshTokenExpiresAt: '2026-12-02T22:00:00.000Z',
    mustChangePin,
  };
}

/** An API client whose `fetch` answers from `handler` and records each request. */
export function createFakeApi(handler: FakeHandler): { api: ApiClient; requests: FakeRequest[] } {
  const requests: FakeRequest[] = [];
  const fetchFn: typeof fetch = (input, init) => {
    const url = new URL(
      typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
    );
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value;
    });
    const raw = init?.body;
    const request: FakeRequest = {
      method: init?.method ?? 'GET',
      path: `${url.pathname}${url.search}`,
      headers,
      body: typeof raw === 'string' ? (JSON.parse(raw) as unknown) : raw,
    };
    requests.push(request);
    const answer = handler(request);
    if (answer === null) {
      return Promise.reject(new TypeError('Failed to fetch'));
    }
    return Promise.resolve(
      new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
        status: answer.status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  };
  const api = createApiClient({
    baseUrl: 'http://api.test',
    tokenStore: createMemoryTokenStore(),
    fetch: fetchFn,
    lock: (_name, task) => task(),
    createSocket: () => {
      throw new Error('No socket in tests');
    },
  });
  return { api, requests };
}
