import { Inject, Injectable } from '@nestjs/common';

import { formatInvoiceNumber, parseInvoiceNumber } from '@fnb/contract';
import {
  CALC_VERSION,
  calculateTotals,
  canEditOrder,
  createMenuIndex,
  pricingSettingsFromBranch,
} from '@fnb/pos-core';
import { getBusinessDate } from '@fnb/utils';

import {
  flushAfterCommit,
  requireDevice,
  violation,
} from '../../common/commands/command-context.js';
import { AppError, notFound } from '../../common/errors/app-error.js';
import { Paginated, toLimitOffset } from '../../common/http/pagination.js';
import { DB } from '../../db/database.js';
import { isUniqueViolation } from '../../db/errors.js';
import { BranchesService } from '../branches/branches.service.js';
import { MenuSnapshotService } from '../catalog/menu-snapshot.service.js';
import { RealtimeGateway } from '../realtime/realtime.gateway.js';
import {
  linesOf,
  lineRows,
  surchargesOf,
  toOrder,
  toOrderSummary,
  totalsColumns,
} from './order-mapper.js';
import { priceDraft } from './order-pricing.js';
import { OrdersRepository } from './orders.repository.js';

import type { CommandContext } from '../../common/commands/command-context.js';
import type { Database, Executor } from '../../db/database.js';
import type { KeptLine, PricedDraft } from './order-pricing.js';
import type { OrderAggregate, OrderRow } from './orders.repository.js';
import type {
  BranchSettings,
  CreateOrder,
  Discount,
  ErrorCode,
  Order,
  OrderEventType,
  OrderLine,
  OrderListQuery,
  OrderDaySummary,
  OrderEvent,
  OrderListItem,
  UpdateOrder,
} from '@fnb/contract';
import type { OrderTotals, PricingSettings } from '@fnb/pos-core';

/** What pricing an order of a branch needs right now. */
interface PricingContext {
  settings: BranchSettings;
  pricing: PricingSettings;
  menu: ReturnType<typeof createMenuIndex>;
}

/** A change of an order's money, recorded as one history row. */
export interface OrderChange {
  /** Id the device made for the event (prints): recorded once however often it is sent. */
  id?: string;
  type: OrderEventType;
  reason?: string | null;
  approverUserId?: string | null;
  data?: Record<string, unknown>;
}

/**
 * Orders of the POS (12): create and edit the cart of a draft, recompute with `@fnb/pos-core`,
 * keep names and prices as sold. The same code serves online requests and offline commands
 * (`CommandContext`); see 12 "Kiểm chứng ở server" for what each mode does with a difference.
 */
@Injectable()
export class OrdersService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly repository: OrdersRepository,
    private readonly branches: BranchesService,
    private readonly snapshots: MenuSnapshotService,
    private readonly realtime: RealtimeGateway,
  ) {}

  /** POS-01 → 08: a new draft order made on a device. Sending the same order again is a no-op. */
  async create(context: CommandContext, input: CreateOrder): Promise<Order> {
    const deviceId = requireDevice(context);
    const existing = await this.repository.findAggregate(input.id);
    if (existing) {
      return this.replay(context, existing, input.invoiceNumber);
    }
    await this.assertBranchActive(context);
    const pricing = await this.pricingContext(context.branchId, context.occurredAt);
    this.checkCalcVersion(context, input.calcVersion);
    const priced = priceDraft({
      menu: pricing.menu,
      lines: input.lines,
      kept: new Map(),
      orderDiscount: null,
      surcharges: input.surcharges,
      settings: pricing.pricing,
      now: context.occurredAt,
      trustClient: context.mode === 'offline',
    });
    this.reportPricing(context, priced);
    const total = this.resolveTotal(context, priced.totals.total, input.clientTotal, pricing);
    const rows = lineRows({
      orderId: input.id,
      branchId: context.branchId,
      lines: priced.lines,
      totals: priced.totals,
      discountReasons: new Map(),
      surcharges: input.surcharges,
    });
    const invoice = await this.invoiceFor(context, deviceId, input.invoiceNumber);
    try {
      await this.db.transaction(async (tx) => {
        await this.repository.insertOrder(tx, {
          id: input.id,
          branchId: context.branchId,
          deviceId,
          // 14: an order belongs to the session open on its device, if any.
          cashSessionId: await this.repository.openSessionId(deviceId, tx),
          invoiceNumber: invoice.invoiceNumber,
          orderType: input.orderType,
          status: 'draft',
          paymentStatus: 'unpaid',
          businessDate: this.businessDate(pricing.settings, context.occurredAt),
          occurredAt: context.occurredAt,
          catalogVersion: context.mode === 'offline' ? input.catalogVersion : pricing.menu.version,
          customerName: input.customerName,
          customerPhone: input.customerPhone,
          deliveryAddress: input.deliveryAddress,
          guestCount: input.guestCount,
          note: input.note,
          ...totalsColumns(priced.totals),
          total,
          isOffline: context.mode === 'offline',
          flags: [...context.flags],
          createdBy: context.actorUserId,
        });
        await this.repository.replaceLines(tx, input.id, rows.items, rows.modifiers);
        await this.repository.replaceSurcharges(tx, input.id, rows.surcharges);
        await this.repository.recordInvoiceNumber(tx, deviceId, context.branchId, invoice.number);
        await this.recordEvent(tx, context, input.id, {
          type: 'created',
          ...(invoice.invoiceNumber === input.invoiceNumber
            ? {}
            : { data: { deviceInvoiceNumber: input.invoiceNumber } }),
        });
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError('INVOICE_NUMBER_TAKEN', 'Invoice number already used', {
          params: { invoiceNumber: input.invoiceNumber },
          cause: error,
        });
      }
      throw error;
    }
    return this.publish(context.branchId, input.id);
  }

  /**
   * POS-03, 04, 20: replaces the cart of a draft, unpaid order. Lines keep their discount by id;
   * a line left out is removed (a pending line needs no permission to go). Offline, an edit of
   * an order already paid or voided on the server is kept as an adjustment in its history (04).
   */
  async update(context: CommandContext, id: string, input: UpdateOrder): Promise<Order> {
    await this.db.transaction(async (tx) => {
      const aggregate = await this.requireAggregate(context, id, tx);
      if (!canEditOrder(aggregate.order)) {
        await this.refuseClosed(tx, context, aggregate.order, 'updated', { draft: input });
        return;
      }
      const pricing = await this.pricingContext(context.branchId, context.occurredAt);
      this.checkCalcVersion(context, input.calcVersion);
      const kept = new Map<string, KeptLine>(
        aggregate.items.map((item) => [item.id, { discount: item.discount }]),
      );
      const priced = priceDraft({
        menu: pricing.menu,
        lines: input.lines,
        kept,
        orderDiscount: aggregate.order.orderDiscount,
        surcharges: input.surcharges,
        settings: pricing.pricing,
        now: context.occurredAt,
        trustClient: context.mode === 'offline',
      });
      this.reportPricing(context, priced);
      const total = this.resolveTotal(context, priced.totals.total, input.clientTotal, pricing);
      const reasons = new Map(aggregate.items.map((item) => [item.id, item.discountReason]));
      const rows = lineRows({
        orderId: id,
        branchId: context.branchId,
        lines: priced.lines,
        totals: priced.totals,
        discountReasons: reasons,
        surcharges: input.surcharges,
      });
      await this.repository.replaceLines(tx, id, rows.items, rows.modifiers);
      await this.repository.replaceSurcharges(tx, id, rows.surcharges);
      await this.repository.updateOrder(tx, id, {
        orderType: input.orderType,
        catalogVersion: context.mode === 'offline' ? input.catalogVersion : pricing.menu.version,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        deliveryAddress: input.deliveryAddress,
        guestCount: input.guestCount,
        note: input.note,
        ...totalsColumns(priced.totals),
        total,
        ...this.mergeFlags(context, aggregate.order),
      });
      await this.recordEvent(tx, context, id, { type: 'updated' });
    });
    return this.publish(context.branchId, id);
  }

  /** CASH-08: orders carried over from a closed session join the device's new session. */
  async adoptCarriedOrders(
    tx: Executor,
    context: CommandContext,
    deviceId: string,
    sessionId: string,
  ): Promise<void> {
    const ids = await this.repository.attachUnassigned(tx, deviceId, sessionId);
    for (const id of ids) {
      await this.recordEvent(tx, context, id, {
        type: 'carried_over',
        data: { toSessionId: sessionId },
      });
    }
  }

  /** CASH-08: takes unpaid orders off a session that is about to close. */
  async carryOver(
    tx: Executor,
    context: CommandContext,
    sessionId: string,
    orderIds: readonly string[],
  ): Promise<void> {
    await this.repository.detach(tx, orderIds);
    for (const id of orderIds) {
      await this.recordEvent(tx, context, id, {
        type: 'carried_over',
        data: { fromSessionId: sessionId },
      });
    }
  }

  /** One order of the branch. */
  async get(branchId: string, id: string): Promise<Order> {
    const aggregate = await this.repository.findAggregate(id);
    if (aggregate?.order.branchId !== branchId) {
      throw notFound('order', id);
    }
    return toOrder(aggregate);
  }

  /** Orders of the branch (POS-40). */
  async list(branchId: string, query: OrderListQuery): Promise<Paginated<OrderListItem>> {
    const { limit, offset } = toLimitOffset(query);
    const { rows, total } = await this.repository.list(branchId, query, limit, offset);
    return new Paginated(
      rows.map((row) => ({
        ...toOrderSummary(row),
        createdByName: row.createdByName,
        deviceCode: row.deviceCode,
      })),
      total,
      query,
    );
  }

  /** Key figures of one business day (Admin BH1). */
  async daySummary(branchId: string, businessDate: string): Promise<OrderDaySummary> {
    return { businessDate, ...(await this.repository.daySummary(branchId, businessDate)) };
  }

  /** History of an order of the branch, oldest first (Admin BH2). */
  async events(branchId: string, id: string): Promise<OrderEvent[]> {
    await this.get(branchId, id);
    return (await this.repository.events(id)).map((row) => ({
      id: row.id,
      type: row.type,
      actorUserId: row.actorUserId,
      actorName: row.actorName,
      approverUserId: row.approverUserId,
      approverName: row.approverName,
      deviceId: row.deviceId,
      reason: row.reason,
      data: row.data,
      isOffline: row.isOffline,
      occurredAt: row.occurredAt.toISOString(),
    }));
  }

  /**
   * Recomputes the stored lines after a discount or a void, without rebuilding them from the
   * menu: what was sold stays as sold. Writes the money of every line and of the order.
   */
  async reprice(
    tx: Executor,
    context: CommandContext,
    aggregate: OrderAggregate,
    changes: {
      lines?: OrderLine[];
      orderDiscount?: Discount | null;
      orderDiscountReason?: string | null;
      discountReasons?: ReadonlyMap<string, string | null>;
      clientTotal?: number;
    },
  ): Promise<OrderTotals> {
    const pricing = await this.pricingContext(context.branchId, context.occurredAt);
    const lines = changes.lines ?? linesOf(aggregate);
    const surcharges = surchargesOf(aggregate);
    const orderDiscount =
      changes.orderDiscount === undefined ? aggregate.order.orderDiscount : changes.orderDiscount;
    const totals = calculateTotals({ lines, orderDiscount, surcharges, settings: pricing.pricing });
    const total =
      changes.clientTotal === undefined
        ? totals.total
        : this.resolveTotal(context, totals.total, changes.clientTotal, pricing);
    const reasons =
      changes.discountReasons ??
      new Map(aggregate.items.map((item) => [item.id, item.discountReason]));
    const lineTotals = new Map(totals.lines.map((line) => [line.lineId, line]));
    for (const line of lines) {
      const money = lineTotals.get(line.id);
      await this.repository.updateItem(tx, line.id, {
        discount: line.discount,
        discountReason: line.discount ? (reasons.get(line.id) ?? null) : null,
        status: line.status,
        gross: money?.gross ?? 0,
        itemDiscount: money?.itemDiscount ?? 0,
        lineTotal: money?.total ?? 0,
      });
    }
    await this.repository.updateOrder(tx, aggregate.order.id, {
      orderDiscount,
      ...(changes.orderDiscountReason === undefined
        ? {}
        : { orderDiscountReason: orderDiscount ? changes.orderDiscountReason : null }),
      ...totalsColumns(totals),
      total,
      ...this.mergeFlags(context, aggregate.order),
    });
    return totals;
  }

  /** The order, locked for the transaction; `404` when it is not of the branch. */
  async requireAggregate(
    context: CommandContext,
    id: string,
    tx: Executor,
  ): Promise<OrderAggregate> {
    const aggregate = await this.repository.findAggregate(id, tx, true);
    if (aggregate?.order.branchId !== context.branchId) {
      throw notFound('order', id);
    }
    return aggregate;
  }

  /** Writes one history row of the order. */
  async recordEvent(
    tx: Executor,
    context: CommandContext,
    orderId: string,
    change: OrderChange,
  ): Promise<void> {
    await this.repository.insertEvent(tx, this.eventRow(context, orderId, change));
  }

  /** Records an event with the device's id; false when it was already recorded (a retry). */
  recordEventOnce(
    tx: Executor,
    context: CommandContext,
    orderId: string,
    change: OrderChange & { id: string },
  ): Promise<boolean> {
    return this.repository.insertEventOnce(tx, this.eventRow(context, orderId, change));
  }

  private eventRow(context: CommandContext, orderId: string, change: OrderChange) {
    return {
      ...(change.id ? { id: change.id } : {}),
      branchId: context.branchId,
      orderId,
      type: change.type,
      actorUserId: context.actorUserId,
      approverUserId: change.approverUserId ?? null,
      deviceId: context.deviceId,
      reason: change.reason ?? null,
      data: change.data ?? null,
      isOffline: context.mode === 'offline',
      occurredAt: context.occurredAt,
    };
  }

  /**
   * A change that the order's state no longer allows. Online it is refused; offline the sale
   * already happened, so it is kept in the history as an adjustment and the order is flagged.
   */
  async refuseClosed(
    tx: Executor,
    context: CommandContext,
    order: OrderRow,
    attempted: OrderEventType,
    data: Record<string, unknown>,
    code: ErrorCode = 'ORDER_NOT_EDITABLE',
  ): Promise<void> {
    violation(
      context,
      new AppError(code, `Order ${order.id} is ${order.status}/${order.paymentStatus}`),
    );
    await this.recordEvent(tx, context, order.id, {
      type: 'offline_adjustment',
      data: { attempted, ...data },
    });
    await this.repository.updateOrder(tx, order.id, this.mergeFlags(context, order));
  }

  /** The order's flags with the problems of this command added. */
  mergeFlags(context: CommandContext, order: OrderRow): { flags?: string[] } {
    if (context.flags.length === 0) {
      return {};
    }
    return { flags: [...new Set([...order.flags, ...context.flags])] };
  }

  /** Reads the order back and tells the branch it changed. */
  async publish(branchId: string, id: string, context?: CommandContext): Promise<Order> {
    const aggregate = await this.repository.findAggregate(id);
    if (!aggregate) {
      throw notFound('order', id);
    }
    this.realtime.emitToBranch(branchId, 'order.updated', { orderId: id });
    if (context) {
      flushAfterCommit(context);
    }
    return toOrder(aggregate);
  }

  /** The business day of an instant at the branch (04, rule 6). */
  businessDate(settings: BranchSettings, at: Date): string {
    return getBusinessDate(at, settings.timezone, settings.dayCutoffTime);
  }

  /** Branch settings and the menu, as used to price an order now. */
  async pricingContext(branchId: string, now: Date): Promise<PricingContext> {
    const [settings, snapshot] = await Promise.all([
      this.branches.getSettings(branchId),
      this.snapshots.snapshot(branchId, now),
    ]);
    return {
      settings,
      // O-05 and the VAT switches have no branch setting yet: pos-core defaults apply (D-28).
      pricing: pricingSettingsFromBranch(settings),
      menu: createMenuIndex(snapshot),
    };
  }

  /**
   * SYNC-06: the invoice number must be the device's code and a running number. Online a wrong
   * or used number is refused (the POS takes its counter back from the snapshot); offline the
   * bill is printed, so the order gets the next free number of the device and is flagged, and
   * the history keeps the number the device printed.
   */
  private async invoiceFor(
    context: CommandContext,
    deviceId: string,
    sent: string,
  ): Promise<{ invoiceNumber: string; number: number }> {
    const code = (await this.repository.deviceCode(deviceId)) ?? '';
    const parsed = parseInvoiceNumber(sent);
    if (parsed?.deviceCode !== code) {
      violation(
        context,
        new AppError('INVOICE_NUMBER_INVALID', 'Not an invoice number of this device', {
          params: { deviceCode: code },
        }),
      );
    } else if (await this.repository.invoiceTaken(sent)) {
      violation(
        context,
        new AppError('INVOICE_NUMBER_TAKEN', 'Invoice number already used', {
          params: {
            invoiceNumber: sent,
            lastNumber: await this.repository.lastInvoiceNumber(deviceId),
          },
        }),
      );
    } else {
      return { invoiceNumber: sent, number: parsed?.number ?? 0 };
    }
    let number = (await this.repository.lastInvoiceNumber(deviceId)) + 1;
    while (await this.repository.invoiceTaken(formatInvoiceNumber(code, number))) {
      number += 1;
    }
    return { invoiceNumber: formatInvoiceNumber(code, number), number };
  }

  private replay(context: CommandContext, existing: OrderAggregate, invoiceNumber: string): Order {
    // The POS retried a create that already went through: answer with what was stored.
    if (
      existing.order.branchId !== context.branchId ||
      existing.order.invoiceNumber !== invoiceNumber
    ) {
      throw new AppError('CONFLICT', 'Another order already has this id');
    }
    return toOrder(existing);
  }

  private async assertBranchActive(context: CommandContext): Promise<void> {
    try {
      await this.branches.assertActive(context.branchId);
    } catch (error) {
      if (error instanceof AppError && error.code === 'BRANCH_INACTIVE') {
        violation(context, error);
        return;
      }
      throw error;
    }
  }

  private checkCalcVersion(context: CommandContext, calcVersion: number): void {
    if (calcVersion !== CALC_VERSION) {
      violation(
        context,
        new AppError('CALC_VERSION_MISMATCH', 'Device prices with other rules', {
          params: { calcVersion: CALC_VERSION },
        }),
      );
    }
  }

  private reportPricing(context: CommandContext, priced: PricedDraft): void {
    if (priced.invalid.length > 0) {
      violation(
        context,
        new AppError('ORDER_LINE_INVALID', 'Lines do not match the menu', {
          issues: priced.invalid.map((issue) => ({
            path: `lines.${issue.lineIndex}`,
            rule: issue.code,
          })),
        }),
      );
    }
    if (priced.changed.length > 0 && context.mode === 'offline') {
      // Online the server's prices simply replace the device's; the total check catches it.
      violation(context, new AppError('PRICE_MISMATCH', 'Device prices differ from the menu'));
    }
  }

  /**
   * The total the order keeps. Online, a total other than the server's refuses the change and
   * the POS reloads the menu; offline, the device's number stands (the bill is printed) and the
   * order is flagged.
   */
  private resolveTotal(
    context: CommandContext,
    computed: number,
    clientTotal: number,
    pricing: PricingContext,
  ): number {
    if (computed === clientTotal) {
      return computed;
    }
    violation(
      context,
      new AppError('ORDER_TOTAL_MISMATCH', 'Totals differ', {
        params: { total: computed, catalogVersion: pricing.menu.version },
      }),
    );
    return clientTotal;
  }
}
