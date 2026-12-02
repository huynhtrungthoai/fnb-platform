import { Injectable } from '@nestjs/common';

import { violation } from '../../common/commands/command-context.js';
import { AppError } from '../../common/errors/app-error.js';
import { RbacService, permissionDenied } from '../rbac/rbac.service.js';
import { ApprovalsService } from './approvals.service.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { EffectiveAccess } from '../rbac/access.js';
import type { PermissionCode, RoleLimits } from '@fnb/contract';

/** A limit of the group checked together with a permission (06 section 5). */
export interface LimitCheck {
  key: keyof RoleLimits;
  /** The amount of this action, in the unit of the limit (percent or VND). */
  value: number;
}

/** Who allowed an action that needed a permission. */
export interface GateResult {
  /** Set when someone else approved it on the spot (online token or offline PIN). */
  approverUserId: string | null;
  reason: string | null;
}

const NOT_APPROVED: GateResult = { approverUserId: null, reason: null };

function exceeds(access: EffectiveAccess | null, limit: LimitCheck | undefined): boolean {
  const max = limit ? (access?.limits[limit.key] ?? null) : null;
  return limit !== undefined && max !== null && limit.value > max;
}

/**
 * Checks a permission and its limit inside a service (06 sections 5, 6, 7.3), for actions whose
 * limit depends on the data or whose permission depends on the state of the order.
 *  - online: the caller's group must hold the permission within its limit, or the request
 *    carries an approval token from someone who holds it (`X-Approval-Token`); otherwise
 *    `403 PERMISSION_DENIED` or `403 LIMIT_EXCEEDED`;
 *  - offline: the device already checked with its snapshot; the server checks again with the
 *    current permissions. A command that breaks them is still applied and flagged
 *    `OFFLINE_PERMISSION_VIOLATION` (06 section 7.3).
 */
@Injectable()
export class PermissionGate {
  constructor(
    private readonly rbac: RbacService,
    private readonly approvals: ApprovalsService,
  ) {}

  async authorize(
    context: CommandContext,
    code: PermissionCode,
    limit?: LimitCheck,
  ): Promise<GateResult> {
    return context.mode === 'online'
      ? this.authorizeOnline(context, code, limit)
      : this.authorizeOffline(context, code, limit);
  }

  private async authorizeOnline(
    context: CommandContext,
    code: PermissionCode,
    limit: LimitCheck | undefined,
  ): Promise<GateResult> {
    const granted = context.auth?.approval;
    if (granted?.permission === code) {
      // The guard already spent an approval for this very permission.
      return { approverUserId: granted.approverUserId, reason: granted.reason };
    }
    const access =
      context.auth?.effective ??
      (await this.rbac.getEffectiveAccess(context.actorUserId, context.branchId));
    const holds = access?.permissions.includes(code) ?? false;
    const isOver = exceeds(access, limit);
    if (holds && !isOver) {
      return NOT_APPROVED;
    }
    if (context.approvalToken) {
      const approval = await this.approvals.consume(context.approvalToken, {
        permission: code,
        branchId: context.branchId,
        requesterUserId: context.actorUserId,
      });
      return { approverUserId: approval.approverUserId, reason: approval.reason };
    }
    if (!holds) {
      throw permissionDenied(code);
    }
    throw new AppError('LIMIT_EXCEEDED', `${limit?.key ?? 'limit'} exceeded`, {
      params: {
        requiredPermission: code,
        limit: limit ? (access?.limits[limit.key] ?? null) : null,
      },
    });
  }

  private async authorizeOffline(
    context: CommandContext,
    code: PermissionCode,
    limit: LimitCheck | undefined,
  ): Promise<GateResult> {
    const access = await this.rbac.getEffectiveAccess(context.actorUserId, context.branchId);
    if ((access?.permissions.includes(code) ?? false) && !exceeds(access, limit)) {
      return NOT_APPROVED;
    }
    const approval = context.offlineApproval;
    const isValidApproval =
      approval !== undefined &&
      approval.approverUserId !== context.actorUserId &&
      (await this.rbac.hasPermission(approval.approverUserId, code, context.branchId));
    if (!isValidApproval) {
      violation(
        context,
        new AppError('OFFLINE_PERMISSION_VIOLATION', `${code} not held when synced`, {
          params: { requiredPermission: code },
        }),
      );
    }
    return approval
      ? { approverUserId: approval.approverUserId, reason: approval.reason }
      : NOT_APPROVED;
  }
}
