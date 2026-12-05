import { useTranslation } from 'react-i18next';

import { Button, Card, EmptyState, PageHeader, Tabs, usePermission } from '@fnb/ui-web';

import { ControlTab } from './control-tab';
import { ProductsTab } from './products-tab';
import { ReportExportButton } from './report-export-button';
import { ReportFilterBar } from './report-filter-bar';
import { REPORT_TABS } from './report-filters';
import { SalesTab } from './sales-tab';

import type { ReportFilters, ReportTab } from './report-filters';
import type { ReportExportKind } from '@fnb/contract';
import type { TabItem } from '@fnb/ui-web';

export interface ReportsPageProps {
  filters: ReportFilters;
  onFiltersChange: (filters: ReportFilters) => void;
  onOpenBranches: () => void;
  onOpenStockReports: () => void;
  /** Opens an order from the control tab. */
  onOpenOrder?: (orderId: string) => void;
}

const EXPORT_OF: Partial<Record<ReportTab, ReportExportKind>> = {
  sales: 'sales',
  products: 'products',
  control: 'control',
};

/**
 * BC1 Reports (17): revenue, products, control and inventory tabs over business days, with the
 * shared period filter (RPT-50) and Excel export (RPT-51). Each tab needs its own permission.
 */
export function ReportsPage({
  filters,
  onFiltersChange,
  onOpenBranches,
  onOpenStockReports,
  onOpenOrder,
}: ReportsPageProps) {
  const { t } = useTranslation('reports');
  const canSales = usePermission('report.sales');
  const canProducts = usePermission('report.products');
  const canControl = usePermission('report.control');
  const canInventory = usePermission('report.inventory');
  const change = (patch: Partial<ReportFilters>) => {
    onFiltersChange({ ...filters, ...patch });
  };
  const items: (TabItem & { value: ReportTab })[] = [
    ...(canSales
      ? [
          {
            value: 'sales' as const,
            label: t('tabs.sales'),
            content: <SalesTab filters={filters} onChange={change} />,
          },
        ]
      : []),
    ...(canProducts
      ? [
          {
            value: 'products' as const,
            label: t('tabs.products'),
            content: <ProductsTab filters={filters} />,
          },
        ]
      : []),
    ...(canControl
      ? [
          {
            value: 'control' as const,
            label: t('tabs.control'),
            content: <ControlTab filters={filters} {...(onOpenOrder ? { onOpenOrder } : {})} />,
          },
        ]
      : []),
    ...(canInventory
      ? [
          {
            value: 'inventory' as const,
            label: t('tabs.inventory'),
            content: (
              <Card>
                <EmptyState
                  description={t('inventory.description')}
                  action={
                    <Button icon="layers" onClick={onOpenStockReports}>
                      {t('inventory.open')}
                    </Button>
                  }
                />
              </Card>
            ),
          },
        ]
      : []),
  ];
  const active = items.find((item) => item.value === filters.tab) ?? items[0];
  const exportKind = active ? EXPORT_OF[active.value] : undefined;
  return (
    <>
      <PageHeader
        title={t('title')}
        description={t('description')}
        actions={
          <>
            {canSales ? (
              <Button icon="store" onClick={onOpenBranches}>
                {t('branches.title')}
              </Button>
            ) : null}
            {exportKind ? (
              <ReportExportButton
                query={{
                  report: exportKind,
                  from: filters.from,
                  to: filters.to,
                  scope: filters.scope,
                  groupBy: filters.groupBy,
                  ...(filters.orderType ? { orderType: filters.orderType } : {}),
                }}
              />
            ) : null}
          </>
        }
      />
      {active && active.value !== 'inventory' ? (
        <ReportFilterBar
          filters={filters}
          onChange={change}
          hasCompare={active.value === 'sales'}
        />
      ) : null}
      {active ? (
        <Tabs
          label={t('tabs.label')}
          value={active.value}
          onChange={(value) => {
            const tab = REPORT_TABS.find((entry) => entry === value);
            if (tab) {
              change({ tab });
            }
          }}
          items={items}
        />
      ) : null}
    </>
  );
}
