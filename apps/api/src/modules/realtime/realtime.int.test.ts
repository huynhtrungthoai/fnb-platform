import { eq } from 'drizzle-orm';
import { io } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { REALTIME_PATH } from '@fnb/contract';
import { uuidv7 } from '@fnb/utils';

import { createBranch, openSession, signInAs } from '../../test/auth-helpers.js';
import { createTestApp } from '../../test/test-app.js';
import { RbacService } from '../rbac/rbac.service.js';
import { userRoleAssignments } from '../rbac/schema.js';
import { RealtimeGateway } from './realtime.gateway.js';

import type { TestApp } from '../../test/test-app.js';
import type { AddressInfo } from 'node:net';
import type { Socket } from 'socket.io-client';

let test: TestApp;
let url: string;
const opened: Socket[] = [];

/** Opens a socket without reconnecting, so each test sees exactly what the server decided. */
function connect(auth: Record<string, unknown>): Socket {
  const socket = io(url, {
    path: REALTIME_PATH,
    transports: ['websocket'],
    auth,
    reconnection: false,
    forceNew: true,
  });
  opened.push(socket);
  return socket;
}

/** Resolves with `connected`, or with the error code of a refused handshake. */
function outcome(socket: Socket): Promise<string> {
  return new Promise((resolve) => {
    // A socket opened earlier in the test may have connected before this listener exists.
    if (socket.connected) {
      resolve('connected');
      return;
    }
    socket.once('connect', () => {
      resolve('connected');
    });
    socket.once('connect_error', (error: Error & { data?: { code?: string } }) => {
      resolve(error.data?.code ?? error.message);
    });
  });
}

function nextEvent(socket: Socket, event: string): Promise<unknown> {
  return new Promise((resolve) => {
    socket.once(event, (payload: unknown) => {
      resolve(payload);
    });
  });
}

/** Resolves with the reason once the server closes the socket. */
function disconnected(socket: Socket): Promise<string> {
  return new Promise((resolve) => {
    socket.once('disconnect', (reason) => {
      resolve(reason);
    });
  });
}

/** Resolves false when no event arrives within the wait. */
function receivesWithin(socket: Socket, event: string, ms: number): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      resolve(false);
    }, ms);
    function onEvent(): void {
      clearTimeout(timer);
      resolve(true);
    }
    socket.once(event, onEvent);
  });
}

beforeAll(async () => {
  test = await createTestApp();
  await test.app.listen(0);
  const address = test.app.getHttpServer().address() as AddressInfo;
  url = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await test.close();
});

beforeEach(async () => {
  await test.reset();
});

afterEach(() => {
  for (const socket of opened.splice(0)) {
    socket.disconnect();
  }
});

describe('socket handshake', () => {
  it('refuses a socket without a valid token', async () => {
    expect(await outcome(connect({}))).toBe('UNAUTHENTICATED');
    expect(await outcome(connect({ token: 'not-a-jwt' }))).toBe('UNAUTHENTICATED');
  });

  it('refuses a token whose session has ended', async () => {
    const branchId = await createBranch(test, 'Q1');
    const session = await signInAs(test, 'cashier', branchId);
    await test.http.post('/auth/logout').set(session.headers()).expect(204);

    expect(await outcome(connect({ token: session.token }))).toBe('TOKEN_EXPIRED');
  });

  it('refuses a temporary PIN session', async () => {
    const branchId = await createBranch(test, 'Q1');
    const session = await signInAs(test, 'cashier', branchId);
    const pending = await openSession(test, session.userId, { mustChangePin: true });

    expect(await outcome(connect({ token: pending.token }))).toBe('PIN_CHANGE_REQUIRED');
  });

  it('joins a branch only where the user is assigned', async () => {
    const q1 = await createBranch(test, 'Q1');
    const q2 = await createBranch(test, 'Q2');
    const session = await signInAs(test, 'cashier', q1);

    expect(await outcome(connect({ token: session.token, branchId: q1 }))).toBe('connected');
    expect(await outcome(connect({ token: session.token, branchId: q2 }))).toBe(
      'PERMISSION_DENIED',
    );
    expect(await outcome(connect({ token: session.token }))).toBe('connected');
  });
});

describe('events', () => {
  it('reaches the sockets of the branch only', async () => {
    const q1 = await createBranch(test, 'Q1');
    const q2 = await createBranch(test, 'Q2');
    const atQ1Token = (await signInAs(test, 'cashier', q1)).token;
    const atQ2Token = (await signInAs(test, 'cashier', q2)).token;
    const atQ1 = connect({ token: atQ1Token, branchId: q1 });
    const atQ2 = connect({ token: atQ2Token, branchId: q2 });
    expect(await outcome(atQ1)).toBe('connected');
    expect(await outcome(atQ2)).toBe('connected');

    const atQ2Hears = receivesWithin(atQ2, 'permissions.changed', 300);
    const atQ1Hears = nextEvent(atQ1, 'permissions.changed');
    test.app.get(RealtimeGateway).emitToBranch(q1, 'permissions.changed', {});

    expect(await atQ1Hears).toEqual({});
    expect(await atQ2Hears).toBe(false);
  });

  it('tells the user when their permissions change', async () => {
    const branchId = await createBranch(test, 'Q1');
    const session = await signInAs(test, 'cashier', branchId);
    const socket = connect({ token: session.token, branchId });
    expect(await outcome(socket)).toBe('connected');

    const heard = nextEvent(socket, 'permissions.changed');
    await test.app.get(RbacService).invalidateUsers([session.userId]);

    expect(await heard).toEqual({});
  });

  it('closes the branch socket once the user is removed from the branch', async () => {
    const branchId = await createBranch(test, 'Q1');
    const session = await signInAs(test, 'cashier', branchId);
    const socket = connect({ token: session.token, branchId });
    expect(await outcome(socket)).toBe('connected');

    const closed = disconnected(socket);
    await test.db.delete(userRoleAssignments).where(eq(userRoleAssignments.userId, session.userId));
    await test.app.get(RbacService).invalidateUsers([session.userId]);

    expect(await closed).toBe('io server disconnect');
    expect(await outcome(connect({ token: session.token, branchId }))).toBe('PERMISSION_DENIED');
  });

  it('closes the sockets of a session that ends, and only those', async () => {
    const branchId = await createBranch(test, 'Q1');
    const session = await signInAs(test, 'cashier', branchId);
    const other = await openSession(test, session.userId);
    const socket = connect({ token: session.token, branchId });
    const otherSocket = connect({ token: other.token, branchId });
    expect(await outcome(socket)).toBe('connected');
    expect(await outcome(otherSocket)).toBe('connected');

    const closed = disconnected(socket);
    await test.http.post('/auth/logout').set(session.headers()).expect(204);

    expect(await closed).toBe('io server disconnect');
    expect(otherSocket.connected).toBe(true);
  });

  it('ignores users without sockets', async () => {
    await expect(test.app.get(RbacService).invalidateUsers([uuidv7()])).resolves.toBeUndefined();
  });
});
