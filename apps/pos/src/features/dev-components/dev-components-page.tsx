import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { formatMoney, resolveLocale } from '@fnb/i18n';
import {
  Badge,
  Button,
  Card,
  CartLine,
  CashCountInput,
  CategoryTabs,
  ChipGroup,
  ItemTotals,
  DangerButton,
  Dialog,
  EmptyState,
  ErrorState,
  Input,
  MoneyInput,
  OfflineBanner,
  PaymentMethodTile,
  PrinterStatus,
  ProductTile,
  QueueNumber,
  Skeleton,
  Spinner,
  SyncStatus,
  toast,
  TicketCard,
} from '@fnb/ui-pos';

import { SettingsBar } from '../../shared-components/settings-bar';

import type { Locale } from '@fnb/contract';

/** Role colors shown as swatches. Class names are written out so Tailwind can find them. */
const COLOR_SWATCHES = [
  { token: 'bg', className: 'bg-bg text-text' },
  { token: 'bg-subtle', className: 'bg-bg-subtle text-text' },
  { token: 'bg-muted', className: 'bg-bg-muted text-text-muted' },
  { token: 'primary', className: 'bg-primary text-primary-fg' },
  { token: 'primary-subtle', className: 'bg-primary-subtle text-primary-text' },
  { token: 'accent', className: 'bg-accent text-accent-fg' },
  { token: 'accent-subtle', className: 'bg-accent-subtle text-accent-text' },
  { token: 'success', className: 'bg-success text-success-fg' },
  { token: 'success-subtle', className: 'bg-success-subtle text-success-text' },
  { token: 'warning', className: 'bg-warning text-warning-fg' },
  { token: 'warning-subtle', className: 'bg-warning-subtle text-warning-text' },
  { token: 'danger', className: 'bg-danger text-danger-fg' },
  { token: 'danger-subtle', className: 'bg-danger-subtle text-danger-text' },
  { token: 'info', className: 'bg-info text-info-fg' },
  { token: 'info-subtle', className: 'bg-info-subtle text-info-text' },
] as const;

export interface DevComponentsPageProps {
  onLocaleChange: (locale: Locale) => void;
}

/**
 * Development-only sample page (plans/03-design-system.md section 7.5): the POS component set
 * in the pos theme, with switches for light/dark and vi/en. Used instead of Storybook.
 */
export function DevComponentsPage({ onLocaleChange }: DevComponentsPageProps) {
  const { t, i18n } = useTranslation('dev');
  const [name, setName] = useState('');
  const [code, setCode] = useState('HD-002');
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [tab, setTab] = useState('mains');
  const [cash, setCash] = useState(200_000);
  const [counts, setCounts] = useState<Record<number, number>>({ 100_000: 2 });
  const [qty, setQty] = useState(2);
  const [notes, setNotes] = useState<string[]>(['less-spicy']);

  return (
    <main className="max-w-content-max mx-auto flex flex-col gap-6 p-6">
      <header className="flex flex-col gap-2">
        <h1 className="text-text text-2xl font-bold">{t('title')}</h1>
        <p className="text-text-muted">{t('subtitle')}</p>
      </header>

      <Card title={t('sections.settings')}>
        <SettingsBar onLocaleChange={onLocaleChange} />
      </Card>

      <Card title={t('sections.colors')}>
        <ul className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {COLOR_SWATCHES.map((swatch) => (
            <li
              key={swatch.token}
              className={`border-border rounded-sm border p-3 font-mono text-xs ${swatch.className}`}
            >
              {swatch.token}
            </li>
          ))}
        </ul>
      </Card>

      <Card title={t('sections.buttons')}>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary">{t('buttons.primary')}</Button>
          <Button variant="secondary">{t('buttons.secondary')}</Button>
          <Button variant="ghost">{t('buttons.ghost')}</Button>
          <Button variant="primary" icon="plus">
            {t('buttons.withIcon')}
          </Button>
          <Button variant="primary" loading>
            {t('buttons.loading')}
          </Button>
          <Button disabled>{t('buttons.disabled')}</Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button size="md">{t('buttons.medium')}</Button>
          <Button size="lg">{t('buttons.large')}</Button>
          <Button variant="primary" trailing={formatMoney(147_000, resolveLocale(i18n.language))}>
            {t('buttons.pay')}
          </Button>
        </div>
      </Card>

      <Card title={t('sections.inputs')}>
        <div className="grid gap-4 md:grid-cols-3">
          <Input
            label={t('inputs.nameLabel')}
            value={name}
            onChange={setName}
            placeholder={t('inputs.namePlaceholder')}
            hint={t('inputs.nameHint')}
          />
          <Input
            label={t('inputs.codeLabel')}
            value={code}
            onChange={setCode}
            error={t('inputs.codeError')}
          />
          <Input label={t('inputs.disabledLabel')} value="" onChange={setName} disabled />
        </div>
      </Card>

      <Card title={t('cards.title')} actions={<Button size="md">{t('cards.action')}</Button>}>
        <p className="text-text-muted">{t('cards.body')}</p>
      </Card>

      <Card title={t('sections.feedback')}>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={() => {
              setIsDialogOpen(true);
            }}
          >
            {t('feedback.openDialog')}
          </Button>
          <Button onClick={() => toast({ tone: 'success', message: t('feedback.successMessage') })}>
            {t('feedback.showSuccess')}
          </Button>
          <Button onClick={() => toast({ tone: 'danger', message: t('feedback.errorMessage') })}>
            {t('feedback.showError')}
          </Button>
          <Spinner label={t('feedback.spinner')} />
        </div>
        <div className="mt-4 flex flex-col gap-2" aria-label={t('feedback.skeleton')}>
          <Skeleton shape="line" />
          <Skeleton shape="row" />
          <Skeleton shape="rect" />
        </div>
      </Card>

      <Card title={t('sections.states')}>
        <div className="grid gap-4 md:grid-cols-2">
          <EmptyState
            description={t('states.emptyDescription')}
            action={
              <Button variant="primary" icon="plus">
                {t('states.emptyAction')}
              </Button>
            }
          />
          <ErrorState onRetry={() => toast({ tone: 'info', message: t('states.retried') })} />
        </div>
      </Card>

      <Dialog
        open={isDialogOpen}
        onClose={() => {
          setIsDialogOpen(false);
        }}
        title={t('feedback.dialogTitle')}
        description={t('feedback.dialogDescription')}
        size="sm"
      >
        <p className="text-text-muted">{t('feedback.dialogBody')}</p>
      </Dialog>
      <Card title={t('pos.title')}>
        <div className="flex flex-col gap-4">
          <CategoryTabs
            label={t('pos.title')}
            items={[
              { id: 'mains', label: t('pos.sampleCategory') },
              { id: 'drinks', label: t('pos.sampleCategory2') },
            ]}
            value={tab}
            onChange={setTab}
          />
          <div className="grid max-w-md grid-cols-2 gap-3">
            <ProductTile
              product={{
                id: 'p1',
                name: t('pos.sampleProduct'),
                priceText: formatMoney(45_000, resolveLocale(i18n.language)),
              }}
              qty={qty}
              onTap={() => {
                setQty((current) => current + 1);
              }}
            />
            <ProductTile
              product={{
                id: 'p2',
                name: t('pos.sampleProduct2'),
                priceText: formatMoney(25_000, resolveLocale(i18n.language)),
                isSoldOut: true,
              }}
              onTap={() => undefined}
            />
          </div>
          <ul className="max-w-md">
            <CartLine
              line={{
                id: 'l1',
                name: t('pos.sampleProduct'),
                quantity: qty,
                amount: 45_000 * qty,
                isEditable: true,
              }}
              onQty={setQty}
              onNote={() => undefined}
              onRemove={() => undefined}
            />
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <SyncStatus pending={3} failed={1} />
            <PrinterStatus state="queued" queued={2} />
            <Badge tone="success" icon="circle-check">
              {t('pos.badge')}
            </Badge>
            <DangerButton icon="trash">{t('pos.danger')}</DangerButton>
          </div>
          <OfflineBanner pendingCount={3} />
          <div className="grid max-w-md grid-cols-2 gap-3">
            <PaymentMethodTile
              label={t('pos.cash')}
              icon="banknote"
              selected
              onSelect={() => undefined}
            />
            <PaymentMethodTile
              label={t('pos.qr')}
              icon="qr"
              selected={false}
              onSelect={() => undefined}
              disabledReason={t('pos.needsNetwork')}
            />
          </div>
          <QueueNumber value="045" label={t('pos.queue')} />
          <div className="max-w-md">
            <MoneyInput
              label={t('pos.cash')}
              value={cash}
              onChange={setCash}
              quickAmounts={[200_000, 500_000]}
            />
          </div>
          <div className="max-w-xl">
            <CashCountInput
              denominations={[500_000, 200_000, 100_000]}
              counts={counts}
              onChange={setCounts}
            />
          </div>
          <ChipGroup
            label={t('pos.noteChips')}
            options={[
              { value: 'less-spicy', label: t('pos.noteLessSpicy') },
              { value: 'no-onion', label: t('pos.noteNoOnion') },
            ]}
            selected={notes}
            onToggle={(value) => {
              setNotes((current) =>
                current.includes(value)
                  ? current.filter((item) => item !== value)
                  : [...current, value],
              );
            }}
          />
        </div>
      </Card>
      <Card title={t('kds.title')}>
        <div className="flex flex-wrap items-start gap-4">
          <div className="max-w-dialog-sm w-full">
            <TicketCard
              label={t('kds.ticketLabel')}
              number={t('kds.ticketNumber')}
              meta={t('kds.ticketMeta')}
              elapsed="11:05"
              tone="preparing"
              stateLabel={t('kds.stateCooking')}
              flag={{ kind: 'rush', label: t('kds.rush') }}
              noteLabel={(note) => t('kds.note', { note })}
              cancelledLabel={t('kds.cancelled')}
              items={[
                {
                  id: 'a',
                  quantity: 2,
                  name: t('kds.item1'),
                  options: t('kds.options'),
                  note: t('kds.noteText'),
                  state: 'preparing',
                  label: t('kds.itemLabel', { name: t('kds.item1'), state: t('kds.stateCooking') }),
                },
                {
                  id: 'b',
                  quantity: 1,
                  name: t('kds.item2'),
                  state: 'cancelled',
                  label: t('kds.itemLabel', { name: t('kds.item2'), state: t('kds.cancelled') }),
                },
              ]}
              onItemToggle={() => undefined}
              action={{ label: t('kds.bump'), kind: 'done', onClick: () => undefined }}
            />
          </div>
          <ItemTotals
            title={t('kds.totals')}
            description={t('kds.totalsHint')}
            emptyLabel={t('kds.totalsEmpty')}
            items={[
              { name: t('kds.item1'), quantity: 5 },
              { name: t('kds.item2'), quantity: 3 },
            ]}
          />
        </div>
      </Card>
    </main>
  );
}
