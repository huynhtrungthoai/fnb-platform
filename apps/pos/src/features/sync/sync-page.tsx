import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Badge, Button, Card, DateTime, EmptyState, OfflineBanner, SyncStatus } from '@fnb/ui-pos';

import { useErrorCodeText } from '../../lib/error-message';
import { networkStore } from '../../lib/network';
import { useStore } from '../../lib/store';
import { lockDevice } from '../session/session-store';
import { PosScreen } from '../shell/pos-screen';
import { hoursUntilExpiry, snapshotStore } from './snapshot-store';
import { syncEngine } from './sync-engine';

import type { OutboxEntry, OutboxStatus } from '@fnb/pos-core';
import type { BadgeTone } from '@fnb/ui-pos';

const STATUS_TONES: Record<OutboxStatus, BadgeTone> = {
  pending: 'info',
  in_flight: 'info',
  waiting_retry: 'warning',
  done: 'success',
  failed: 'danger',
};

/**
 * Sync status (SYNC-05, mockup `pos-device-settings`): network, commands waiting, commands the
 * server refused (kept until someone sends them again, 04), and the age of the snapshot.
 */
export function SyncPage() {
  const { t } = useTranslation('pos');
  const codeText = useErrorCodeText();
  const navigate = useNavigate();
  const state = useStore(syncEngine.state);
  const network = useStore(networkStore);
  const snapshot = useStore(snapshotStore);
  const [entries, setEntries] = useState<OutboxEntry[]>([]);

  const reload = useCallback(() => {
    void syncEngine.listOpen().then(setEntries);
  }, []);

  useEffect(() => {
    reload();
    return syncEngine.state.subscribe(reload);
  }, [reload]);

  const statusText = (status: OutboxStatus): string => {
    switch (status) {
      case 'pending':
        return t('sync.status.pending');
      case 'in_flight':
        return t('sync.status.inFlight');
      case 'waiting_retry':
        return t('sync.status.waitingRetry');
      case 'done':
        return t('sync.status.done');
      case 'failed':
        return t('sync.status.failed');
    }
  };

  return (
    <PosScreen>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
        <h1 className="text-2xl font-bold">{t('sync.title')}</h1>
        {network === 'offline' ? <OfflineBanner pendingCount={state.waiting} /> : null}
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SyncStatus pending={state.waiting} failed={state.failed} />
            <span className="text-text-muted">
              {state.lastSyncedAt ? (
                <>
                  {t('sync.lastSynced')} <DateTime value={state.lastSyncedAt} />
                </>
              ) : (
                t('sync.neverSynced')
              )}
            </span>
            <Button
              icon="refresh"
              loading={state.isPushing}
              disabled={network === 'offline'}
              onClick={() => void syncEngine.pushNow()}
            >
              {t('sync.pushNow')}
            </Button>
          </div>
          <p className="text-text-muted mt-2 text-sm">
            {snapshot
              ? t('sync.snapshot', {
                  version: String(snapshot.menu.version),
                  hours: String(hoursUntilExpiry(snapshot)),
                })
              : t('sync.noSnapshot')}
            {state.flagged > 0 ? ` · ${t('sync.flagged', { count: String(state.flagged) })}` : ''}
          </p>
        </Card>
        {state.needsOnlineSignIn ? (
          <div
            role="alert"
            className="bg-warning-subtle text-warning-text flex flex-wrap items-center justify-between gap-3 rounded-md p-3"
          >
            <span>{t('sync.needsSignIn')}</span>
            <Button
              size="md"
              icon="lock"
              onClick={() => {
                lockDevice();
                void navigate({ to: '/lock' });
              }}
            >
              {t('app.lock')}
            </Button>
          </div>
        ) : null}
        {entries.length === 0 ? (
          <EmptyState title={t('sync.allSent')} />
        ) : (
          <ul className="flex flex-col gap-2" aria-label={t('sync.commands')}>
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="border-border bg-bg flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
              >
                <span className="flex min-w-0 flex-col">
                  <span className="font-semibold">
                    #{entry.seq} · {entry.type}
                  </span>
                  <span className="text-text-muted text-sm">
                    <DateTime value={entry.occurredAt} />
                    {entry.attempts > 0
                      ? ` · ${t('sync.attempts', { count: String(entry.attempts) })}`
                      : ''}
                    {entry.lastErrorCode ? ` · ${codeText(entry.lastErrorCode)}` : ''}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  <Badge tone={STATUS_TONES[entry.status]}>{statusText(entry.status)}</Badge>
                  {entry.status === 'failed' ? (
                    <Button
                      size="md"
                      icon="retry"
                      onClick={() => void syncEngine.retryFailed(entry.id)}
                    >
                      {t('sync.retry')}
                    </Button>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PosScreen>
  );
}
