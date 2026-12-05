# 14. Ca thu ngân và sổ quỹ

Giai đoạn: **GĐ 1 (M3)** · Module API: `cash`

## Mục tiêu

Biết chính xác tiền mặt trong két ở mỗi ca, phát hiện thừa thiếu ngay lúc giao ca, và có sổ thu chi của từng chi nhánh.

Lưu ý: "ca thu ngân" (ca két tiền) khác "ca làm việc" của nhân viên (tài liệu 20).

## Chức năng

### Ca thu ngân

| Mã | Chức năng |
|---|---|
| CASH-01 | Mở ca: chọn thiết bị/két, nhập tiền đầu ca |
| CASH-02 | Mỗi thiết bị một ca đang mở; nhiều nhân viên bán chung một ca bằng PIN |
| CASH-03 | Xem nhanh trong ca: doanh thu, số đơn, tiền mặt dự kiến trong két |
| CASH-04 | Nộp tiền/rút tiền giữa ca (rút bớt tiền két, bổ sung tiền lẻ) |
| CASH-05 | Đóng ca: đếm tiền theo mệnh giá, hệ thống tính tiền dự kiến và chênh lệch |
| CASH-06 | Bắt buộc ghi chú khi có chênh lệch (ngưỡng 0, D-47) |
| CASH-07 | In báo cáo ca: doanh thu theo phương thức, giảm giá, huỷ, hoàn, thu chi, chênh lệch |
| CASH-08 | Không đóng được ca khi còn đơn chưa thanh toán, trừ khi chuyển sang ca sau (cần quyền `cash.carry_over_orders`, xin duyệt tại chỗ được) |
| CASH-09 | Quản lý xem và duyệt ca đã đóng ở Admin |
| CASH-10 | Mở và đóng ca được khi offline, đồng bộ sau |

### Sổ quỹ

| Mã | Chức năng |
|---|---|
| CASH-20 | Phiếu thu, phiếu chi: số tiền, loại, người nộp/nhận, ghi chú, ảnh chứng từ |
| CASH-21 | Danh mục loại thu chi (tiền điện, mua nguyên liệu lẻ, thu khác) |
| CASH-22 | Nhiều quỹ theo chi nhánh: tiền mặt tại quầy, két chính, tài khoản ngân hàng |
| CASH-23 | Chuyển tiền giữa các quỹ (nộp tiền két về két chính, nộp ngân hàng) |
| CASH-24 | Tự ghi sổ từ bán hàng, hoàn tiền, thanh toán nhà cung cấp, trả lương |
| CASH-25 | Sổ quỹ theo ngày: tồn đầu, thu, chi, tồn cuối, lọc theo quỹ và loại |
| CASH-26 | Huỷ phiếu bằng bút toán đảo, không xoá |

## Luồng trên POS

| Bước | Màn hình | Chi tiết |
|---|---|---|
| Mở ca | Mở ca | Hiện khi thiết bị chưa có ca đang mở. Nhập tiền đầu ca (gợi ý số cuối ca trước), xác nhận. Chưa mở ca thì vẫn tạo đơn và gửi bếp được, nhưng không thanh toán được |
| Trong ca | Thanh trạng thái | Hiện ca đang mở, người mở, giờ mở. Bấm vào xem nhanh doanh thu, số đơn (CASH-03); tiền mặt dự kiến chỉ hiện với quyền `cash.view_expected` |
| Nộp/rút | Nộp/rút tiền | Chọn loại, số tiền, lý do; vượt hạn mức thì xin duyệt tại chỗ; in phiếu nộp/rút (18: PRINT-20) |
| Đóng ca | Đóng ca và đếm tiền | Kiểm tra đơn chưa thanh toán (CASH-08) → đếm theo mệnh giá → hiện chênh lệch sau khi nhập (người không có `cash.view_expected` không thấy tiền dự kiến, D-47) → ghi chú nếu có chênh lệch → xác nhận qua `ConfirmDialog` kiểu nguy hiểm → in báo cáo ca |
| Sau khi đóng | Mở ca | Thiết bị quay về màn hình mở ca; ca vừa đóng chờ duyệt ở Admin |

Mở và đóng ca chạy được khi offline (CASH-10): lệnh đi qua outbox như mọi thao tác ghi khác.

## Quy tắc nghiệp vụ

- Tiền mặt dự kiến = đầu ca + bán tiền mặt − hoàn tiền mặt + nộp vào − rút ra − chi tiền mặt + tip tiền mặt chưa trả cho nhân viên.
- Sổ quỹ chỉ ghi thêm. Sửa sai bằng phiếu điều chỉnh, có người duyệt.
- Đếm mù (thu ngân không thấy số dự kiến trước khi nhập số đếm): bật/tắt theo cấu hình.
- Ca đã duyệt thì khoá, không điều chỉnh được nữa.
- Doanh thu chuyển khoản/QR ghi vào quỹ ngân hàng, không tính vào tiền két.

### Ca, két và thiết bị

- Ca gắn với **két tiền**, và mỗi két gắn với một thiết bị thu ngân. Thiết bị không có két (máy cầm tay của phục vụ, màn hình bếp) **không mở ca**: tạo đơn và gửi bếp được, không nhận thanh toán. Đơn của các máy đó được thanh toán tại một thiết bị thu ngân và tính vào ca của thiết bị ấy.
- Mỗi két tương ứng một quỹ loại "tiền mặt tại quầy" trong `cash_accounts`. Mở ca không tạo bút toán; mỗi lần thu, hoàn, nộp, rút trong ca ghi một dòng `cash_entries` vào quỹ đó kèm `cash_session_id`.
- Rút tiền két về két chính là một phiếu chuyển quỹ (CASH-23), không phải phiếu chi.

### Nộp/rút trong ca và phiếu thu chi

| | Nộp/rút trong ca (`cash.pay_in_out`) | Phiếu thu chi (`cashbook.create`) |
|---|---|---|
| Làm ở | POS, trong ca đang mở | Admin |
| Quỹ | Chỉ két của ca | Mọi quỹ của chi nhánh |
| Người làm | Thu ngân (có hạn mức), quản lý | Quản lý, kế toán |
| Kết quả | Một dòng `cash_entries` gắn với ca, tính vào tiền mặt dự kiến | Một dòng `cash_entries` không gắn ca |

### Ca và đồng bộ offline

- Mỗi thiết bị đánh số lệnh outbox tăng dần. Lệnh đóng ca mang số của lệnh cuối cùng thuộc ca đó.
- Ca chỉ chuyển sang "chờ duyệt" khi server đã nhận đủ mọi lệnh tới số ấy. Trước đó ca ở trạng thái "đang đồng bộ" và không duyệt được.
- Lệnh thuộc ca đã duyệt mà về muộn (trường hợp hiếm, do lỗi): vẫn nhận, ghi thành phiếu điều chỉnh ngoài ca và hiện trong báo cáo kiểm soát.

## Dữ liệu chính

Tạo ở M3-07, module `cash` (`apps/api/src/modules/cash/schema.ts`):

| Bảng | Cột chính |
|---|---|
| `cash_accounts` | quỹ của chi nhánh: `kind` (`drawer` két của một thiết bị, `safe` két chính, `bank` tài khoản ngân hàng), `name`, `device_id` (chỉ và bắt buộc với `drawer`, mỗi thiết bị một két), `is_active` |
| `cash_account_balances` | số dư hiện tại của quỹ, cập nhật trong cùng transaction với dòng sổ (04 nguyên tắc 7) |
| `cash_categories` | loại thu chi cấp doanh nghiệp, `kind` (`income`, `expense`), tên hai ngôn ngữ; loại có `code` là của hệ thống (dòng tự ghi), không sửa được |
| `cash_sessions` | id do POS sinh, `code` (`CA-<mã chi nhánh>-<số>`, server cấp khi nhận lệnh mở ca) và `provisional_code` (mã tạm máy đã hiện) từ M3-41, `device_id`, `cash_account_id` (két), `status` (`open`, `syncing`, `pending_approval`, `approved`), `business_date`, mở (`opened_by`, `opened_at`, `opening_float`), đóng (`closed_*`, `counted_amount`, `expected_amount`, `difference`, `close_note`, `last_seq`), duyệt (`approved_*`, `approval_note`). Mỗi thiết bị tối đa một ca `open` (chỉ mục duy nhất có điều kiện) |
| `cash_session_counts` | số tờ theo mệnh giá khi đóng ca |
| `cash_vouchers` | M3-41: mã của mỗi phiếu (`id` = `voucher_id` của các dòng): `kind` (`receipt` → `PT`, `payment` → `PC`, `transfer` → `CQ`, `pay_in` → `NT`, `pay_out` → `RT`), `code`, `provisional_code`. Quy tắc mã ở 12 mục "Mã chứng từ" |
| `cash_entries` | sổ cái **chỉ ghi thêm** (trigger): `amount` có dấu (dương thu vào, âm chi ra), `kind` (`cashEntryKindSchema`), `category_id`, `voucher_id` (gom hai dòng của một phiếu chuyển quỹ), nguồn (`source_type`, `source_id`), `counterparty`, `note`, ảnh chứng từ, `reverses_entry_id` (dòng bị bút toán đảo, mỗi dòng đảo tối đa một lần), `cash_session_id`, `business_date` |

## API ca thu ngân (M3-12)

Module `apps/api/src/modules/cash`: `CashSessionsService` (ca), `CashLedgerService` (nơi duy nhất ghi `cash_entries` và số dư), `CashReportRepository` (đọc số liệu bán hàng của ca, chỉ đọc bảng của `orders` và `payments`).

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `POST /cash-sessions` | `cash.open_session` | CASH-01, 02. `{ id, openingFloat }`, id do POS sinh. Cần phiên trên thiết bị loại `pos` (`409 DEVICE_HAS_NO_DRAWER` với máy cầm tay, màn bếp); mỗi máy một ca mở (`409 CASH_SESSION_ALREADY_OPEN`). Két của máy (`cash_accounts.kind = drawer`, tên `Két <mã máy>`) tự tạo ở ca đầu tiên. Đơn chưa trả đã chuyển từ ca trước của máy nhập vào ca mới |
| `GET /cash-sessions/current` | đăng nhập | CASH-03: ca đang mở của máy kèm số liệu, `null` nếu chưa mở |
| `POST /cash-sessions/:id/movements` | `cash.pay_in_out` | CASH-04. `{ id, kind: pay_in \| pay_out, amount, reason }`; dòng sổ quỹ `pay_in`/`pay_out` vào két của ca, id dòng = id gửi lên. Rút vượt `max_pay_out_amount` cần token duyệt |
| `POST /cash-sessions/:id/carry-over` | `cash.carry_over_orders` | CASH-08: gỡ các đơn chưa trả (`unpaid`, `partially_paid`, chưa huỷ) khỏi ca, ghi `order_events` `carried_over`; duyệt tại chỗ được |
| `POST /cash-sessions/:id/close` | `cash.close_session` | CASH-05 → 08. `{ counts? (mệnh giá, số tờ) \| countedAmount?, note, lastSeq? }`. Còn đơn chưa trả: `409 CASH_SESSION_HAS_UNPAID_ORDERS` (`params.count`). Lệch mà không ghi chú: `400 CASH_DIFFERENCE_NOTE_REQUIRED` |
| `POST /cash-sessions/:id/approve` | `cash.approve_session` | CASH-09. Chỉ ca `pending_approval` (`409 CASH_SESSION_NOT_APPROVABLE`, `params.status`); duyệt xong thì khoá. Ca có lần hoàn bị gắn cờ (D-66) thì bắt buộc `note` (`400 CASH_FLAGGED_REFUNDS_NOTE_REQUIRED`); audit ghi id các lần hoàn đó |
| `GET /cash-sessions` | `cash.approve_session` | Ca của chi nhánh, lọc `status`, `businessDate`, `deviceId`; phân trang. Mỗi dòng (`cashSessionListItemSchema`, M3-28) kèm `deviceCode`, tên người mở/đóng/duyệt và `revenue` (tổng tiền thu trong ca, không gồm tip, làm tròn) |
| `GET /cash-sessions/:id` | `cash.view_expected` | Báo cáo ca (CASH-07) |

| Quy tắc | Chi tiết |
|---|---|
| Tiền dự kiến | `opening_float` + tổng dòng sổ quỹ của ca trong két (bán tiền mặt, tip tiền mặt, hoàn tiền mặt âm, nộp, rút âm). Chuyển khoản, thẻ không vào két (ghi vào quỹ ngân hàng, không gắn ca). Chốt vào `expected_amount` lúc đóng |
| Đếm mù | `expectedAmount`, `difference`, `expectedCash` trả `null` cho người không có `cash.view_expected` (cả lúc đóng ca). Đếm mù luôn bật với người không có quyền, không có công tắc cấu hình (D-47) |
| Ngưỡng ghi chú | `CASH_DIFFERENCE_NOTE_THRESHOLD = 0` (`cash-sessions.service.ts`): mọi chênh lệch đều cần ghi chú (D-47) |
| Đủ lệnh | Đóng ca mang `lastSeq` (số outbox của lệnh cuối của ca). `device_sync_states.contiguous_seq` < `lastSeq` thì ca ở `syncing`; mỗi lần `/sync/push` xong, `promoteSynced` chuyển ca đủ lệnh sang `pending_approval` |
| Lệnh về muộn | Tiền của ca đã duyệt (thanh toán, hoàn, nộp/rút offline) vẫn ghi sổ nhưng không gắn ca (`cash_session_id` null; nộp/rút ghi loại `adjustment`), đơn gắn cờ `CASH_SESSION_APPROVED` |
| Đơn thuộc ca | Đơn tạo trên máy đang có ca mở thì thuộc ca đó; đơn tạo khi chưa mở ca nhận ca lúc được thanh toán |
| Báo cáo (CASH-07) | Số đơn đã trả, doanh thu theo phương thức, tip, giảm giá, số đơn huỷ, hoàn tiền mặt, nộp, rút, số đơn chưa trả, số tờ theo mệnh giá |
| Audit | `cash_session.open`, `pay_in`, `pay_out`, `carry_over`, `close`, `approve` |
| Mã (M3-41) | Mở ca cấp `CA-…`, mỗi lần nộp/rút cấp `NT-…`/`RT-…` (dòng sổ quỹ có `voucher_id` = id lệnh nộp/rút); POS hiện mã tạm tới khi đồng bộ, in mã trên phiếu nộp/rút và báo cáo ca (12 mục "Mã chứng từ") |

## API sổ quỹ (M3-13)

`CashbookService` (module `cash`); mọi dòng ghi qua `CashLedgerService.post`, số dư quỹ cập nhật trong cùng transaction, `cash_entries` có trigger chỉ ghi thêm.

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /cash-accounts` | `cashbook.view` | Quỹ của chi nhánh kèm số dư (CASH-22) |
| `POST /cash-accounts`, `PATCH /cash-accounts/:id` | `cashbook.manage_accounts` (DN) | Tạo quỹ `safe` hoặc `bank` (két `drawer` tự tạo theo máy); sửa tên, ngừng dùng (`is_active`). Quỹ đã dùng không xoá |
| `GET /cash-categories` | `cashbook.view` | Loại thu chi cấp doanh nghiệp, kể cả loại đã ngừng (`isActive: false`) |
| `POST /cash-categories`, `PATCH /cash-categories/:id` | `cashbook.manage_accounts` (DN) | Loại của hệ thống (`code`: `sale`, `refund`, `tip`, `pay_in`, `pay_out`, `transfer`, tự tạo khi dùng lần đầu) không sửa được (`409 CASH_CATEGORY_SYSTEM`); ngừng dùng là xoá mềm |
| `POST /cash-vouchers` | `cashbook.create` | CASH-20, 23. Phiếu nhận mã `PT`/`PC`/`CQ` theo chi nhánh trong cùng transaction (M3-41). `{ id, kind: receipt \| payment \| transfer, accountId, toAccountId?, amount, categoryId?, counterparty, note, attachmentMediaId }`. Phiếu thu cần loại thu, phiếu chi cần loại chi (`400 CASH_CATEGORY_MISMATCH`); quỹ ngừng dùng: `409 CASH_ACCOUNT_INACTIVE`. Chuyển quỹ ghi hai dòng `transfer_out` (âm) và `transfer_in` (dương) cùng `voucher_id` (rút tiền két về két chính dùng phiếu này). `id` của phiếu là `voucher_id`; gửi lại trả các dòng đã ghi |
| `POST /cash-vouchers/:id/void` | `cashbook.void` | CASH-26. `{ reason }`: mỗi dòng của phiếu thêm một dòng `reversal` số đối, `reverses_entry_id` trỏ về dòng gốc (mỗi dòng đảo tối đa một lần). Chỉ phiếu thu, chi, chuyển quỹ chưa huỷ (`409 CASH_ENTRY_NOT_VOIDABLE`); bán hàng, hoàn tiền sửa bằng chứng từ của chúng |
| `GET /cash-book?accountId&from&to&categoryId` | `cashbook.view` | CASH-25 theo ngày kinh doanh: tồn đầu (trước `from`), các dòng (lọc loại nếu có; mỗi dòng kèm `createdByName`, M3-28), tổng thu, tổng chi của các dòng hiện, tồn cuối (mọi dòng) |

Tự ghi sổ (CASH-24) ở M3: bán hàng và tip (M3-10), hoàn tiền (M3-11), nộp/rút trong ca (M3-12). Thanh toán nhà cung cấp ghi từ M6-06 (`CashLedgerService.paySupplier`: phiếu chi `PC`, loại hệ thống `supplier_payment`, quỹ `safe`/`bank`; 16 mục "API phiếu nhập"). Người trả chỉ cần `inventory.receive`, không cần `cashbook.create` (D-67): đây là bút toán tự ghi như bán hàng, không phải phiếu lập tay ở sổ quỹ; trả lương (M9) ghi khi có mốc đó. Audit: `cash_account.create`, `update`, `cash_category.create`, `update`, `cash_voucher.create`, `void`.

## Mã quyền

`cash.open_session`, `cash.close_session`, `cash.pay_in_out`, `cash.carry_over_orders`, `cash.view_expected`, `cash.approve_session`, `cashbook.view`, `cashbook.create`, `cashbook.void`, `cashbook.manage_accounts`.

## POS web (M3-23)

`/shift` (`apps/pos/src/features/shift`), mọi bước đi qua outbox nên chạy được khi offline.

| Bước | Cách làm |
|---|---|
| Mở ca | `CashCountInput` theo mệnh giá 500.000 → 500đ; id ca do máy sinh, lệnh `cash_session.open`; ca lưu ở `kv` (`shiftStore`). Snapshot có `cashSessionId` mà máy không biết (dữ liệu bị xoá) thì máy nhận ca đó, tiền đầu ca chưa biết |
| Xem nhanh (CASH-03) | Tính trên máy từ đơn đã thu của máy (bảng `orders`) và phiếu nộp/rút: số đơn, doanh thu theo phương thức, tip (M3-37, không tính vào doanh thu), nộp, rút, tiền mặt dự kiến (gồm tip tiền mặt; báo cáo ca in dòng "Tip tiền mặt") (chỉ hiện với `cash.view_expected`). `PosShell` hiện "Ca của …", chạm để mở màn ca |
| Nộp/rút (CASH-04) | Hộp nộp/rút (`cash.pay_in_out`); rút vượt `maxPayOutAmount` thì `ApprovalDialog`; lệnh `cash_session.movement` kèm `approval`; xem trước phiếu nộp/rút |
| Đóng ca (CASH-05 → 08) | Còn đơn tạm thì cảnh báo và cho chuyển sang ca sau (`cash_session.carry_over`, quyền `cash.carry_over_orders`); đếm theo mệnh giá; người có `cash.view_expected` thấy dự kiến và chênh lệch; có chênh lệch thì bắt buộc ghi chú (D-47; người đếm mù chỉ biết là có chênh lệch, không thấy số); `ConfirmDialog` kiểu nguy hiểm; lệnh `cash_session.close` mang `lastSeq` = số outbox cuối trước lệnh đóng; xem trước báo cáo ca |
| Hoàn tiền (M3-39) | Hoàn tiền mặt trên máy (12 mục "POS web", dòng "Hoàn tiền") trừ vào tiền mặt dự kiến của ca; xem nhanh có dòng "Hoàn tiền mặt", báo cáo ca in hoàn tiền và hoàn tiền mặt |
| Hoàn tiền gắn cờ (D-66) | Lần hoàn được ghi với cờ hoàn tiền (vượt số còn lại, hoặc ghi sau khi server đã từ chối mà máy đã đưa tiền, D-65): server phát `refund.flagged` tới người có `cash.approve_session` ở chi nhánh; Admin hiện `Toast`. Danh sách ca có `flaggedRefundCount`, báo cáo ca có `flaggedRefunds` (mã `HT-…`, số hoá đơn, số tiền, cờ); duyệt ca có lần hoàn gắn cờ cần ghi chú xác nhận. Discord và thông báo đẩy nối ở M7-15 Cùng lúc gửi tin vào kênh Discord của chi nhánh (`refund_flagged`, M7-15). |
| Chưa có | Báo cáo ca từ server (`GET /cash-sessions/:id`) trên POS; giảm giá, huỷ trong báo cáo ca in từ máy đang để 0 |

## Admin (M3-28)

| Màn | Cách làm (`apps/admin/src/features`) |
|---|---|
| BH3 Ca thu ngân `/cash-sessions` (`cash.approve_session`) | `SegmentedControl` trạng thái (chờ duyệt, đang đồng bộ, đang mở, đã duyệt) và ngày kinh doanh; `DataTable` (mã ca `CA-…` (M3-41), ngày và mã máy, người mở → đóng và giờ, doanh thu, chênh lệch tô màu kèm số, `Badge` trạng thái); chạm một ca mở panel bên: báo cáo ca (CASH-07: số đơn, doanh thu theo phương thức, giảm giá, đơn huỷ, đơn chưa trả; đầu ca, bán tiền mặt, tip, hoàn tiền mặt, nộp, rút, dự kiến, đếm được, chênh lệch), đếm theo mệnh giá, ghi chú đóng ca; ca chờ duyệt có ô "Ghi chú duyệt" và nút "Duyệt và khoá ca" qua `ConfirmDialog` (CASH-09). Ca đang đồng bộ ghi rõ phải chờ đủ lệnh. D-66 (M3-44): cột trạng thái thêm `Badge` nguy hiểm "n lần hoàn cần kiểm tra" (`flaggedRefundCount`); panel có khối cảnh báo `role="alert"` liệt kê `flaggedRefunds` (mã `HT-…` · đơn, số tiền, lý do theo mã cờ), ô ghi chú thành "Ghi chú xác nhận (bắt buộc)" và nút duyệt vô hiệu tới khi có ghi chú. `AdminShell` gọi `useFlaggedRefundToasts`: sự kiện `refund.flagged` hiện `Toast` (mã, số hoá đơn, số tiền, nút "Xem ca") và tải lại danh sách, báo cáo ca (`useFlaggedRefundAlerts` của `api-client`) |
| BH4 Sổ quỹ `/cash-book` (`cashbook.view`) | Hàng `StatCard` các quỹ (số dư, chọn quỹ để xem sổ); tab "Sổ theo ngày": từ ngày, đến ngày, loại; tồn đầu, tổng thu, tổng chi, tồn cuối; `DataTable` các dòng (giờ, loại dòng và mã chứng từ `documentCode` (M3-41: mã phiếu `PT`/`PC`/`CQ`/`NT`/`RT`, mã phiếu hoàn `HT`, số hoá đơn với dòng bán hàng và tip), "Đã đảo"/"Bút toán đảo", diễn giải và người ghi, loại thu chi, thu, chi, số dư luỹ kế khi không lọc loại); huỷ phiếu thu/chi/chuyển quỹ (`cashbook.void`) qua `ConfirmDialog` nguy hiểm bắt buộc lý do (CASH-26). Nút "Tạo phiếu thu chi" và "Chuyển quỹ" (`cashbook.create`) mở hộp phiếu: loại, quỹ (quỹ nhận khi chuyển), loại thu chi theo chiều, số tiền, người nộp/nhận, ghi chú; id phiếu sinh ở trình duyệt nên gửi lại không ghi hai lần. Tab "Quỹ và loại thu chi": thêm két chính/tài khoản ngân hàng, đổi tên, ngừng dùng; thêm, sửa tên hai ngôn ngữ, ngừng dùng loại thu chi (`cashbook.manage_accounts`, DN); két quầy và loại của hệ thống không sửa |

Khác mockup `admin-shifts`, `admin-cashbook` (ghi ở `ui-mockup/README.md`): chưa in báo cáo ca từ Admin (máy in gắn với POS); lọc một ngày kinh doanh thay cho "7 ngày qua" và có thêm trạng thái "Đang đồng bộ"; mã phiếu có mã chi nhánh (`PC-Q1-0033`, M3-41; mockup đã sửa theo); chưa có ảnh chứng từ trên phiếu; danh sách phiếu thu chi nằm chung trong sổ theo ngày (không có tab riêng).

## Màn hình

- POS: Mở ca · Xem nhanh ca · Nộp/rút tiền · Đóng ca và đếm tiền · Báo cáo ca (xem và in lại).
- Admin: Danh sách ca và duyệt · Sổ quỹ · Phiếu thu chi · Quỹ và loại thu chi.

## Câu hỏi mở

- Đã chốt ngày 2026-12-02 (D-47): ngưỡng ghi chú chênh lệch là 0, đếm mù luôn bật với người không có `cash.view_expected`.
