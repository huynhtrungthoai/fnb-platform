import { Inject, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';

import { requireBranchId } from '../../common/decorators/access.decorators.js';
import { DB } from '../../db/database.js';
import { branches } from '../branches/schema.js';
import { branchReach, hasPermissionAt, reachesBranch } from '../rbac/access.js';
import { permissionDenied } from '../rbac/rbac.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { Database } from '../../db/database.js';
import type { PermissionCode, ReportBranch, ReportScope } from '@fnb/contract';

/**
 * Which branches a report covers (CORE-04, 17: "Người chỉ có quyền ở một chi nhánh không thấy số
 * liệu chi nhánh khác"). The guard already checked the report's permission at the working
 * branch. `all` also needs `report.all_branches` and covers every branch where the caller holds
 * the report's permission.
 */
@Injectable()
export class ReportScopeService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async branches(
    auth: AuthContext,
    scope: ReportScope,
    permission: PermissionCode,
  ): Promise<ReportBranch[]> {
    if (scope === 'branch') {
      const branchId = requireBranchId(auth);
      const rows = await this.db
        .select({ id: branches.id, code: branches.code, name: branches.name })
        .from(branches)
        .where(eq(branches.id, branchId));
      return rows;
    }
    if (!this.canSeeAllBranches(auth)) {
      throw permissionDenied('report.all_branches');
    }
    const reach = branchReach(auth.access, permission);
    const rows = await this.db
      .select({ id: branches.id, code: branches.code, name: branches.name })
      .from(branches)
      .orderBy(asc(branches.code));
    return rows.filter((row) => reachesBranch(reach, row.id));
  }

  /** True when the caller may combine and compare branches. */
  canSeeAllBranches(auth: AuthContext): boolean {
    return hasPermissionAt(auth.access, 'report.all_branches', auth.branchId);
  }

  /** True when the caller holds the permission at every one of the branches. */
  holdsAt(auth: AuthContext, permission: PermissionCode, branchIds: readonly string[]): boolean {
    const reach = branchReach(auth.access, permission);
    return branchIds.length > 0 && branchIds.every((id) => reachesBranch(reach, id));
  }
}
