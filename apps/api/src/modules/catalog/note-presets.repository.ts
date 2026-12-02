import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, isNull, max } from 'drizzle-orm';

import { DB } from '../../db/database.js';
import { notePresets } from './schema.js';

import type { Database } from '../../db/database.js';

/** A preset note row. */
export type NotePresetRow = typeof notePresets.$inferSelect;

const isLive = isNull(notePresets.deletedAt);

/** Queries on `note_presets`. Deleted rows are never returned. */
@Injectable()
export class NotePresetsRepository {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Every live preset in display order. */
  list(): Promise<NotePresetRow[]> {
    return this.db
      .select()
      .from(notePresets)
      .where(isLive)
      .orderBy(asc(notePresets.sortOrder), asc(notePresets.createdAt));
  }

  async findById(id: string): Promise<NotePresetRow | undefined> {
    const [row] = await this.db
      .select()
      .from(notePresets)
      .where(and(eq(notePresets.id, id), isLive));
    return row;
  }

  /** Inserts a preset after the last one. */
  async insert(values: {
    name: NotePresetRow['name'];
    isActive: boolean;
    createdBy: string;
  }): Promise<NotePresetRow> {
    return this.db.transaction(async (tx) => {
      const [last] = await tx
        .select({ value: max(notePresets.sortOrder) })
        .from(notePresets)
        .where(isLive);
      const [row] = await tx
        .insert(notePresets)
        .values({ ...values, sortOrder: (last?.value ?? -1) + 1 })
        .returning();
      if (!row) {
        throw new Error('Insert returned no row');
      }
      return row;
    });
  }

  async update(
    id: string,
    values: Partial<Pick<NotePresetRow, 'name' | 'isActive' | 'deletedAt'>>,
  ): Promise<NotePresetRow | undefined> {
    const [row] = await this.db
      .update(notePresets)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(notePresets.id, id), isLive))
      .returning();
    return row;
  }

  async reorder(ids: readonly string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      for (const [index, id] of ids.entries()) {
        await tx.update(notePresets).set({ sortOrder: index }).where(eq(notePresets.id, id));
      }
    });
  }
}
