import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCreateKitchenStation, useUpdateKitchenStation } from '@fnb/api-client';
import { localize, resolveLocale } from '@fnb/i18n';
import {
  Button,
  Dialog,
  Input,
  LocalizedInput,
  SegmentedControl,
  Switch,
  toast,
} from '@fnb/ui-web';

import { useApiErrorMessage } from '../../lib/form-errors';

import type { KitchenStation, LocalizedText, StationReceiveMode } from '@fnb/contract';

export interface StationDialogProps {
  /** The station being edited; null adds a new one. */
  station: KitchenStation | null;
  onClose: () => void;
}

const MODES: readonly StationReceiveMode[] = ['printer', 'screen', 'both'];

/** Minutes typed in a field, or null when not a whole number from 1 to 240. */
function minutesOf(value: string): number | null {
  const minutes = Number(value);
  return Number.isInteger(minutes) && minutes >= 1 && minutes <= 240 ? minutes : null;
}

/** Add or edit one station: name in both languages, how it receives tickets, the two timers. */
export function StationDialog({ station, onClose }: StationDialogProps) {
  const { t, i18n } = useTranslation(['kitchen', 'common']);
  const locale = resolveLocale(i18n.language);
  const apiErrorMessage = useApiErrorMessage();
  const create = useCreateKitchenStation();
  const update = useUpdateKitchenStation();
  const [name, setName] = useState<LocalizedText>(station?.name ?? { vi: '' });
  const [mode, setMode] = useState<StationReceiveMode>(station?.receiveMode ?? 'both');
  const [warn, setWarn] = useState(String(station?.warnMinutes ?? 8));
  const [over, setOver] = useState(String(station?.overdueMinutes ?? 12));
  const [isActive, setActive] = useState(station?.isActive ?? true);
  const [isSubmitted, setSubmitted] = useState(false);
  const warnMinutes = minutesOf(warn);
  const overdueMinutes = minutesOf(over);
  const nameError =
    isSubmitted && name.vi.trim() === '' ? t('common:validation.required') : undefined;
  const orderError =
    warnMinutes !== null && overdueMinutes !== null && warnMinutes > overdueMinutes
      ? t('stations.dialog.warnAfterOver')
      : undefined;

  const submit = async () => {
    setSubmitted(true);
    if (name.vi.trim() === '' || warnMinutes === null || overdueMinutes === null || orderError) {
      return;
    }
    const input = { name, receiveMode: mode, warnMinutes, overdueMinutes };
    try {
      const saved = station
        ? await update.mutateAsync({ id: station.id, input: { ...input, isActive } })
        : await create.mutateAsync(input);
      const label = localize(saved.name, locale);
      toast({
        tone: 'success',
        message: station
          ? t('stations.toast.saved', { name: label })
          : t('stations.toast.created', { name: label }),
      });
      onClose();
    } catch (error) {
      toast({ tone: 'danger', message: apiErrorMessage(error) });
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={
        station
          ? t('stations.dialog.editTitle', { name: localize(station.name, locale) })
          : t('stations.dialog.createTitle')
      }
      description={t('stations.dialog.description')}
      footer={
        <>
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button
            variant="primary"
            icon="check"
            loading={create.isPending || update.isPending}
            onClick={() => {
              void submit();
            }}
          >
            {t('common:actions.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <LocalizedInput
          label={t('stations.dialog.name')}
          value={name}
          onChange={setName}
          {...(nameError ? { error: nameError } : {})}
        />
        <div className="flex flex-col gap-1">
          <span className="text-text text-sm font-medium">{t('stations.card.mode')}</span>
          <SegmentedControl
            label={t('stations.card.mode')}
            value={mode}
            options={MODES.map((value) => ({ value, label: t(`stations.modes.${value}`) }))}
            onChange={setMode}
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input
            label={t('stations.dialog.warn')}
            type="number"
            inputMode="numeric"
            value={warn}
            onChange={setWarn}
            hint={t('stations.dialog.minutes')}
            {...(isSubmitted && warnMinutes === null
              ? { error: t('stations.dialog.minutes') }
              : orderError
                ? { error: orderError }
                : {})}
          />
          <Input
            label={t('stations.dialog.over')}
            type="number"
            inputMode="numeric"
            value={over}
            onChange={setOver}
            hint={t('stations.dialog.minutes')}
            {...(isSubmitted && overdueMinutes === null
              ? { error: t('stations.dialog.minutes') }
              : {})}
          />
        </div>
        {station ? (
          <Switch
            checked={isActive}
            onChange={setActive}
            label={t('stations.dialog.active')}
            description={t('stations.dialog.activeHint')}
          />
        ) : null}
      </div>
    </Dialog>
  );
}
