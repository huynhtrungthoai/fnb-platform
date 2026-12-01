import { Injectable } from '@nestjs/common';

import { checkModifierGroup } from '@fnb/contract';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { AuditService } from '../audit/audit.service.js';
import { CatalogEvents } from './catalog-events.js';
import { ModifierGroupsRepository } from './modifier-groups.repository.js';

import type { ModifierGroupRow, ModifierRow } from './modifier-groups.repository.js';
import type {
  CreateModifierGroup,
  ModifierGroup,
  ModifierGroupDetail,
  ModifierInput,
  UpdateModifierGroup,
  ValidationIssue,
} from '@fnb/contract';

function toGroup(
  row: ModifierGroupRow,
  options: readonly ModifierRow[],
  usedByCount: number,
): ModifierGroup {
  return {
    id: row.id,
    name: row.name,
    minSelect: row.minSelect,
    maxSelect: row.maxSelect,
    maxRepeat: row.maxRepeat,
    isRequired: row.minSelect >= 1,
    modifiers: options.map((option) => ({
      id: option.id,
      name: option.name,
      priceDelta: option.priceDelta,
      isDefault: option.isDefault,
      sortOrder: option.sortOrder,
    })),
    usedByCount,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const invalid = (issues: ValidationIssue[], message: string): AppError =>
  new AppError('VALIDATION_FAILED', message, { issues });

const toValues = (options: readonly ModifierInput[]) =>
  options.map((option) => ({
    ...(option.id ? { id: option.id } : {}),
    name: option.name,
    priceDelta: option.priceDelta,
    isDefault: option.isDefault,
  }));

/**
 * Modifier groups and their options (MENU-20 → 25), shared by every branch. A group is offered
 * by many products; sold-out options and branch prices are kept per branch (M2-05).
 */
@Injectable()
export class ModifierGroupsService {
  constructor(
    private readonly repository: ModifierGroupsRepository,
    private readonly audit: AuditService,
    private readonly events: CatalogEvents,
  ) {}

  async list(): Promise<ModifierGroup[]> {
    const rows = await this.repository.list();
    const ids = rows.map((row) => row.id);
    const [options, usedBy] = await Promise.all([
      this.repository.modifiersOf(ids),
      this.repository.usedBy(ids),
    ]);
    return rows.map((row) =>
      toGroup(
        row,
        options.filter((option) => option.groupId === row.id),
        usedBy.filter((use) => use.groupId === row.id).length,
      ),
    );
  }

  async getById(id: string): Promise<ModifierGroupDetail> {
    const row = await this.requireRow(id);
    const [options, usedBy] = await Promise.all([
      this.repository.modifiersOf([id]),
      this.repository.usedBy([id]),
    ]);
    return {
      ...toGroup(row, options, usedBy.length),
      usedBy: usedBy.map((use) => ({ id: use.productId, name: use.name })),
    };
  }

  async create(input: CreateModifierGroup, createdBy: string): Promise<ModifierGroupDetail> {
    const row = await this.repository.insert(
      {
        name: input.name,
        minSelect: input.minSelect,
        maxSelect: input.maxSelect,
        maxRepeat: input.maxRepeat,
        createdBy,
      },
      toValues(input.modifiers),
    );
    const group = await this.getById(row.id);
    // Shared menu data: the log row belongs to no branch.
    this.audit.describe({
      entityType: 'modifier_group',
      entityId: row.id,
      after: group,
      branchId: null,
    });
    this.events.sharedChanged();
    return group;
  }

  async update(id: string, input: UpdateModifierGroup): Promise<ModifierGroupDetail> {
    const before = await this.getById(id);
    const knownIds = new Set(before.modifiers.map((option) => option.id));
    const unknown = (input.modifiers ?? []).findIndex(
      (option) => option.id !== undefined && !knownIds.has(option.id),
    );
    if (unknown >= 0) {
      throw invalid([{ path: `modifiers.${unknown}.id`, rule: 'not_found' }], 'Unknown option');
    }
    // The rules apply to the group as it will be, not to the patch alone.
    const issues = checkModifierGroup({
      minSelect: input.minSelect ?? before.minSelect,
      maxSelect: input.maxSelect ?? before.maxSelect,
      modifiers: input.modifiers ?? before.modifiers,
    });
    if (issues.length > 0) {
      throw invalid(issues, 'Selection rules not met');
    }
    const { modifiers: options, ...fields } = input;
    await this.repository.update(id, fields, options ? toValues(options) : undefined);
    const after = await this.getById(id);
    this.audit.describe({
      entityType: 'modifier_group',
      entityId: id,
      before,
      after,
      branchId: null,
    });
    this.events.sharedChanged();
    return after;
  }

  /** Soft delete. A group still offered by products must be removed from them first (MENU-25). */
  async remove(id: string): Promise<void> {
    const before = await this.getById(id);
    if (before.usedByCount > 0) {
      throw new AppError('MODIFIER_GROUP_IN_USE', 'Modifier group is offered by products', {
        params: { productCount: before.usedByCount },
      });
    }
    await this.repository.softDelete(id);
    this.audit.describe({ entityType: 'modifier_group', entityId: id, before, branchId: null });
    this.events.sharedChanged();
  }

  /** Throws a validation error naming the first group id that is not a live group. */
  async assertExist(groupIds: readonly string[]): Promise<void> {
    const existing = await this.repository.existingIds(groupIds);
    const missing = groupIds.findIndex((id) => !existing.has(id));
    if (missing >= 0) {
      throw invalid([{ path: `groupIds.${missing}`, rule: 'not_found' }], 'Unknown modifier group');
    }
  }

  private async requireRow(id: string): Promise<ModifierGroupRow> {
    const row = await this.repository.findById(id);
    if (!row) {
      throw notFound('modifier_group', id);
    }
    return row;
  }
}
