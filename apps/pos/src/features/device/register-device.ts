import { importDeviceSecret, saveDevice } from './device-store';

import type { PosDatabase } from '../../lib/db';
import type { ApiClient } from '@fnb/api-client';
import type { DeviceKind } from '@fnb/contract';

/** Version reported to Admin › Devices; bumped with releases of the POS. */
export const POS_APP_VERSION = '0.3.0';

export interface RegisterDeviceInput {
  branchId: string;
  name: string;
  kind: DeviceKind;
}

/**
 * Registers this device while a manager is signed in (CORE-30), keeps the token and the secret
 * (as a non-extractable key), then signs the manager out: from now on staff use the lock screen.
 */
export async function registerDevice(
  api: ApiClient,
  input: RegisterDeviceInput,
  database?: PosDatabase,
): Promise<{ code: string }> {
  const registered = await api.posDevice.register(input.branchId, {
    name: input.name,
    kind: input.kind,
    appVersion: POS_APP_VERSION,
  });
  const key = await importDeviceSecret(registered.deviceSecret);
  await saveDevice(
    {
      deviceId: registered.device.id,
      code: registered.device.code,
      name: registered.device.name,
      kind: registered.device.kind,
      branchId: registered.device.branch.id,
      branchName: registered.device.branch.name,
      branchCode: registered.device.branch.code,
      deviceToken: registered.deviceToken,
      registeredAt: registered.device.createdAt,
    },
    key,
    database,
  );
  await api.auth.logout();
  return { code: registered.device.code };
}
