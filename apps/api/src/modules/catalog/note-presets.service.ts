import { Injectable } from '@nestjs/common';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { AuditService } from '../audit/audit.service.js';
import { CatalogEvents } from './catalog-events.js';
import { NotePresetsRepository } from './note-presets.repository.js';

import type { NotePresetRow } from './note-presets.repository.js';
import type {
  CreateNotePreset,
  NotePreset,
  ReorderNotePresets,
  UpdateNotePreset,
} from '@fnb/contract';

function toNotePreset(row: NotePresetRow): NotePreset {
  return {
    id: row.id,
    name: row.name,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Preset item notes (POS-03, D-55), shared by every branch and managed with `menu.manage`. They
 * travel in the POS snapshot: every change bumps the menu version of all branches (trigger) and
 * tells the POS through `catalog.changed`. Deleting is soft, so old notes keep their text.
 */
@Injectable()
export class NotePresetsService {
  constructor(
    private readonly repository: NotePresetsRepository,
    private readonly audit: AuditService,
    private readonly events: CatalogEvents,
  ) {}

  async list(): Promise<NotePreset[]> {
    return (await this.repository.list()).map(toNotePreset);
  }

  async create(input: CreateNotePreset, createdBy: string): Promise<NotePreset> {
    const row = await this.repository.insert({ ...input, createdBy });
    const preset = toNotePreset(row);
    this.audit.describe({
      entityType: 'note_preset',
      entityId: row.id,
      after: preset,
      branchId: null,
    });
    this.events.sharedChanged();
    return preset;
  }

  async update(id: string, input: UpdateNotePreset): Promise<NotePreset> {
    const before = await this.requireRow(id);
    const row = await this.repository.update(id, input);
    if (!row) {
      throw notFound('note_preset', id);
    }
    const preset = toNotePreset(row);
    this.audit.describe({
      entityType: 'note_preset',
      entityId: id,
      before: toNotePreset(before),
      after: preset,
      branchId: null,
    });
    this.events.sharedChanged();
    return preset;
  }

  async remove(id: string): Promise<void> {
    const before = await this.requireRow(id);
    await this.repository.update(id, { deletedAt: new Date() });
    this.audit.describe({
      entityType: 'note_preset',
      entityId: id,
      before: toNotePreset(before),
      branchId: null,
    });
    this.events.sharedChanged();
  }

  /** Saves a new order; the list must hold every live preset (a stale screen reloads). */
  async reorder(input: ReorderNotePresets): Promise<NotePreset[]> {
    const rows = await this.repository.list();
    const expected = new Set(rows.map((row) => row.id));
    const given = new Set(input.presetIds);
    const isSameSet =
      given.size === input.presetIds.length &&
      given.size === expected.size &&
      [...given].every((id) => expected.has(id));
    if (!isSameSet) {
      throw new AppError('VALIDATION_FAILED', 'The list must hold exactly the live presets', {
        issues: [{ path: 'presetIds', rule: 'mismatch' }],
      });
    }
    await this.repository.reorder(input.presetIds);
    this.audit.describe({
      entityType: 'note_preset',
      before: rows.map((row) => row.id),
      after: input.presetIds,
      branchId: null,
    });
    this.events.sharedChanged();
    return this.list();
  }

  private async requireRow(id: string): Promise<NotePresetRow> {
    const row = await this.repository.findById(id);
    if (!row) {
      throw notFound('note_preset', id);
    }
    return row;
  }
}
