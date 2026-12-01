import { Inject, Injectable, Logger } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { createAdapter } from '@socket.io/redis-adapter';
import { Server } from 'socket.io';
import { z } from 'zod';

import { REALTIME_PATH } from '@fnb/contract';

import { AppError } from '../../common/errors/app-error.js';
import { ENV } from '../../config/env.js';
import { createRedis } from '../../redis/redis.module.js';
import { SESSIONS_REVOKED_CHANNEL } from '../auth/session/session-store.js';
import { PERMISSIONS_CHANGED_CHANNEL } from '../rbac/permissions-events.js';
import { branchRoom, RealtimeAuthenticator, sessionRoom, userRoom } from './realtime-auth.js';

import type { Env } from '../../config/env.js';
import type { SocketIdentity } from './realtime-auth.js';
import type { RealtimeEventName, RealtimeEventPayload } from '@fnb/contract';
import type { OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import type { Redis } from 'ioredis';
import type { Server as HttpServer } from 'node:http';
import type { Socket } from 'socket.io';

type AppSocket = Socket<
  Record<string, never>,
  Record<string, never>,
  Record<string, never>,
  SocketIdentity
>;

/** Key prefix of the Socket.IO adapter channels in Redis. */
const ADAPTER_KEY = 'fnb:socket.io';

const permissionsChangedSchema = z.object({ userIds: z.array(z.string()) });
const sessionsRevokedSchema = z.object({ sessionIds: z.array(z.string()) });

/**
 * The Socket.IO gateway (M1-26, D-25), on the same HTTP server as the API. Each socket joins
 * its user, session and branch rooms; rooms and broadcasts go through the Redis adapter, so any
 * API instance can reach any socket. Events are only "something changed" signals: clients
 * reload through the API (04, "Realtime").
 */
@Injectable()
export class RealtimeGateway implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('Realtime');
  private server: Server | null = null;
  private readonly connections: Redis[] = [];

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly authenticator: RealtimeAuthenticator,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    const httpServer = this.adapterHost.httpAdapter?.getHttpServer() as HttpServer | undefined;
    if (!httpServer) {
      // An application context without HTTP (scripts) has no clients to serve.
      return;
    }
    const publisher = this.openRedis();
    const subscriber = this.openRedis();
    const server = new Server(httpServer, {
      path: REALTIME_PATH,
      // Clients connect over WebSocket only: no sticky sessions needed behind a load balancer (04).
      transports: ['websocket'],
      cors: { origin: this.env.CORS_ORIGINS, credentials: true },
      adapter: createAdapter(publisher, subscriber, { key: ADAPTER_KEY }),
    });
    server.use((socket: AppSocket, next) => {
      this.authenticator.authenticate(socket.handshake.auth).then(
        (identity) => {
          socket.data = identity;
          next();
        },
        (error: unknown) => {
          if (!(error instanceof AppError)) {
            this.logger.error(`Socket handshake failed: ${String(error)}`);
          }
          next(toConnectError(error));
        },
      );
    });
    server.on('connection', (socket: AppSocket) => {
      const { userId, sessionId, branchId } = socket.data;
      void socket.join([
        userRoom(userId),
        sessionRoom(sessionId),
        ...(branchId ? [branchRoom(branchId)] : []),
      ]);
    });
    this.server = server;
    this.listenToSignals();
  }

  onApplicationShutdown(): void {
    const server = this.server;
    this.server = null;
    if (server) {
      // Not `server.close()`: that also closes the HTTP server, which Nest closes itself.
      server.local.disconnectSockets(true);
      server.engine.close();
    }
    for (const connection of this.connections) {
      connection.disconnect();
    }
  }

  /** Sends an event to every socket working in the branch, on every API instance. */
  emitToBranch<E extends RealtimeEventName>(
    branchId: string,
    event: E,
    payload: RealtimeEventPayload<E>,
  ): void {
    this.server?.to(branchRoom(branchId)).emit(event, payload);
  }

  /** Sends an event to every connected socket, on every API instance (shared data changed). */
  emitToAll<E extends RealtimeEventName>(event: E, payload: RealtimeEventPayload<E>): void {
    this.server?.emit(event, payload);
  }

  /** Sends an event to every socket of these users, on every API instance. */
  emitToUsers<E extends RealtimeEventName>(
    userIds: readonly string[],
    event: E,
    payload: RealtimeEventPayload<E>,
  ): void {
    if (userIds.length > 0) {
      this.server?.to(userIds.map(userRoom)).emit(event, payload);
    }
  }

  private openRedis(): Redis {
    const connection = createRedis(this.env.REDIS_URL);
    this.connections.push(connection);
    return connection;
  }

  /**
   * Every instance hears the module signals on Redis and acts on its own sockets only
   * (`server.local`), so each socket is handled once.
   */
  private listenToSignals(): void {
    const subscriber = this.openRedis();
    subscriber.on('message', (channel: string, message: string) => {
      const task =
        channel === PERMISSIONS_CHANGED_CHANNEL
          ? this.onPermissionsChanged(message)
          : channel === SESSIONS_REVOKED_CHANNEL
            ? this.onSessionsRevoked(message)
            : Promise.resolve();
      task.catch((error: unknown) => {
        this.logger.warn(`Could not handle ${channel}: ${String(error)}`);
      });
    });
    subscriber
      .subscribe(PERMISSIONS_CHANGED_CHANNEL, SESSIONS_REVOKED_CHANNEL)
      .catch((error: unknown) => {
        this.logger.warn(`Could not subscribe to realtime signals: ${String(error)}`);
      });
  }

  /**
   * CORE-28: tells the users' clients to reload `/auth/me`, and closes the sockets of a branch
   * the user is no longer assigned at; their reconnect is refused for that branch.
   */
  private async onPermissionsChanged(message: string): Promise<void> {
    const server = this.server;
    const parsed = permissionsChangedSchema.safeParse(parseJson(message));
    if (!server || !parsed.success) {
      return;
    }
    for (const userId of parsed.data.userIds) {
      const sockets = await server.local.in(userRoom(userId)).fetchSockets();
      for (const socket of sockets) {
        const data = socket.data as Partial<SocketIdentity> | undefined;
        const branchId = data?.branchId;
        // Check before telling the client, so the work for this signal is done once it hears it.
        const isStillAssigned = branchId
          ? await this.authenticator.isAssigned(userId, branchId)
          : true;
        socket.emit('permissions.changed', {});
        if (!isStillAssigned) {
          socket.disconnect(true);
        }
      }
    }
  }

  /** Closes the sockets of ended sessions (logout, locked account, reset PIN). */
  private onSessionsRevoked(message: string): Promise<void> {
    const server = this.server;
    const parsed = sessionsRevokedSchema.safeParse(parseJson(message));
    if (server && parsed.success) {
      for (const sessionId of parsed.data.sessionIds) {
        server.local.in(sessionRoom(sessionId)).disconnectSockets(true);
      }
    }
    return Promise.resolve();
  }
}

function parseJson(message: string): unknown {
  try {
    return JSON.parse(message);
  } catch {
    return null;
  }
}

/** A refused handshake: the message and `data.code` carry the business error code. */
function toConnectError(error: unknown): Error {
  const code = error instanceof AppError ? error.code : 'INTERNAL_ERROR';
  return Object.assign(new Error(code), { data: { code } });
}
