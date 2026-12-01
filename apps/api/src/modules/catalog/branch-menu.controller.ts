import { Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';

import {
  branchMenuSchema,
  copyBranchMenuSchema,
  markBackInStockSchema,
  markSoldOutSchema,
  menuSnapshotSchema,
  menuVersionSchema,
  updateBranchMenuSchema,
} from '@fnb/contract';

import { Auth, RequirePermission } from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { BranchMenuService } from './branch-menu.service.js';
import { MenuSnapshotService } from './menu-snapshot.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  BranchMenu,
  CopyBranchMenu,
  MarkBackInStock,
  MarkSoldOut,
  MenuSnapshot,
  MenuVersion,
  UpdateBranchMenu,
} from '@fnb/contract';

const BY_BRANCH = { branch: { param: 'branchId' } } as const;

/** How one branch sells the shared menu (MENU-24, 30, 31, 32; mockup TD3). */
@Controller('branches/:branchId/menu')
export class BranchMenuController {
  constructor(
    private readonly branchMenu: BranchMenuService,
    private readonly snapshots: MenuSnapshotService,
  ) {}

  @RequirePermission('menu.view', BY_BRANCH)
  @ZResponse(menuVersionSchema, { summary: 'Menu version; POS reloads the snapshot when it moves' })
  @Get('version')
  version(@UuidParam('branchId') branchId: string): Promise<MenuVersion> {
    return this.snapshots.version(branchId);
  }

  @RequirePermission('menu.view', BY_BRANCH)
  @ZResponse(menuSnapshotSchema, {
    summary: 'The whole menu of the branch as POS sells it, prices resolved (MENU-40)',
  })
  @Get('snapshot')
  snapshot(@UuidParam('branchId') branchId: string): Promise<MenuSnapshot> {
    return this.snapshots.snapshot(branchId);
  }

  @RequirePermission('menu.view', BY_BRANCH)
  @ZResponse(branchMenuSchema, {
    summary: 'What the branch does differently: disabled items, branch prices, sold-out marks',
  })
  @Get()
  get(@UuidParam('branchId') branchId: string): Promise<BranchMenu> {
    return this.branchMenu.get(branchId);
  }

  @RequirePermission('menu.price', BY_BRANCH)
  @Audited('branch_menu.update')
  @ZResponse(branchMenuSchema, {
    summary: 'Set branch prices and what is sold; `price: null` returns to the shared price',
  })
  @Patch()
  update(
    @Auth() auth: AuthContext,
    @UuidParam('branchId') branchId: string,
    @ZBody(updateBranchMenuSchema) body: UpdateBranchMenu,
  ): Promise<BranchMenu> {
    return this.branchMenu.update(branchId, body, auth.userId);
  }

  @RequirePermission('menu.availability', BY_BRANCH)
  @Audited('branch_menu.sold_out')
  @ZResponse(branchMenuSchema, { summary: 'Mark products or options sold out' })
  @HttpCode(200)
  @Post('sold-out')
  markSoldOut(
    @UuidParam('branchId') branchId: string,
    @ZBody(markSoldOutSchema) body: MarkSoldOut,
  ): Promise<BranchMenu> {
    return this.branchMenu.markSoldOut(branchId, body);
  }

  @RequirePermission('menu.availability', BY_BRANCH)
  @Audited('branch_menu.back_in_stock')
  @ZResponse(branchMenuSchema, { summary: 'Sell sold-out products or options again' })
  @HttpCode(200)
  @Post('back-in-stock')
  markBackInStock(
    @UuidParam('branchId') branchId: string,
    @ZBody(markBackInStockSchema) body: MarkBackInStock,
  ): Promise<BranchMenu> {
    return this.branchMenu.markBackInStock(branchId, body);
  }

  @RequirePermission('menu.price', BY_BRANCH)
  @Audited('branch_menu.copy')
  @ZResponse(branchMenuSchema, {
    summary: 'Replace prices and selling switches with those of another branch (MENU-33)',
  })
  @HttpCode(200)
  @Post('copy')
  copy(
    @Auth() auth: AuthContext,
    @UuidParam('branchId') branchId: string,
    @ZBody(copyBranchMenuSchema) body: CopyBranchMenu,
  ): Promise<BranchMenu> {
    return this.branchMenu.copyFrom(branchId, body, auth.userId);
  }
}
