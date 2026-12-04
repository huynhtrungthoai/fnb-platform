import { isApiError } from '@fnb/api-client';
import { SYNC_PAYLOAD_SCHEMAS } from '@fnb/contract';
import { Outbox } from '@fnb/pos-core';

import { api } from '../../lib/api';
import { db } from '../../lib/db';
import { isUnreachable, networkStore, reportRequest } from '../../lib/network';
import { createStore } from '../../lib/store';
import { takeUnreportedPinFailures } from '../session/pin-failures';
import { ensureInvoiceNumberAtLeast } from './counters';
import { createDexieOutboxStorage } from './dexie-outbox-storage';
import { applyDocumentCodes } from './document-codes';
import { saveSnapshot, snapshotStore } from './snapshot-store';

import type { PosDatabase } from '../../lib/db';
import type { ApiClient } from '@fnb/api-client';
import type { SyncCommand, SyncCommandResult, SyncCommandType, SyncSnapshot } from '@fnb/contract';
import type { OutboxEntry, OutboxStats } from '@fnb/pos-core';
import type { z } from 'zod';

/** What the sync status shows (SYNC-05). */
export interface SyncState extends OutboxStats {
  isPushing: boolean;
  /** Last push that reached the server. */
  lastSyncedAt: string | null;
  /** Commands wait because nobody has signed in online since the device went offline. */
  needsOnlineSignIn: boolean;
}

/** Commands per push (the server takes up to 100). */
const BATCH_SIZE = 50;
/** The snapshot is downloaded again this often while online (SYNC-02). */
const SNAPSHOT_REFRESH_MS = 5 * 60_000;
/** Pending commands are pushed at least this often while online. */
const PUSH_INTERVAL_MS = 30_000;

/** A command payload as the app builds it (defaults filled when parsed). */
export type CommandPayload<T extends SyncCommandType> = z.input<(typeof SYNC_PAYLOAD_SCHEMAS)[T]>;

/** Versions a command carries (12, "Kiểm chứng ở server"). */
export interface CommandVersions {
  catalogVersion?: number | null;
  calcVersion?: number | null;
  /**
   * Do not push at once: the caller first stores what the command made (with its provisional
   * code) and pushes after. A push already running may still answer the code first; the caller
   * then takes it from `receivedCode` when it stores the document (M3-41).
   */
  deferPush?: boolean;
}

export interface SyncEngineOptions {
  api: ApiClient;
  database: PosDatabase;
  now?: () => Date;
}

/**
 * Sync of the POS (SYNC-01 → 05, 04 "Quy tắc khi đồng bộ"): every write goes to the outbox
 * first, then is pushed to `/sync/push` in `seq` order; the snapshot is refreshed while online.
 */
export function createSyncEngine({
  api: client,
  database,
  now = () => new Date(),
}: SyncEngineOptions) {
  const storage = createDexieOutboxStorage(database);
  const outbox = new Outbox({ storage, now });
  const state = createStore<SyncState>({
    waiting: 0,
    failed: 0,
    flagged: 0,
    lastSeq: 0,
    isPushing: false,
    lastSyncedAt: null,
    needsOnlineSignIn: false,
  });
  let pushing: Promise<void> | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let recovered = false;
  let isStopped = false;

  async function refreshStats(): Promise<void> {
    const stats = await outbox.getStats();
    state.set((current) => ({ ...current, ...stats }));
  }

  /** Records a write in the outbox and tries to push it at once. */
  async function enqueue<T extends SyncCommandType>(
    type: T,
    aggregateId: string | null,
    payload: CommandPayload<T>,
    versions: CommandVersions = {},
  ): Promise<OutboxEntry> {
    // A payload the server would refuse is a bug of the app: fail now, before it is stored.
    const parsed: unknown = SYNC_PAYLOAD_SCHEMAS[type].parse(payload);
    const entry = await outbox.enqueue({
      type,
      aggregateId,
      payload: JSON.parse(JSON.stringify(parsed)) as Record<string, unknown>,
      catalogVersion: versions.catalogVersion ?? null,
      calcVersion: versions.calcVersion ?? null,
    });
    await refreshStats();
    if (!versions.deferPush) {
      void push();
    }
    return entry;
  }

  /** Wrong offline PINs go to the server once it can be reached (06 section 7.3). */
  async function reportPinFailures(): Promise<void> {
    for (const failure of await takeUnreportedPinFailures(database)) {
      await outbox.enqueue({
        type: 'staff.pin_failed',
        aggregateId: null,
        payload: {
          actorUserId: failure.userId,
          userId: failure.userId,
          count: Math.min(failure.count, 10),
        },
      });
    }
  }

  /**
   * D-65: a refund turned offline (cash given) while a push still carried its online copy. The
   * server's rejection answers that copy, not the cash given: the command goes back in line and
   * is sent again at once with `cashHandedOut`, which the server always records. A rejection of a
   * copy that already carried the flag stands (a manager looks at it on the sync screen).
   */
  async function sendAgainHandedOut(
    batch: readonly SyncCommand[],
    results: readonly SyncCommandResult[],
  ): Promise<void> {
    for (const result of results) {
      if (result.outcome !== 'rejected') {
        continue;
      }
      const sent = batch.find((command) => command.id === result.id);
      if (sent?.type !== 'order.refund' || sent.payload.cashHandedOut === true) {
        continue;
      }
      const entry = await storage.get(result.id);
      if (entry?.status === 'failed' && entry.payload.cashHandedOut === true) {
        await outbox.retryFailed(entry.id);
      }
    }
  }

  async function pushLoop(): Promise<void> {
    if (!recovered) {
      await outbox.recover();
      recovered = true;
    }
    if (!client.http.tokenStore.get()) {
      // `/sync/push` needs a staff session; an offline sign-in has none until the next online one.
      state.set((current) => ({ ...current, needsOnlineSignIn: current.waiting > 0 }));
      return;
    }
    await reportPinFailures();
    for (;;) {
      const batch = await outbox.takeBatch(BATCH_SIZE);
      if (batch.length === 0) {
        break;
      }
      const ids = batch.map((command) => command.id);
      try {
        const result = await client.sync.push(batch);
        reportRequest(null);
        await outbox.applyResults(ids, result.results);
        await sendAgainHandedOut(batch, result.results);
        await applyDocumentCodes(batch, result.results, database);
        state.set((current) => ({
          ...current,
          lastSyncedAt: now().toISOString(),
          needsOnlineSignIn: false,
        }));
      } catch (error) {
        reportRequest(error);
        const code = isApiError(error) ? error.code : 'NETWORK_ERROR';
        await outbox.failBatch(ids, isUnreachable(error) ? 'NETWORK_ERROR' : code);
        if (isApiError(error) && error.status === 401) {
          state.set((current) => ({ ...current, needsOnlineSignIn: true }));
        }
        break;
      }
    }
    await outbox.prune();
  }

  function schedule(delayMs: number): void {
    if (isStopped) {
      return;
    }
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(
      () => {
        timer = null;
        void push();
      },
      Math.max(delayMs, 0),
    );
  }

  /** Pushes what is due; concurrent calls share one run. */
  function push(): Promise<void> {
    if (pushing) {
      return pushing;
    }
    state.set((current) => ({ ...current, isPushing: true }));
    pushing = (async () => {
      try {
        await pushLoop();
      } finally {
        pushing = null;
        await refreshStats();
        state.set((current) => ({ ...current, isPushing: false }));
        const next = await outbox.nextAttemptAt();
        if (next) {
          schedule(next.getTime() - now().getTime());
        }
      }
    })();
    return pushing;
  }

  /** Puts a refused command back in line (a manager decided to send it again, 04). */
  async function retryFailed(id: string): Promise<boolean> {
    const done = await outbox.retryFailed(id);
    await refreshStats();
    void push();
    return done;
  }

  /** "Đồng bộ ngay": commands waiting to retry become due now, then a push runs (SYNC-05). */
  async function pushNow(): Promise<void> {
    const due = now().toISOString();
    for (const entry of await storage.listOpen()) {
      if (entry.status === 'waiting_retry') {
        await storage.put({ ...entry, nextAttemptAt: due });
      }
    }
    await push();
  }

  /**
   * D-62, D-65: a refund sent online got no answer (the network dropped), so the cash is given
   * anyway: the command turns offline and says the cash left the drawer. The server records it,
   * flagged, whatever is left, even if it had rejected the online copy whose answer was lost.
   */
  async function markOffline(id: string): Promise<void> {
    const entry = await storage.get(id);
    if (!entry || entry.status === 'done' || entry.payload.isOnline !== true) {
      return;
    }
    await storage.put({
      ...entry,
      payload: { ...entry.payload, isOnline: false, cashHandedOut: true },
    });
    if (entry.status === 'failed') {
      // Rejected just before: it goes back in line with the flag.
      await outbox.retryFailed(id);
    }
  }

  /**
   * D-62: the device rolled back what a rejected command made (a refund above what is left) and
   * told the cashier: the command is settled and leaves the sync screen.
   */
  async function dismissRejected(id: string): Promise<void> {
    const entry = await storage.get(id);
    if (entry?.status !== 'failed') {
      return;
    }
    await storage.put({ ...entry, status: 'done' });
    await refreshStats();
  }

  /** Commands not accepted yet, newest first, for the sync screen (SYNC-05). */
  async function listOpen(): Promise<OutboxEntry[]> {
    return (await storage.listOpen()).reverse();
  }

  /** Takes the device's counters back from a snapshot (SYNC-06): never reuse a number. */
  async function restoreCounters(snapshot: SyncSnapshot): Promise<void> {
    await storage.ensureSeqAtLeast(snapshot.counters.lastSeq);
    await ensureInvoiceNumberAtLeast(snapshot.counters.lastInvoiceNumber, database);
  }

  /** Downloads the snapshot again (SYNC-02); keeps the stored one when it fails. */
  async function refreshSnapshot(): Promise<SyncSnapshot | null> {
    if (!client.http.tokenStore.get()) {
      return snapshotStore.get();
    }
    try {
      const snapshot = await client.sync.snapshot();
      reportRequest(null);
      await saveSnapshot(snapshot, database);
      await restoreCounters(snapshot);
      return snapshot;
    } catch (error) {
      reportRequest(error);
      return snapshotStore.get();
    }
  }

  /** Starts the timers; returns a function that stops them. */
  function start(): () => void {
    void refreshStats();
    void push();
    const pushTimer = setInterval(() => {
      if (networkStore.get() === 'online') {
        void push();
      }
    }, PUSH_INTERVAL_MS);
    const snapshotTimer = setInterval(() => {
      if (networkStore.get() === 'online') {
        void refreshSnapshot();
      }
    }, SNAPSHOT_REFRESH_MS);
    let wasOnline = networkStore.get() === 'online';
    const stopNetwork = networkStore.subscribe(() => {
      const isOnline = networkStore.get() === 'online';
      // Back online: commands waiting out a back-off go now instead of minutes later.
      if (isOnline && !wasOnline) {
        void pushNow();
      }
      wasOnline = isOnline;
    });
    return () => {
      clearInterval(pushTimer);
      clearInterval(snapshotTimer);
      stopNetwork();
      if (timer) {
        clearTimeout(timer);
      }
    };
  }

  /** Stops the retry timer (tests, or before the database closes). */
  function stop(): void {
    isStopped = true;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }

  return {
    outbox,
    stop,
    state,
    enqueue,
    push,
    retryFailed,
    pushNow,
    markOffline,
    dismissRejected,
    listOpen,
    refreshStats,
    restoreCounters,
    refreshSnapshot,
    start,
  };
}

/** The sync engine of a POS. */
export type SyncEngine = ReturnType<typeof createSyncEngine>;

/** The sync engine of the running app. */
export const syncEngine = createSyncEngine({ api, database: db });
