import { Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';

import { formatDocumentCode } from '@fnb/contract';

import { notFound } from '../../common/errors/app-error.js';
import { branches, documentCounters } from './schema.js';

import type { Executor } from '../../db/database.js';
import type { DocumentKind } from '@fnb/contract';

/** A number taken from a branch counter and the code built from it. */
export interface DocumentNumber {
  number: number;
  code: string;
}

/**
 * Codes of the documents of a branch (M3-41, D-58): `<prefix>-<branch code>-<number>`, one
 * counter per branch and kind. Always called inside the transaction that writes the document:
 * the upsert locks the counter row until it commits, and a rollback gives the number back.
 */
@Injectable()
export class DocumentNumbersService {
  async next(tx: Executor, branchId: string, kind: DocumentKind): Promise<DocumentNumber> {
    const [branch] = await tx
      .select({ code: branches.code })
      .from(branches)
      .where(eq(branches.id, branchId));
    if (!branch) {
      throw notFound('branch', branchId);
    }
    const [row] = await tx
      .insert(documentCounters)
      .values({ branchId, kind, lastNumber: 1 })
      .onConflictDoUpdate({
        target: [documentCounters.branchId, documentCounters.kind],
        set: { lastNumber: sql`${documentCounters.lastNumber} + 1`, updatedAt: new Date() },
      })
      .returning({ number: documentCounters.lastNumber });
    const number = row?.number ?? 1;
    return { number, code: formatDocumentCode(kind, branch.code, number) };
  }
}
