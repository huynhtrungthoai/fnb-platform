/**
 * Snapshots of every template at K57 and K80 (18, "Kiểm thử"). The `.txt` files under
 * `snapshots/` are the text preview of each document; read them like a printed receipt.
 */
import { describe, expect, it } from 'vitest';

import { amount, makeLine } from '../test/lines.js';
import { id } from '../test/menu-fixture.js';
import { PRINT_TEXT } from '../test/print-fixture.js';
import { calculateTotals } from '../totals/totals.js';
import {
  DEFAULT_RECEIPT_TEMPLATE,
  buildBillDocument,
  type BillData,
  type ReceiptTemplate,
} from './bill.js';
import { buildCashMovementDocument, type CashMovementData } from './cash-movement.js';
import { buildKitchenTicketDocument, type KitchenTicketData } from './kitchen-ticket.js';
import { buildRefundSlipDocument, type RefundSlipData } from './refund-slip.js';
import { sampleBillData } from './sample.js';
import { buildShiftReportDocument, type ShiftReportData } from './shift-report.js';
import { buildTestPageDocument } from './test-page.js';
import { printDocumentToText } from './text-preview.js';

import type { PaperSize, PrintDocument } from './document.js';
import type { Surcharge } from '@fnb/contract';

const PAPERS: PaperSize[] = ['k57', 'k80'];
const STORE = {
  name: 'BANHKEPCHONONG · QUẬN 1',
  address: '12 Lê Lợi, P. Bến Nghé, Q.1, TP. Hồ Chí Minh',
  phone: '028 3822 1234',
  taxCode: '0312345678',
};

const LINES = [
  makeLine(1, 45_000, 2, {
    name: { vi: 'Hotdog phô mai', en: 'Cheese hotdog' },
    modifiers: [
      {
        modifierId: id(11),
        groupId: id(10),
        name: { vi: 'Sốt cay', en: 'Hot sauce' },
        priceDelta: 0,
        quantity: 1,
      },
      {
        modifierId: id(12),
        groupId: id(10),
        name: { vi: 'Phô mai', en: 'Cheese' },
        priceDelta: 5_000,
        quantity: 2,
      },
    ],
  }),
  makeLine(2, 69_000, 1, {
    name: { vi: 'Burger bò', en: 'Beef burger' },
    variantName: { vi: 'Lớn', en: 'Large' },
    note: 'Không hành, nướng kỹ',
  }),
  makeLine(3, 29_000, 1, { name: { vi: 'Trà đào cam sả' }, discount: amount(4_000) }),
  makeLine(4, 15_000, 1, { name: { vi: 'Khoai tây' }, status: 'voided' }),
];

const TEMPLATE: ReceiptTemplate = {
  ...DEFAULT_RECEIPT_TEMPLATE,
  wifi: 'Banhkepchonong · hotdog2026',
  greeting: { vi: 'Cảm ơn bạn, hẹn gặp lại!', en: 'Thank you, see you again!' },
};

function bill(patch: Partial<BillData> = {}, surcharges: Surcharge[] = []): BillData {
  const totals = calculateTotals({ lines: LINES, orderDiscount: amount(10_000), surcharges });
  return {
    kind: 'bill',
    store: STORE,
    invoiceNumber: 'Q1-P02-000318',
    queueNumber: '045',
    orderType: 'dine_in',
    cashierName: 'Nguyễn Lan',
    createdAt: '2026-11-26T12:31:00.000Z',
    lines: LINES,
    surcharges,
    totals,
    payments: [{ method: 'Tiền mặt', amount: totals.total }],
    cashReceived: 300_000,
    change: 300_000 - totals.total,
    roundingAmount: 0,
    reprintCount: 0,
    transferQr: null,
    ...patch,
  };
}

const SHIFT: ShiftReportData = {
  sessionCode: 'CA-Q1-0005',
  store: STORE,
  cashierName: 'Nguyễn Lan',
  deviceName: 'POS-Q1-01',
  openedAt: '2026-11-26T02:40:00.000Z',
  closedAt: '2026-11-26T07:00:00.000Z',
  printedAt: '2026-11-26T07:01:00.000Z',
  orderCount: 92,
  revenue: 6_120_000,
  revenueByMethod: [
    { method: 'Tiền mặt', amount: 3_940_000 },
    { method: 'Chuyển khoản QR', amount: 2_180_000 },
  ],
  discountTotal: 85_000,
  voidCount: 2,
  voidTotal: 64_000,
  refundTotal: 0,
  openingCash: 1_000_000,
  cashSales: 3_940_000,
  cashRefunds: 0,
  payIns: 500_000,
  payOuts: 500_000,
  expectedCash: 4_940_000,
  countedCash: 4_935_000,
  note: 'Thiếu 5.000 do thối nhầm',
};

const SLIP: CashMovementData = {
  kind: 'pay_out',
  store: STORE,
  slipNumber: 'RT-Q1-0007',
  createdAt: '2026-11-26T05:20:00.000Z',
  cashierName: 'Nguyễn Lan',
  deviceName: 'POS-Q1-01',
  approvedBy: 'Lê Hà',
  reason: 'Két nhiều tiền, gom về két chính',
  amount: 2_000_000,
};

const REFUND: RefundSlipData = {
  store: STORE,
  code: 'HT-Q1-0003',
  invoiceNumber: 'Q1-P01-000123',
  createdAt: '2026-11-26T06:10:00.000Z',
  cashierName: 'Nguyễn Lan',
  deviceName: 'POS-Q1-01',
  approvedBy: 'Lê Hà',
  reason: 'Khách đổi ý',
  isFull: false,
  lines: [
    { name: 'Hotdog phô mai xúc xích Đức', quantity: 1, amount: 45_000 },
    { name: 'Trà đào cam sả', quantity: 2, amount: 70_000 },
  ],
  amount: 115_000,
};

/** Every text line fits the paper at its size; no renderer ever has to wrap. */
function expectFits(document: PrintDocument) {
  for (const block of document.blocks) {
    if (block.type === 'line') {
      const width =
        block.size === 'large' ? Math.floor(document.charsPerLine / 2) : document.charsPerLine;
      expect(Array.from(block.text).length, block.text).toBeLessThanOrEqual(width);
    }
  }
}

const KITCHEN: KitchenTicketData = {
  kind: 'order',
  stationName: 'BẾP NÓNG',
  queueNumber: '045',
  orderType: 'dine_in',
  createdAt: '2026-11-26T12:31:00.000Z',
  invoiceNumber: 'Q1-P02-000318',
  cashierName: 'Nguyễn Lan',
  priority: 'rush',
  reprintCount: 0,
  lines: [
    {
      quantity: 2,
      name: 'Hotdog phô mai',
      variantName: null,
      modifiers: [
        { name: 'Sốt cay', quantity: 1 },
        { name: 'Phô mai', quantity: 2 },
      ],
      note: null,
    },
    {
      quantity: 1,
      name: 'Burger bò',
      variantName: 'Lớn',
      modifiers: [],
      note: 'Không hành, nướng kỹ, dị ứng đậu phộng',
    },
  ],
};

describe.each(PAPERS)('templates on %s', (paper) => {
  const settings = { paper };

  it('bill', async () => {
    const document = buildBillDocument(bill(), settings, PRINT_TEXT, TEMPLATE);
    expectFits(document);
    await expect(printDocumentToText(document)).toMatchFileSnapshot(
      `./snapshots/bill-${paper}.txt`,
    );
  });

  it('provisional bill with transfer QR, VAT and a surcharge', async () => {
    const surcharges = [{ id: id(30), label: 'Phí hộp mang về', amount: 3_000, isTaxable: false }];
    const data = bill(
      { kind: 'provisional', queueNumber: null, transferQr: '00020101021238570010A000000727' },
      surcharges,
    );
    const template = {
      ...TEMPLATE,
      blocks: { ...TEMPLATE.blocks, transferQr: true, vat: true, taxCode: true },
    };
    const totals = calculateTotals({
      lines: LINES,
      orderDiscount: amount(10_000),
      surcharges,
      settings: {
        serviceChargePercent: 5,
        vat: { enabled: true, ratePercent: 8, pricesIncludeTax: true },
      },
    });
    const document = buildBillDocument({ ...data, totals }, settings, PRINT_TEXT, template);
    expectFits(document);
    await expect(printDocumentToText(document)).toMatchFileSnapshot(
      `./snapshots/provisional-${paper}.txt`,
    );
  });

  it('shift report', async () => {
    const document = buildShiftReportDocument(SHIFT, settings, PRINT_TEXT);
    expectFits(document);
    await expect(printDocumentToText(document)).toMatchFileSnapshot(
      `./snapshots/shift-report-${paper}.txt`,
    );
  });

  it('pay-out slip', async () => {
    const document = buildCashMovementDocument(SLIP, settings, PRINT_TEXT);
    expectFits(document);
    await expect(printDocumentToText(document)).toMatchFileSnapshot(
      `./snapshots/pay-out-${paper}.txt`,
    );
  });

  it('kitchen ticket (M4-14)', async () => {
    const document = buildKitchenTicketDocument(KITCHEN, settings, PRINT_TEXT);
    expectFits(document);
    await expect(printDocumentToText(document)).toMatchFileSnapshot(
      `./snapshots/kitchen-${paper}.txt`,
    );
  });

  it('void ticket, printed again (M4-14)', async () => {
    const document = buildKitchenTicketDocument(
      {
        ...KITCHEN,
        kind: 'void',
        priority: 'normal',
        reprintCount: 1,
        lines: [{ ...KITCHEN.lines[0], quantity: 1 } as KitchenTicketData['lines'][number]],
      },
      settings,
      PRINT_TEXT,
    );
    expectFits(document);
    await expect(printDocumentToText(document)).toMatchFileSnapshot(
      `./snapshots/void-${paper}.txt`,
    );
  });

  it('refund slip (M3-39)', async () => {
    const document = buildRefundSlipDocument(REFUND, settings, PRINT_TEXT);
    expectFits(document);
    await expect(printDocumentToText(document)).toMatchFileSnapshot(
      `./snapshots/refund-${paper}.txt`,
    );
  });

  it('test page', async () => {
    const document = buildTestPageDocument(
      {
        printerName: 'Máy in quầy',
        printedAt: '2026-11-26T02:00:00.000Z',
        qrData: 'https://example.com/test',
      },
      settings,
      PRINT_TEXT,
    );
    expectFits(document);
    await expect(printDocumentToText(document)).toMatchFileSnapshot(
      `./snapshots/test-page-${paper}.txt`,
    );
  });
});

describe('bill details', () => {
  const text = (document: PrintDocument) => printDocumentToText(document);

  it('marks reprints with the print count (PRINT-24)', () => {
    expect(
      text(buildBillDocument(bill({ reprintCount: 2 }), { paper: 'k57' }, PRINT_TEXT)),
    ).toContain('BẢN IN LẠI (lần 2)');
  });

  it('leaves out blocks the branch turned off and the VAT line by default (D-28)', () => {
    const document = buildBillDocument(bill(), { paper: 'k80' }, PRINT_TEXT, {
      ...TEMPLATE,
      blocks: { ...TEMPLATE.blocks, logo: false, wifi: false, greeting: false, queueNumber: false },
    });
    const output = text(document);
    expect(document.blocks.some((block) => block.type === 'logo')).toBe(false);
    expect(output).not.toContain('Wifi');
    expect(output).not.toContain('#045');
    expect(output).not.toContain('VAT');
  });

  it('prints catalog names in both languages when asked', () => {
    const output = text(
      buildBillDocument(bill(), { paper: 'k80' }, PRINT_TEXT, { ...TEMPLATE, language: 'both' }),
    );
    expect(output).toContain('Beef burger (Large)');
    expect(output).toContain('Thank you, see you again!');
  });

  it('lays out a 42-character printer with four columns', () => {
    const document = buildBillDocument(
      bill(),
      { paper: 'k80', charsPerLine: 42 },
      PRINT_TEXT,
      TEMPLATE,
    );
    expectFits(document);
    expect(document.charsPerLine).toBe(42);
    expect(text(document)).toMatch(/Món\s+SL\s+Đơn giá\s+T\.Tiền/);
  });

  it('prints a tip apart from the total, and cash tips on the shift report (PAY-05)', () => {
    const output = text(
      buildBillDocument(bill({ tipAmount: 20_000 }), { paper: 'k57' }, PRINT_TEXT, TEMPLATE),
    );
    expect(output).toMatch(/Tip\s+20\.000/);
    expect(text(buildBillDocument(bill(), { paper: 'k57' }, PRINT_TEXT, TEMPLATE))).not.toMatch(
      /Tip/,
    );
    const report = text(
      buildShiftReportDocument({ ...SHIFT, cashTips: 30_000 }, { paper: 'k57' }, PRINT_TEXT),
    );
    expect(report).toMatch(/Tip tiền mặt\s+30\.000/);
  });

  it('prints item names and the total large when the template asks (PRINT-22)', () => {
    const document = buildBillDocument(bill(), { paper: 'k80' }, PRINT_TEXT, {
      ...TEMPLATE,
      fontSize: 'large',
    });
    expectFits(document);
    const output = text(document);
    expect(output).not.toMatch(/Món\s+SL\s+Đơn giá/);
    expect(document.blocks.some((block) => block.type === 'line' && block.size === 'large')).toBe(
      true,
    );
  });

  it('builds a sample bill that adds up, for template previews (PRINT-23)', () => {
    const data = sampleBillData({
      store: STORE,
      cashierName: 'Nguyễn Lan',
      items: [
        { name: { vi: 'Hotdog phô mai' }, price: 55_000, quantity: 2 },
        { name: { vi: 'Trà đào' }, price: 29_000, quantity: 1, note: 'Ít đá' },
      ],
      method: 'Tiền mặt',
    });
    expect(data.totals.total).toBe(139_000);
    expect(data.change).toBe(61_000);
    for (const paper of PAPERS) {
      expectFits(buildBillDocument(data, { paper }, PRINT_TEXT, TEMPLATE));
    }
  });

  it('prints copies set on the template', () => {
    expect(
      buildBillDocument(bill(), { paper: 'k57' }, PRINT_TEXT, { ...TEMPLATE, copies: 2 }).copies,
    ).toBe(2);
  });

  it('marks the shift report provisional while the shift is open and hides what may not be seen', () => {
    const output = text(
      buildShiftReportDocument(
        { ...SHIFT, closedAt: null, expectedCash: null, countedCash: null },
        { paper: 'k57' },
        PRINT_TEXT,
      ),
    );
    expect(output).toContain('BÁO CÁO CA (TẠM)');
    expect(output).not.toContain('DỰ KIẾN');
    expect(output).not.toContain('CHÊNH LỆCH');
  });
});
