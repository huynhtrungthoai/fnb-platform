import { expect } from '@playwright/test';
import { z } from 'zod';

import { API_URL, E2E_OWNER } from '../scripts/e2e-env.ts';

import type { APIRequestContext } from '@playwright/test';

const loginBody = z.object({ data: z.object({ accessToken: z.string() }) });
const meBody = z.object({
  data: z.object({
    branches: z.array(z.object({ branch: z.object({ id: z.uuid(), code: z.string() }) })),
  }),
});
const idBody = z.object({ data: z.object({ id: z.uuid() }) });

/** The super admin signed in through the API, for setup and checks the flow does not cover. */
export interface OwnerApi {
  branchId: string;
  get: (path: string) => Promise<unknown>;
  send: (method: 'POST' | 'PUT', path: string, body: unknown) => Promise<unknown>;
  /** Creates something and returns its id. */
  create: (path: string, body: unknown) => Promise<string>;
}

export async function ownerApi(request: APIRequestContext): Promise<OwnerApi> {
  const login = await request.post(`${API_URL}/auth/login`, {
    data: { username: E2E_OWNER.username, secret: E2E_OWNER.password },
  });
  expect(login.status()).toBe(200);
  const token = loginBody.parse(await login.json()).data.accessToken;
  const me = await request.get(`${API_URL}/auth/me`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const branchId = meBody.parse(await me.json()).data.branches[0]?.branch.id ?? '';
  const headers = { authorization: `Bearer ${token}`, 'x-branch-id': branchId };

  const get = async (path: string): Promise<unknown> => {
    const response = await request.get(`${API_URL}${path}`, { headers });
    expect(response.ok(), `GET ${path}: ${await response.text()}`).toBe(true);
    return response.json();
  };
  const send = async (method: 'POST' | 'PUT', path: string, body: unknown): Promise<unknown> => {
    const response = await request.fetch(`${API_URL}${path}`, { method, headers, data: body });
    expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBe(true);
    return response.json();
  };
  return {
    branchId,
    get,
    send,
    create: async (path, body) => idBody.parse(await send('POST', path, body)).data.id,
  };
}
