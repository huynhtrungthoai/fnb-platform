import { Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';

import {
  createModifierGroupSchema,
  modifierGroupDetailSchema,
  modifierGroupSchema,
  updateModifierGroupSchema,
} from '@fnb/contract';

import { Auth, RequirePermission } from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { ModifierGroupsService } from './modifier-groups.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  CreateModifierGroup,
  ModifierGroup,
  ModifierGroupDetail,
  UpdateModifierGroup,
} from '@fnb/contract';

/** The shared menu is the same at every branch: reading it needs `menu.view` at any branch. */
const ANY_BRANCH = { branch: 'any' } as const;

/** Modifier groups and their options (MENU-20 → 25). */
@Controller('modifier-groups')
export class ModifierGroupsController {
  constructor(private readonly groups: ModifierGroupsService) {}

  @RequirePermission('menu.view', ANY_BRANCH)
  @ZResponse(modifierGroupSchema.array(), { summary: 'List modifier groups with their options' })
  @Get()
  list(): Promise<ModifierGroup[]> {
    return this.groups.list();
  }

  @RequirePermission('menu.manage')
  @Audited('modifier_group.create')
  @ZResponse(modifierGroupDetailSchema, { summary: 'Create a modifier group with its options' })
  @Post()
  create(
    @Auth() auth: AuthContext,
    @ZBody(createModifierGroupSchema) body: CreateModifierGroup,
  ): Promise<ModifierGroupDetail> {
    return this.groups.create(body, auth.userId);
  }

  @RequirePermission('menu.view', ANY_BRANCH)
  @ZResponse(modifierGroupDetailSchema, { summary: 'A group with the products offering it' })
  @Get(':id')
  get(@UuidParam() id: string): Promise<ModifierGroupDetail> {
    return this.groups.getById(id);
  }

  @RequirePermission('menu.manage')
  @Audited('modifier_group.update')
  @ZResponse(modifierGroupDetailSchema, {
    summary: 'Edit a group; `modifiers`, when sent, is the full list of options',
  })
  @Patch(':id')
  update(
    @UuidParam() id: string,
    @ZBody(updateModifierGroupSchema) body: UpdateModifierGroup,
  ): Promise<ModifierGroupDetail> {
    return this.groups.update(id, body);
  }

  @RequirePermission('menu.manage')
  @Audited('modifier_group.delete')
  @HttpCode(204)
  @Delete(':id')
  remove(@UuidParam() id: string): Promise<void> {
    return this.groups.remove(id);
  }
}
