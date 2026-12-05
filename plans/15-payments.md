# 15. Thanh toán và QR

Giai đoạn: **GĐ 1 (M3 tiền mặt, M5 QR)** · Module API: `payments`

## Mục tiêu

Nhận tiền bằng nhiều phương thức trên một đơn. Với chuyển khoản, khách quét QR đúng số tiền và hệ thống tự xác nhận, thu ngân không phải dò tin nhắn ngân hàng.

## Chức năng

### Phương thức thanh toán

| Mã | Chức năng |
|---|---|
| PAY-01 | Danh mục phương thức: tiền mặt, chuyển khoản QR, thẻ (ghi nhận tay), ví điện tử (ghi nhận tay), khác |
| PAY-02 | Bật/tắt phương thức theo chi nhánh, gắn với quỹ trong sổ quỹ |
| PAY-03 | Một đơn nhiều lần thanh toán, nhiều phương thức |
| PAY-04 | Thanh toán một phần (đặt cọc, trả trước) |
| PAY-05 | Tiền tip (tuỳ chọn, tách khỏi doanh thu) |

### QR chuyển khoản

| Mã | Chức năng |
|---|---|
| PAY-10 | Sinh VietQR động theo đơn: đúng số tiền, nội dung chuyển khoản chứa mã tham chiếu |
| PAY-11 | Hiển thị QR trên POS, in QR lên bill tạm tính |
| PAY-12 | Nhận webhook từ cổng/ngân hàng, kiểm tra chữ ký, khớp mã tham chiếu và số tiền |
| PAY-13 | Khớp thành công: tự ghi nhận thanh toán, báo realtime về POS (`payment.confirmed`), in bill |
| PAY-14 | Mã QR hết hạn sau thời gian cấu hình; tạo lại được |
| PAY-15 | Xử lý lệch: chuyển thiếu, chuyển thừa, chuyển trùng, sai nội dung, tiền về sau khi QR hết hạn, tiền về khi đơn đã trả bằng cách khác hoặc đã huỷ → vào danh sách chờ đối soát |
| PAY-16 | Xác nhận tay "đã nhận chuyển khoản" khi webhook chậm (cần quyền, ghi audit) |
| PAY-17 | Màn hình đối soát: giao dịch ngân hàng chưa khớp ↔ đơn chờ thanh toán, khớp tay |
| PAY-18 | Interface `PaymentProvider` để thay cổng không ảnh hưởng nghiệp vụ; adapter đầu tiên là SePay (D-44) |
| PAY-19 | Mỗi chi nhánh một tài khoản nhận tiền riêng |

### Hoàn tiền

| Mã | Chức năng |
|---|---|
| PAY-20 | Hoàn tiền mặt: ghi sổ quỹ, trừ tiền két của ca |
| PAY-21 | Hoàn chuyển khoản: người có `order.refund` tạo yêu cầu hoàn trên đơn; người có `payment.refund` (quản lý, kế toán) chuyển tay và đánh dấu đã hoàn |
| PAY-22 | Hoàn một phần: số hoàn của từng món tính theo 12 mục "Quy tắc tính tiền"; tổng đã hoàn không vượt tổng đã trả |

## Quy tắc nghiệp vụ

- Đơn chuyển sang "đã thanh toán" khi tổng đã trả ≥ tổng phải trả.
- Webhook xử lý idempotent theo mã giao dịch ngân hàng; nhận trùng thì bỏ qua.
- Webhook sai chữ ký trả 401 và không lưu. Webhook hợp lệ trả 200 sau khi đã lưu thô; xử lý khớp chạy trong hàng đợi (BullMQ, có từ M1).
- Số tiền phải bằng đúng số tiền của yêu cầu QR mới tự xác nhận.
- Với SePay (D-44): SePay theo dõi tài khoản ngân hàng của quán và gọi webhook cho mỗi giao dịch tiền vào; hệ thống tự sinh VietQR và khớp bằng **mã tham chiếu trong nội dung chuyển khoản** cùng số tiền. Mã tham chiếu ngắn, chỉ chữ hoa và số, không trùng trong thời gian QR còn hiệu lực. Cách xác thực webhook và định dạng dữ liệu tra tài liệu SePay bằng Context7 ở M5-02.
- SePay tính phí theo số giao dịch tiền vào của tài khoản, kể cả giao dịch không phải của đơn hàng; nên dùng tài khoản riêng cho việc nhận tiền bán hàng.
- Tổng đơn đổi sau khi đã sinh QR (thêm món, giảm giá) thì yêu cầu QR cũ bị huỷ; POS sinh mã mới. Tiền về theo mã đã huỷ hay đã hết hạn không tự ghi nhận, mà vào danh sách chờ đối soát (PAY-15).
- QR cần mạng. Khi offline chỉ nhận tiền mặt hoặc ghi nhận chuyển khoản tay (đánh dấu "chưa đối soát").
- Khoá của cổng thanh toán cấu hình theo chi nhánh trên Admin (PAY-19) nên lưu trong CSDL, **đã mã hoá**; khoá mã hoá chính nằm trong biến môi trường. Không lưu dạng rõ, không trả khoá về client (Admin chỉ thấy bốn ký tự cuối), không ghi vào log hay audit log.
- `order.refund` là quyền quyết định hoàn tiền trên một đơn (POS); `payment.refund` là quyền thực hiện và đánh dấu việc chuyển tiền hoàn (Admin). Hoàn tiền mặt chỉ cần `order.refund`.

## Dữ liệu chính

Tạo ở M3-07, module `payments` (`apps/api/src/modules/payments/schema.ts`). `payment_intents`, `bank_transactions`, `webhook_events` làm ở M5.

| Bảng | Cột chính |
|---|---|
| (không có bảng) `payment_methods` | Danh mục phương thức cố định trong contract: `paymentMethodSchema` (`cash`, `qr`, `bank_transfer`, `card`, `ewallet`, `other`) |
| `branch_payment_methods` | (`branch_id`, `method`): `is_enabled`, `cash_account_id` (quỹ ghi sổ). Không có dòng = bật và ghi vào quỹ mặc định; Admin sửa ở M3-29 (`GET /payment-methods`, `PUT /payment-methods/:method` với `payment.manage_methods`, DN, N: `{ isEnabled, cashAccountId }`; tiền mặt luôn vào két nên không nhận quỹ; quỹ phải là két chính hoặc ngân hàng của chi nhánh; audit `payment_method.update`; POS nhận qua snapshot) |
| `payments` | id do POS sinh, `order_id`, `device_id`, `cash_session_id`, `method`, `amount` (> 0, phần tính vào đơn), `tendered`, `change_amount`, `tip_amount`, `rounding_amount`, `reference`, `is_unreconciled` (chuyển khoản ghi tay), `is_offline`, `business_date` |
| `refunds` | `code` (`HT-<mã chi nhánh>-<số>`, M3-41) và `provisional_code` (mã tạm máy đã in), `order_id`, `method`, `amount`, `is_full`, `reason` (+ `reason_id`), `return_to_stock`, `approved_by`, `cash_session_id`, `is_offline` |
| `refund_items` | món và số lượng của lần hoàn một phần, số tiền từng dòng |

## API thanh toán (M3-10 →)

Module `apps/api/src/modules/payments`; số tiền của đơn đổi qua `OrderSettlementService` của module `orders`, sổ quỹ qua `CashLedgerService` của module `cash`.

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `POST /orders/:id/payments` | `payment.take` | Body `createPaymentSchema`: `id` do POS sinh (gửi lại không tính hai lần), `method`, `amount` (> 0, ≤ số còn phải trả: `409 PAYMENT_EXCEEDS_DUE`), `tendered` (chỉ tiền mặt; `400 CASH_TENDERED_TOO_LOW` khi < `amount + tipAmount`; tiền thừa = `tendered − amount − tip`), `tipAmount` (PAY-05), `reference`. Trả lại đơn |
| `GET /orders/:id/payments` | `order.view` | Các lần thanh toán của đơn |
| `POST /orders/:id/refunds` | `order.refund` | M3-11. Body `createRefundSchema`: `id` do POS sinh, `items` (`null` = hoàn hết số đã thu còn lại, kể cả phụ thu; danh sách `{ itemId, quantity }` = hoàn một phần), `reason` (+ `reasonId`), `returnToStock`, `method` (GĐ 1 chỉ `cash`). Trả lại đơn. Máy hoàn có thể khác máy bán (M3-42, D-60): tiền lấy từ két và ca của máy gửi lệnh, `refunds.device_id` là máy hoàn |
| `GET /orders/:id/refunds` | `order.view` | Các lần hoàn của đơn, kèm dòng, mã `HT-…` và mã tạm (M3-41) |

| Quy tắc | Chi tiết |
|---|---|
| Ca | Cần phiên trên thiết bị có ca `open` (`409 CASH_SESSION_REQUIRED`). Thanh toán ghi `cash_session_id` của ca; đơn chưa thuộc ca nào thì nhận ca đó |
| Phương thức | `qr` chờ M5 (`409 PAYMENT_METHOD_UNAVAILABLE`); dòng `branch_payment_methods` có `is_enabled = false` cũng vậy. `bank_transfer` ghi tay nên `is_unreconciled = true` |
| Trạng thái đơn | `payment_status` tính bằng `derivePaymentStatus`. Trả đủ thì đơn nháp chuyển `sent`, món `pending` chuyển `sent`, ghi `paid_at` (D-26). Đơn đã trả đủ hoặc đã huỷ: `409 ORDER_NOT_PAYABLE` |
| Sổ quỹ (CASH-24) | Tiền mặt: dòng `sale` (+ dòng `tip` nếu có) vào két của ca. Phương thức khác: vào quỹ đặt ở `branch_payment_methods.cash_account_id`, không có thì quỹ `bank` đầu tiên của chi nhánh, không có quỹ nào thì không ghi sổ. Loại thu chi của hệ thống (`sale`, `tip`…) tự tạo khi dùng lần đầu |
| Làm tròn (POS-15, D-46) | Khoản **tiền mặt trả nốt số còn lại** của đơn được làm tròn **lên** tới bội số của `cashRoundingStep` của chi nhánh (mặc định 1.000đ). POS gửi `roundingAmount` (tính bằng `cashPaymentRounding` của `pos-core`), server tính lại: online lệch thì `409 PAYMENT_ROUNDING_MISMATCH` (`params.roundingAmount`), offline giữ số của máy và gắn cờ. `amount` vẫn là phần tính vào đơn; tiền khách đưa phải ≥ `amount + roundingAmount + tip`, tiền thừa = `tendered − amount − roundingAmount − tip`. Lưu `payments.rounding_amount`, cộng vào `orders.rounding_amount`; dòng sổ quỹ `sale` của két = `amount + roundingAmount` để tiền dự kiến khớp tiền đếm. Thẻ, chuyển khoản và tiền mặt trả một phần không làm tròn |
| Offline | Tiền đã thu thật nên luôn được ghi; các lỗi trên thành cờ trên đơn (M3-14) |
| POS web (M3-21) | Mọi thanh toán đi qua outbox (`payment.create`, có `cashSessionId` của ca trên máy và `roundingAmount`); màn hình ở 12 mục "POS web" |

Hoàn tiền (M3-11):

| Quy tắc | Chi tiết |
|---|---|
| Số hoàn của dòng | `getLineRefundAmount(line_total, quantity, refunded_quantity, n)` (12 "Hoàn một phần"): các lần hoàn cộng lại đúng bằng tiền dòng; không hoàn phần làm tròn |
| Giới hạn | Tổng đã hoàn ≤ tổng đã thu (`409 REFUND_EXCEEDS_PAID`); số lượng ≤ phần còn lại của dòng (`409 REFUND_QUANTITY_INVALID`); đơn chưa thu hoặc đã hoàn hết: `409 NOTHING_TO_REFUND` |
| Vượt số còn lại (D-62) | Online (request trực tiếp, hoặc lệnh `order.refund` có `isOnline: true`): từ chối hẳn với ba mã trên, không ghi phiếu, không ghi sổ quỹ; lệnh đồng bộ nhận `rejected`. Offline (lệnh không có cờ): tiền đã ra khỏi két nên vẫn ghi phiếu hoàn với số máy đã đưa (`amount` của payload, tối đa `paid_amount` của đơn), dòng sổ quỹ `refund` cùng số, `refunded_amount` của đơn không vượt số đã thu; cờ `REFUND_EXCEEDS_PAID` trên `orders.flags` (Admin: dòng "Cần kiểm tra" ở chi tiết đơn) và `sync_commands.flags`. Test `refunds.int.test.ts` "refund above what is left". Số máy đã đưa được chủ quán xác nhận (D-64) |
| Tiền đã đưa sau khi bị từ chối (D-65) | Lệnh mang `cashHandedOut: true` (máy đã đưa tiền vì không nhận được trả lời) luôn được ghi như lệnh offline. Server đã lưu `rejected` cho lệnh đó thì lần gửi lại chạy lại một lần: phiếu hoàn theo `amount`, sổ quỹ `refund` cùng số, cờ `REFUND_AFTER_REJECT` trên `orders.flags`, `refunds.flags`, `sync_commands.flags` |
| Cờ của phiếu hoàn và cảnh báo (D-66) | `refunds.flags` giữ cờ hoàn tiền của lần đó (`REFUND_EXCEEDS_PAID`, `REFUND_QUANTITY_INVALID`, `NOTHING_TO_REFUND`, `REFUND_AFTER_REJECT`). Có cờ thì phát `refund.flagged` tới người có `cash.approve_session` ở chi nhánh (14 mục "Hoàn tiền gắn cờ") |
| Hạn mức | `max_refund_amount` so với tổng đã hoàn của đơn sau lần này; vượt thì `403 LIMIT_EXCEEDED` hoặc token duyệt (06 mục 5) |
| Tiền | Tiền mặt từ két của ca đang mở trên máy (`409 CASH_SESSION_REQUIRED`), dòng sổ quỹ `refund` số âm (PAY-20). Hoàn chuyển khoản (PAY-21, quyền `payment.refund`) làm ở M5 |
| Đơn | `refunded_amount`, `payment_status` (`partially_refunded`, `refunded`); dòng ghi `refunded_quantity`, `refunded_amount`; dòng hoàn hết khi chưa ra món chuyển `voided` để bếp dừng. Tổng tiền của đơn giữ như lúc bán. Theo đúng 12, đơn đã hoàn một phần không bao giờ thành `completed` |
| Ghi nhận | `refunds`, `refund_items`, `order_events` (`refund`, người duyệt, lý do), audit `order.refund`; `return_to_stock` POS luôn gửi `false` (D-59): hoàn kho do quản lý quyết định trên Admin ở M6, ghi ở module `inventory` (16, INV-31); lý do hoàn có cờ `returnsToStock` thì máy chủ tự hoàn kho các món bếp chưa làm (D-68, qua `OrderStockRelay.refunded`) |
| POS web (M3-39, D-56) | Nút "Hoàn tiền" ở chi tiết đơn của máy; số hoàn tính bằng `planRefund` của `pos-core` (đúng cách server tính); lệnh `order.refund` qua outbox (chạy offline, idempotent theo id phiếu hoàn); chỉ tiền mặt từ két của ca đang mở. Chi tiết ở 12 mục "POS web", dòng "Hoàn tiền" |

## Mã quyền

`payment.take`, `payment.confirm_manual`, `payment.refund`, `payment.reconcile`, `payment.manage_methods`.

## Màn hình

- POS: Thanh toán (chọn phương thức, chia tiền) · Hiển thị QR và chờ xác nhận.
- Admin: Phương thức thanh toán (M3-29: `/payments`, bảng phương thức của chi nhánh đang làm việc với công tắc bật/tắt và quỹ ghi sổ) · Cấu hình cổng QR theo chi nhánh · Đối soát chuyển khoản · Yêu cầu hoàn tiền (M5).

## Để sau

Cổng thẻ/ví tích hợp trực tiếp (VNPay, MoMo, ZaloPay), thanh toán trực tuyến cho đơn khách đặt và đặt cọc đặt bàn (GĐ 3).

## Câu hỏi mở

- Đã chốt dùng SePay (D-44). Tài khoản nhận tiền mở ở ngân hàng nào (phải là ngân hàng SePay hỗ trợ)?
- Mỗi chi nhánh một tài khoản ngân hàng, hay chung một tài khoản?
