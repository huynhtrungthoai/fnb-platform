import { db } from '../../lib/db';
import { loadDeviceKey } from '../device/device-store';
import { verifyOfflinePin } from '../session/offline-pin';
import {
  OFFLINE_PIN_MAX_FAILURES,
  readPinFailures,
  recordPinFailure,
  resetPinFailures,
} from '../session/pin-failures';

import type { PosDatabase } from '../../lib/db';
import type { StaffSession } from '../session/session-store';
import type { PermissionCode, RoleLimits, SnapshotStaff, SyncSnapshot } from '@fnb/contract';

/** Which limit of `RoleLimits` an action is measured against (06 section 5). */
export type LimitKind = keyof RoleLimits;

/** What an action needs: a permission and, for some, a value under the person's limit. */
export interface Requirement {
  permission: PermissionCode;
  limit?: { kind: LimitKind; value: number };
}

/** True when the permission is held and the value is within the limit (null limit: no cap). */
export function meetsRequirement(
  person: { permissions: readonly PermissionCode[]; limits: RoleLimits | null },
  requirement: Requirement,
): boolean {
  if (!person.permissions.includes(requirement.permission)) {
    return false;
  }
  const { limit } = requirement;
  if (!limit) {
    return true;
  }
  const cap = person.limits?.[limit.kind] ?? null;
  return cap === null || limit.value <= cap;
}

/** True when the person working needs someone to approve on the spot (06 section 6). */
export function needsApproval(session: StaffSession | null, requirement: Requirement): boolean {
  return !session || !meetsRequirement(session, requirement);
}

/** People of the snapshot who may approve: they meet the requirement and are not the actor. */
export function approversFor(
  snapshot: SyncSnapshot | null,
  requirement: Requirement,
  actorUserId: string | null,
): SnapshotStaff[] {
  return (snapshot?.staff ?? []).filter(
    (person) =>
      person.userId !== actorUserId &&
      !person.isLocked &&
      person.pin !== null &&
      meetsRequirement(person, requirement),
  );
}

/** Why an approver's PIN was not accepted. */
export type ApprovalProblem = 'wrong_pin' | 'locked' | 'unavailable';

/**
 * Checks an approver's PIN on the device against the snapshot (06 sections 6, 7.3), online or
 * not: the command then carries `approval.approverUserId` and the server checks the approver's
 * permission again. Wrong PINs count towards the approver's lockout like on the lock screen.
 */
export async function checkApproverPin(
  snapshot: SyncSnapshot | null,
  approverUserId: string,
  pin: string,
  database: PosDatabase = db,
): Promise<ApprovalProblem | null> {
  const approver = snapshot?.staff.find((person) => person.userId === approverUserId);
  const deviceKey = await loadDeviceKey(database);
  if (!approver?.pin || !deviceKey) {
    return 'unavailable';
  }
  const failures = (await readPinFailures(database))[approverUserId]?.count ?? 0;
  if (approver.isLocked || failures >= OFFLINE_PIN_MAX_FAILURES) {
    return 'locked';
  }
  if (await verifyOfflinePin(approver.pin, pin, deviceKey)) {
    await resetPinFailures(approverUserId, database);
    return null;
  }
  const count = await recordPinFailure(approverUserId, database);
  return count >= OFFLINE_PIN_MAX_FAILURES ? 'locked' : 'wrong_pin';
}
