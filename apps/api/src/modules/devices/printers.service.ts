import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, isNull } from 'drizzle-orm';

import { AppError, notFound } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { AuditService } from '../audit/audit.service.js';
import { printers } from './schema.js';

import type { Database } from '../../db/database.js';
import type { CreatePrinter, Printer, UpdatePrinter } from '@fnb/contract';

type PrinterRow = typeof printers.$inferSelect;

function toPrinter(row: PrinterRow): Printer {
  return {
    id: row.id,
    branchId: row.branchId,
    name: row.name,
    paper: row.paper,
    connection: row.connection,
    address: row.address,
    renderMode: row.renderMode,
    charsPerLine: row.charsPerLine,
    hasDrawer: row.hasDrawer,
    isActive: row.isActive,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Printers of a branch (PRINT-12, 18, M3-29), managed with `printer.manage` on Admin. The POS
 * receives the active ones in its snapshot and adds them from there; pairing and roles stay on
 * the device. Removing is soft.
 */
@Injectable()
export class PrintersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
  ) {}

  /** Live printers of a branch, active first; `activeOnly` for the POS snapshot. */
  async list(branchId: string, activeOnly = false): Promise<Printer[]> {
    const rows = await this.db
      .select()
      .from(printers)
      .where(
        and(
          eq(printers.branchId, branchId),
          isNull(printers.deletedAt),
          ...(activeOnly ? [eq(printers.isActive, true)] : []),
        ),
      )
      .orderBy(asc(printers.name), asc(printers.createdAt));
    return rows.map(toPrinter);
  }

  async create(branchId: string, input: CreatePrinter, createdBy: string): Promise<Printer> {
    const [row] = await this.db
      .insert(printers)
      .values({ ...input, branchId, createdBy })
      .returning();
    if (!row) {
      throw new Error('Insert returned no row');
    }
    const printer = toPrinter(row);
    this.audit.describe({ entityType: 'printer', entityId: row.id, after: printer, branchId });
    return printer;
  }

  async update(branchId: string, id: string, input: UpdatePrinter): Promise<Printer> {
    const before = await this.requireRow(branchId, id);
    const connection = input.connection ?? before.connection;
    const address = input.address === undefined ? before.address : input.address;
    if (connection === 'lan' && address === null) {
      throw new AppError('VALIDATION_FAILED', 'A LAN printer needs its address', {
        issues: [{ path: 'address', rule: 'required' }],
      });
    }
    const [row] = await this.db
      .update(printers)
      .set({ ...input, updatedAt: new Date() })
      .where(eq(printers.id, id))
      .returning();
    if (!row) {
      throw notFound('printer', id);
    }
    const printer = toPrinter(row);
    this.audit.describe({
      entityType: 'printer',
      entityId: id,
      before: toPrinter(before),
      after: printer,
      branchId,
    });
    return printer;
  }

  async remove(branchId: string, id: string): Promise<void> {
    const before = await this.requireRow(branchId, id);
    await this.db
      .update(printers)
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where(eq(printers.id, id));
    this.audit.describe({
      entityType: 'printer',
      entityId: id,
      before: toPrinter(before),
      branchId,
    });
  }

  private async requireRow(branchId: string, id: string): Promise<PrinterRow> {
    const [row] = await this.db
      .select()
      .from(printers)
      .where(and(eq(printers.id, id), isNull(printers.deletedAt)));
    if (row?.branchId !== branchId) {
      throw notFound('printer', id);
    }
    return row;
  }
}
