import { sql } from 'drizzle-orm';

import { addDaysToDate } from '@fnb/contract';

import { ControlQueries } from '../modules/reports/control-queries.js';
import { ProductQueries } from '../modules/reports/product-queries.js';
import { SalesQueries } from '../modules/reports/sales-queries.js';

import type { ReportFilter } from '../modules/reports/report-period.js';
import type { Database } from './database.js';

/** Size of the generated data set. */
export interface BenchOptions {
  branches: number;
  days: number;
  ordersPerDay: number;
}

/** Default size: three branches, a year, about 250 orders a day each (≈ 275 000 orders). */
export const DEFAULT_BENCH_OPTIONS: BenchOptions = { branches: 3, days: 365, ordersPerDay: 250 };

/**
 * M7-01 benchmark runs only against a database whose name ends in `_bench`, so the dev and test
 * data are never touched (`DATABASE_URL=…/fnb_bench pnpm --filter @fnb/api cli bench-reports`).
 */
export function assertBenchDatabase(databaseUrl: string): void {
  const name = new URL(databaseUrl).pathname.replace(/^\//, '');
  if (!name.endsWith('_bench')) {
    throw new Error(`bench-reports needs a database named *_bench, got "${name}"`);
  }
}

/** Reads `--branches=3 --days=365 --orders-per-day=250` style arguments. */
export function parseBenchOptions(args: readonly string[]): BenchOptions {
  const value = (flag: string, fallback: number): number => {
    const found = args.find((arg) => arg.startsWith(`--${flag}=`));
    const parsed = Number(found?.split('=')[1]);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
  };
  return {
    branches: value('branches', DEFAULT_BENCH_OPTIONS.branches),
    days: value('days', DEFAULT_BENCH_OPTIONS.days),
    ordersPerDay: value('orders-per-day', DEFAULT_BENCH_OPTIONS.ordersPerDay),
  };
}

/**
 * Fills the bench database with branches, one device, drawer and cashier per branch, one
 * session per branch and day, and paid orders with 1–3 lines, one payment each; about 3% carry an
 * order discount, 1% a voided line, 0.5% a refund and 0.2% a flag. Values are spread so the
 * queries read realistic volumes; they are not meant to add up to a real shop.
 */
export async function seedBenchData(
  db: Database,
  options: BenchOptions,
  today: string,
  print: (message: string) => void,
): Promise<void> {
  const first = addDaysToDate(today, -(options.days - 1));
  const run = (statement: string) => db.execute(sql.raw(statement));
  await run(`truncate table refund_items, refunds, payments, order_item_modifiers, order_events,
    order_items, orders, cash_sessions, cash_accounts, devices, branch_settings, branches, users
    restart identity cascade`);
  await run(`insert into branches (id, code, name)
    select gen_random_uuid(), 'BQ' || b, 'Bench ' || b from generate_series(1, ${options.branches}) b`);
  await run(`insert into branch_settings (branch_id, timezone, open_time, close_time, day_cutoff_time, receipt)
    select id, 'Asia/Ho_Chi_Minh', '10:00', '22:00', '00:00', '{}'::jsonb from branches`);
  await run(`insert into users (id, username, full_name, must_change_pin)
    select gen_random_uuid(), 'bench_' || code, 'Thu ngân ' || code, false from branches`);
  await run(`insert into devices (id, branch_id, code, name, kind, token_hash, secret_key)
    select gen_random_uuid(), id, code || '-P01', 'POS ' || code, 'pos', md5(random()::text), 'bench'
    from branches`);
  await run(`insert into cash_accounts (id, branch_id, kind, name, device_id)
    select gen_random_uuid(), d.branch_id, 'drawer', 'Két ' || d.code, d.id from devices d`);
  await run(`create temporary table bench_days as
    select b.id as branch_id, b.code, d.id as device_id, a.id as account_id, u.id as cashier_id,
      day::date as business_date, row_number() over (partition by b.id order by day) as day_no
    from branches b
    join devices d on d.branch_id = b.id
    join cash_accounts a on a.device_id = d.id
    join users u on u.username = 'bench_' || b.code
    cross join generate_series('${first}'::date, '${today}'::date, interval '1 day') day`);
  await run(`alter table bench_days add column session_id uuid default gen_random_uuid()`);
  await run(`insert into cash_sessions (id, branch_id, code, device_id, cash_account_id, status,
      business_date, opened_by, opened_at, opening_float, closed_by, closed_at, counted_amount,
      expected_amount, difference, approved_by, approved_at)
    select session_id, branch_id, 'CA-' || code || '-' || day_no, device_id, account_id,
      case when business_date = '${today}' then 'open' else 'approved' end,
      business_date, cashier_id, business_date + time '02:50', 1000000,
      case when business_date = '${today}' then null else cashier_id end,
      case when business_date = '${today}' then null else business_date + time '15:10' end,
      case when business_date = '${today}' then null else 5000000 + (day_no % 7 - 3) * 10000 end,
      case when business_date = '${today}' then null else 5000000 end,
      case when business_date = '${today}' then null else (day_no % 7 - 3) * 10000 end,
      case when business_date = '${today}' then null else cashier_id end,
      case when business_date = '${today}' then null else business_date + time '15:30' end
    from bench_days`);
  print('Sessions written; generating orders…');
  await run(`create temporary table bench_orders as
    select gen_random_uuid() as id, bd.branch_id, bd.code, bd.device_id, bd.session_id,
      bd.cashier_id, bd.business_date, n,
      (bd.business_date + time '03:00' + (n::float / ${options.ordersPerDay}) * interval '12 hours')
        at time zone 'UTC' as occurred_at,
      (array['dine_in', 'takeaway', 'delivery'])[1 + (n % 3)] as order_type,
      1 + (n % 3) as line_count
    from bench_days bd cross join generate_series(1, ${options.ordersPerDay}) n`);
  await run(`create temporary table bench_items as
    select gen_random_uuid() as id, o.id as order_id, o.branch_id, o.occurred_at, line,
      ('00000000-0000-7000-8000-' || lpad(((o.n * 7 + line * 13) % 40)::text, 12, '0'))::uuid
        as product_id,
      (((o.n * 7 + line * 13) % 40) + 1) as product_no,
      25000 + ((o.n * 7 + line * 13) % 40) * 1500 as unit_price,
      1 + (o.n + line) % 2 as quantity
    from bench_orders o cross join lateral generate_series(1, o.line_count) line`);
  await run(`create temporary table bench_totals as
    select order_id, sum(unit_price * quantity)::int as gross from bench_items group by order_id`);
  await run(`insert into orders (id, branch_id, device_id, cash_session_id, invoice_number,
      queue_number, order_type, status, payment_status, business_date, occurred_at,
      catalog_version, calc_version, guest_count, order_discount_amount, items_gross,
      item_discount, subtotal, service_charge, surcharge_total, tax_total, taxes, total,
      computed_total, paid_amount, rounding_amount, paid_at, paid_business_date, flags, created_by)
    select o.id, o.branch_id, o.device_id, o.session_id,
      o.code || '-P01-' || to_char(o.business_date, 'YYMMDD') || '-' || o.n, o.n, o.order_type,
      'completed', 'paid', o.business_date, o.occurred_at, 1, 1,
      case when o.order_type = 'dine_in' then 1 + o.n % 4 end,
      case when o.n % 33 = 0 then t.gross / 10 else 0 end,
      t.gross, 0, t.gross, 0, 0, 0, '[]'::jsonb,
      t.gross - case when o.n % 33 = 0 then t.gross / 10 else 0 end,
      t.gross - case when o.n % 33 = 0 then t.gross / 10 else 0 end
        + case when o.n % 500 = 0 then 1000 else 0 end,
      t.gross - case when o.n % 33 = 0 then t.gross / 10 else 0 end,
      0, o.occurred_at + interval '2 minutes', o.business_date,
      case when o.n % 500 = 0 then '["TOTAL_MISMATCH"]'::jsonb else '[]'::jsonb end, o.cashier_id
    from bench_orders o join bench_totals t on t.order_id = o.id`);
  await run(`insert into order_items (id, branch_id, order_id, product_id, name, unit_price,
      quantity, status, sort_order, gross, item_discount, line_total, created_at)
    select id, branch_id, order_id, product_id,
      jsonb_build_object('vi', 'Món ' || product_no, 'en', 'Item ' || product_no),
      unit_price, quantity, 'served', line, unit_price * quantity, 0, unit_price * quantity,
      occurred_at
    from bench_items`);
  await run(`insert into payments (id, branch_id, order_id, device_id, cash_session_id, method,
      amount, business_date, occurred_at, created_by)
    select gen_random_uuid(), o.branch_id, o.id, o.device_id, o.session_id,
      (array['cash', 'cash', 'qr', 'cash', 'qr', 'card'])[1 + (o.n % 6)],
      t.gross - case when o.n % 33 = 0 then t.gross / 10 else 0 end,
      o.business_date, o.occurred_at + interval '2 minutes', o.cashier_id
    from bench_orders o join bench_totals t on t.order_id = o.id`);
  await run(`insert into order_events (id, branch_id, order_id, type, actor_user_id, reason,
      data, occurred_at)
    select gen_random_uuid(), branch_id, id, 'discount_order', cashier_id, 'Khách quen',
      '{}'::jsonb, occurred_at + interval '1 minute'
    from bench_orders where n % 33 = 0`);
  await run(`insert into order_events (id, branch_id, order_id, type, actor_user_id, reason,
      data, occurred_at)
    select gen_random_uuid(), i.branch_id, i.order_id, 'void_item', o.cashier_id, 'Làm sai món',
      jsonb_build_object('itemId', i.id), i.occurred_at + interval '1 minute'
    from bench_items i join bench_orders o on o.id = i.order_id
    where o.n % 97 = 0 and i.line = 1`);
  await run(`insert into refunds (id, branch_id, code, order_id, device_id, cash_session_id,
      method, amount, is_full, reason, business_date, occurred_at, created_by, flags)
    select gen_random_uuid(), o.branch_id, 'HT-' || o.code || '-' || row_number() over (),
      o.id, o.device_id, o.session_id, 'cash', i.unit_price, false, 'Khách đổi ý',
      o.business_date, o.occurred_at + interval '20 minutes', o.cashier_id,
      case when o.n % 1000 = 0 then '["REFUND_EXCEEDS_PAID"]'::jsonb else '[]'::jsonb end
    from bench_orders o join bench_items i on i.order_id = o.id and i.line = 1
    where o.n % 200 = 0`);
  await run('analyze');
  const [count] = (await db.execute(sql.raw('select count(*)::int as orders from orders'))).rows;
  print(
    `Bench data ready: ${String(Number(count?.orders ?? 0))} orders from ${first} to ${today}.`,
  );
}

/** One timed report query. */
export interface BenchTiming {
  name: string;
  /** Median of the runs, milliseconds. */
  medianMs: number;
  maxMs: number;
}

/**
 * Times every report query of the query layer on the bench data, three runs each after one warm
 * up. A report slower than 2 seconds is the signal to build summary tables (17).
 */
export async function runReportBench(
  db: Database,
  today: string,
  print: (message: string) => void,
): Promise<BenchTiming[]> {
  const sales = new SalesQueries(db);
  const productQueries = new ProductQueries(db, sales);
  const control = new ControlQueries(db, sales);
  const branchRows = (await db.execute(sql.raw('select id from branches order by code'))).rows;
  const all = branchRows.map((row) => String(row.id));
  const one = all.slice(0, 1);
  const filter = (branchIds: string[], days: number): ReportFilter => ({
    branchIds,
    from: addDaysToDate(today, -(days - 1)),
    to: today,
  });
  const cases: [string, () => Promise<unknown>][] = [
    ['dashboard: today, one branch', () => sales.breakdown(filter(one, 1))],
    ['dashboard: today by hour, all branches', () => sales.byHour(filter(all, 1))],
    ['dashboard: top products today, all branches', () => sales.topProducts(filter(all, 1), 5)],
    ['sales breakdown: 30 days, one branch', () => sales.breakdown(filter(one, 30))],
    ['sales breakdown: 365 days, all branches', () => sales.breakdown(filter(all, 365))],
    ['series by day: 365 days, all branches', () => sales.series(filter(all, 365), 'day')],
    ['series by month: 365 days, all branches', () => sales.series(filter(all, 365), 'month')],
    ['by branch: 365 days', () => sales.breakdownByBranch(filter(all, 365))],
    ['by payment method: 365 days, all branches', () => sales.paymentsByMethod(filter(all, 365))],
    ['by session: 30 days, all branches', () => sales.paymentsBySession(filter(all, 30))],
    ['by cashier: 365 days, all branches', () => sales.byCashier(filter(all, 365))],
    ['by hour: 365 days, all branches', () => sales.byHour(filter(all, 365))],
    ['by weekday: 365 days, all branches', () => sales.byWeekday(filter(all, 365))],
    ['products: 30 days, one branch', () => productQueries.products(filter(one, 30))],
    ['products: 365 days, all branches', () => productQueries.products(filter(all, 365))],
    ['margins: 365 days, all branches', () => productQueries.margins(filter(all, 365))],
    ['modifiers: 365 days, all branches', () => productQueries.modifiers(filter(all, 365))],
    ['discounts: 30 days, all branches', () => control.discounts(filter(all, 30))],
    ['voids: 30 days, all branches', () => control.voids(filter(all, 30))],
    ['refunds: 365 days, all branches', () => control.refunds(filter(all, 365))],
    ['cash differences: 365 days, all branches', () => control.cashDifferences(filter(all, 365))],
    ['flagged: 365 days, all branches', () => control.flagged(filter(all, 365))],
  ];
  const timings: BenchTiming[] = [];
  for (const [name, query] of cases) {
    await query();
    const runs: number[] = [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const started = performance.now();
      await query();
      runs.push(performance.now() - started);
    }
    runs.sort((a, b) => a - b);
    const timing = {
      name,
      medianMs: Math.round(runs[1] ?? 0),
      maxMs: Math.round(runs[runs.length - 1] ?? 0),
    };
    timings.push(timing);
    print(`${timing.name}\t${String(timing.medianMs)} ms\t(max ${String(timing.maxMs)} ms)`);
  }
  return timings;
}
