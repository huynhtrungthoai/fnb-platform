import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { localize, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Can,
  Card,
  ConfirmDialog,
  DateTime,
  EmptyState,
  IconButton,
  toast,
} from '@fnb/ui-pos';

import { useStore } from '../../lib/store';
import { PosScreen } from '../shell/pos-screen';
import { snapshotStore } from '../sync/snapshot-store';
import { PrinterForm } from './printer-form';
import { billPrinters, printersStore, savePrinters } from './printer-store';
import { printQueue, printTestPage } from './printing';
import { TemplatePreviewButton } from './template-preview-button';
import {
  createBluetoothTransport,
  createLanTransport,
  createPreviewTransport,
  TransportError,
} from './transport';

import type { PrintJob } from './print-queue';
import type { Printer } from './printer-store';
import type { PrintTransport } from './transport';
import type { BadgeTone } from '@fnb/ui-pos';

/** Key of the `printers.jobs` label of a job kind. */
function jobKey(
  kind: PrintJob['kind'],
):
  | Exclude<PrintJob['kind'], 'shift_report' | 'cash_movement' | 'kitchen_void'>
  | 'shiftReport'
  | 'cashMovement'
  | 'kitchenVoid' {
  switch (kind) {
    case 'shift_report':
      return 'shiftReport';
    case 'cash_movement':
      return 'cashMovement';
    case 'kitchen_void':
      return 'kitchenVoid';
    default:
      return kind;
  }
}

const JOB_TONES: Record<PrintJob['status'], BadgeTone> = {
  queued: 'info',
  printing: 'info',
  done: 'success',
  failed: 'danger',
};

function transportOf(printer: Printer): PrintTransport {
  switch (printer.connection) {
    case 'preview':
      return createPreviewTransport(printer.id);
    case 'lan':
      return createLanTransport();
    case 'bluetooth':
      return createBluetoothTransport();
  }
}

/**
 * Printers of this device and the print queue (PRINT-10 → 18; mockups `pos-printers`,
 * `pos-print-queue`). Setting printers up needs `printer.manage` (D-53, M3-29); test print,
 * reconnect and the queue need no permission (18 "Mã quyền").
 */
export function PrintersPage() {
  const { t, i18n } = useTranslation('pos');
  const printers = useStore(printersStore);
  const snapshot = useStore(snapshotStore);
  const queueState = useStore(printQueue.state);
  const [jobs, setJobs] = useState<PrintJob[]>([]);
  const [editing, setEditing] = useState<Printer | 'new' | null>(null);
  const [removing, setRemoving] = useState<Printer | null>(null);
  const fallback = billPrinters(printers).find((printer) => printer.isFallback);
  const stationName = (id: string) => {
    const station = snapshot?.kitchen.stations.find((item) => item.id === id);
    return station ? localize(station.name, resolveLocale(i18n.language)) : '—';
  };

  useEffect(() => {
    const reload = () => {
      void printQueue.list().then(setJobs);
    };
    reload();
    return printQueue.state.subscribe(reload);
  }, []);

  const errorText = (code: string | null): string => {
    switch (code) {
      case 'not_supported':
        return t('printers.errors.notSupported');
      case 'not_connected':
        return t('printers.errors.notConnected');
      case null:
        return '';
      default:
        return t('printers.errors.sendFailed');
    }
  };

  const save = async (printer: Printer) => {
    const others = printers.filter((item) => item.id !== printer.id);
    await savePrinters([...others, printer]);
    setEditing(null);
    await printTestPage(printer, snapshot?.settings.timezone);
    toast({ tone: 'info', message: t('printing.sent', { name: printer.name }) });
  };

  const reconnect = async (printer: Printer) => {
    try {
      await transportOf(printer).connect();
      toast({ tone: 'success', message: t('printers.connected', { name: printer.name }) });
      await printQueue.run();
    } catch (error) {
      toast({
        tone: 'danger',
        message: errorText(error instanceof TransportError ? error.code : 'send_failed'),
      });
    }
  };

  const lastFailure = (printer: Printer) =>
    jobs.find((job) => job.printerId === printer.id && job.status === 'failed');

  return (
    <PosScreen>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4 lg:flex-row">
        <section className="flex flex-1 flex-col gap-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold">{t('printers.title')}</h1>
              <p className="text-text-muted">{t('printers.subtitle')}</p>
            </div>
            <TemplatePreviewButton />
            <Can permission="printer.manage">
              <Button
                variant="primary"
                icon="plus"
                onClick={() => {
                  setEditing('new');
                }}
              >
                {t('printers.add')}
              </Button>
            </Can>
          </div>
          {printers.length === 0 ? (
            <EmptyState title={t('printers.empty')} description={t('printers.emptyHint')} />
          ) : (
            <ul className="flex flex-col gap-3">
              {printers.map((printer) => {
                const failure = lastFailure(printer);
                return (
                  <li key={printer.id}>
                    <Card>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex flex-col gap-1">
                          <span className="text-lg font-semibold">{printer.name}</span>
                          <span className="text-text-muted text-sm">
                            {t(`printers.connections.${printer.connection}`)}
                            {printer.address ? ` · ${printer.address}` : ''} ·{' '}
                            {printer.paper.toUpperCase()} ·{' '}
                            {t(`printers.modes.${printer.renderMode}`)}
                          </span>
                          <span className="flex flex-wrap gap-2">
                            {printer.roles.length > 0 ? (
                              <Badge tone="info" icon="receipt">
                                {printer.isFallback
                                  ? t('printers.roles.fallback')
                                  : t('printers.roles.main')}
                              </Badge>
                            ) : null}
                            {printer.stationIds.map((stationId) => (
                              <Badge key={stationId} tone="neutral" icon="dine-in">
                                {t('printers.kitchenBadge', { station: stationName(stationId) })}
                              </Badge>
                            ))}
                            {printer.fallbackStationIds.map((stationId) => (
                              <Badge key={stationId} tone="neutral" icon="dine-in">
                                {t('printers.kitchenFallbackBadge', {
                                  station: stationName(stationId),
                                })}
                              </Badge>
                            ))}
                            {failure ? (
                              <Badge tone="danger" icon="circle-alert">
                                {errorText(failure.lastError)}
                              </Badge>
                            ) : (
                              <Badge tone="success" icon="circle-check">
                                {t('printers.ready')}
                              </Badge>
                            )}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            size="md"
                            icon="printer"
                            onClick={() => {
                              void printTestPage(printer, snapshot?.settings.timezone);
                            }}
                          >
                            {t('printers.test')}
                          </Button>
                          <Button size="md" icon="refresh" onClick={() => void reconnect(printer)}>
                            {t('printers.reconnect')}
                          </Button>
                          <Can permission="printer.manage">
                            <IconButton
                              icon="pencil"
                              size="md"
                              variant="outline"
                              label={t('printers.edit', { name: printer.name })}
                              onClick={() => {
                                setEditing(printer);
                              }}
                            />
                            <IconButton
                              icon="trash"
                              size="md"
                              variant="outline"
                              label={t('printers.remove', { name: printer.name })}
                              onClick={() => {
                                setRemoving(printer);
                              }}
                            />
                          </Can>
                        </div>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="flex flex-1 flex-col gap-3" aria-label={t('printers.queue')}>
          <h2 className="text-xl font-bold">
            {t('printers.queue')} · {queueState.queued + queueState.failed}
          </h2>
          {jobs.length === 0 ? (
            <EmptyState title={t('printers.queueEmpty')} />
          ) : (
            <ul className="flex flex-col gap-2">
              {jobs.map((job) => {
                const printer = printers.find((item) => item.id === job.printerId);
                return (
                  <li
                    key={job.id}
                    className="border-border bg-bg flex flex-wrap items-center justify-between gap-3 rounded-md border p-3"
                  >
                    <span className="flex flex-col">
                      <span className="font-semibold">
                        {t(`printers.jobs.${jobKey(job.kind)}`)} · {printer?.name ?? '—'}
                      </span>
                      <span className="text-text-muted text-sm">
                        <DateTime value={job.createdAt} format="time" />
                        {job.lastError ? ` · ${errorText(job.lastError)}` : ''}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge tone={JOB_TONES[job.status]}>
                        {t(`printers.jobStatus.${job.status}`)}
                      </Badge>
                      {job.status === 'failed' ? (
                        <>
                          <Button
                            size="md"
                            icon="retry"
                            onClick={() => void printQueue.retry(job.id)}
                          >
                            {t('printers.printAgain')}
                          </Button>
                          {fallback && fallback.id !== job.printerId ? (
                            <Button
                              size="md"
                              onClick={() => void printQueue.retry(job.id, fallback.id)}
                            >
                              {t('printers.toFallback', { name: fallback.name })}
                            </Button>
                          ) : null}
                          <IconButton
                            icon="x"
                            size="md"
                            variant="outline"
                            label={t('printers.cancelJob')}
                            onClick={() => void printQueue.cancel(job.id)}
                          />
                        </>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      {editing ? (
        <PrinterForm
          printer={editing === 'new' ? null : editing}
          branchPrinters={snapshot?.printers ?? []}
          stations={snapshot?.kitchen.stations ?? []}
          onClose={() => {
            setEditing(null);
          }}
          onSave={(printer) => void save(printer)}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        tone="danger"
        title={t('printers.removeTitle', { name: removing?.name ?? '' })}
        description={t('printers.removeHint')}
        confirmLabel={t('printers.removeConfirm')}
        confirmIcon="trash"
        onClose={() => {
          setRemoving(null);
        }}
        onConfirm={() => {
          const target = removing;
          setRemoving(null);
          if (target) {
            void savePrinters(printers.filter((item) => item.id !== target.id));
          }
        }}
      />
    </PosScreen>
  );
}
