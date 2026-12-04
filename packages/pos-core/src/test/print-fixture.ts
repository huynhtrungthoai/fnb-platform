/**
 * Vietnamese labels and formatters for the print tests. In the apps they come from the `print`
 * strings of `@fnb/i18n` and its formatters; here they are sample data.
 */
import { toZonedDateTime } from '@fnb/utils';

import type { PrintText } from '../print/labels.js';

const pad = (value: number) => String(value).padStart(2, '0');

export const PRINT_TEXT: PrintText = {
  labels: {
    billTitle: 'HOÁ ĐƠN THANH TOÁN',
    provisionalTitle: 'PHIẾU TẠM TÍNH',
    reprint: (count) => `BẢN IN LẠI (lần ${count})`,
    queueNumber: (number) => `#${number}`,
    cashier: (name) => `Thu ngân: ${name}`,
    orderType: { dine_in: 'Ăn tại quán', takeaway: 'Mang đi', delivery: 'Giao hàng' },
    taxCode: (code) => `MST: ${code}`,
    columnItem: 'Món',
    columnQuantity: 'SL',
    columnPrice: 'Đơn giá',
    columnAmount: 'T.Tiền',
    itemDiscount: 'Giảm giá món',
    subtotal: 'Tạm tính',
    discount: 'Giảm giá',
    serviceCharge: 'Phí dịch vụ',
    vat: (rate) => `VAT ${rate}%`,
    total: 'TỔNG',
    cashReceived: 'Khách đưa',
    change: 'Tiền thừa',
    rounding: 'Làm tròn',
    tip: 'Tip',
    scanToPay: 'Quét mã để chuyển khoản',
    wifi: (text) => `Wifi: ${text}`,
    shiftReportTitle: 'BÁO CÁO CA',
    shiftReportProvisionalTitle: 'BÁO CÁO CA (TẠM)',
    device: (name) => `Máy: ${name}`,
    shiftPeriod: (openedAt, closedAt) => `Ca: ${openedAt} – ${closedAt ?? 'đang mở'}`,
    orderCount: 'Số đơn',
    revenue: 'Doanh thu',
    voids: (count) => `Huỷ món (${count})`,
    refunds: 'Hoàn tiền',
    openingCash: 'Đầu ca',
    cashSales: 'Thu tiền mặt',
    cashTips: 'Tip tiền mặt',
    cashRefunds: 'Hoàn tiền mặt',
    payIns: 'Nộp vào',
    payOuts: 'Rút ra',
    expectedCash: 'TIỀN MẶT DỰ KIẾN',
    countedCash: 'TIỀN ĐẾM ĐƯỢC',
    difference: 'CHÊNH LỆCH',
    note: 'Ghi chú',
    printedAt: (dateTime) => `In lúc ${dateTime}`,
    payInTitle: 'PHIẾU NỘP TIỀN',
    payOutTitle: 'PHIẾU RÚT TIỀN',
    slipNumber: (number) => `Số: ${number}`,
    approvedBy: (name) => `Người duyệt: ${name}`,
    reason: 'Lý do',
    amount: 'Số tiền',
    signatureCashier: 'Thu ngân',
    signatureOther: 'Người nhận',
    refundTitle: 'PHIẾU HOÀN TIỀN',
    refundFor: (number) => `Hoàn cho HĐ: ${number}`,
    refundFull: 'Hoàn toàn bộ đơn',
    refundTotal: 'TIỀN HOÀN',
    signatureCustomer: 'Khách nhận',
    voidBanner: '*** HUỶ MÓN ***',
    voidHint: 'Ngưng làm các món dưới đây',
    priorityRush: 'GỌI GẤP',
    priorityLater: 'RA MÓN SAU',
    ticketInvoice: (number) => `HĐ ${number}`,
    testPageTitle: 'TRANG IN THỬ',
    printer: (name) => `Máy in: ${name}`,
    paper: (paper, chars) => `Khổ ${paper} · ${chars} ký tự/dòng`,
    testSample:
      'Tiếng Việt: à á ả ã ạ ă ằ ắ ẳ ẵ ặ â ầ ấ ẩ ẫ ậ đ è é ẻ ẽ ẹ ê ề ế ể ễ ệ ì í ỉ ĩ ị ò ó ỏ õ ọ ô ồ ố ổ ỗ ộ ơ ờ ớ ở ỡ ợ ù ú ủ ũ ụ ư ừ ứ ử ữ ự ỳ ý ỷ ỹ ỵ',
    testLarge: 'CHỮ LỚN',
  },
  format: {
    money: (amount) => amount.toLocaleString('vi-VN'),
    dateTime: (iso) => {
      const time = toZonedDateTime(new Date(iso));
      return `${pad(time.day)}/${pad(time.month)}/${time.year} ${pad(time.hour)}:${pad(time.minute)}`;
    },
    number: (value) => value.toLocaleString('vi-VN'),
  },
};
