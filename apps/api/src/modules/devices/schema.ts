import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { branchId, softDelete, standardColumns, timestamptz } from '../../db/columns.js';
import { branches } from '../branches/schema.js';

import type {
  DeviceKind,
  PaperSize,
  PrintTemplateType,
  PrinterConnection,
  ReceiptTemplateSettings,
  RenderMode,
} from '@fnb/contract';

/**
 * Registered POS and KDS devices (CORE-30, CORE-31). Revoked devices stay, so their code is
 * never handed out again and their invoices keep pointing at them.
 */
export const devices = pgTable(
  'devices',
  {
    ...standardColumns(),
    branchId: branchId().references(() => branches.id),
    /** `<branch code>-<P|H|K><NN>`: the prefix of invoice numbers issued offline. */
    code: text('code').notNull().unique(),
    name: text('name').notNull(),
    kind: text('kind').$type<DeviceKind>().notNull(),
    /** SHA-256 of the device token sent in `X-Device-Token`. */
    tokenHash: text('token_hash').notNull().unique(),
    /** Mixed into PIN hashes of the offline snapshot (06 section 7.3); never sent again. */
    secretKey: text('secret_key').notNull(),
    revokedAt: timestamptz('revoked_at'),
    revokedBy: uuid('revoked_by'),
    lastSeenAt: timestamptz('last_seen_at'),
    lastUserId: uuid('last_user_id'),
    appVersion: text('app_version'),
  },
  (table) => [index('devices_branch_idx').on(table.branchId)],
);

/**
 * Printers declared for a branch (PRINT-12, plans/18-printing.md, M3-29): LAN printers by
 * address, and Bluetooth ones for reference. Which device prints to which printer stays on the
 * device for now. Removing is soft so the audit log keeps its subject.
 */
export const printers = pgTable(
  'printers',
  {
    ...standardColumns(),
    ...softDelete(),
    branchId: branchId().references(() => branches.id),
    name: text('name').notNull(),
    paper: text('paper').$type<PaperSize>().notNull(),
    connection: text('connection').$type<PrinterConnection>().notNull(),
    /** `IP:port`, LAN only. */
    address: text('address'),
    renderMode: text('render_mode').$type<RenderMode>().notNull().default('raster'),
    /** Null: as the paper. */
    charsPerLine: integer('chars_per_line'),
    hasDrawer: boolean('has_drawer').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [index('printers_branch_idx').on(table.branchId)],
);

/**
 * Print templates of a branch (PRINT-20 → 23, M3-32). The layout is in `pos-core`; a branch only
 * turns blocks on or off and sets texts and options. No row: the default template.
 */
export const printTemplates = pgTable(
  'print_templates',
  {
    ...standardColumns(),
    branchId: branchId().references(() => branches.id),
    type: text('type').$type<PrintTemplateType>().notNull(),
    settings: jsonb('settings').$type<ReceiptTemplateSettings>().notNull(),
  },
  (table) => [uniqueIndex('print_templates_branch_type_unique').on(table.branchId, table.type)],
);
