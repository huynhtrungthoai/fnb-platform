import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Card, Icon, Input, SegmentedControl, toast } from '@fnb/ui-pos';

import { api } from '../../lib/api';
import { useApiErrorMessage } from '../../lib/error-message';
import { changeLocale } from '../../lib/i18n';
import { SettingsBar } from '../../shared-components/settings-bar';
import { registerDevice } from './register-device';

import type { DeviceKind, Me, MeBranch } from '@fnb/contract';

type Step = 'signIn' | 'details';

const KINDS: readonly DeviceKind[] = ['pos', 'handheld', 'kds'];

function manageableBranches(me: Me | null): MeBranch[] {
  return (me?.branches ?? []).filter(
    (entry) => entry.branch.isActive && entry.permissions.includes('device.manage'),
  );
}

/** First-time setup of a device (CORE-30, mockup P24 `pos-device-register`). */
export function RegisterPage() {
  const { t } = useTranslation(['pos', 'errors', 'common']);
  const navigate = useNavigate();
  const errorText = useApiErrorMessage();
  const [step, setStep] = useState<Step>('signIn');
  const [username, setUsername] = useState('');
  const [secret, setSecret] = useState('');
  const [me, setMe] = useState<Me | null>(null);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<DeviceKind>('pos');
  const [error, setError] = useState<string | undefined>();
  const [isBusy, setIsBusy] = useState(false);
  const branches = manageableBranches(me);

  const signIn = async () => {
    setIsBusy(true);
    setError(undefined);
    try {
      await api.auth.login({ username, secret });
      const current = await api.auth.me();
      setMe(current);
      setBranchId(manageableBranches(current)[0]?.branch.id ?? null);
      setSecret('');
      setStep('details');
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setIsBusy(false);
    }
  };

  const activate = async () => {
    if (!branchId) {
      return;
    }
    setIsBusy(true);
    setError(undefined);
    try {
      const { code } = await registerDevice(api, { branchId, name: name.trim(), kind });
      toast({ tone: 'success', message: t('register.done', { code }) });
      await navigate({ to: '/lock' });
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setIsBusy(false);
    }
  };

  const signOut = async () => {
    await api.auth.logout();
    setMe(null);
    setStep('signIn');
  };

  const steps = [
    {
      key: 'signIn',
      label: t('register.steps.signIn'),
      state: step === 'signIn' ? 'current' : 'done',
    },
    {
      key: 'details',
      label: t('register.steps.details'),
      state: step === 'details' ? 'current' : 'todo',
    },
    { key: 'activate', label: t('register.steps.activate'), state: 'todo' },
  ] as const;

  return (
    <div className="bg-bg-subtle text-text min-h-dvh">
      <header className="border-border bg-bg flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2">
        <span className="text-lg font-bold">{t('register.subtitle')}</span>
        <SettingsBar onLocaleChange={(locale) => void changeLocale(locale)} />
      </header>
      <main className="max-w-dialog-lg mx-auto flex flex-col gap-4 p-4 md:flex-row">
        <section className="flex flex-col gap-3 md:w-72">
          <h1 className="text-2xl font-bold">{t('register.title')}</h1>
          <p className="text-text-muted">{t('register.intro')}</p>
          <ol aria-label={t('register.steps.label')} className="flex flex-col gap-2">
            {steps.map((item, index) => (
              <li
                key={item.key}
                aria-current={item.state === 'current' ? 'step' : undefined}
                className={
                  item.state === 'current'
                    ? 'border-border bg-bg flex min-h-12 items-center gap-3 rounded-md border px-3'
                    : 'text-text-muted flex min-h-12 items-center gap-3 px-3'
                }
              >
                <span
                  className={
                    item.state === 'done'
                      ? 'bg-success-subtle text-success-text inline-flex size-8 items-center justify-center rounded-full'
                      : item.state === 'current'
                        ? 'bg-primary text-primary-fg inline-flex size-8 items-center justify-center rounded-full font-bold'
                        : 'bg-bg-muted inline-flex size-8 items-center justify-center rounded-full font-bold'
                  }
                >
                  {item.state === 'done' ? <Icon name="check" size={16} /> : index + 1}
                </span>
                {item.label}
              </li>
            ))}
          </ol>
        </section>
        <Card className="flex-1">
          {step === 'signIn' ? (
            <form
              className="flex flex-col gap-4"
              onSubmit={(event) => {
                event.preventDefault();
                void signIn();
              }}
            >
              <Input
                label={t('register.username')}
                value={username}
                autoComplete="username"
                onChange={setUsername}
              />
              <Input
                label={t('register.secret')}
                type="password"
                value={secret}
                autoComplete="current-password"
                onChange={setSecret}
                {...(error ? { error } : {})}
              />
              <Button
                type="submit"
                variant="primary"
                loading={isBusy}
                disabled={username.trim() === '' || secret === ''}
              >
                {t('register.signIn')}
              </Button>
            </form>
          ) : (
            <div className="flex flex-col gap-4">
              <p className="bg-success-subtle text-success-text flex items-center gap-2 rounded-md px-3 py-2">
                <Icon name="circle-check" size={20} />
                {t('register.signedInAs', {
                  name: me?.user.fullName ?? '',
                  username: me?.user.username ?? '',
                })}
              </p>
              {branches.length === 0 ? (
                <p role="alert" className="text-danger-text">
                  {t('register.noBranch')}
                </p>
              ) : (
                <>
                  <SegmentedControl
                    label={t('register.branch')}
                    value={branchId ?? ''}
                    className="flex-wrap"
                    options={branches.map((entry) => ({
                      value: entry.branch.id,
                      label: `${entry.branch.code} · ${entry.branch.name}`,
                    }))}
                    onChange={setBranchId}
                  />
                  <Input
                    label={t('register.deviceName')}
                    hint={t('register.deviceNameHint')}
                    value={name}
                    maxLength={60}
                    onChange={setName}
                  />
                  <div className="flex flex-col gap-2">
                    <SegmentedControl
                      label={t('register.kind')}
                      value={kind}
                      className="flex-wrap"
                      options={KINDS.map((value) => ({
                        value,
                        label: t(`register.kinds.${value}`),
                      }))}
                      onChange={setKind}
                    />
                    <span className="text-text-muted text-sm">
                      {t(`register.kinds.${kind}Hint`)}
                    </span>
                  </div>
                  <p className="text-text-muted flex gap-2 text-sm">
                    <Icon name="info" size={20} />
                    {t('register.codeNote')}
                  </p>
                </>
              )}
              {error ? (
                <p role="alert" className="text-danger-text">
                  {error}
                </p>
              ) : null}
              <div className="flex flex-wrap justify-end gap-3">
                <Button onClick={() => void signOut()} disabled={isBusy}>
                  {t('register.signOutManager')}
                </Button>
                <Button
                  variant="primary"
                  loading={isBusy}
                  disabled={branchId === null || name.trim() === ''}
                  onClick={() => void activate()}
                >
                  {t('register.activate')}
                </Button>
              </div>
            </div>
          )}
        </Card>
      </main>
    </div>
  );
}
