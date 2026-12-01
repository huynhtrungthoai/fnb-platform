import { describe, expect, it, vi } from 'vitest';

import { tokens } from '../test/fake-api';
import { createMemoryTokenStore } from '../token-store';
import { createRealtimeClient } from './realtime-client';

import type { SocketFactory } from './realtime-client';
import type { Socket } from 'socket.io-client';

type Listener = (...args: unknown[]) => void;

/** The part of a Socket.IO socket the client uses, driven by the test. */
class FakeSocket {
  active = false;
  connectCalls = 0;
  isClosed = false;
  private readonly listeners = new Map<string, Set<Listener>>();
  private anyListeners = new Set<Listener>();

  constructor(private readonly auth: unknown) {}

  on(event: string, listener: Listener): this {
    const set = this.listeners.get(event) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(event, set);
    return this;
  }
  onAny(listener: Listener): this {
    this.anyListeners.add(listener);
    return this;
  }
  offAny(): this {
    this.anyListeners = new Set();
    return this;
  }
  removeAllListeners(): this {
    this.listeners.clear();
    return this;
  }
  connect(): this {
    this.connectCalls += 1;
    return this;
  }
  disconnect(): this {
    this.isClosed = true;
    return this;
  }

  /** What the client would send in the handshake now. */
  handshake(): unknown {
    let sent: unknown = this.auth;
    if (typeof this.auth === 'function') {
      // socket.io-client calls a function `auth` with a callback taking the handshake data.
      const authFn = this.auth as (callback: (data: unknown) => void) => void;
      authFn((data) => {
        sent = data;
      });
    }
    return sent ?? {};
  }
  fire(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners.get(event) ?? []) {
      listener(...args);
    }
  }
  serverEvent(name: string, payload: unknown): void {
    for (const listener of this.anyListeners) {
      listener(name, payload);
    }
  }
  refuse(code: string): void {
    this.active = false;
    this.fire('connect_error', Object.assign(new Error(code), { data: { code } }));
  }
}

const BRANCH = '01900000-0000-7000-8000-000000000001';
const OTHER_BRANCH = '01900000-0000-7000-8000-000000000002';

function setup(
  options: { signedIn?: boolean; renew?: (token: string) => Promise<string | null> } = {},
) {
  const sockets: FakeSocket[] = [];
  const createSocket: SocketFactory = (_url, socketOptions) => {
    const socket = new FakeSocket(socketOptions.auth);
    sockets.push(socket);
    // The client only calls the methods FakeSocket implements.
    return socket as unknown as Socket;
  };
  const tokenStore = createMemoryTokenStore(options.signedIn === false ? null : tokens('a'));
  const renewAccessToken = vi.fn(options.renew ?? (() => Promise.resolve('access-b')));
  const client = createRealtimeClient({
    baseUrl: 'http://api.test/',
    http: { tokenStore, renewAccessToken },
    createSocket,
    retryDelayMs: 10,
  });
  const last = (): FakeSocket => {
    const socket = sockets.at(-1);
    if (!socket) {
      throw new Error('No socket was opened');
    }
    return socket;
  };
  return { client, sockets, last, tokenStore, renewAccessToken };
}

describe('createRealtimeClient', () => {
  it('opens no socket while signed out', () => {
    const { client, sockets } = setup({ signedIn: false });
    client.connect(BRANCH);
    expect(sockets).toHaveLength(0);
    expect(client.getStatus()).toBe('idle');
  });

  it('sends the current token and branch at every handshake', () => {
    const { client, last, tokenStore } = setup();
    client.connect(BRANCH);
    expect(last().handshake()).toEqual({ token: 'access-a', branchId: BRANCH });

    tokenStore.set(tokens('b'));
    expect(last().handshake()).toEqual({ token: 'access-b', branchId: BRANCH });
  });

  it('reports the status and keeps one socket per branch', () => {
    const { client, sockets, last } = setup();
    const changes = vi.fn();
    client.onStatusChange(changes);

    client.connect(BRANCH);
    expect(client.getStatus()).toBe('connecting');
    last().fire('connect');
    expect(client.getStatus()).toBe('connected');
    client.connect(BRANCH);
    expect(sockets).toHaveLength(1);

    client.connect(OTHER_BRANCH);
    expect(sockets).toHaveLength(2);
    expect(sockets[0]?.isClosed).toBe(true);
    expect(last().handshake()).toEqual({ token: 'access-a', branchId: OTHER_BRANCH });

    client.disconnect();
    expect(client.getStatus()).toBe('idle');
    expect(changes).toHaveBeenCalled();
  });

  it('asks for a reload after a reconnect, not after the first connect', () => {
    const { client, last } = setup();
    const reload = vi.fn();
    client.onReconnect(reload);
    client.connect(BRANCH);

    last().fire('connect');
    expect(reload).not.toHaveBeenCalled();
    last().fire('disconnect', 'transport close');
    expect(client.getStatus()).toBe('disconnected');
    last().fire('connect');
    expect(reload).toHaveBeenCalledOnce();
  });

  it('delivers known events with a valid payload only', () => {
    const { client, last } = setup();
    const handler = vi.fn();
    const off = client.on('permissions.changed', handler);
    client.connect(BRANCH);

    last().serverEvent('permissions.changed', {});
    last().serverEvent('unknown.event', {});
    last().serverEvent('permissions.changed', 'not an object');
    expect(handler).toHaveBeenCalledOnce();

    off();
    last().serverEvent('permissions.changed', {});
    expect(handler).toHaveBeenCalledOnce();
  });

  it('refreshes the token once when the handshake says it expired', async () => {
    const { client, last, renewAccessToken } = setup();
    client.connect(BRANCH);
    last().handshake();

    last().refuse('TOKEN_EXPIRED');
    await vi.waitFor(() => {
      expect(last().connectCalls).toBe(1);
    });
    expect(renewAccessToken).toHaveBeenCalledWith('access-a');

    // Refused again before connecting: no second refresh.
    last().refuse('TOKEN_EXPIRED');
    expect(renewAccessToken).toHaveBeenCalledOnce();
  });

  it('closes when the session is over', async () => {
    const { client, last } = setup({ renew: () => Promise.resolve(null) });
    client.connect(BRANCH);
    last().handshake();

    last().refuse('TOKEN_EXPIRED');
    await vi.waitFor(() => {
      expect(client.getStatus()).toBe('idle');
    });
    expect(last().isClosed).toBe(true);
  });

  it('retries the refresh later when offline', async () => {
    let calls = 0;
    const { client, last } = setup({
      renew: () => {
        calls += 1;
        return calls === 1 ? Promise.reject(new Error('offline')) : Promise.resolve('access-b');
      },
    });
    client.connect(BRANCH);
    last().handshake();

    last().refuse('TOKEN_EXPIRED');
    await vi.waitFor(() => {
      expect(last().connectCalls).toBe(1);
    });
    expect(client.getStatus()).toBe('disconnected');
  });

  it('waits for the app after any other refusal, then reopens on connect', () => {
    const { client, sockets, last, renewAccessToken } = setup();
    client.connect(BRANCH);

    last().refuse('PERMISSION_DENIED');
    expect(renewAccessToken).not.toHaveBeenCalled();
    expect(last().connectCalls).toBe(0);
    expect(client.getStatus()).toBe('disconnected');

    client.connect(BRANCH);
    expect(sockets).toHaveLength(2);
  });

  it('lets the handshake decide again when the server closes the socket', () => {
    const { client, last } = setup();
    client.connect(BRANCH);
    last().fire('connect');

    last().fire('disconnect', 'io server disconnect');
    expect(last().connectCalls).toBe(1);
  });
});
