import {
  authTokensSchema,
  DEVICE_HEADER,
  deviceStaffSchema,
  registeredDeviceSchema,
} from '@fnb/contract';

import type { HttpClient } from '../http-client';
import type {
  AuthTokens,
  DeviceSessionInput,
  DeviceStaff,
  RegisterDevice,
  RegisteredDevice,
} from '@fnb/contract';

/**
 * Calls a POS makes about itself (CORE-30, CORE-33): registering while a manager is signed in,
 * then the lock screen, which only carries the device token.
 */
export interface PosDeviceApi {
  /** Registers this device at `branchId`; the token and secret come back once. */
  register(branchId: string, input: RegisterDevice): Promise<RegisteredDevice>;
  /** People who can open a session on the device. */
  staff(deviceToken: string, signal?: AbortSignal): Promise<DeviceStaff[]>;
  /** Checks the PIN and stores the session tokens bound to the device. */
  openSession(deviceToken: string, input: DeviceSessionInput): Promise<AuthTokens>;
}

/** Binds the POS device calls to an HTTP client. */
export function createPosDeviceApi(http: HttpClient): PosDeviceApi {
  const deviceHeaders = (deviceToken: string) => ({ [DEVICE_HEADER]: deviceToken });
  return {
    register: (branchId, input) =>
      http.post('/devices', registeredDeviceSchema, { body: input, branchId }),
    staff: (deviceToken, signal) =>
      http.get('/devices/staff', deviceStaffSchema.array(), {
        auth: false,
        branchId: null,
        headers: deviceHeaders(deviceToken),
        ...(signal ? { signal } : {}),
      }),
    openSession: async (deviceToken, input) => {
      const tokens = await http.post('/devices/session', authTokensSchema, {
        body: input,
        auth: false,
        branchId: null,
        headers: deviceHeaders(deviceToken),
      });
      http.tokenStore.set(tokens);
      return tokens;
    },
  };
}
