import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';

import { DEFAULT_RECEIPT_TEMPLATE_SETTINGS, receiptTemplateSchema } from '@fnb/contract';

import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { printTemplates } from './schema.js';

import type { Database } from '../../db/database.js';
import type { PrintTemplate, ReceiptTemplateSettings } from '@fnb/contract';

/**
 * The receipt template of a branch (PRINT-21 → 23, M3-32), edited with `printer.manage`. The POS
 * receives it in its snapshot and uses it from the next print.
 */
@Injectable()
export class PrintTemplatesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** The stored template, or null while the branch uses the default. */
  async stored(branchId: string): Promise<ReceiptTemplateSettings | null> {
    const [row] = await this.db
      .select()
      .from(printTemplates)
      .where(and(eq(printTemplates.branchId, branchId), eq(printTemplates.type, 'receipt')));
    if (!row) {
      return null;
    }
    // Stored JSON is read back through the schema, so an old shape falls back to the default.
    const parsed = receiptTemplateSchema.safeParse(row.settings);
    return parsed.success ? parsed.data : null;
  }

  async get(branchId: string): Promise<PrintTemplate> {
    const [row] = await this.db
      .select({ updatedAt: printTemplates.updatedAt })
      .from(printTemplates)
      .where(and(eq(printTemplates.branchId, branchId), eq(printTemplates.type, 'receipt')));
    return {
      branchId,
      type: 'receipt',
      template: (await this.stored(branchId)) ?? DEFAULT_RECEIPT_TEMPLATE_SETTINGS,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }

  async update(
    branchId: string,
    settings: ReceiptTemplateSettings,
    updatedBy: string,
  ): Promise<PrintTemplate> {
    const before = await this.get(branchId);
    await this.db
      .insert(printTemplates)
      .values({ branchId, type: 'receipt', settings, createdBy: updatedBy })
      .onConflictDoUpdate({
        target: [printTemplates.branchId, printTemplates.type],
        set: { settings, updatedAt: new Date() },
      });
    const after = await this.get(branchId);
    this.audit.describe({
      entityType: 'print_template',
      entityId: 'receipt',
      before: before.template,
      after: after.template,
      branchId,
    });
    return after;
  }
}
