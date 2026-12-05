import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  Badge,
  Card,
  Chart,
  Checkbox,
  DataTable,
  DateRangePicker,
  FileButton,
  FilterBar,
  ImageUpload,
  LocalizedInput,
  Money,
  MoneyInput,
  Pagination,
  ReceiptPreview,
  Select,
  SortableList,
  StatCard,
  Switch,
} from '@fnb/ui-web';

import type { LocalizedText } from '@fnb/contract';
import type { Column } from '@fnb/ui-web';

interface SampleRow {
  id: string;
  name: string;
  isLocked: boolean;
}

const ROWS: SampleRow[] = [
  { id: 'lan', name: 'Nguyễn Lan', isLocked: false },
  { id: 'minh', name: 'Trần Minh', isLocked: true },
];

const CHART_POINTS = [
  { key: '10', label: '10h', value: 420, valueLabel: '420' },
  { key: '12', label: '12h', value: 1580, valueLabel: '1.580' },
  { key: '13', label: '13h', value: 2240, valueLabel: '2.240' },
  { key: '18', label: '18h', value: 1010, valueLabel: '1.010', tone: 'muted' as const },
];

/** Samples of the list pattern: filter bar, table states, paging, tick boxes, two-language names. */
export function DevDataSamples() {
  const { t } = useTranslation('dev');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [period, setPeriod] = useState({ from: '2026-12-01', to: '2026-12-03' });
  const [page, setPage] = useState(1);
  const [isTicked, setTicked] = useState(true);
  const [name, setName] = useState<LocalizedText>({ vi: t('data.nameVi') });
  const [state, setState] = useState<'rows' | 'loading' | 'empty' | 'error'>('rows');
  const [isOn, setOn] = useState(true);
  const [order, setOrder] = useState<SampleRow[]>(ROWS);
  const [price, setPrice] = useState<number | null>(45_000);
  const [description, setDescription] = useState<LocalizedText>({ vi: '' });
  const [image, setImage] = useState<string | null>(null);
  const [fund, setFund] = useState('drawer');

  const columns: Column<SampleRow>[] = [
    { key: 'name', header: t('data.name'), cell: (row) => row.name },
    {
      key: 'status',
      header: t('data.status'),
      cell: (row) =>
        row.isLocked ? (
          <Badge tone="danger" icon="lock">
            {t('data.locked')}
          </Badge>
        ) : (
          <Badge tone="success" icon="check">
            {t('data.active')}
          </Badge>
        ),
    },
  ];

  return (
    <Card title={t('sections.data')}>
      <div className="flex flex-col gap-4">
        <FilterBar
          search={{
            label: t('data.search'),
            value: search,
            onChange: setSearch,
            placeholder: t('data.search'),
          }}
          isFiltered={search !== '' || status !== 'all'}
          onClear={() => {
            setSearch('');
            setStatus('all');
          }}
        >
          <Select
            label={t('data.status')}
            hideLabel
            value={status}
            onChange={setStatus}
            options={[
              { value: 'all', label: t('data.allStatuses') },
              { value: 'locked', label: t('data.locked') },
            ]}
          />
          <Select
            label={t('data.state')}
            hideLabel
            value={state}
            onChange={(value) => {
              if (
                value === 'rows' ||
                value === 'loading' ||
                value === 'empty' ||
                value === 'error'
              ) {
                setState(value);
              }
            }}
            options={[
              { value: 'rows', label: t('data.stateRows') },
              { value: 'loading', label: t('data.stateLoading') },
              { value: 'empty', label: t('data.stateEmpty') },
              { value: 'error', label: t('data.stateError') },
            ]}
          />
        </FilterBar>
        <DataTable
          label={t('sections.data')}
          columns={columns}
          rows={state === 'loading' ? undefined : state === 'empty' ? [] : ROWS}
          rowKey={(row) => row.id}
          loading={state === 'loading'}
          error={state === 'error'}
          onRetry={() => {
            setState('rows');
          }}
          rowTone={(row) => (row.isLocked ? 'warning' : 'default')}
          footer={<Pagination page={page} pageSize={20} total={95} onChange={setPage} />}
        />
        <Checkbox
          checked={isTicked}
          onChange={setTicked}
          label={t('data.tick')}
          description="branch.view"
        />
        <LocalizedInput label={t('data.localized')} value={name} onChange={setName} />
        <Switch checked={isOn} onChange={setOn} label={t('data.switch')} />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <MoneyInput label={t('data.price')} value={price} onChange={setPrice} />
          <ImageUpload
            label={t('data.image')}
            hint={t('data.imageHint')}
            src={image}
            onSelect={(file) => {
              // The sample shows the picked file locally; screens upload it first.
              setImage(URL.createObjectURL(file));
            }}
            onRemove={() => {
              setImage(null);
            }}
            className="max-w-60"
          />
        </div>
        <LocalizedInput
          label={t('data.description')}
          value={description}
          onChange={setDescription}
          multiline
        />
        <SortableList
          label={t('data.sortable')}
          items={order}
          getId={(row) => row.id}
          getLabel={(row) => row.name}
          onReorder={(ids) => {
            setOrder(ids.flatMap((id) => order.filter((row) => row.id === id)));
          }}
          renderItem={(row, item) => (
            <div className="border-border flex items-center gap-3 border-b py-2">
              {item.handle}
              <span className="text-text text-sm">{row.name}</span>
            </div>
          )}
        />
        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard label={t('data.statOrders')} value="186" note={t('data.statOrdersNote')} />
          <StatCard
            label={t('data.statDrawer')}
            value={<Money amount={1_215_000} />}
            icon="wallet"
            selected={fund === 'drawer'}
            onSelect={() => {
              setFund('drawer');
            }}
          />
          <StatCard
            label={t('data.statSafe')}
            value={<Money amount={18_870_000} />}
            icon="wallet"
            selected={fund === 'safe'}
            onSelect={() => {
              setFund('safe');
            }}
          />
        </div>
        <ReceiptPreview paper="k57" caption="K57" text={t('data.receiptSample')} />
        <DateRangePicker
          label={t('data.period')}
          value={period}
          onChange={setPeriod}
          fromLabel={t('data.from')}
          toLabel={t('data.to')}
          presets={[
            {
              key: 'today',
              label: t('data.today'),
              range: { from: '2026-12-03', to: '2026-12-03' },
            },
            {
              key: 'month',
              label: t('data.month'),
              range: { from: '2026-12-01', to: '2026-12-03' },
            },
          ]}
        />
        <div className="grid gap-4 md:grid-cols-3">
          <Chart
            label={t('data.chartBar')}
            labelHeader={t('data.chartHour')}
            valueHeader={t('data.chartValue')}
            showValues
            points={CHART_POINTS}
          />
          <Chart
            label={t('data.chartLine')}
            type="line"
            labelHeader={t('data.chartHour')}
            valueHeader={t('data.chartValue')}
            points={CHART_POINTS}
          />
          <Chart
            label={t('data.chartHorizontal')}
            orientation="horizontal"
            labelHeader={t('data.chartHour')}
            valueHeader={t('data.chartValue')}
            points={CHART_POINTS.map((point) => ({ ...point, tone: 'secondary' as const }))}
          />
        </div>
        <div>
          <FileButton label={t('data.pickFile')} accept=".xlsx" onSelect={() => undefined} />
        </div>
      </div>
    </Card>
  );
}
