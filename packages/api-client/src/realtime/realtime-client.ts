import { io } from 'socket.io-client';

import { REALTIME_EVENT_SCHEMAS, REALTIME_PATH, realtimeErrorDataSchema } from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type { RealtimeEventName, RealtimeEventPayload } from '@fnb/contract';
import type { ManagerOptions, Socket, SocketOptions } from 'socket.io-client';

/**
 * State of the socket, for the "disconnected" indicator of a screen (04, "Realtime").
 * `idle`: not opened (signed out, or the screen does not need it); `disconnected`: should be
 * connected but is not, and is retrying or waiting for the app.
 */
export type RealtimeStatus = 'idle' | 'connecting' | 'connected' | 'disconnected';

/** Opens a Socket.IO socket; tests pass a fake. */
export type SocketFactory = (
  url: string,
  options: Partial<ManagerOptions & SocketOptions>,
) => Socket;

/** What the realtime client needs. */
export interface RealtimeClientOptions {
  /** API origin, as for the HTTP client. */
  baseUrl: string;
  http: Pick<HttpClient, 'tokenStore' | 'renewAccessToken'>;
  /** Defaults to `io` from `socket.io-client`. */
  createSocket?: SocketFactory;
  /** Wait before retrying a token refresh that failed for lack of network; defaults to 5 s. */
  retryDelayMs?: number;
}

/** The app's socket to the API. Screens do not use it directly: hooks wrap it. */
export interface RealtimeClient {
  /**
   * Opens the socket in a branch (`null`: user events only), or moves it to another branch.
   * Calling again with the same branch reopens a socket the server refused.
   */
  connect(branchId: string | null): void;
  /** Closes the socket; nothing reconnects until `connect` is called again. */
  disconnect(): void;
  getStatus: () => RealtimeStatus;
  /** Calls `listener` whenever the status changes; returns an unsubscribe. */
  onStatusChange: (listener: () => void) => () => void;
  /** Calls `handler` with the parsed payload of each `event`; returns an unsubscribe. */
  on<E extends RealtimeEventName>(
    event: E,
    handler: (payload: RealtimeEventPayload<E>) => void,
  ): () => void;
  /**
   * Calls `listener` after each reconnect. Events sent while the socket was down are not sent
   * again, so the screen must reload its data (04, "Realtime").
   */
  onReconnect(listener: () => void): () => void;
}

const DEFAULT_RETRY_DELAY_MS = 5000;

const isEventName = (name: string): name is RealtimeEventName =>
  Object.prototype.hasOwnProperty.call(REALTIME_EVENT_SCHEMAS, name);

/** Creates the realtime client of one app; no socket opens until `connect`. */
export function createRealtimeClient(options: RealtimeClientOptions): RealtimeClient {
  const createSocket = options.createSocket ?? io;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS;
  const url = options.baseUrl.replace(/\/+$/, '');

  let socket: Socket | null = null;
  let branchId: string | null = null;
  let status: RealtimeStatus = 'idle';
  let hasConnected = false;
  /** Token sent in the last handshake; the one to refresh when the server calls it expired. */
  let sentToken: string | null = null;
  /** One refresh per refused handshake, so a server that keeps refusing cannot loop. */
  let hasRenewed = false;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const statusListeners = new Set<() => void>();
  const reconnectListeners = new Set<() => void>();
  const eventHandlers = new Map<RealtimeEventName, Set<(payload: unknown) => void>>();

  function setStatus(next: RealtimeStatus): void {
    if (next !== status) {
      status = next;
      for (const listener of statusListeners) {
        listener();
      }
    }
  }

  function clearRetry(): void {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function dispatch(name: string, payload: unknown): void {
    if (!isEventName(name)) {
      return;
    }
    const parsed = REALTIME_EVENT_SCHEMAS[name].safeParse(payload ?? {});
    if (!parsed.success) {
      // A payload this client version does not understand; the next reload catches up.
      return;
    }
    for (const handler of eventHandlers.get(name) ?? []) {
      handler(parsed.data);
    }
  }

  async function renewAndRetry(current: Socket, rejected: string): Promise<void> {
    try {
      const token = await options.http.renewAccessToken(rejected);
      if (socket !== current) {
        return;
      }
      if (token) {
        current.connect();
      } else {
        // The session is over; the app signs the user out.
        closeSocket();
      }
    } catch {
      // Offline or server error: keep the session and try again shortly.
      if (socket === current) {
        hasRenewed = false;
        retryTimer = setTimeout(() => {
          retryTimer = null;
          current.connect();
        }, retryDelayMs);
      }
    }
  }

  function open(): void {
    const current = createSocket(url, {
      path: REALTIME_PATH,
      // WebSocket only: no long-polling fallback, no sticky sessions needed (04, "Deploy").
      transports: ['websocket'],
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10_000,
      // Read the token at every attempt, so a refreshed token is used on reconnect.
      auth: (callback) => {
        sentToken = options.http.tokenStore.get()?.accessToken ?? null;
        callback({ token: sentToken ?? '', ...(branchId ? { branchId } : {}) });
      },
    });
    socket = current;
    setStatus('connecting');

    current.on('connect', () => {
      hasRenewed = false;
      setStatus('connected');
      if (hasConnected) {
        for (const listener of reconnectListeners) {
          listener();
        }
      }
      hasConnected = true;
    });
    current.on('disconnect', (reason) => {
      if (socket !== current) {
        return;
      }
      setStatus('disconnected');
      if (reason === 'io server disconnect') {
        // The server closed it (session ended, branch removed): the handshake decides again.
        current.connect();
      }
    });
    current.on('connect_error', (error: Error & { data?: unknown }) => {
      if (socket !== current) {
        return;
      }
      setStatus('disconnected');
      if (current.active) {
        // Network failure: Socket.IO retries with back-off on its own.
        return;
      }
      const code = realtimeErrorDataSchema.safeParse(error.data).data?.code;
      if (code === 'TOKEN_EXPIRED' && sentToken && !hasRenewed) {
        hasRenewed = true;
        void renewAndRetry(current, sentToken);
      }
      // Any other refusal (branch not assigned, revoked device…) waits for the app to call
      // `connect` again, after it reloaded `/auth/me` or changed branch.
    });
    current.onAny((name: string, payload: unknown) => {
      dispatch(name, payload);
    });
  }

  function closeSocket(): void {
    clearRetry();
    const current = socket;
    socket = null;
    current?.removeAllListeners();
    current?.offAny();
    current?.disconnect();
    setStatus('idle');
  }

  return {
    connect(nextBranchId) {
      const isSameBranch = nextBranchId === branchId;
      if (socket && isSameBranch && status !== 'disconnected') {
        return;
      }
      if (socket && isSameBranch && socket.active) {
        // Already retrying on its own.
        return;
      }
      closeSocket();
      branchId = nextBranchId;
      hasRenewed = false;
      if (!options.http.tokenStore.get()) {
        // Signed out: nothing to open.
        return;
      }
      open();
    },
    disconnect() {
      closeSocket();
      hasConnected = false;
    },
    getStatus: () => status,
    onStatusChange: (listener) => {
      statusListeners.add(listener);
      return () => {
        statusListeners.delete(listener);
      };
    },
    on(event, handler) {
      const handlers = eventHandlers.get(event) ?? new Set<(payload: unknown) => void>();
      eventHandlers.set(event, handlers);
      // The payload was parsed with this event's schema in `dispatch`.
      const wrapped = handler as (payload: unknown) => void;
      handlers.add(wrapped);
      return () => {
        handlers.delete(wrapped);
      };
    },
    onReconnect(listener) {
      reconnectListeners.add(listener);
      return () => {
        reconnectListeners.delete(listener);
      };
    },
  };
}
