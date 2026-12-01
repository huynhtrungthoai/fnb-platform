import { useEffect, useRef, useSyncExternalStore } from 'react';

import { useApi } from '../provider';

import type { RealtimeStatus } from './realtime-client';
import type { RealtimeEventName, RealtimeEventPayload } from '@fnb/contract';

/**
 * Keeps the app's socket open in `branchId` while the calling component is mounted (the signed-in
 * shell). Changing the branch moves the socket to the new branch's room.
 */
export function useRealtimeConnection(branchId: string | null): void {
  const { realtime } = useApi();
  useEffect(() => {
    realtime.connect(branchId);
  }, [realtime, branchId]);
  useEffect(
    () => () => {
      realtime.disconnect();
    },
    [realtime],
  );
}

/** State of the socket, for a "disconnected" indicator. */
export function useRealtimeStatus(): RealtimeStatus {
  const { realtime } = useApi();
  return useSyncExternalStore(realtime.onStatusChange, realtime.getStatus, realtime.getStatus);
}

/** Calls `handler` on each `event` while mounted; the latest `handler` is always used. */
export function useRealtimeEvent<E extends RealtimeEventName>(
  event: E,
  handler: (payload: RealtimeEventPayload<E>) => void,
): void {
  const { realtime } = useApi();
  const latest = useRef(handler);
  useEffect(() => {
    latest.current = handler;
  });
  useEffect(
    () =>
      realtime.on(event, (payload) => {
        latest.current(payload);
      }),
    [realtime, event],
  );
}
