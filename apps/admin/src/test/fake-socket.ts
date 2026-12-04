import type { SocketFactory } from '@fnb/api-client';

type Listener = (...args: unknown[]) => void;

/** The part of a Socket.IO socket the realtime client uses, driven by a test. */
export class FakeSocket {
  active = true;
  private anyListeners = new Set<Listener>();

  on(): this {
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
    return this;
  }
  connect(): this {
    return this;
  }
  disconnect(): this {
    return this;
  }

  /** The server sends an event to this socket. */
  serverEvent(name: string, payload: unknown): void {
    for (const listener of this.anyListeners) {
      listener(name, payload);
    }
  }
}

/** A socket factory handing out one fake socket per connect, kept in `sockets`. */
export function createFakeSockets(): { sockets: FakeSocket[]; createSocket: SocketFactory } {
  const sockets: FakeSocket[] = [];
  const createSocket: SocketFactory = () => {
    const socket = new FakeSocket();
    sockets.push(socket);
    // The realtime client only calls the methods above; a full Socket is not needed in tests.
    return socket as unknown as ReturnType<SocketFactory>;
  };
  return { sockets, createSocket };
}
