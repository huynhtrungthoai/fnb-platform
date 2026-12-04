# 18. In ấn: máy in, mẫu in, khổ giấy

Giai đoạn: **GĐ 1 (M3 bill, M4 phiếu bếp)** · Module API: `devices` (bảng `printers`, `print_templates`) · Package: `pos-core` (dựng nội dung in) · App: `apps/pos`, `apps/pos-mobile`, cấu hình ở `apps/admin`

Plan này gom mọi thứ về in: quản lý máy in trên POS (Bluetooth, LAN), mẫu in, khổ giấy K57 và K80, đường truyền và hàng đợi in. Các mã `PRINT-01 → PRINT-07` chuyển từ plan 12 sang đây, giữ nguyên số.

## Mục tiêu

Thu ngân tự ghép máy in ngay trên POS, in thử được, biết máy in đang lỗi gì. Bill và phiếu bếp in đúng trên cả giấy K57 và K80, tiếng Việt có dấu, kể cả khi mất mạng.

## Khái niệm

| Khái niệm | Giải thích |
|---|---|
| Máy in | Một máy in nhiệt của chi nhánh, khai báo một lần (tên, khổ giấy, kiểu kết nối) |
| Vai trò in | Việc máy in đảm nhận: `bill` (bill, tạm tính, báo cáo ca), `kitchen` (phiếu chế biến, phiếu huỷ của một trạm) |
| Gắn máy in với thiết bị | Thiết bị POS nào in ra máy nào. Ghép Bluetooth là việc của từng thiết bị nên lưu theo thiết bị |
| Mẫu in | Bố cục của một loại chứng từ; code định nghĩa khung, chi nhánh bật/tắt từng khối |
| Nội dung in (`PrintDocument`) | Mô tả bill độc lập với máy in: các dòng chữ, cột, ảnh, QR, lệnh cắt giấy |
| Bộ dựng lệnh (renderer) | Chuyển `PrintDocument` thành byte ESC/POS: kiểu chữ hoặc kiểu ảnh |
| Đường truyền (transport) | Cách gửi byte tới máy in: LAN, Bluetooth, USB |

## Khổ giấy

| Khổ | Giấy | Vùng in | Điểm ảnh mỗi dòng (203 dpi) | Ký tự mỗi dòng (phông A) |
|---|---|---|---|---|
| K57 | 57 mm (máy 58 mm) | 48 mm | 384 | 32 |
| K80 | 80 mm | 72 mm | 576 | 48 |

- Khổ giấy là thuộc tính của máy in, không phải của mẫu in. Một mẫu in chạy được trên cả hai khổ.
- Số ký tự mỗi dòng chỉnh được theo máy in (một số máy K80 chỉ 42 ký tự); in thử cho thấy ngay.
- Bố cục K57: tên món xuống dòng, số lượng và thành tiền ở dòng dưới; không có cột đơn giá riêng. K80: bốn cột (tên, số lượng, đơn giá, thành tiền).
- Không cắt chữ: tên món và ghi chú dài thì xuống dòng. Số tiền không bao giờ xuống dòng.

## Chức năng

### Dựng nội dung và đường truyền

| Mã | Chức năng |
|---|---|
| PRINT-01 | Dựng nội dung in trong `pos-core` thành `PrintDocument`, cho khổ K57 và K80, tiếng Việt có dấu |
| PRINT-02 | Mẫu in: bill thanh toán, tạm tính, phiếu chế biến, phiếu huỷ, báo cáo ca |
| PRINT-03 | Tuỳ biến bill theo chi nhánh: logo, lời chào, thông tin wifi, mã QR chuyển khoản, ngôn ngữ in (40 mục 6) |
| PRINT-04 | In qua LAN từ POS web (cách kết nối chốt sau spike, O-18) |
| PRINT-05 | In qua Bluetooth từ POS web trên trình duyệt hỗ trợ |
| PRINT-06 | Hàng đợi in: thử lại khi máy in lỗi, báo cho thu ngân |
| PRINT-07 | Mở ngăn kéo tiền qua máy in |
| PRINT-08 | Hai kiểu dựng lệnh: **ảnh** (mặc định, in đúng dấu trên mọi máy) và **chữ** (nhanh hơn, chỉ khi máy in có bảng mã tiếng Việt); chọn theo từng máy in |
| PRINT-09 | Lệnh phụ theo máy: cắt giấy, kêu bíp (máy in bếp), số bản in |

### Quản lý máy in trên POS

| Mã | Chức năng |
|---|---|
| PRINT-10 | Màn hình "Máy in" trên POS: danh sách máy in của chi nhánh, máy nào đang gắn với thiết bị này, trạng thái kết nối |
| PRINT-11 | Thêm máy in Bluetooth: quét, ghép, đặt tên, chọn khổ giấy K57/K80 |
| PRINT-12 | Thêm máy in LAN: nhập địa chỉ IP và cổng (mặc định 9100), hoặc chọn từ danh sách đã khai báo ở Admin |
| PRINT-13 | Gán vai trò in cho máy trên thiết bị này: bill, bếp theo trạm; một vai trò có thể có máy dự phòng |
| PRINT-14 | In thử: một trang có tiếng Việt đủ dấu, thước đo số ký tự mỗi dòng, logo, QR, lệnh cắt giấy |
| PRINT-15 | Trạng thái máy in trên thanh trạng thái POS: sẵn sàng, mất kết nối, hết giấy/mở nắp (nếu máy báo được), số lệnh chờ |
| PRINT-16 | Tự kết nối lại khi mất kết nối; kết nối lại bằng tay |
| PRINT-17 | Sửa, gỡ máy in khỏi thiết bị; đổi kiểu dựng lệnh (ảnh/chữ), số ký tự mỗi dòng |
| PRINT-18 | Xem và xử lý hàng đợi in: in lại lệnh lỗi, huỷ lệnh, chuyển sang máy dự phòng |

### Mẫu in

| Mã | Chức năng |
|---|---|
| PRINT-20 | Danh sách mẫu in: bill thanh toán, tạm tính, phiếu chế biến, phiếu huỷ, báo cáo ca, phiếu nộp/rút tiền, phiếu hoàn tiền (M3-39), trang in thử |
| PRINT-21 | Cấu hình mẫu theo chi nhánh bằng cách bật/tắt khối: logo, tên và địa chỉ quán, mã số thuế, dòng VAT (mặc định tắt, D-28), lời chào, wifi, QR chuyển khoản, chân trang; nhập nội dung chữ hai ngôn ngữ |
| PRINT-22 | Tuỳ chọn theo mẫu: cỡ chữ (thường, lớn), số bản in, ngôn ngữ (bill cho khách mặc định và hiện chỉ dùng `vi`, D-39; cơ chế vẫn nhận `en` và song ngữ), có in giá trên phiếu chế biến hay không |
| PRINT-23 | Xem trước mẫu ở cả K57 và K80 trên Admin và POS, dùng dữ liệu mẫu |
| PRINT-24 | Bill in lại có dòng "BẢN IN LẠI" và số lần in |
| PRINT-25 | Phiếu chế biến: bàn hoặc số thứ tự, giờ gọi, món, tuỳ chọn, ghi chú chữ lớn; phiếu huỷ in nổi bật chữ "HUỶ" |
| PRINT-26 | Báo cáo ca (14: CASH-07) in từ cùng cơ chế mẫu |

Không làm trình thiết kế mẫu kéo thả. Khung của mẫu nằm trong code (`pos-core`); chi nhánh chỉ bật/tắt khối và sửa nội dung.

## Thiết kế

```
pos-core                         app (web / Android)
  dữ liệu đơn + cấu hình mẫu
        │ buildPrintDocument()
        ▼
  PrintDocument ───────────────► renderer ảnh (web: Canvas · Android: native)
  (dòng, cột, ảnh, QR, cắt)      renderer chữ (ESC/POS + bảng mã)
                                        │ byte
                                        ▼
                                 hàng đợi in ──► transport (LAN / Bluetooth / USB)
```

| Quy tắc | Chi tiết |
|---|---|
| `pos-core` không sinh byte | `pos-core` chỉ dựng `PrintDocument` (thuần dữ liệu, test được bằng unit test). Dựng ảnh cần Canvas hoặc native nên nằm ở app (D-24) |
| Một bố cục, hai khổ | `buildPrintDocument(data, template, paper)` nhận khổ giấy; test snapshot cho cả K57 và K80 |
| Chuỗi trên bill | `pos-core` nhận bảng nhãn đã dịch qua tham số (40 mục 3), không import i18n |
| Logo | Bản đen trắng (07 mục 6), co theo vùng in của khổ giấy |
| QR | In dạng ảnh; kích thước tối thiểu đủ để quét trên K57 |

### `PrintDocument` trong `pos-core` (M3-05)

| Phần | Tên | Chi tiết |
|---|---|---|
| Tài liệu | `PrintDocument { paper, charsPerLine, copies, blocks }`; `PAPER_SPECS` (K57: 384 điểm, 32 ký tự; K80: 576 điểm, 48 ký tự) | `charsPerLine` lấy từ máy in (`printers.chars_per_line`), thiếu hoặc dưới 16 thì theo khổ giấy |
| Khối | `line` (`text`, `align`, `size` `normal`/`large`, `bold`), `divider` (`single`/`double`), `logo`, `qr` (`data`), `feed`, `cut` | Chữ đã được dàn sẵn: mỗi `line` vừa một dòng giấy ở cỡ của nó (cỡ `large` gấp đôi chiều ngang, nửa số ký tự), nên renderer không phải tự xuống dòng. Bitmap logo do app cấp |
| Dàn trang | `DocumentBuilder` (`text`, `pair`, `row`, `divider`, `logo`, `qr`, `feed`, `cut`, `build`), `wrapText`, `textWidth` | Độ rộng tính theo code point sau NFC (chữ Việt dựng sẵn). Xuống dòng ở dấu cách, từ dài hơn một dòng thì cắt, không mất ký tự. `pair`: nhãn trái xuống dòng, số tiền phải luôn nguyên vẹn trên dòng đầu |
| Bill, tạm tính | `buildBillDocument(data, paper, text, template)`; `BillData` (`kind` `bill`/`provisional`, `store`, `invoiceNumber`, `queueNumber`, `orderType`, `cashierName`, `createdAt`, `lines`, `surcharges`, `totals` từ `calculateTotals`, `payments`, `cashReceived`, `change`, `roundingAmount`, `reprintCount`, `transferQr`) | K57: tên món một dòng, dưới là "SL x đơn giá" và thành tiền. Từ 40 ký tự trở lên (K80, máy 42 ký tự): bốn cột Món, SL, Đơn giá, Thành tiền, độ rộng cột số theo số dài nhất. Tuỳ chọn (`+ tên xN`), ghi chú (`* …`), giảm giá món in dưới món; món đã huỷ không in. Tạm tính có QR chuyển khoản; bill có thanh toán, tip (`tipAmount`, M3-37), khách đưa, tiền thừa, làm tròn. In lại có dòng `reprint(count)` (PRINT-24) |
| Mẫu | `ReceiptTemplate { blocks, greeting, wifi, language, copies }`, `DEFAULT_RECEIPT_TEMPLATE` | Khối: `logo`, `storeInfo`, `taxCode`, `vat` (tắt, D-28), `queueNumber`, `wifi`, `transferQr` (chỉ tạm tính), `greeting`. `language` `vi` (mặc định, D-39), `en` hoặc `both` chỉ áp cho tên món, tuỳ chọn, lời chào. `fontSize` `large` (PRINT-22, M3-32): tên món và tổng tiền in cỡ lớn, mọi khổ dùng bố cục K57 |
| Báo cáo ca | `buildShiftReportDocument(ShiftReportData, …)` | Theo mockup `pos-shift-summary`: số đơn, doanh thu theo phương thức, giảm giá, huỷ món, hoàn; đầu ca, thu và hoàn tiền mặt, nộp, rút; tiền dự kiến (ẩn khi `expectedCash` null: thiếu `cash.view_expected` hoặc đếm mù), tiền đếm, chênh lệch. Ca chưa đóng in tiêu đề "tạm" |
| Phiếu nộp/rút | `buildCashMovementDocument(CashMovementData, …)` | Số phiếu (`NT-…`/`RT-…`, M3-41), giờ, thu ngân, máy, người duyệt, lý do, số tiền, hai chỗ ký |
| Phiếu hoàn tiền (M3-39) | `buildRefundSlipDocument(RefundSlipData, …)` | Mã phiếu `HT-…` (mã tạm của máy khi offline), giờ, số hoá đơn của đơn, thu ngân, máy, người duyệt; "Hoàn toàn bộ đơn" hoặc từng món "SL x tên" và tiền; lý do; tiền hoàn; chỗ ký thu ngân và khách. Bố cục cố định, snapshot K57/K80 `refund-k57.txt`, `refund-k80.txt`. Job in loại `refund` ra máy in bill |
| Phiếu chế biến, phiếu huỷ (M4-14) | `buildKitchenTicketDocument(KitchenTicketData, …)` | PRINT-25, KDS-11, 13: tên trạm, số thứ tự cỡ lớn, loại đơn và giờ thanh toán, "GỌI GẤP"/"RA MÓN SAU" cỡ lớn khi có (KDS-12), "BẢN IN LẠI (lần n)" khi in lại (KDS-14); mỗi món "SL x tên (biến thể)" cỡ lớn đậm, tuỳ chọn "+ tên xN", ghi chú "* …" cỡ lớn đậm; số hoá đơn và thu ngân ở cuối. Phiếu huỷ (`kind: 'void'`) mở đầu bằng "*** HUỶ MÓN ***" cỡ lớn và "Ngưng làm các món dưới đây". Không in giá; in tiếng Việt (40 mục 6). Bố cục cố định, chưa có tuỳ chọn mẫu theo trạm (PRINT-22). Snapshot `kitchen-k57/k80.txt`, `void-k57/k80.txt` |
| Trang in thử | `buildTestPageDocument(TestPageData, …)`, `ruler(width)` | PRINT-14: logo, tên máy in, khổ và số ký tự, thước `1234567890…` đúng một dòng, câu đủ dấu tiếng Việt (thường và đậm), chữ lớn, QR, cắt giấy |
| Chữ | `PrintText { labels: PrintLabels, format: PrintFormatters }`; `printLabelsFrom(t)` (M3-32) dựng nhãn từ chuỗi `print` qua `t` của app nên POS và bản xem trước trên Admin in cùng chữ | `pos-core` không import i18n: app truyền nhãn đã dịch (ngôn ngữ của bill) và hàm định dạng tiền (không ký hiệu ₫, như mockup), ngày giờ theo múi giờ chi nhánh, số. Namespace i18n `print` thêm khi app nối vào (M3-26, M3-32) |
| Xem trước | `printDocumentToText(document)` | Bản chữ thuần, mỗi dòng giấy một dòng; dùng cho test snapshot và có thể cho `ReceiptPreview` |

Test snapshot: `packages/pos-core/src/print/snapshots/<mẫu>-<k57|k80>.txt` (`toMatchFileSnapshot`), mỗi mẫu ở cả hai khổ; test kiểm mọi dòng vừa khổ giấy. Phiếu chế biến và phiếu huỷ có từ M4-14.

### Đường truyền theo nền tảng

| Nền tảng | LAN | Bluetooth | USB |
|---|---|---|---|
| POS web (PWA) | Qua cầu nối (O-18) | Web Bluetooth: chỉ máy in BLE; máy Bluetooth cổ điển cần Web Serial hoặc cầu nối | WebUSB/Web Serial nếu trình duyệt hỗ trợ |
| POS Android | Socket trực tiếp | Native, cả cổ điển và BLE | Native |

Rủi ro đã biết với POS web, phải giải bằng spike **M3-00** trước khi làm M3-26:

1. Trang HTTPS không gọi thẳng được `http://<ip-lan>` của cầu nối (trình duyệt chặn nội dung hỗn hợp). Phương án cần thử: cầu nối chạy trên chính máy POS (`localhost`), cầu nối có chứng chỉ TLS cho tên miền nội bộ, hoặc dùng POS Android cho quầy cần in LAN.
2. Web Bluetooth không nói chuyện được với máy in Bluetooth cổ điển, loại phổ biến nhất.
3. Máy in không có bảng mã tiếng Việt: kiểu ảnh phải đủ nhanh (mục tiêu dưới 2 giây cho bill 20 dòng).

Kết quả spike ghi vào 05 (O-03, O-18) và sửa bảng trên.

### POS web: phần không phụ thuộc máy in (M3-26, M3-31)

| Phần | Cách làm (`apps/pos/src/features/printing`) |
|---|---|
| Renderer chữ (PRINT-08, 09) | `renderText`: ESC/POS (`ESC @`, canh lề, đậm, cỡ đôi, kẻ, đẩy giấy, cắt), lặp theo số bản. Chưa biết bảng mã tiếng Việt của máy in nên chữ bỏ dấu (`toPrinterText`); logo và QR chỉ có ở kiểu ảnh |
| Renderer ảnh (mặc định, D-24) | `renderRaster`: vẽ `PrintDocument` lên canvas theo `dotsPerLine` của khổ, đổi sang `GS v 0` (`rasterCommand`, test được không cần canvas). Logo và QR chưa vẽ (M3-32, M5). Tốc độ trên máy thật đo ở M3-00 |
| Đường truyền | Giao diện `PrintTransport` (`connect`, `send`). `preview`: máy in "xem trước" ghi nhận lệnh, dùng để thử hàng đợi và in thử khi chưa có phần cứng. `lan`, `bluetooth`: **chưa làm** (`TODO(M3-00)`), trả lỗi `not_supported` |
| Hàng đợi (PRINT-06, 18) | Bảng Dexie `printJobs` (DB phiên bản 4): lưu trước rồi in; lỗi thì thử lại tối đa 3 lần rồi `failed`; `not_supported` không thử lại; in lại, chuyển sang máy khác, huỷ; tải lại trang thì in tiếp lệnh dở. In không chặn bán hàng |
| Ngăn kéo (PRINT-07) | Lệnh mở két (`ESC p`) gửi kèm bill của đơn có trả tiền mặt nếu máy in có `hasDrawer`. Nút "Mở két" không qua bán hàng ở màn Ca (`OpenDrawerButton`, quyền `order.open_drawer`, bắt buộc lý do): lệnh `drawer` không có nội dung in tới máy in bill có ngăn kéo |
| Nơi in | Bill tự in khi thu đủ (chỉ khi người bán có `order.print_bill`); nút "In tạm tính" cần `order.print_bill`, gửi đơn lên outbox trước để server ghi nhận được; tạm tính, in lại (từ màn "Thanh toán xong" và chi tiết đơn), báo cáo ca, phiếu nộp/rút in ra máy có vai trò `bill` của thiết bị; không có máy in thì báo "Chưa có máy in" |
| Màn "Máy in" (PRINT-10 → 18, M3-31) | `/printers`: danh sách máy in của thiết bị (lưu ở `kv`; máy in khai báo ở Admin đến qua snapshot `printers`, chọn "Lấy từ máy in đã khai báo ở Admin" để điền sẵn), thêm/sửa (kết nối xem trước/LAN/Bluetooth, địa chỉ IP mặc định cổng 9100, khổ K57/K80, ảnh/chữ, số ký tự mỗi dòng, vai trò bill chính/dự phòng, ngăn kéo), lưu xong in thử, gỡ qua `ConfirmDialog` nguy hiểm, kết nối lại, hàng đợi in (in lại, in ở máy dự phòng, huỷ). Thêm/sửa/gỡ cần `printer.manage` (D-53, M3-29). Quét Bluetooth và gửi qua LAN chờ M3-00 |
| Phiếu bếp (M4-14, D-63) | Máy POS thu tiền chia đơn trả đủ thành phiếu theo trạm bằng định tuyến trong snapshot (`kitchenTicketsFor`), gửi cách chia kèm `payment.create` (`kitchenTickets`) và lưu ở đơn trên máy (`LocalOrder.kitchenTickets`). In qua hàng đợi (job `kitchen`): trạm `printer`/`both` in ra máy chính của trạm, không có thì máy dự phòng; trạm `screen` không in, **trừ khi máy POS đang offline** thì in ra máy dự phòng của trạm (màn hình bếp không nhận phiếu lúc đó). Có mạng thì chờ số thứ tự server cấp rồi mới in. Trạm cần giấy mà máy không có máy in thì toast "Chưa có máy in phiếu bếp cho: …". Hoàn món của đơn trên máy in phiếu huỷ (job `kitchen_void`) ra trạm của món; máy không biết bếp đã làm xong chưa nên luôn in, bếp bỏ qua phiếu huỷ của món đã ra. Chi tiết đơn có "In lại phiếu bếp" (KDS-14, không cần quyền như in thử, đếm `kitchenReprintCount`) |
| Máy in theo trạm (PRINT-13) | Máy in của thiết bị có thêm `stationIds` (in phiếu của các trạm) và `fallbackStationIds` (dự phòng của các trạm); hộp thêm/sửa máy in có hai nhóm chip trạm lấy từ snapshot `kitchen.stations`; thẻ máy in hiện "Bếp · <trạm>", "Dự phòng bếp · <trạm>". Lệnh in phiếu bếp mang `fallbackPrinterId`: hỏng hẳn ở máy chính (3 lần hoặc `not_supported`) thì **tự chuyển một lần** sang máy dự phòng của trạm |
| Cảnh báo phiếu bếp lỗi | `PosScreen` hiện dải cảnh báo `role="alert"` "Phiếu bếp in lỗi: bếp chưa nhận món" kèm nút "Mở hàng đợi in" khi hàng đợi có lệnh `kitchen`/`kitchen_void` `failed` (quy tắc nghiệp vụ của plan này) |
| Trạng thái (PRINT-15) | `PrinterStatus` trên `PosShell`: chưa có máy, sẵn sàng, đang chờ n lệnh, lỗi (có lệnh `failed`) |

### Ghi nhận in và mở két (M3-36, D-53)

Máy POS tự in và tự mở két, có mạng hay không. Server chỉ **ghi nhận** việc máy đã làm, để Admin thấy ai in, in lại, mở két; nhờ vậy `order.print_bill`, `order.reprint`, `order.open_drawer` là quyền thật có endpoint.

| Việc | Endpoint (quyền) | Lệnh outbox | Ghi vào |
|---|---|---|---|
| In bill hoặc tạm tính | `POST /orders/:id/prints` (`order.print_bill`) `{ id, kind: bill \| provisional, openedDrawer }` | `order.print` (aggregate = đơn) | `order_events` loại `printed`, `data: { kind, openedDrawer }` (két mở kèm bill tiền mặt) |
| In lại bill (PRINT-24) | `POST /orders/:id/reprints` (`order.reprint`, duyệt tại chỗ được: `X-Approval-Token` online, `approval` trong lệnh offline) `{ id, reprintCount }` | `order.reprint` | `order_events` loại `reprinted` kèm người duyệt; audit `order.reprint` |
| Mở két không qua bán hàng (PRINT-07) | `POST /cash-drawer/openings` (`order.open_drawer`) `{ id, reason, cashSessionId? }` | `cash_drawer.open` (không có aggregate) | audit `cash_drawer.open` (entity `cash_drawer_opening`, id do máy sinh) |

- `id` do máy sinh (`deviceEventResultSchema` trả `{ id, isDuplicate }`): gửi lại cùng `id`, kể cả qua `/sync/push`, chỉ ghi một lần (`order_events` chèn theo id, két kiểm audit theo entity).
- Lệnh offline của người không có quyền vẫn được nhận và gắn cờ `OFFLINE_PERMISSION_VIOLATION` (06 mục 7.3).
- POS: in lại từ màn "Thanh toán xong" và chi tiết đơn qua `useReprint` (thiếu `order.reprint` thì mở `ApprovalDialog`); bill tự in và tạm tính ghi `order.print`; nút "Mở két" ở màn Ca.

### Mẫu in theo chi nhánh (M3-32)

| Phần | Cách làm |
|---|---|
| Phạm vi | Mẫu "Bill thanh toán và tạm tính" tuỳ biến theo chi nhánh. Phiếu chế biến, phiếu huỷ (M4-14) giữ bố cục cố định của `pos-core`; báo cáo ca, phiếu nộp/rút, phiếu hoàn tiền, trang in thử giữ bố cục cố định của `pos-core` |
| Dữ liệu | Bảng `print_templates` (module `devices`, migration `0020`): `branch_id`, `type` (`receipt`), `settings` jsonb theo `receiptTemplateSchema` (khối bật/tắt, lời chào `{vi,en}`, wifi, `language`, `copies` 1–3, `fontSize`); duy nhất theo (chi nhánh, loại). Không có dòng = `DEFAULT_RECEIPT_TEMPLATE_SETTINGS` |
| API | `GET /print-templates/receipt`, `PUT /print-templates/receipt` cho chi nhánh trong `X-Branch-Id`, quyền `printer.manage`, audit `print_template.update` |
| POS | Snapshot có `receiptTemplate` (null = mặc định); bill và tạm tính in theo mẫu đó từ lần in kế tiếp. Màn Máy in có "Xem trước mẫu in": bill mẫu (`sampleBillData` của `pos-core`) ở K57 và K80 |
| Admin | HT8 `/print-templates`: danh sách mẫu (chỉ bill tuỳ biến được, các mẫu khác ghi lý do), công tắc từng khối, lời chào hai ngôn ngữ, wifi, cỡ chữ, số bản, ngôn ngữ; xem trước K57 và K80 cập nhật ngay khi sửa, bằng chính `buildBillDocument` của `pos-core` với dữ liệu mẫu (chữ mẫu ở chuỗi `print:sample.*`) |
| Chưa có | Xem trước dạng chữ nên không thấy logo và QR (in dạng ảnh); in thử mẫu ra máy thật làm trên POS sau M3-00 |

### Máy in của chi nhánh trên server (M3-29)

| Phần | Cách làm |
|---|---|
| Bảng | `printers` (module `devices`, migration `0019`): `branch_id`, `name`, `paper`, `connection` (`lan`/`bluetooth`/`usb`), `address` (bắt buộc với LAN), `render_mode`, `chars_per_line`, `has_drawer`, `is_active`, xoá mềm |
| API | `GET/POST /printers`, `PATCH/DELETE /printers/:id` cho chi nhánh trong `X-Branch-Id`, quyền `printer.manage`; audit `printer.create/update/delete` |
| POS | Snapshot có `printers` (máy đang dùng của chi nhánh); hộp thêm máy in có chip "Lấy từ máy in đã khai báo ở Admin" điền sẵn tên, kết nối, địa chỉ, khổ, kiểu dựng lệnh, ngăn kéo |
| Admin | Khối "Máy in" trong màn Thiết bị (HT7): bảng máy in của chi nhánh đang làm việc, khai báo/sửa (LAN cần IP), đang dùng, gỡ qua `ConfirmDialog` nguy hiểm |
| Chưa làm | `device_printers`: máy POS nào gắn máy in nào, vai trò, máy dự phòng vẫn chỉ lưu trên thiết bị, chưa đồng bộ lên server; Admin chưa có cột "Gắn với thiết bị" và vai trò như mockup `admin-devices`. Làm cùng phần còn lại của M3-31 (sau spike M3-00) |

## Quy tắc nghiệp vụ

- In không chặn bán hàng: thanh toán xong là xong, lệnh in vào hàng đợi; in lỗi thì báo và cho in lại.
- Mất mạng vẫn in được bill và phiếu bếp: lệnh in đi thẳng từ thiết bị tới máy in, không qua server.
- Lệnh in trong hàng đợi lưu ở DB cục bộ, còn nguyên sau khi tải lại trang hay khởi động lại app.
- Phiếu chế biến in lỗi quá số lần thử thì cảnh báo nổi bật trên POS (bếp chưa nhận món); không lặng lẽ bỏ qua.
- Mỗi lần in bill, in lại, mở ngăn kéo đều ghi vào `order_events`; in lại và mở ngăn kéo không qua bán hàng ghi audit log.
- Máy in khai báo ở cấp chi nhánh; việc ghép và gán vai trò lưu theo thiết bị và đồng bộ lên server để Admin xem được.
- Đổi mẫu in ở Admin: POS nhận qua snapshot, có hiệu lực ở lần in kế tiếp.

## Dữ liệu chính

| Bảng | Cột chính |
|---|---|
| `printers` | `branch_id`, `name`, `paper` (`k57`/`k80`), `connection` (`lan`/`bluetooth`/`usb`), `address` (IP:cổng, chỉ LAN), `render_mode` (`raster`/`text`), `chars_per_line`, `is_active` |
| `device_printers` | `device_id`, `printer_id`, `role` (`bill`/`kitchen`), `station_id` (khi `kitchen`), `is_fallback`, `local_address` (địa chỉ Bluetooth trên thiết bị) |
| `print_templates` | `branch_id`, `type`, `blocks` (jsonb: khối bật/tắt và nội dung `{vi,en}`), `options` (cỡ chữ, số bản, ngôn ngữ) |

Hàng đợi in (`print_jobs`) chỉ nằm ở DB cục bộ của thiết bị, không đồng bộ lên server.

## Mã quyền

| Mã | Dùng cho |
|---|---|
| `printer.manage` | Khai báo, sửa, gỡ máy in; gán vai trò; sửa mẫu in (Admin và POS) |
| `order.print_bill`, `order.reprint`, `order.open_drawer` | In bill và tạm tính, in lại (duyệt tại chỗ được), mở ngăn kéo không qua bán hàng (12); khai báo ở M3-36 cùng endpoint ghi nhận (D-53) |

In thử, kết nối lại và xử lý hàng đợi in không cần quyền riêng (chỉ cần đăng nhập thiết bị). Bảng nhóm mặc định: 06 mục 4.1.

## Màn hình

- POS: Máy in (danh sách, thêm Bluetooth/LAN, gán vai trò, in thử) · Hàng đợi in · Xem trước mẫu in.
- Admin: Máy in theo chi nhánh · Mẫu in (bật/tắt khối, xem trước K57/K80) · Thiết bị nào đang gắn máy in nào.

Component cần thêm vào `packages/ui-pos`: `PrinterStatus`, `ReceiptPreview`. Admin cần xem trước mẫu in thì làm `ReceiptPreview` trong `packages/ui-web` (cùng tên, nền tảng khác).

## Kiểm thử

| Loại | Phạm vi |
|---|---|
| Unit (`pos-core`) | Snapshot `PrintDocument` của từng mẫu ở K57 và K80; xuống dòng tên dài; canh cột số tiền; song ngữ |
| Unit (renderer chữ) | Byte ESC/POS cho từng loại dòng |
| Thủ công trên máy in thật | Dấu tiếng Việt, logo, QR quét được, cắt giấy, ngăn kéo, mất kết nối giữa chừng, hết giấy |

## Việc cần làm

Tick ở `90-roadmap.md`.

- [ ] M3-00: spike in ấn (ba rủi ro ở mục Thiết kế).
- [x] M3-05: `PrintDocument` và các mẫu bill, tạm tính, báo cáo ca, phiếu nộp/rút, trang in thử.
- [~] M3-26: renderer, đường truyền, hàng đợi in, mở ngăn kéo — phần không phụ thuộc máy in đã có; LAN/Bluetooth chờ M3-00.
- [x] M3-36: quyền in bill, in lại, mở két thành quyền thật; endpoint và lệnh outbox ghi nhận (D-53).
- [~] M3-31: màn hình Máy in trên POS — xong phần không cần phần cứng; quét Bluetooth, LAN thật chờ M3-00.
- [x] M3-32: mẫu in theo chi nhánh và xem trước.
- [x] M4-14: mẫu phiếu chế biến, phiếu huỷ; máy in theo trạm và máy dự phòng — in thật qua LAN/Bluetooth vẫn chờ M3-00.
- [ ] M8-06: renderer và đường truyền native cho POS Android.

## Câu hỏi mở

- Máy in đang dùng: hãng, khổ K57 hay K80, kết nối LAN/Bluetooth/USB, Bluetooth cổ điển hay BLE? (O-03)
- POS web nói chuyện với máy in LAN bằng cách nào? (O-18, sau spike M3-00)
