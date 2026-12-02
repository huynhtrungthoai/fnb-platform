import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  useCreatePrinter,
  useDeletePrinter,
  useMe,
  usePrinters,
  useUpdatePrinter,
} from '@fnb/api-client';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  DataTable,
  Dialog,
  EmptyState,
  IconButton,
  Input,
  SegmentedControl,
  Switch,
  toast,
} from '@fnb/ui-web';

import { resolveWorkingAccess } from '../../lib/access';
import { useSelectedBranchId } from '../../lib/branch-store';
import { useApiErrorMessage } from '../../lib/form-errors';

import type { PaperSize, Printer, PrinterConnection, RenderMode } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

/**
 * HT7 printers of the working branch (PRINT-12, M3-29, `printer.manage`): LAN printers by
 * address and the others for reference. The POS lists the active ones from its snapshot and
 * adds them to the device; pairing Bluetooth and roles stay on each device (18).
 */
export function PrintersSection() {
  const { t } = useTranslation('devices');
  const apiErrorMessage = useApiErrorMessage();
  const working = resolveWorkingAccess(useMe().data, useSelectedBranchId()).current;
  const printers = usePrinters();
  const update = useUpdatePrinter();
  const remove = useDeletePrinter();
  const [editing, setEditing] = useState<Printer | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Printer | null>(null);
  const failed = (error: unknown) => {
    toast({ tone: 'danger', message: apiErrorMessage(error) });
  };

  const columns: Column<Printer>[] = [
    {
      key: 'name',
      header: t('printers.columns.name'),
      cell: (printer) => <span className="font-semibold">{printer.name}</span>,
    },
    {
      key: 'connection',
      header: t('printers.columns.connection'),
      cell: (printer) => (
        <span className="flex flex-col">
          {t(`printers.connections.${printer.connection}`)}
          {printer.address ? (
            <code className="text-text-muted text-xs">{printer.address}</code>
          ) : null}
        </span>
      ),
    },
    {
      key: 'paper',
      header: t('printers.columns.paper'),
      cell: (printer) =>
        printer.charsPerLine
          ? t('printers.paperWithChars', {
              paper: printer.paper.toUpperCase(),
              chars: printer.charsPerLine,
            })
          : printer.paper.toUpperCase(),
    },
    {
      key: 'mode',
      header: t('printers.columns.mode'),
      hideOnMobile: true,
      cell: (printer) => (
        <span className="flex flex-col">
          {t(`printers.modes.${printer.renderMode}`)}
          {printer.hasDrawer ? (
            <span className="text-text-muted text-xs">{t('printers.withDrawer')}</span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'active',
      header: t('printers.columns.active'),
      cell: (printer) => (
        <Switch
          label={t('printers.activeLabel', { name: printer.name })}
          hideLabel
          checked={printer.isActive}
          onChange={(isActive) => {
            update.mutate({ id: printer.id, input: { isActive } }, { onError: failed });
          }}
        />
      ),
    },
    {
      key: 'actions',
      header: t('printers.columns.actions'),
      align: 'end',
      cell: (printer) => (
        <span className="flex justify-end gap-1">
          <IconButton
            icon="edit"
            label={t('printers.edit', { name: printer.name })}
            onClick={() => {
              setEditing(printer);
            }}
          />
          <IconButton
            icon="trash"
            label={t('printers.delete', { name: printer.name })}
            onClick={() => {
              setDeleting(printer);
            }}
          />
        </span>
      ),
    },
  ];

  return (
    <Card
      title={t('printers.title', { branch: working?.branch.name ?? '' })}
      padding="none"
      actions={
        <Button
          icon="plus"
          onClick={() => {
            setEditing('new');
          }}
        >
          {t('printers.add')}
        </Button>
      }
    >
      <p className="text-text-muted px-4 pt-3 text-sm">{t('printers.hint')}</p>
      <DataTable
        label={t('printers.listLabel')}
        columns={columns}
        rows={printers.data}
        rowKey={(printer) => printer.id}
        loading={printers.isPending}
        error={printers.isError}
        onRetry={() => {
          void printers.refetch();
        }}
        rowTone={(printer) => (printer.isActive ? 'default' : 'muted')}
        empty={<EmptyState title={t('printers.empty')} />}
      />
      {editing ? (
        <PrinterDialog
          printer={editing === 'new' ? null : editing}
          onClose={() => {
            setEditing(null);
          }}
        />
      ) : null}
      {deleting ? (
        <ConfirmDialog
          open
          tone="danger"
          title={t('printers.confirmDelete.title', { name: deleting.name })}
          description={t('printers.confirmDelete.body')}
          confirmLabel={t('printers.confirmDelete.confirm')}
          confirmIcon="trash"
          loading={remove.isPending}
          onClose={() => {
            setDeleting(null);
          }}
          onConfirm={() => {
            remove.mutate(deleting.id, {
              onSuccess: () => {
                setDeleting(null);
                toast({ tone: 'success', message: t('printers.deleted') });
              },
              onError: (error) => {
                setDeleting(null);
                failed(error);
              },
            });
          }}
        />
      ) : null}
    </Card>
  );
}

function PrinterDialog({ printer, onClose }: { printer: Printer | null; onClose: () => void }) {
  const { t } = useTranslation(['devices', 'common']);
  const apiErrorMessage = useApiErrorMessage();
  const create = useCreatePrinter();
  const update = useUpdatePrinter();
  const [name, setName] = useState(printer?.name ?? '');
  const [connection, setConnection] = useState<PrinterConnection>(printer?.connection ?? 'lan');
  const [address, setAddress] = useState(printer?.address ?? '');
  const [paper, setPaper] = useState<PaperSize>(printer?.paper ?? 'k80');
  const [renderMode, setRenderMode] = useState<RenderMode>(printer?.renderMode ?? 'raster');
  const [chars, setChars] = useState(printer?.charsPerLine ? String(printer.charsPerLine) : '');
  const [hasDrawer, setHasDrawer] = useState(printer?.hasDrawer ?? false);
  const [isSubmitted, setSubmitted] = useState(false);
  const charsValue = chars.trim() === '' ? null : Number(chars);
  const problems = {
    name: name.trim() === '' ? t('printers.errors.name') : undefined,
    address:
      connection === 'lan' && !/^[A-Za-z0-9.-]+(:\d{1,5})?$/.test(address.trim())
        ? t('printers.errors.address')
        : undefined,
    chars:
      charsValue !== null && (!Number.isInteger(charsValue) || charsValue < 16 || charsValue > 64)
        ? t('printers.errors.chars')
        : undefined,
  };
  const isValid = Object.values(problems).every((problem) => problem === undefined);
  const show = (problem: string | undefined) => (isSubmitted ? problem : undefined);

  const submit = () => {
    setSubmitted(true);
    if (!isValid) {
      return;
    }
    const input = {
      name: name.trim(),
      connection,
      address: connection === 'lan' ? address.trim() : null,
      paper,
      renderMode,
      charsPerLine: charsValue,
      hasDrawer,
    };
    const done = () => {
      toast({ tone: 'success', message: t('printers.saved', { name: input.name }) });
      onClose();
    };
    const failed = (error: unknown) => {
      toast({ tone: 'danger', message: apiErrorMessage(error) });
    };
    if (printer) {
      update.mutate({ id: printer.id, input }, { onSuccess: done, onError: failed });
    } else {
      create.mutate(input, { onSuccess: done, onError: failed });
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={printer ? t('printers.edit', { name: printer.name }) : t('printers.add')}
      footer={
        <>
          <Button onClick={onClose}>{t('common:actions.cancel')}</Button>
          <Button
            variant="primary"
            icon="check"
            loading={create.isPending || update.isPending}
            onClick={submit}
          >
            {t('common:actions.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Input
          label={t('printers.columns.name')}
          value={name}
          maxLength={60}
          onChange={setName}
          error={show(problems.name)}
        />
        <SegmentedControl
          label={t('printers.columns.connection')}
          value={connection}
          options={(['lan', 'bluetooth', 'usb'] as const).map((value) => ({
            value,
            label: t(`printers.connections.${value}`),
          }))}
          onChange={setConnection}
        />
        {connection === 'lan' ? (
          <Input
            label={t('printers.address')}
            value={address}
            placeholder={t('printers.addressPlaceholder')}
            hint={t('printers.addressHint')}
            onChange={setAddress}
            error={show(problems.address)}
          />
        ) : null}
        <SegmentedControl
          label={t('printers.columns.paper')}
          value={paper}
          options={[
            { value: 'k57', label: 'K57' },
            { value: 'k80', label: 'K80' },
          ]}
          onChange={setPaper}
        />
        <SegmentedControl
          label={t('printers.columns.mode')}
          value={renderMode}
          options={(['raster', 'text'] as const).map((value) => ({
            value,
            label: t(`printers.modes.${value}`),
          }))}
          onChange={setRenderMode}
        />
        <Input
          label={t('printers.chars')}
          value={chars}
          inputMode="numeric"
          hint={t('printers.charsHint')}
          onChange={setChars}
          error={show(problems.chars)}
        />
        <Switch label={t('printers.drawer')} checked={hasDrawer} onChange={setHasDrawer} />
        <p className="text-text-muted text-sm">
          <Badge icon="info">{t('printers.posNote')}</Badge>
        </p>
      </div>
    </Dialog>
  );
}
