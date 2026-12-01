import { Injectable } from '@nestjs/common';

import { realtimeAuthSchema } from '@fnb/contract';

import { AppError } from '../../common/errors/app-error.js';
import { AccessTokenService } from '../auth/session/access-token.service.js';
import { SessionStore } from '../auth/session/session-store.js';
import { DevicesService } from '../devices/devices.service.js';
import { resolveEffectiveAccess } from '../rbac/access.js';
import { RbacService } from '../rbac/rbac.service.js';

/** Who is on the other end of a socket; kept in `socket.data`. */
export interface SocketIdentity {
  userId: string;
  sessionId: string;
  deviceId?: string;
  /** The branch whose room the socket joined, when the client asked for one. */
  branchId?: string;
}

/** Room of every socket of one user. */
export const userRoom = (userId: string): string => `user:${userId}`;
/** Room of every socket of one session; closed together when the session ends. */
export const sessionRoom = (sessionId: string): string => `session:${sessionId}`;
/** Room of every socket working in one branch (04, "Realtime"). */
export const branchRoom = (branchId: string): string => `branch:${branchId}`;

/**
 * Checks a socket handshake with the same rules as the HTTP guard (06 section 7.1): a valid
 * access token, an active session, an active device, no pending temporary PIN, and an
 * assignment at the requested branch. Throws the same error codes as the API.
 */
@Injectable()
export class RealtimeAuthenticator {
  constructor(
    private readonly tokens: AccessTokenService,
    private readonly sessions: SessionStore,
    private readonly rbac: RbacService,
    private readonly devices: DevicesService,
  ) {}

  async authenticate(handshakeAuth: unknown): Promise<SocketIdentity> {
    const parsed = realtimeAuthSchema.safeParse(handshakeAuth);
    if (!parsed.success) {
      throw new AppError('UNAUTHENTICATED', 'Socket handshake carries no valid token');
    }
    const { token, branchId } = parsed.data;
    const claims = await this.tokens.verify(token);
    if (!(await this.sessions.isActive(claims.sessionId, claims.userId))) {
      throw new AppError('TOKEN_EXPIRED', 'Session is no longer active');
    }
    const deviceBranchId = claims.deviceId
      ? await this.devices.requireActiveBranch(claims.deviceId)
      : undefined;
    if (claims.mustChangePin) {
      throw new AppError('PIN_CHANGE_REQUIRED', 'Change the temporary PIN first');
    }
    if (branchId) {
      await this.assertBranch(claims.userId, branchId);
      if (deviceBranchId && deviceBranchId !== branchId) {
        throw new AppError('PERMISSION_DENIED', 'Device belongs to another branch');
      }
    }
    return {
      userId: claims.userId,
      sessionId: claims.sessionId,
      ...(claims.deviceId ? { deviceId: claims.deviceId } : {}),
      ...(branchId ? { branchId } : {}),
    };
  }

  /** True while the user is still assigned at the branch. */
  async isAssigned(userId: string, branchId: string): Promise<boolean> {
    return resolveEffectiveAccess(await this.rbac.getUserAccess(userId), branchId) !== null;
  }

  private async assertBranch(userId: string, branchId: string): Promise<void> {
    if (!(await this.isAssigned(userId, branchId))) {
      throw new AppError('PERMISSION_DENIED', 'Caller is not assigned at this branch');
    }
  }
}
