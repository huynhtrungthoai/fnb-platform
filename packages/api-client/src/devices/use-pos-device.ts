import { useQuery } from '@tanstack/react-query';

import { useApi } from '../provider';
import { queryKeys } from '../query-keys';

/** People on the lock screen of the device (CORE-33); `deviceToken` null waits. */
export function useDeviceStaff(deviceToken: string | null, options: { enabled?: boolean } = {}) {
  const { posDevice } = useApi();
  return useQuery({
    queryKey: queryKeys.devices.staff,
    queryFn: ({ signal }) => posDevice.staff(deviceToken ?? '', signal),
    enabled: deviceToken !== null && (options.enabled ?? true),
    // The lock screen falls back to the offline snapshot; no point retrying while offline.
    retry: false,
  });
}
