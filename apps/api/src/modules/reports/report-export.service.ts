import { Injectable } from '@nestjs/common';

import { REPORT_EXPORT_KINDS } from '@fnb/contract';
import { createI18n, localize } from '@fnb/i18n';

import { AppError } from '../../common/errors/app-error.js';
import { addSheet, createWorkbook, workbookBytes } from '../../common/excel/workbook.js';
import { AuditService } from '../audit/audit.service.js';
import { InventoryReportsService } from '../inventory/inventory-reports.service.js';
import { canSeeCost } from '../inventory/stock.service.js';
import { hasPermissionAt } from '../rbac/access.js';
import { permissionDenied } from '../rbac/rbac.service.js';
import { ControlReportService } from './control-report.service.js';
import { DashboardService } from './dashboard.service.js';
import { ProductReportService } from './product-report.service.js';
import { SalesReportService } from './sales-report.service.js';

import type { AuthContext } from '../../common/decorators/access.decorators.js';
import type { SheetColumn } from '../../common/excel/workbook.js';
import type {
  Locale,
  LocalizedText,
  ReportBranch,
  ReportExportQuery,
  ReportPerson,
} from '@fnb/contract';
import type ExcelJS from 'exceljs';

/** Translates a key of the `reports` namespace. */
type TFunction = (key: string, options?: Record<string, unknown>) => string;

/** An exported file. */
export interface ExportedFile {
  filename: string;
  bytes: Buffer;
}

/** Column helpers bound to one language. */
function columnsFor(t: TFunction, locale: Locale, flagText: (flag: string) => string) {
  return {
    flags: (list: readonly string[]) => list.map(flagText).join(', '),
    text: <R>(key: string, value: (row: R) => string | null, width?: number): SheetColumn<R> => ({
      header: t(key),
      kind: 'text',
      value,
      ...(width ? { width } : {}),
    }),
    money: <R>(key: string, value: (row: R) => number | null): SheetColumn<R> => ({
      header: t(key),
      kind: 'money',
      value,
    }),
    integer: <R>(key: string, value: (row: R) => number | null): SheetColumn<R> => ({
      header: t(key),
      kind: 'integer',
      value,
    }),
    decimal: <R>(key: string, value: (row: R) => number | null): SheetColumn<R> => ({
      header: t(key),
      kind: 'decimal',
      value,
    }),
    percent: <R>(key: string, value: (row: R) => number | null): SheetColumn<R> => ({
      header: t(key),
      kind: 'percent',
      value,
    }),
    name: (value: LocalizedText | null | undefined) => (value ? localize(value, locale) : ''),
    person: (value: ReportPerson | null | undefined) => value?.name ?? '',
    branch: (value: ReportBranch) => value.name,
  };
}

/**
 * Excel export of the reports (RPT-51, M7-06), written on the server so the permission check,
 * the audit log and the language of the headers (40: "file xuất" in the reader's language)
 * stay in one place. Each export reads the same service as the screen.
 */
@Injectable()
export class ReportExportService {
  constructor(
    private readonly sales: SalesReportService,
    private readonly products: ProductReportService,
    private readonly control: ControlReportService,
    private readonly dashboards: DashboardService,
    private readonly inventory: InventoryReportsService,
    private readonly audit: AuditService,
  ) {}

  async export(auth: AuthContext, query: ReportExportQuery): Promise<ExportedFile> {
    // The guard checked report.export; the report's own permission is checked here.
    const permission = REPORT_EXPORT_KINDS[query.report];
    if (!hasPermissionAt(auth.access, permission, auth.branchId)) {
      throw permissionDenied(permission);
    }
    const i18n = createI18n({ locale: query.lang });
    // Keys are built from enums (`methods.cash`); the default keeps the key when one is missing.
    const t: TFunction = (key, options) =>
      i18n.t(`reports:${key}`, { ...options, defaultValue: key });
    // Flags are error codes (RPT-34); their text is the error's.
    const flagText = (flag: string) => i18n.t(`errors:${flag}`, { defaultValue: flag });
    const workbook = createWorkbook();
    const label = await this.fill(workbook, auth, query, columnsFor(t, query.lang, flagText), t);
    await this.audit.record({
      action: 'report.export',
      actorUserId: auth.userId,
      branchId: auth.branchId ?? null,
      entityType: 'report',
      after: {
        report: query.report,
        scope: query.scope,
        from: query.from ?? null,
        to: query.to ?? null,
        date: query.date ?? null,
      },
    });
    return { filename: `${query.report}-${label}.xlsx`, bytes: await workbookBytes(workbook) };
  }

  /** Fills the workbook and returns the period for the file name. */
  private async fill(
    workbook: ExcelJS.Workbook,
    auth: AuthContext,
    query: ReportExportQuery,
    c: ReturnType<typeof columnsFor>,
    t: TFunction,
  ): Promise<string> {
    if (query.report === 'branches') {
      const date = query.date ?? query.to ?? missing('date');
      const data = await this.dashboards.branchComparison(auth, date);
      type Row = (typeof data.rows)[number];
      addSheet<Row>(
        workbook,
        t('excel.sheets.branches'),
        [
          c.text('columns.branch', (row) => c.branch(row.branch)),
          c.money('columns.net', (row) => row.figures.net),
          c.integer('columns.orders', (row) => row.figures.orderCount),
          c.money('columns.averageOrder', (row) => row.figures.averageOrder),
          c.money('columns.cash', (row) => row.figures.cash),
          c.money('columns.nonCash', (row) => row.figures.nonCash),
          c.money('columns.discount', (row) => row.figures.discount),
          c.integer('columns.voidedAfterKitchen', (row) => row.figures.voidedAfterKitchen),
          c.money('columns.refund', (row) => row.figures.refund),
          c.money('columns.cashDifference', (row) => row.figures.cashDifference),
          c.money('columns.lastWeekNet', (row) => row.lastWeekNet),
        ],
        data.rows,
      );
      return date;
    }
    const from = query.from ?? missing('from');
    const to = query.to ?? missing('to');
    const period = { from, to, scope: query.scope, orderType: query.orderType };
    if (query.report === 'sales') {
      await this.fillSales(workbook, auth, { ...period, groupBy: query.groupBy }, t, c);
    } else if (query.report === 'products') {
      await this.fillProducts(workbook, auth, period, t, c);
    } else if (query.report === 'control') {
      await this.fillControl(workbook, auth, period, t, c);
    } else {
      await this.fillInventory(
        workbook,
        auth,
        query.report,
        { from, to, groupId: query.groupId },
        t,
        c,
      );
    }
    return `${from}_${to}`;
  }

  private async fillSales(
    workbook: ExcelJS.Workbook,
    auth: AuthContext,
    query: Parameters<SalesReportService['report']>[1],
    t: TFunction,
    c: ReturnType<typeof columnsFor>,
  ): Promise<void> {
    const data = await this.sales.report(auth, query);
    const summary = data.summary;
    // RPT-15 as label/value rows; VAT only when there is some (D-28).
    const breakdown: [string, number][] = [
      [t('breakdown.gross'), summary.gross],
      [t('breakdown.discount'), -summary.discount],
      [t('breakdown.refund'), -summary.refund],
      [t('breakdown.net'), summary.net],
      [t('breakdown.serviceCharge'), summary.serviceCharge],
      [t('breakdown.surcharge'), summary.surcharge],
      ...(summary.tax !== 0 ? [[t('breakdown.tax'), summary.tax] as [string, number]] : []),
      [t('breakdown.rounding'), summary.rounding],
      [t('breakdown.collected'), summary.collected],
      [t('breakdown.tip'), summary.tip],
      [t('breakdown.orders'), summary.orderCount],
      [t('breakdown.averageOrder'), summary.averageOrder],
    ];
    addSheet<[string, number]>(
      workbook,
      t('excel.sheets.summary'),
      [
        c.text<[string, number]>('columns.item', (row) => row[0], 36),
        c.money<[string, number]>('columns.amount', (row) => row[1]),
      ],
      breakdown,
    );
    addSheet<(typeof data.series)[number]>(
      workbook,
      t('excel.sheets.series'),
      [
        c.text('columns.period', (row) => row.period, 14),
        c.money('columns.net', (row) => row.net),
        c.integer('columns.orders', (row) => row.orderCount),
      ],
      data.series,
    );
    addSheet<(typeof data.byBranch)[number]>(
      workbook,
      t('excel.sheets.byBranch'),
      [
        c.text('columns.branch', (row) => c.branch(row.branch)),
        c.money('columns.net', (row) => row.net),
        c.integer('columns.orders', (row) => row.orderCount),
        c.money('columns.averageOrder', (row) => row.averageOrder),
      ],
      data.byBranch,
    );
    addSheet<(typeof data.byOrderType)[number]>(
      workbook,
      t('excel.sheets.byOrderType'),
      [
        c.text('columns.orderType', (row) => t(`orderTypes.${row.orderType}`)),
        c.money('columns.net', (row) => row.net),
        c.integer('columns.orders', (row) => row.orderCount),
      ],
      data.byOrderType,
    );
    addSheet<(typeof data.byPaymentMethod)[number]>(
      workbook,
      t('excel.sheets.byPaymentMethod'),
      [
        c.text('columns.method', (row) => t(`methods.${row.method}`)),
        c.money('columns.amount', (row) => row.amount),
        c.integer('columns.payments', (row) => row.paymentCount),
        c.money('columns.refund', (row) => row.refund),
        c.money('columns.net', (row) => row.net),
      ],
      data.byPaymentMethod,
    );
    addSheet<(typeof data.bySession)[number]>(
      workbook,
      t('excel.sheets.bySession'),
      [
        c.text('columns.session', (row) => row.code, 18),
        c.text('columns.branch', (row) => c.branch(row.branch)),
        c.text('columns.businessDate', (row) => row.businessDate, 14),
        c.text('columns.cashier', (row) => c.person(row.openedBy)),
        c.money('columns.amount', (row) => row.amount),
        c.integer('columns.payments', (row) => row.paymentCount),
        c.money('columns.refund', (row) => row.refund),
      ],
      data.bySession,
    );
    addSheet<(typeof data.byCashier)[number]>(
      workbook,
      t('excel.sheets.byCashier'),
      [
        c.text('columns.cashier', (row) => c.person(row.cashier)),
        c.money('columns.amount', (row) => row.amount),
        c.integer('columns.payments', (row) => row.paymentCount),
        c.money('columns.refund', (row) => row.refund),
      ],
      data.byCashier,
    );
    addSheet<(typeof data.byHour)[number]>(
      workbook,
      t('excel.sheets.byHour'),
      [
        c.integer('columns.hour', (row) => row.hour),
        c.money('columns.net', (row) => row.net),
        c.integer('columns.orders', (row) => row.orderCount),
        c.money('columns.averagePerDay', (row) => row.averageNet),
      ],
      data.byHour,
    );
    addSheet<(typeof data.byWeekday)[number]>(
      workbook,
      t('excel.sheets.byWeekday'),
      [
        c.text('columns.weekday', (row) => t(`weekdays.${String(row.weekday)}`)),
        c.money('columns.net', (row) => row.net),
        c.integer('columns.orders', (row) => row.orderCount),
        c.integer('columns.days', (row) => row.dayCount),
        c.money('columns.averagePerDay', (row) => row.averageNet),
      ],
      data.byWeekday,
    );
  }

  private async fillProducts(
    workbook: ExcelJS.Workbook,
    auth: AuthContext,
    query: Parameters<ProductReportService['report']>[1],
    t: TFunction,
    c: ReturnType<typeof columnsFor>,
  ): Promise<void> {
    const data = await this.products.report(auth, query);
    const branchIds = data.branches.map((branch) => branch.id);
    // RPT-23: margin columns only for report.view_cost at every branch covered.
    const margins = this.products.canSeeMargins(auth, branchIds)
      ? (await this.products.margins(auth, query)).rows
      : null;
    const marginOf = new Map((margins ?? []).map((row) => [row.productId, row]));
    type Row = (typeof data.products)[number];
    addSheet<Row>(
      workbook,
      t('excel.sheets.products'),
      [
        c.text('columns.product', (row) => c.name(row.name)),
        c.integer('columns.quantity', (row) => row.quantity),
        c.integer('columns.refundedQuantity', (row) => row.refundedQuantity),
        c.money('columns.revenue', (row) => row.revenue),
        ...(margins
          ? [
              c.money<Row>('columns.cost', (row) => marginOf.get(row.productId)?.cost ?? null),
              c.money<Row>('columns.margin', (row) => marginOf.get(row.productId)?.margin ?? null),
              c.percent<Row>(
                'columns.marginPercent',
                (row) => marginOf.get(row.productId)?.marginPercent ?? null,
              ),
            ]
          : []),
      ],
      data.products,
    );
    addSheet<(typeof data.categories)[number]>(
      workbook,
      t('excel.sheets.categories'),
      [
        c.text('columns.category', (row) =>
          row.name ? c.name(row.name) : t('products.noCategory'),
        ),
        c.integer('columns.quantity', (row) => row.quantity),
        c.money('columns.revenue', (row) => row.revenue),
      ],
      data.categories,
    );
    addSheet<(typeof data.modifiers)[number]>(
      workbook,
      t('excel.sheets.modifiers'),
      [
        c.text('columns.modifier', (row) => c.name(row.name)),
        c.text('columns.modifierGroup', (row) => c.name(row.groupName)),
        c.integer('columns.quantity', (row) => row.quantity),
        c.money('columns.revenue', (row) => row.revenue),
      ],
      data.modifiers,
    );
  }

  private async fillControl(
    workbook: ExcelJS.Workbook,
    auth: AuthContext,
    query: Parameters<ControlReportService['report']>[1],
    t: TFunction,
    c: ReturnType<typeof columnsFor>,
  ): Promise<void> {
    const data = await this.control.report(auth, query);
    const when = (iso: string | null) => iso ?? '';
    addSheet<(typeof data.discounts)[number]>(
      workbook,
      t('excel.sheets.discounts'),
      [
        c.text('columns.time', (row) => when(row.occurredAt), 22),
        c.text('columns.branch', (row) => c.branch(row.branch)),
        c.text('columns.invoice', (row) => row.invoiceNumber, 20),
        c.text('columns.target', (row) =>
          row.target === 'item' ? c.name(row.itemName) : t('control.wholeOrder'),
        ),
        c.money('columns.amount', (row) => row.amount),
        c.text('columns.actor', (row) => c.person(row.actor)),
        c.text('columns.approver', (row) => c.person(row.approver)),
        c.text('columns.reason', (row) => row.reason ?? ''),
        c.text('columns.offline', (row) => (row.isOffline ? t('control.offline') : ''), 12),
      ],
      data.discounts,
    );
    addSheet<(typeof data.voids)[number]>(
      workbook,
      t('excel.sheets.voids'),
      [
        c.text('columns.time', (row) => when(row.occurredAt), 22),
        c.text('columns.branch', (row) => c.branch(row.branch)),
        c.text('columns.invoice', (row) => row.invoiceNumber, 20),
        c.text('columns.target', (row) =>
          row.target === 'item' ? c.name(row.itemName) : t('control.wholeOrder'),
        ),
        c.integer('columns.quantity', (row) => row.quantity),
        c.money('columns.amount', (row) => row.amount),
        c.text('columns.kitchen', (row) =>
          row.isAfterKitchen ? t('control.afterKitchen') : t('control.beforeKitchen'),
        ),
        c.text('columns.actor', (row) => c.person(row.actor)),
        c.text('columns.approver', (row) => c.person(row.approver)),
        c.text('columns.reason', (row) => row.reason ?? ''),
      ],
      data.voids,
    );
    addSheet<(typeof data.refunds)[number]>(
      workbook,
      t('excel.sheets.refunds'),
      [
        c.text('columns.time', (row) => when(row.occurredAt), 22),
        c.text('columns.branch', (row) => c.branch(row.branch)),
        c.text('columns.code', (row) => row.code, 18),
        c.text('columns.invoice', (row) => row.invoiceNumber, 20),
        c.money('columns.amount', (row) => row.amount),
        c.text('columns.actor', (row) => c.person(row.actor)),
        c.text('columns.approver', (row) => c.person(row.approver)),
        c.text('columns.reason', (row) => row.reason),
        c.text('columns.flags', (row) => c.flags(row.flags)),
      ],
      data.refunds,
    );
    addSheet<(typeof data.cashDifferences)[number]>(
      workbook,
      t('excel.sheets.cashDifferences'),
      [
        c.text('columns.session', (row) => row.code, 18),
        c.text('columns.branch', (row) => c.branch(row.branch)),
        c.text('columns.businessDate', (row) => row.businessDate, 14),
        c.text('columns.cashier', (row) => c.person(row.openedBy)),
        c.money('columns.expected', (row) => row.expected),
        c.money('columns.counted', (row) => row.counted),
        c.money('columns.difference', (row) => row.difference),
        c.text('columns.approver', (row) => c.person(row.approvedBy)),
        c.text('columns.note', (row) => row.note ?? ''),
      ],
      data.cashDifferences,
    );
    addSheet<(typeof data.flagged)[number]>(
      workbook,
      t('excel.sheets.flagged'),
      [
        c.text('columns.time', (row) => when(row.occurredAt), 22),
        c.text('columns.branch', (row) => c.branch(row.branch)),
        c.text('columns.source', (row) => t(`control.sources.${row.source}`)),
        c.text('columns.document', (row) => row.label, 20),
        c.text('columns.actor', (row) => c.person(row.actor)),
        c.money('columns.amount', (row) => row.amount),
        c.money('columns.computedAmount', (row) => row.computedAmount),
        c.text('columns.flags', (row) => c.flags(row.flags)),
      ],
      data.flagged,
    );
  }

  private async fillInventory(
    workbook: ExcelJS.Workbook,
    auth: AuthContext,
    report: 'stock-movements' | 'consumption-variance',
    query: { from: string; to: string; groupId?: string | undefined },
    t: TFunction,
    c: ReturnType<typeof columnsFor>,
  ): Promise<void> {
    const branchId = auth.branchId ?? missing('branch');
    const withCost = canSeeCost(auth, branchId);
    const inventoryQuery = {
      from: query.from,
      to: query.to,
      ...(query.groupId ? { groupId: query.groupId } : {}),
    };
    if (report === 'stock-movements') {
      const data = await this.inventory.stockMovements(branchId, inventoryQuery, withCost);
      type Row = (typeof data.rows)[number];
      addSheet<Row>(
        workbook,
        t('excel.sheets.stockMovements'),
        [
          c.text('columns.code', (row) => row.code, 12),
          c.text('columns.ingredient', (row) => c.name(row.name)),
          c.text('columns.unit', (row) => c.name(row.baseUnit), 10),
          c.decimal('columns.opening', (row) => row.openingQuantity),
          c.decimal('columns.receipt', (row) => row.receiptQuantity),
          c.decimal('columns.refundReturn', (row) => row.refundReturnQuantity),
          c.decimal('columns.sale', (row) => row.saleQuantity),
          c.decimal('columns.issue', (row) => row.issueQuantity),
          c.decimal('columns.adjustment', (row) => row.adjustmentQuantity + row.reversalQuantity),
          c.decimal('columns.closing', (row) => row.closingQuantity),
          ...(withCost ? [c.money<Row>('columns.closingValue', (row) => row.closingValue)] : []),
        ],
        data.rows,
      );
      return;
    }
    const data = await this.inventory.consumptionVariance(branchId, inventoryQuery, withCost);
    type Row = (typeof data.rows)[number];
    addSheet<Row>(
      workbook,
      t('excel.sheets.consumptionVariance'),
      [
        c.text('columns.code', (row) => row.code, 12),
        c.text('columns.ingredient', (row) => c.name(row.name)),
        c.text('columns.unit', (row) => c.name(row.baseUnit), 10),
        c.decimal('columns.theoretical', (row) => row.theoreticalQuantity),
        c.decimal('columns.refundWaste', (row) => row.refundWasteQuantity),
        c.decimal('columns.writeOff', (row) => row.writeOffQuantity),
        c.decimal('columns.countDifference', (row) => row.countDifferenceQuantity),
        c.decimal('columns.actual', (row) => row.actualQuantity),
        c.decimal('columns.variance', (row) => row.varianceQuantity),
        c.percent('columns.variancePercent', (row) => row.variancePercent),
        ...(withCost ? [c.money<Row>('columns.varianceValue', (row) => row.varianceValue)] : []),
      ],
      data.rows,
    );
  }
}

/** `400 VALIDATION_FAILED` for a filter the chosen report needs. */
function missing(path: string): never {
  throw new AppError('VALIDATION_FAILED', `${path} is required for this report`, {
    issues: [{ path, rule: 'required' }],
  });
}
