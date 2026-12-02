import { useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useApi, useDeviceStaff } from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import { Button, ErrorState, Icon, PinInput, Skeleton, Spinner, StaffPicker } from '@fnb/ui-pos';

import { useErrorCodeText } from '../../lib/error-message';
import { changeLocale } from '../../lib/i18n';
import { networkStore } from '../../lib/network';
import { useStore } from '../../lib/store';
import { SettingsBar } from '../../shared-components/settings-bar';
import { deviceStore, forgetDevice } from '../device/device-store';
import { hoursUntilExpiry, snapshotStore } from '../sync/snapshot-store';
import { unlock } from './unlock';

import type { UnlockFailure } from './unlock';
import type { StaffSummary } from '@fnb/ui-pos';
import type { TFunction } from 'i18next';

function failureMessage(
  t: TFunction<'pos'>,
  codeText: (code: string) => string,
  failure: UnlockFailure,
): string {
  switch (failure.reason) {
    case 'wrong_pin':
      return failure.attemptsLeft === null
        ? t('lock.errors.wrongPin')
        : t('lock.errors.wrongPinLeft', { left: String(failure.attemptsLeft) });
    case 'locked':
      return t('lock.errors.locked');
    case 'must_change_pin':
      return t('lock.errors.mustChangePin');
    case 'snapshot_expired':
      return t('lock.errors.snapshotExpired');
    case 'offline_unavailable':
      return t('lock.errors.offlineUnavailable');
    case 'device_revoked':
      return t('lock.errors.deviceRevoked');
    case 'error':
      return codeText(failure.code);
  }
}

/** Lock screen: pick your name, then type your PIN (CORE-13, D-22; mockup `pos-login`). */
export function LockPage() {
  const { t, i18n } = useTranslation('pos');
  const { t: tc } = useTranslation('common');
  const codeText = useErrorCodeText();
  const locale = resolveLocale(i18n.language);
  const api = useApi();
  const navigate = useNavigate();
  const device = useStore(deviceStore);
  const snapshot = useStore(snapshotStore);
  const network = useStore(networkStore);
  const staffQuery = useDeviceStaff(device?.deviceToken ?? null, {
    enabled: network === 'online',
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pin, setPin] = useState('');
  const [failure, setFailure] = useState<UnlockFailure | null>(null);
  const [isChecking, setIsChecking] = useState(false);

  // The server list is freshest; the snapshot keeps the lock screen working offline.
  const staff: StaffSummary[] = useMemo(() => {
    const roles = new Map((snapshot?.staff ?? []).map((person) => [person.userId, person]));
    const source =
      staffQuery.data ??
      (snapshot?.staff ?? []).map((person) => ({
        userId: person.userId,
        fullName: person.fullName,
        isLocked: person.isLocked,
      }));
    return source.map((person) => {
      const role = roles.get(person.userId)?.roleName;
      return {
        id: person.userId,
        name: person.fullName,
        isLocked: person.isLocked,
        ...(role ? { role: localize(role, locale) } : {}),
      };
    });
  }, [staffQuery.data, snapshot, locale]);
  const selected = staff.find((person) => person.id === selectedId);

  const submit = async (typed: string) => {
    if (!selected) {
      return;
    }
    setIsChecking(true);
    try {
      const result = await unlock(selected.id, selected.name, typed, { api });
      if (result.ok) {
        await navigate({ to: '/' });
        return;
      }
      setFailure(result);
      setPin('');
    } finally {
      setIsChecking(false);
    }
  };

  const registerAgain = async () => {
    await forgetDevice();
    await navigate({ to: '/register' });
  };

  const isLoading = staff.length === 0 && staffQuery.isPending && network === 'online';
  const hours = hoursUntilExpiry(snapshot);

  return (
    <div className="bg-bg-subtle text-text flex min-h-dvh flex-col">
      <header className="border-border bg-bg flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2">
        <div className="flex flex-col">
          <span className="font-bold">{device?.branchName ?? ''}</span>
          <span className="text-text-muted text-sm">
            {t('lock.device', { name: device?.name ?? '', code: device?.code ?? '' })}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span
            className={
              network === 'online'
                ? 'bg-success-subtle text-success-text h-touch-min inline-flex items-center gap-2 rounded-full px-3 text-sm font-semibold'
                : 'bg-warning-subtle text-warning-text h-touch-min inline-flex items-center gap-2 rounded-full px-3 text-sm font-semibold'
            }
          >
            <Icon name={network === 'online' ? 'wifi' : 'wifi-off'} size={16} />
            {tc(`posUi.network.${network}`)}
          </span>
          <SettingsBar onLocaleChange={(next) => void changeLocale(next)} />
        </div>
      </header>
      <main className="flex flex-1 flex-col gap-6 p-4 lg:flex-row">
        <section className="flex flex-1 flex-col gap-4">
          <div>
            <h1 className="text-2xl font-bold">{t('lock.title')}</h1>
            <p className="text-text-muted">
              {t('lock.subtitle', { branch: device?.branchName ?? '' })}
            </p>
          </div>
          {isLoading ? (
            <div className="grid grid-cols-2 gap-3">
              <Skeleton shape="rect" />
              <Skeleton shape="rect" />
            </div>
          ) : staff.length === 0 ? (
            staffQuery.isError ? (
              <ErrorState
                message={t('lock.loadFailed')}
                onRetry={() => void staffQuery.refetch()}
              />
            ) : (
              <p className="text-text-muted">{t('lock.noStaff')}</p>
            )
          ) : (
            <StaffPicker
              label={t('lock.title')}
              staff={staff}
              selectedId={selectedId}
              onSelect={(id) => {
                setSelectedId(id);
                setPin('');
                setFailure(null);
              }}
            />
          )}
          <p className="text-text-muted flex items-center gap-2 text-sm">
            <Icon name="info" size={16} />
            {snapshot && hours > 0
              ? t('lock.expiresIn', { hours: String(hours) })
              : t('lock.offlineHint')}
          </p>
        </section>
        <section className="border-border bg-bg flex flex-col items-center gap-4 rounded-lg border p-6 lg:w-96">
          {selected ? (
            <>
              <p className="text-xl font-bold">{selected.name}</p>
              <p className="text-text-muted">{t('lock.enterPin')}</p>
              <PinInput
                value={pin}
                onChange={(value) => {
                  setPin(value);
                  setFailure(null);
                }}
                onComplete={(typed) => void submit(typed)}
                disabled={isChecking}
                label={t('lock.pinOf', { name: selected.name })}
                {...(failure ? { error: failureMessage(t, codeText, failure) } : {})}
              />
              {isChecking ? <Spinner label={t('lock.checking')} /> : null}
              {failure?.reason === 'device_revoked' ? (
                <Button onClick={() => void registerAgain()}>{t('lock.registerAgain')}</Button>
              ) : null}
            </>
          ) : (
            <p className="text-text-muted py-12 text-center">{t('lock.pickFirst')}</p>
          )}
        </section>
      </main>
    </div>
  );
}
