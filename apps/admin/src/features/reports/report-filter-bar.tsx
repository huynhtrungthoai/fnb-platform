import { useTranslation } from 'react-i18next';

import { orderTypeSchema } from '@fnb/contract';
import { Checkbox, DateRangePicker, FilterBar, Select, usePermission } from '@fnb/ui-web';

import { reportPeriods } from '../../lib/report-periods';

import type { ReportFilters } from './report-filters';

export interface ReportFilterBarProps {
  filters: ReportFilters;
  onChange: (patch: Partial<ReportFilters>) => void;
  /** Hides the comparison with the previous period (tabs that do not use it). */
  hasCompare?: boolean;
}

const ALL = 'all';

/**
 * The shared filter of the report tabs (RPT-50): business-day period with shortcuts, the
 * previous period to compare, order type, and every branch for `report.all_branches` (CORE-04).
 */
export function ReportFilterBar({ filters, onChange, hasCompare = true }: ReportFilterBarProps) {
  const { t } = useTranslation('reports');
  const canSeeAll = usePermission('report.all_branches');
  const isFiltered = filters.orderType !== '' || filters.scope !== 'branch';
  return (
    <FilterBar
      isFiltered={isFiltered}
      onClear={() => {
        onChange({ orderType: '', scope: 'branch' });
      }}
    >
      <DateRangePicker
        label={t('filters.period')}
        value={{ from: filters.from, to: filters.to }}
        onChange={(range) => {
          onChange(range);
        }}
        fromLabel={t('filters.from')}
        toLabel={t('filters.to')}
        presets={reportPeriods().map((period) => ({
          key: period.key,
          label: t(`filters.presets.${period.key}`),
          range: { from: period.from, to: period.to },
        }))}
      />
      <Select
        label={t('filters.orderType')}
        options={[
          { value: ALL, label: t('filters.allOrderTypes') },
          ...orderTypeSchema.options.map((type) => ({
            value: type,
            label: t(`orderTypes.${type}`),
          })),
        ]}
        value={filters.orderType || ALL}
        onChange={(value) => {
          const parsed = orderTypeSchema.safeParse(value);
          onChange({ orderType: parsed.success ? parsed.data : '' });
        }}
      />
      {canSeeAll ? (
        <Select
          label={t('scope.label')}
          options={[
            { value: 'branch', label: t('scope.branch') },
            { value: 'all', label: t('scope.all') },
          ]}
          value={filters.scope}
          onChange={(value) => {
            onChange({ scope: value === 'all' ? 'all' : 'branch' });
          }}
        />
      ) : null}
      {hasCompare ? (
        <Checkbox
          label={t('filters.compare')}
          checked={filters.compare}
          onChange={(checked) => {
            onChange({ compare: checked });
          }}
        />
      ) : null}
    </FilterBar>
  );
}
