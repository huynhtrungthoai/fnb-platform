import { branchReach, reachesBranch } from '../rbac/access.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { PermissionCode } from '@fnb/contract';

/** True when the caller holds the permission at the branch (own or all-branches assignment). */
export function holdsAt(auth: AuthContext, branchId: string, code: PermissionCode): boolean {
  return reachesBranch(branchReach(auth.access, code), branchId);
}
