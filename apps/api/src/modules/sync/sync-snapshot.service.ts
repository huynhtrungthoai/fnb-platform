import { createHmac } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';

import { SNAPSHOT_TTL_HOURS } from '@fnb/contract';
import { CALC_VERSION } from '@fnb/pos-core';

import { AppError } from '../../common/errors/app-error.js';
import { DB } from '../../db/database.js';
import { BranchesService } from '../branches/branches.service.js';
import { CashLedgerService } from '../cash/cash-ledger.service.js';
import { MenuSnapshotService } from '../catalog/menu-snapshot.service.js';
import { PrintTemplatesService } from '../devices/print-templates.service.js';
import { PrintersService } from '../devices/printers.service.js';
import { devices } from '../devices/schema.js';
import { KitchenStationsService } from '../kitchen/kitchen-stations.service.js';
import { OrderAdjustmentsService } from '../orders/order-adjustments.service.js';
import { invoiceCounters } from '../orders/schema.js';
import { branchPaymentMethods } from '../payments/schema.js';
import { RbacService } from '../rbac/rbac.service.js';
import { isLockedNow, UsersService } from '../users/users.service.js';
import { deviceSyncStates } from './schema.js';

import type { Database } from '../../db/database.js';
import type { OfflinePin, PaymentMethod, SnapshotStaff, SyncSnapshot } from '@fnb/contract';

/** Methods offered by default; `qr` needs the network and the gateway of M5. */
const OFFLINE_METHODS: readonly PaymentMethod[] = [
  'cash',
  'bank_transfer',
  'card',
  'ewallet',
  'other',
];

const PHC_PATTERN =
  /^\$argon2id\$v=(\d+)\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

/**
 * Turns a stored Argon2id hash into what a device can check a PIN with offline (D-22, 06 section
 * 7.3): the salt and cost to hash the typed PIN again, and the raw hash keyed with the device's
 * secret. Without that secret, which never leaves the server again after registration, the
 * snapshot gives nothing to test PIN guesses against. Null for a missing or unknown hash.
 */
export function offlinePinOf(storedHash: string | null, deviceSecret: string): OfflinePin | null {
  const match = PHC_PATTERN.exec(storedHash ?? '');
  if (!match) {
    return null;
  }
  const [, version = '', memory = '', time = '', parallelism = '', salt = '', hash = ''] = match;
  const keyedHash = createHmac('sha256', deviceSecret)
    .update(Buffer.from(hash, 'base64'))
    .digest('base64url');
  return {
    algorithm: 'argon2id',
    version: Number(version),
    memoryCost: Number(memory),
    timeCost: Number(time),
    parallelism: Number(parallelism),
    salt,
    keyedHash,
  };
}

/**
 * `GET /sync/snapshot` (SYNC-01, 02, 06): the menu, staff with their access and offline PIN data,
 * reasons, payment methods and the device's counters, for the branch of the device.
 */
@Injectable()
export class SyncSnapshotService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly branches: BranchesService,
    private readonly menu: MenuSnapshotService,
    private readonly rbac: RbacService,
    private readonly users: UsersService,
    private readonly adjustments: OrderAdjustmentsService,
    private readonly ledger: CashLedgerService,
    private readonly printers: PrintersService,
    private readonly templates: PrintTemplatesService,
    private readonly kitchen: KitchenStationsService,
  ) {}

  async snapshot(deviceId: string, now: Date = new Date()): Promise<SyncSnapshot> {
    const [device] = await this.db.select().from(devices).where(eq(devices.id, deviceId));
    if (device?.revokedAt !== null) {
      throw new AppError('DEVICE_REVOKED', 'Device has been revoked');
    }
    const branchId = device.branchId;
    const [
      branch,
      settings,
      menu,
      reasons,
      staff,
      methodRows,
      sync,
      invoice,
      session,
      printers,
      receiptTemplate,
      kitchen,
    ] = await Promise.all([
      this.branches.getById(branchId),
      this.branches.getSettings(branchId, now),
      this.menu.snapshot(branchId, now),
      this.adjustments.reasons(branchId),
      this.staff(branchId, device.secretKey, now),
      this.db
        .select()
        .from(branchPaymentMethods)
        .where(eq(branchPaymentMethods.branchId, branchId)),
      this.db.select().from(deviceSyncStates).where(eq(deviceSyncStates.deviceId, deviceId)),
      this.db.select().from(invoiceCounters).where(eq(invoiceCounters.deviceId, deviceId)),
      this.ledger.findOpenSession(deviceId),
      this.printers.list(branchId, true),
      this.templates.stored(branchId),
      this.kitchen.snapshotRouting(branchId),
    ]);
    const disabled = new Set(methodRows.filter((row) => !row.isEnabled).map((row) => row.method));
    return {
      generatedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + SNAPSHOT_TTL_HOURS * 3_600_000).toISOString(),
      calcVersion: CALC_VERSION,
      branch: { id: branch.id, code: branch.code, name: branch.name, isActive: branch.isActive },
      settings,
      device: { id: device.id, code: device.code, kind: device.kind },
      menu,
      staff,
      reasons,
      paymentMethods: OFFLINE_METHODS.map((method) => ({
        method,
        isEnabled: !disabled.has(method),
      })),
      printers,
      receiptTemplate,
      kitchen,
      counters: {
        lastSeq: sync[0]?.contiguousSeq ?? 0,
        lastInvoiceNumber: invoice[0]?.lastNumber ?? 0,
      },
      cashSessionId: session?.id ?? null,
      cashSessionCode: session?.code ?? null,
    };
  }

  /** Active people assigned at the branch, with their access there (06 section 7.3). */
  private async staff(branchId: string, deviceSecret: string, now: Date): Promise<SnapshotStaff[]> {
    const assignments = await this.rbac.listAssignments();
    const userIds = [
      ...new Set(
        assignments
          .filter((row) => row.branchId === branchId || row.branchId === null)
          .map((row) => row.userId),
      ),
    ];
    const rows = (await this.users.findRows(userIds)).filter((row) => row.isActive);
    const result: SnapshotStaff[] = [];
    for (const row of rows) {
      const access = await this.rbac.getEffectiveAccess(row.id, branchId);
      if (!access) {
        continue;
      }
      result.push({
        userId: row.id,
        fullName: row.fullName,
        avatarMediaId: row.avatarMediaId,
        isLocked: isLockedNow(row, now),
        mustChangePin: row.mustChangePin,
        roleId: access.roleId,
        roleName: access.roleName,
        permissions: access.permissions,
        limits: access.limits,
        pin: offlinePinOf(row.pinHash, deviceSecret),
      });
    }
    return result.sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'));
  }
}
