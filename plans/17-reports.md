# 17. Báo cáo

Giai đoạn: **GĐ 1 (M7)**, bổ sung dần ở các giai đoạn sau · Module API: `reports`

## Mục tiêu

Chủ quán mở Admin là thấy hôm nay bán thế nào ở từng chi nhánh, món nào chạy, tiền về đâu, và có gì bất thường.

## Chức năng

### Tổng quan

| Mã | Chức năng |
|---|---|
| RPT-01 | Dashboard hôm nay: doanh thu, số đơn, giá trị đơn trung bình, số khách, so với hôm qua và cùng ngày tuần trước |
| RPT-02 | Biểu đồ doanh thu theo giờ trong ngày |
| RPT-03 | So sánh các chi nhánh trên cùng một màn hình |
| RPT-04 | Tình trạng hiện tại: bàn đang có khách, đơn đang mở, ca đang mở |

### Doanh thu

| Mã | Chức năng |
|---|---|
| RPT-10 | Doanh thu theo ngày, tuần, tháng; theo chi nhánh |
| RPT-11 | Theo loại đơn (ăn tại quán, mang đi, giao hàng) và kênh bán |
| RPT-12 | Theo phương thức thanh toán |
| RPT-13 | Theo ca và theo nhân viên thu ngân |
| RPT-14 | Theo khung giờ và ngày trong tuần |
| RPT-15 | Bảng tách: doanh thu gộp, giảm giá, hoàn, phí dịch vụ, VAT, phụ thu, chênh lệch làm tròn, doanh thu thuần; tip hiện riêng, ngoài doanh thu |

### Món

| Mã | Chức năng |
|---|---|
| RPT-20 | Món bán chạy và bán chậm theo số lượng, doanh thu |
| RPT-21 | Theo nhóm món |
| RPT-22 | Tuỳ chọn được chọn nhiều |
| RPT-23 | Lãi gộp theo món (cần định lượng và giá vốn) |

### Kiểm soát

| Mã | Chức năng |
|---|---|
| RPT-30 | Giảm giá: theo người thực hiện, người duyệt, lý do |
| RPT-31 | Huỷ món và huỷ đơn: theo người, lý do, thời điểm (trước/sau gửi bếp) |
| RPT-32 | Hoàn tiền |
| RPT-33 | Chênh lệch tiền két theo ca và nhân viên |
| RPT-34 | Đơn có sai lệch tính tiền giữa client và server |

### Kho (chi tiết ở tài liệu 16)

| Mã | Chức năng |
|---|---|
| RPT-40 | Nhập–xuất–tồn, giá trị tồn |
| RPT-41 | Chênh lệch tiêu hao lý thuyết và thực tế |

### Chung

| Mã | Chức năng |
|---|---|
| RPT-50 | Bộ lọc dùng chung: khoảng thời gian, chi nhánh, so sánh với kỳ trước |
| RPT-51 | Xuất Excel/CSV |
| RPT-52 | Gửi báo cáo cuối ngày tự động vào kênh Discord của quán (D-33): doanh thu, số đơn, theo phương thức thanh toán, giảm giá/huỷ/hoàn, chênh lệch ca |

## Quy tắc nghiệp vụ

- Mọi báo cáo theo "ngày kinh doanh" của chi nhánh, không theo ngày UTC.
- Báo cáo nhóm theo cột `business_date` đã lưu trên đơn, ca, phiếu (04); không tính lại từ giờ chốt ngày hiện tại.
- Doanh thu ghi nhận tại thời điểm thanh toán. Hoàn tiền tính vào ngày hoàn, không sửa ngày bán. Tiền đặt cọc (PAY-04) là khoản nhận trước, chỉ thành doanh thu khi đơn `paid`.
- Doanh thu thuần = doanh thu gộp − giảm giá − hoàn. VAT, phí dịch vụ, phụ thu và chênh lệch làm tròn tách riêng. Khi VAT tắt (D-28) thì cột VAT ẩn; tổng doanh thu theo kỳ là số quán dùng để kê khai thuế hộ kinh doanh, xuất được ra Excel (RPT-51).
- **GĐ 1 truy vấn trực tiếp** trên `orders`, `order_items`, `payments` với chỉ mục theo (`branch_id`, `business_date`). Ở quy mô vài chi nhánh, cách này đủ nhanh và luôn đúng khi có đơn offline về muộn hay điều chỉnh.
- Bảng tổng hợp theo ngày chỉ làm khi đo được một báo cáo chậm quá 2 giây trên dữ liệu thật; khi làm thì phải tính lại được cho những ngày có đơn về muộn.
- Người chỉ có quyền ở một chi nhánh không thấy số liệu chi nhánh khác.

## Dữ liệu chính

Nguồn: `orders`, `order_items`, `payments`, `cash_sessions`, `stock_movements`. Bảng tổng hợp (`daily_sales_summary`, `daily_product_summary`, `daily_payment_summary`) là phương án dự phòng, chưa làm ở GĐ 1.

## Mã quyền

`report.sales`, `report.products`, `report.control`, `report.inventory`, `report.all_branches`, `report.export`, `report.view_cost`.

## Bổ sung ở giai đoạn sau

- GĐ 2: chi phí lương trên doanh thu, giờ công.
- GĐ 3: khách mới/quay lại, hiệu quả voucher, tỷ lệ đặt bàn không đến.
- GĐ 6: lãi lỗ theo chi nhánh (doanh thu − giá vốn − lương − chi phí).

## Cách làm (M7)

### Lớp truy vấn theo ngày kinh doanh (M7-01)

| Việc | Cách làm |
|---|---|
| Ngày ghi nhận doanh thu | Cột mới `orders.paid_business_date` (migration `0028_report-query-layer`): ngày kinh doanh của lần thanh toán làm đơn đủ tiền, ghi cùng `paid_at` trong `OrderSettlementService.applyPayment` (lấy `business_date` của phiếu thu). Đơn cũ lấy ngày lớn nhất trong các phiếu thu khi chạy migration. Đơn đã trả không bao giờ bị huỷ (POS-22), nên báo cáo doanh thu đọc đơn có `paid_business_date` trong kỳ và `status <> 'voided'` |
| Ngày của từng nguồn | Đơn: `paid_business_date`; tiền thu theo phương thức, theo ca, theo thu ngân: `payments.business_date`; hoàn tiền: `refunds.business_date` (ngày hoàn, không sửa ngày bán); ca: `cash_sessions.business_date`; huỷ món, huỷ đơn: `orders.business_date` (đơn bị huỷ không có ngày doanh thu); lệnh đồng bộ không có ngày kinh doanh nên đọc `occurred_at` trong khoảng giờ UTC của các ngày kinh doanh của từng chi nhánh (`getBusinessDayRange`) |
| Chỉ mục | `orders (branch_id, paid_business_date)` (chỉ dòng có ngày), `payments (branch_id, business_date)`, `refunds (branch_id, business_date)`, `order_events (branch_id, type, occurred_at)`, `sync_commands (branch_id, occurred_at)` chỉ dòng `flagged`; đã có `orders (branch_id, business_date)`, `cash_sessions (branch_id, business_date)` |
| Code | Module `reports` (chỉ đọc, không ghi bảng nào): `SalesQueries` (tách doanh thu, chuỗi theo ngày/tuần/tháng, theo chi nhánh, loại đơn, phương thức, ca, thu ngân, giờ, thứ, món bán chạy, đếm huỷ món sau gửi bếp), `ProductQueries` (món, nhóm món, tuỳ chọn, lãi gộp từ `sale_consumptions` của kho), `ControlQueries` (giảm giá, huỷ, hoàn, chênh lệch quỹ, mục bị gắn cờ), `ReportScopeService` (chi nhánh của báo cáo). Đọc bảng của module khác bằng truy vấn chỉ đọc; tên người lấy từ `users.full_name` như nhật ký |
| Doanh thu thuần | `gross` = `items_gross` (giá bán món và tuỳ chọn trước giảm giá); giảm giá = giảm món + giảm đơn + khuyến mãi; thuần = gộp − giảm giá − hoàn. Phí dịch vụ, phụ thu, VAT, làm tròn, tip, tổng khách trả tách riêng |
| Quyền báo cáo kho | Câu hỏi của 16 đã có câu trả lời vì 06 khai báo `report.inventory`: hai endpoint `/inventory/reports/*` và màn Báo cáo kho chuyển từ `inventory.view` sang `report.inventory` (Quản lý, Kho, Kế toán); giá trị vẫn cần `inventory.view_cost` |

**Đo tốc độ** (lệnh `pnpm --filter @fnb/api cli bench-reports --seed` với `DATABASE_URL` trỏ tới CSDL tên `*_bench`, mặc định `fnb_bench` trên Postgres của compose; lệnh từ chối CSDL khác tên nên không đụng dữ liệu dev và test). Dữ liệu sinh: 3 chi nhánh × 365 ngày × 250 đơn = 273.750 đơn, 547.500 dòng món, 273.750 phiếu thu, 1.095 lần hoàn, 9.855 sự kiện giảm giá/huỷ món. Máy dev (MacBook, Postgres 17 trong Docker), trung vị 3 lần chạy sau một lần làm nóng, ngày 2026-12-05:

| Truy vấn | Thời gian |
|---|---|
| Tổng quan hôm nay một chi nhánh / theo giờ / món bán chạy, mọi chi nhánh | 1 ms / 2 ms / 4 ms |
| Tách doanh thu 30 ngày một chi nhánh / 365 ngày mọi chi nhánh | 6 ms / 29 ms |
| Chuỗi theo ngày / theo tháng, 365 ngày mọi chi nhánh | 58 ms / 56 ms |
| Theo chi nhánh, phương thức, thu ngân, giờ, thứ (365 ngày) | 32 – 73 ms |
| Theo ca 30 ngày mọi chi nhánh | 18 ms |
| Món 30 ngày một chi nhánh / 365 ngày mọi chi nhánh | 41 ms / 327 ms |
| Giảm giá, huỷ 30 ngày; hoàn, chênh lệch quỹ, gắn cờ 365 ngày | 5 – 50 ms |

Chậm nhất là báo cáo món cả năm mọi chi nhánh (327 ms), xa dưới ngưỡng 2 giây: **chưa làm bảng tổng hợp**. Báo cáo kỳ dài vẫn quét cả bảng đơn (một năm là gần hết bảng), nên khi dữ liệu thật lớn hơn nhiều thì chạy lại lệnh này trước khi quyết định.

### Tổng quan và so sánh chi nhánh (M7-02)

| Endpoint | Quyền | Nội dung |
|---|---|---|
| `GET /reports/dashboard` | `report.sales` ở chi nhánh đang làm việc | "Hôm nay" là ngày kinh doanh hiện tại của chi nhánh (múi giờ, giờ chốt). Số liệu hôm nay, hôm qua và cùng thứ tuần trước (doanh thu thuần, số đơn, TB/đơn, số khách khi có, số món huỷ sau gửi bếp), doanh thu theo giờ thanh toán, 5 món bán chạy, đơn chưa thanh toán và đơn đang ở bếp, ca đang mở (thu ngân, giờ mở, tiền đã thu, tiền mặt dự kiến chỉ với `cash.view_expected`, lần đẩy lệnh gần nhất và số lệnh bị từ chối hôm nay của máy) |
| `GET /reports/dashboard/all-branches` | `report.all_branches` (DN) | CORE-04: cùng nội dung, cộng mọi chi nhánh người gọi có `report.sales`, kèm một dòng mỗi chi nhánh |
| `GET /reports/branches?date` | `report.sales` | RPT-03: một ngày kinh doanh, mỗi chi nhánh một dòng (thuần, đơn, TB/đơn, tiền mặt, chuyển khoản và thẻ, giảm giá, huỷ món sau gửi bếp, hoàn, chênh lệch quỹ của các ca đóng trong ngày, thuần cùng thứ tuần trước, trạng thái ngày: còn ca mở / chờ đồng bộ / lệch quỹ / đã chốt, số đơn bị gắn cờ) và dòng tổng. Không có `report.all_branches` thì chỉ chi nhánh đang làm việc |

Màn hình: Tổng quan `/` (mockup `admin-dashboard`; người không có `report.sales` vẫn thấy lời chào cũ) có công tắc "Chi nhánh đang làm việc / Tất cả chi nhánh" cho người có `report.all_branches`, tự tải lại mỗi phút. So sánh chi nhánh `/reports/branches?date` (mockup `admin-report-branches`) có thẻ từng chi nhánh, bảng chỉ số kèm dòng tổng, dòng cảnh báo đơn bị gắn cờ. RPT-04 "bàn đang có khách" chưa làm vì phần bàn hoãn (D-26). Khung "Cần xem lại trong ngày" và "Báo cáo cuối ngày tự động" của mockup: phần đầu nằm ở tab Kiểm soát (M7-05), phần sau ở M7-07.

### Báo cáo doanh thu (M7-03)

`GET /reports/sales?from&to&scope&orderType&groupBy&compare` (`report.sales`; kỳ tối đa 366 ngày, `from > to` hay dài hơn: `400`): tách doanh thu RPT-15 (thêm kỳ trước cùng độ dài khi `compare=true`), chuỗi doanh thu thuần theo ngày/tuần (từ thứ Hai)/tháng (RPT-10), theo chi nhánh, theo loại đơn (RPT-11; mọi đơn GĐ 1 đến từ POS nên chưa có cột kênh), theo phương thức với tiền hoàn theo phương thức (RPT-12), theo ca và theo người thu (RPT-13; lần hoàn tính cho người làm hoàn), theo giờ thanh toán và theo thứ, trung bình mỗi ngày (RPT-14). Lọc loại đơn áp cho cả tiền thu và tiền hoàn của đơn loại đó.

Màn Báo cáo `/reports?tab&from&to&compare&type&scope&group` (mockup `admin-reports`, menu trái Báo cáo; cần `report.sales`): bộ lọc chung RPT-50 (phím tắt Hôm nay, 7 ngày, Tháng này, Tháng trước; hai ô ngày; loại đơn; phạm vi tất cả chi nhánh cho `report.all_branches`; "So với kỳ trước"); kỳ mặc định tháng này. Tab Doanh thu: bốn thẻ (so với kỳ trước khi bật), biểu đồ theo kỳ (thứ Bảy, Chủ nhật màu khác), thẻ tách doanh thu (không có dòng VAT khi VAT bằng 0, D-28; tip ở dòng riêng), phương thức, loại đơn, theo giờ, theo thứ, bảng theo chi nhánh, theo ca, theo thu ngân. Tab Kho mở màn Báo cáo kho.

### Báo cáo món (M7-04)

| Endpoint | Quyền | Nội dung |
|---|---|---|
| `GET /reports/products` | `report.products` | RPT-20 → 22: từ dòng món của đơn đã trả trong kỳ (bỏ dòng huỷ trước khi trả); doanh thu dòng = `line_total` − phần đã hoàn; tên món lấy từ snapshot trên dòng, nhóm món theo thực đơn hiện tại (món đã xoá vào "Món đã xoá"); món đang bán mà không bán được phần nào xếp cuối (bán chậm); tuỳ chọn đếm theo số lượng dòng × số lượng tuỳ chọn |
| `GET /reports/products/margins` | `report.view_cost` (và `report.products`, ở mọi chi nhánh của phạm vi) | RPT-23: giá vốn từ `sale_consumptions` của kho (giá vốn lúc bán, INV-34). Chỉ tính dòng đã trừ kho: món chưa có định lượng hoặc job trừ kho chưa chạy thì `costedQuantity` nhỏ hơn số bán; lãi gộp và tỉ lệ chỉ trên phần đó |

Tab Món: thẻ số phần, doanh thu từ món, số món có bán, lãi gộp (khi có quyền); bảng món sắp theo bán chạy, doanh thu, bán chậm; cột lãi gộp và tỉ lệ chỉ với `report.view_cost` ("Chưa có định lượng" khi không có dòng nào có giá vốn, dòng cảnh báo khi một phần chưa có giá vốn); bảng nhóm món và tuỳ chọn.

### Báo cáo kiểm soát (M7-05)

`GET /reports/control?from&to&scope&orderType` (`report.control`):

| Mục | Nguồn |
|---|---|
| RPT-30 giảm giá | Sự kiện `discount_item`, `discount_order` của đơn đã trả trong kỳ, lần cuối trên mỗi dòng và mỗi đơn còn giảm (giảm rồi bỏ thì không hiện); số tiền là giảm giá đang áp trên dòng/đơn; người làm, người duyệt, lý do; lượt duyệt ngoại tuyến đánh dấu riêng (06 mục 6) |
| RPT-31 huỷ | `void_item` (luôn sau khi gửi bếp, POS-21) và `voided` của đơn tạo trong kỳ; huỷ cả đơn là "sau khi gửi bếp" khi đơn đã có sự kiện `sent_to_kitchen` trước đó; giá trị theo giá bán |
| RPT-32 hoàn tiền | Lần hoàn theo ngày hoàn: mã `HT-…`, số hoá đơn, số tiền, người làm, người duyệt, lý do, cờ |
| RPT-33 chênh lệch quỹ | Ca đã đóng có số đếm trong kỳ: dự kiến, đếm được, chênh lệch, người duyệt, ghi chú; tổng thiếu quỹ chỉ cộng các ca đếm thiếu |
| RPT-34 cần xem lại | Đơn có cờ (sai lệch tính tiền giữa POS và máy chủ, lệnh offline trái quyền…), lần hoàn có cờ D-66 (`refunds.flags`), lệnh `/sync/push` kết quả `flagged`; lệnh của đơn hay lần hoàn đã liệt kê thì không lặp lại. Cờ hiển thị bằng câu của mã lỗi tương ứng |

Tab Kiểm soát: năm thẻ (giảm giá, huỷ kèm phần sau gửi bếp, hoàn tiền, thiếu quỹ, cần xem lại) và năm bảng theo tab con; số hoá đơn mở chi tiết đơn. Nút "Xem chi tiết" của màn So sánh chi nhánh mở tab này cho ngày đang xem.

### Bộ lọc chung và xuất Excel (M7-06)

Bộ lọc chung RPT-50 (`ReportFilterBar` của Admin: kỳ ngày kinh doanh có phím tắt, loại đơn, phạm vi, so với kỳ trước, lưu trên URL) làm cùng màn đầu tiên ở M7-03 và dùng cho tab Doanh thu, Món, Kiểm soát.

`GET /reports/export?report&from&to&date&scope&orderType&groupBy&groupId&lang` (RPT-51) trả file `.xlsx` (D-70: tạo ở API bằng `exceljs`). Cần `report.export` (guard) **và** quyền của chính báo cáo ở chi nhánh đang làm việc (service): `sales`, `branches` → `report.sales`; `products` → `report.products` (cột giá vốn, lãi gộp chỉ khi có `report.view_cost` ở mọi chi nhánh của phạm vi); `control` → `report.control`; `stock-movements`, `consumption-variance` → `report.inventory` (giá trị chỉ với `inventory.view_cost`). Mỗi báo cáo đọc đúng service của màn hình nên số trong file khớp số trên màn. Tiêu đề cột và tên sheet theo `lang` từ namespace `reports` của `@fnb/i18n`; tiền là số định dạng `#,##0`; dòng tiêu đề in đậm, cố định. Mỗi lần xuất ghi audit `report.export` (báo cáo, phạm vi, kỳ).

| Báo cáo | Sheet |
|---|---|
| `sales` | Tách doanh thu (VAT chỉ khi khác 0), Theo kỳ, Theo chi nhánh, Theo loại đơn, Theo phương thức, Theo ca, Theo thu ngân, Theo giờ, Theo thứ |
| `products` | Món, Nhóm món, Tuỳ chọn |
| `control` | Giảm giá, Huỷ món/huỷ đơn, Hoàn tiền, Chênh lệch quỹ, Cần xem lại |
| `branches` | So sánh chi nhánh của một ngày |
| `stock-movements`, `consumption-variance` | Nhập xuất tồn, Chênh lệch tiêu hao của chi nhánh đang làm việc |

Nút "Xuất Excel" (`report.export`) ở tab Doanh thu, Món, Kiểm soát, màn So sánh chi nhánh và Báo cáo kho; file mang ngôn ngữ đang dùng của Admin. Chưa có: xuất CSV (Excel đọc được file `.xlsx`; thêm khi có nơi cần CSV), xuất Excel ở màn Đơn hàng, Tồn kho, Thẻ kho và Nhật ký.

### Báo cáo cuối ngày gửi Discord (M7-07)

| Phần | Cách làm |
|---|---|
| Khi nào gửi | `DailyReportService` (module `reports`) chạy job lặp `daily-report-sweep` trên hàng đợi `reports` mỗi 5 phút. Với mỗi chi nhánh đang hoạt động: ngày kinh doanh vừa đóng là ngày trước ngày hiện tại theo giờ chốt (`day_cutoff_time`) và múi giờ của chi nhánh. Ngày đóng quá 12 giờ thì bỏ (khởi động lần đầu, mất điện lâu), không gửi bù |
| Một lần | Tin lưu ở bảng `notifications` với khoá `daily-report:<branchId>:<ngày>`; job lặp lại, nhiều instance API hay chạy lại đều không gửi hai lần |
| Nội dung | Số đơn, trung bình mỗi đơn, doanh thu gộp, giảm giá, hoàn, doanh thu thuần, theo phương thức (kèm hoàn), huỷ món/huỷ đơn (phần sau khi gửi bếp), chênh lệch quỹ từng ca khác 0 và tổng, số ca chưa đóng hoặc chưa duyệt, số mục cần xem lại (RPT-34), nguyên liệu dưới mức tối thiểu (tối đa 10 tên, còn lại ghi số). Số liệu lấy từ `SalesQueries`, `ControlQueries` và `StockService.lowStock`, giống màn Báo cáo. Ngày không có đơn ghi "Không có đơn nào trong ngày" |
| Kênh | Kênh riêng của chi nhánh nếu có trong `DISCORD_BRANCH_WEBHOOKS`, không thì kênh chung `DISCORD_WEBHOOK_URL`; không có kênh nào thì không tạo tin. Trả lời câu hỏi mở bên dưới theo mặc định: mỗi chi nhánh một kênh, cấu hình được |
| Ngôn ngữ | `NOTIFICATIONS_LOCALE` (mặc định `vi`); chữ ở namespace `notifications` của `packages/i18n` |

Cảnh báo tồn dưới mức tối thiểu đi cùng báo cáo cuối ngày, không gửi từng lần trừ kho (tránh một tin mỗi đơn hàng). Cách gửi, thử lại và các cảnh báo khác: 04 mục "Thông báo".

## Câu hỏi mở

- Báo cáo cuối ngày gửi một kênh Discord chung hay mỗi chi nhánh một kênh? (mặc định: mỗi chi nhánh một kênh, cấu hình được; M7-07 làm theo mặc định: kênh riêng qua `DISCORD_BRANCH_WEBHOOKS`, chi nhánh không có kênh riêng gửi kênh chung)
