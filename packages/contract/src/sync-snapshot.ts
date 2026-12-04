import { z } from 'zod';

import { branchSettingsSchema, branchSummarySchema } from './branches.js';
import { menuSnapshotSchema } from './catalog/snapshot.js';
import { deviceKindSchema } from './devices.js';
import { kitchenRoutingSchema } from './kitchen.js';
import { localizedTextSchema } from './localized-text.js';
import { orderReasonSchema } from './orders/orders.js';
import { paymentMethodSchema } from './payments.js';
import { permissionCodeSchema } from './permissions/index.js';
import { roleLimitsSchema } from './permissions/roles.js';
import { receiptTemplateSchema } from './print-templates.js';
import { printerSchema } from './printers.js';

/**
 * What a device needs to check a PIN offline (D-22, 06 section 7.3). The POS hashes the typed PIN
 * with Argon2id using `salt` and the cost parameters, then computes HMAC-SHA256 of the raw hash
 * with its device secret (given once at registration, kept in the platform key store) and
 * compares with `keyedHash`. The snapshot alone is useless for guessing PINs: without the device
 * secret no candidate can be checked.
 */
export const offlinePinSchema = z.object({
  algorithm: z.literal('argon2id'),
  version: z.number().int(),
  memoryCost: z.number().int(),
  timeCost: z.number().int(),
  parallelism: z.number().int(),
  /** Salt of the Argon2id hash, base64 without padding (PHC string). */
  salt: z.string(),
  /** HMAC-SHA256(device secret, raw Argon2id hash), base64url. */
  keyedHash: z.string(),
});

/** What a device needs to check a PIN offline. */
export type OfflinePin = z.infer<typeof offlinePinSchema>;

/** A person who may open a session on the device, with their access at its branch. */
export const snapshotStaffSchema = z.object({
  userId: z.uuid(),
  fullName: z.string(),
  avatarMediaId: z.uuid().nullable(),
  isLocked: z.boolean(),
  /** A temporary PIN must be changed online first. */
  mustChangePin: z.boolean(),
  roleId: z.uuid(),
  roleName: localizedTextSchema,
  permissions: z.array(permissionCodeSchema),
  limits: roleLimitsSchema,
  /** Null when the account has no PIN. */
  pin: offlinePinSchema.nullable(),
});

/** A person in the snapshot. */
export type SnapshotStaff = z.infer<typeof snapshotStaffSchema>;

/**
 * Answer of `GET /sync/snapshot` (SYNC-01, 02, 06 section 7.3): everything a POS needs to sell
 * offline. It works until `expiresAt` (72 hours, D-22); the POS then needs the network again.
 */
export const syncSnapshotSchema = z.object({
  generatedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  /** `CALC_VERSION` of the server; a POS with another one must update before selling. */
  calcVersion: z.number().int(),
  branch: branchSummarySchema,
  settings: branchSettingsSchema,
  device: z.object({ id: z.uuid(), code: z.string(), kind: deviceKindSchema }),
  menu: menuSnapshotSchema,
  staff: z.array(snapshotStaffSchema),
  reasons: z.array(orderReasonSchema),
  paymentMethods: z.array(z.object({ method: paymentMethodSchema, isEnabled: z.boolean() })),
  /** Printers declared for the branch on Admin (PRINT-12, M3-29); the POS adds them from here. */
  printers: z.array(printerSchema).default([]),
  /** The branch's receipt template (PRINT-21, M3-32); null: the default one. */
  receiptTemplate: receiptTemplateSchema.nullable().default(null),
  /**
   * Active kitchen stations of the branch and their routes (KDS-02, M4-07): the POS splits a paid
   * order into kitchen tickets and prints them even offline (D-63).
   */
  kitchen: kitchenRoutingSchema.default({ stations: [], routes: [] }),
  /** Counters the device takes back after its data was wiped (SYNC-06, M3-15). */
  counters: z.object({
    /** Highest outbox `seq` the server received from the device. */
    lastSeq: z.number().int().min(0),
    /** Highest invoice number the server received from the device. */
    lastInvoiceNumber: z.number().int().min(0),
  }),
  /** Open cashier session of the device, if any. */
  cashSessionId: z.uuid().nullable(),
  /** Its code (`CA-<branch code>-<number>`, M3-41). */
  cashSessionCode: z.string().nullable().default(null),
});

/** Answer of `GET /sync/snapshot`. */
export type SyncSnapshot = z.infer<typeof syncSnapshotSchema>;
