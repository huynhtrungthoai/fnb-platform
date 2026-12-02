import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Dialog, Input, SegmentedControl } from '@fnb/ui-pos';
import { uuidv7 } from '@fnb/utils';

import type { Printer } from './printer-store';

export interface PrinterFormProps {
  printer: Printer | null;
  onClose: () => void;
  onSave: (printer: Printer) => void;
}

/** LAN address `ip` or `ip:port`; the port defaults to 9100 (PRINT-12). */
export function normalizeLanAddress(value: string): string | null {
  const match = /^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?$/.exec(value.trim());
  if (!match?.[1]) {
    return null;
  }
  const port = Number(match[2] ?? '9100');
  const parts = match[1].split('.').map(Number);
  return parts.every((part) => part <= 255) && port > 0 && port <= 65_535
    ? `${match[1]}:${String(port)}`
    : null;
}

/**
 * Adds or edits a printer of the device (PRINT-11, 12, 13, 17; mockup `pos-printers`). Bluetooth
 * scanning and LAN sending wait for the hardware spike (TODO(M3-00)); a "preview" printer prints
 * on screen meanwhile.
 */
export function PrinterForm({ printer, onClose, onSave }: PrinterFormProps) {
  const { t } = useTranslation('pos');
  const [name, setName] = useState(printer?.name ?? '');
  const [connection, setConnection] = useState<Printer['connection']>(
    printer?.connection ?? 'preview',
  );
  const [address, setAddress] = useState(printer?.address ?? '');
  const [paper, setPaper] = useState<Printer['paper']>(printer?.paper ?? 'k80');
  const [renderMode, setRenderMode] = useState<Printer['renderMode']>(
    printer?.renderMode ?? 'raster',
  );
  const [chars, setChars] = useState(printer?.charsPerLine ? String(printer.charsPerLine) : '');
  const [role, setRole] = useState<'main' | 'fallback' | 'none'>(
    printer?.roles.length === 0 ? 'none' : printer?.isFallback ? 'fallback' : 'main',
  );
  const [hasDrawer, setHasDrawer] = useState<'yes' | 'no'>(
    printer?.hasDrawer === false ? 'no' : 'yes',
  );
  const lanAddress = connection === 'lan' ? normalizeLanAddress(address) : null;
  const charsValue = chars.trim() === '' ? null : Number(chars);
  const isCharsValid =
    charsValue === null || (Number.isInteger(charsValue) && charsValue >= 16 && charsValue <= 64);
  const canSave =
    name.trim() !== '' &&
    isCharsValid &&
    (connection !== 'lan' || lanAddress !== null) &&
    (connection !== 'bluetooth' || address.trim() !== '');

  return (
    <Dialog
      open
      onClose={onClose}
      title={printer ? t('printers.editTitle') : t('printers.addTitle')}
      description={t('printers.testHint')}
      size="lg"
      footer={
        <>
          <Button onClick={onClose}>{t('sale.cancel')}</Button>
          <Button
            variant="primary"
            disabled={!canSave}
            onClick={() => {
              onSave({
                id: printer?.id ?? uuidv7(),
                name: name.trim(),
                connection,
                address:
                  connection === 'lan'
                    ? lanAddress
                    : connection === 'bluetooth'
                      ? address.trim()
                      : null,
                paper,
                renderMode,
                charsPerLine: charsValue,
                roles: role === 'none' ? [] : ['bill'],
                isFallback: role === 'fallback',
                hasDrawer: hasDrawer === 'yes',
              });
            }}
          >
            {t('printers.saveAndTest')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <SegmentedControl
          label={t('printers.connection')}
          value={connection}
          options={[
            { value: 'preview', label: t('printers.connections.preview'), icon: 'monitor' },
            { value: 'lan', label: t('printers.connections.lan'), icon: 'wifi' },
            { value: 'bluetooth', label: t('printers.connections.bluetooth'), icon: 'printer' },
          ]}
          onChange={setConnection}
        />
        {connection === 'lan' ? (
          <Input
            label={t('printers.lanAddress')}
            hint={t('printers.lanHint')}
            value={address}
            inputMode="decimal"
            onChange={setAddress}
            {...(address.trim() !== '' && lanAddress === null
              ? { error: t('printers.lanInvalid') }
              : {})}
          />
        ) : null}
        {connection === 'bluetooth' ? (
          <Input
            label={t('printers.bluetoothAddress')}
            hint={t('printers.bluetoothHint')}
            value={address}
            onChange={setAddress}
          />
        ) : null}
        {connection !== 'preview' ? (
          <p role="note" className="bg-warning-subtle text-warning-text rounded-md p-3 text-sm">
            {t('printers.transportPending')}
          </p>
        ) : null}
        <Input label={t('printers.name')} value={name} maxLength={60} onChange={setName} />
        <SegmentedControl
          label={t('printers.paper')}
          value={paper}
          options={[
            { value: 'k57', label: 'K57' },
            { value: 'k80', label: 'K80' },
          ]}
          onChange={setPaper}
        />
        <SegmentedControl
          label={t('printers.renderMode')}
          value={renderMode}
          options={[
            { value: 'raster', label: t('printers.modes.raster') },
            { value: 'text', label: t('printers.modes.text') },
          ]}
          onChange={setRenderMode}
        />
        <Input
          label={t('printers.charsPerLine')}
          hint={t('printers.charsHint')}
          value={chars}
          inputMode="numeric"
          onChange={setChars}
          {...(!isCharsValid ? { error: t('printers.charsInvalid') } : {})}
        />
        <SegmentedControl
          label={t('printers.role')}
          value={role}
          options={[
            { value: 'main', label: t('printers.roles.main') },
            { value: 'fallback', label: t('printers.roles.fallback') },
            { value: 'none', label: t('printers.roles.none') },
          ]}
          onChange={setRole}
        />
        <SegmentedControl
          label={t('printers.drawer')}
          value={hasDrawer}
          options={[
            { value: 'yes', label: t('printers.drawerYes') },
            { value: 'no', label: t('printers.drawerNo') },
          ]}
          onChange={setHasDrawer}
        />
      </div>
    </Dialog>
  );
}
