import { Controller, Delete, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';

import {
  createNotePresetSchema,
  notePresetSchema,
  reorderNotePresetsSchema,
  updateNotePresetSchema,
} from '@fnb/contract';

import { Auth, RequirePermission } from '../../common/decorators/access.decorators.js';
import { UuidParam, ZBody, ZResponse } from '../../common/zod/zod.decorators.js';
import { Audited } from '../audit/audited.interceptor.js';
import { NotePresetsService } from './note-presets.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type {
  CreateNotePreset,
  NotePreset,
  ReorderNotePresets,
  UpdateNotePreset,
} from '@fnb/contract';

/** The shared menu is the same at every branch: reading it needs `menu.view` at any branch. */
const ANY_BRANCH = { branch: 'any' } as const;

/** Preset item notes (POS-03, D-55), offered as chips in the POS product picker. */
@Controller('note-presets')
export class NotePresetsController {
  constructor(private readonly presets: NotePresetsService) {}

  @RequirePermission('menu.view', ANY_BRANCH)
  @ZResponse(notePresetSchema.array(), { summary: 'Preset notes in display order' })
  @Get()
  list(): Promise<NotePreset[]> {
    return this.presets.list();
  }

  @RequirePermission('menu.manage')
  @Audited('note_preset.create')
  @ZResponse(notePresetSchema, { summary: 'Create a preset note, last in the list' })
  @Post()
  create(
    @Auth() auth: AuthContext,
    @ZBody(createNotePresetSchema) body: CreateNotePreset,
  ): Promise<NotePreset> {
    return this.presets.create(body, auth.userId);
  }

  /** Declared before `:id` so `order` is not read as an id. */
  @RequirePermission('menu.manage')
  @Audited('note_preset.reorder')
  @ZResponse(notePresetSchema.array(), { summary: 'Reorder the preset notes' })
  @Put('order')
  reorder(@ZBody(reorderNotePresetsSchema) body: ReorderNotePresets): Promise<NotePreset[]> {
    return this.presets.reorder(body);
  }

  @RequirePermission('menu.manage')
  @Audited('note_preset.update')
  @ZResponse(notePresetSchema)
  @Patch(':id')
  update(
    @UuidParam() id: string,
    @ZBody(updateNotePresetSchema) body: UpdateNotePreset,
  ): Promise<NotePreset> {
    return this.presets.update(id, body);
  }

  @RequirePermission('menu.manage')
  @Audited('note_preset.delete')
  @HttpCode(204)
  @Delete(':id')
  remove(@UuidParam() id: string): Promise<void> {
    return this.presets.remove(id);
  }
}
