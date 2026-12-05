# UI mockup

Bản thiết kế mẫu (mockup) của POS, KDS, Admin, web khách, app khách và Zalo Mini App, dựng theo `plans/03-design-system.md`, `plans/07-brand.md` và `docs/ui-rules.md`. Dùng để tham khảo bố cục, màu, trạng thái và luồng khi làm từ M1. **Không phải code của app**: không import, không copy markup vào `apps/`; component thật dựng trong `packages/ui-web`, `ui-pos`, `ui-mobile` (và `src/shared-components` của app) theo tên chuẩn.

Bản sống trên canvas (riêng tư, chủ sở hữu chia sẻ qua menu Share): https://claude.ai/artifact/B2DQi4zSqiw4iVURwHxkjw

Lưu ngày 2026-11-26, khớp phiên bản canvas `1795706752-b8f6`, **trừ `pos-payment.dc.html`** (2026-12-02, M3-37: ô tip), **`pos-order-detail.dc.html`** (2026-12-02, M3-39: khối hoàn tiền; 2026-12-04, M3-42: hoàn đơn của máy khác khi có mạng; D-62: đọc lại đơn từ máy chủ, dòng "Còn hoàn được"), **`pos-modifier.dc.html`, `spec-pos.dc.html`** (2026-12-02, M3-38: chip ghi chú mẫu `ChipGroup` cạnh ô ghi chú tự do; M3-39: nơi dùng `ConfirmDialog`, `ApprovalDialog`, `QuantityStepper`, `DangerButton` cho hoàn tiền; 2026-12-04, M3-42: `DangerButton` hoàn tiền ở chi tiết đơn của máy khác), **`admin-cashbook.dc.html`** (2026-12-02, M3-41: mã phiếu `PT/PC/CQ-<mã chi nhánh>-<số>`), **`admin-stock-docs.dc.html`, `admin-stock-in.dc.html`, `admin-stocktake.dc.html`, `admin-stock-card.dc.html`** (2026-12-04, D-61: mã phiếu kho `PN/XH/DC/KK-<mã chi nhánh>-<số>` thay cho dạng ngày + số `PN-2611-03`), **`admin-note-presets.dc.html`** (2026-12-02, M3-38: màn mới TD5 Ghi chú mẫu, chưa có artboard và chưa có trong `canvas.json`), **`pos-sale.dc.html`** (thêm hộp chọn tuỳ chọn khi chạm món), **`admin-login.dc.html`** (2026-11-27, M1-18: sáu ô PIN thay bằng một ô "PIN hoặc mật khẩu" theo plan 10) và **`admin-menu-edit.dc.html`** (2026-12-01, M2-10: thêm hàng Loại món, Thuế suất riêng, Đơn vị tính theo plan 11; ảnh tối đa 10 MB theo `MAX_UPLOAD_BYTES`): các file này đã sửa trong repo và chưa đưa lên canvas. Canvas có bốn trang: **Nền tảng**, **POS**, **Web**, **Mobile**. Mỗi trang nền tảng có hàng trên là đặc tả và bảng component, các hàng dưới là luồng màn hình đánh số theo thứ tự người dùng đi.

Theo quyết định ngày 2026-12-02 (D-56), **tạm thời không cần đưa các file đã sửa trong repo lên canvas**; repo là bản đúng của các màn đã ghi ở trên. Các lần sửa ngày 2026-12-04 (M3-42 hoàn đơn của máy khác, D-61 mã phiếu kho, D-66 cảnh báo hoàn tiền ở `admin-shifts`) cũng **chưa đưa lên canvas** theo quyết định này. Khi nào cần sửa canvas thì đối chiếu danh sách này.

Cách đọc khi làm một component: mở `spec-<nền tảng>.dc.html` để lấy tên, props, biến thể, trạng thái và màn hình dùng; xem hình ở `ds-<nền tảng>-*.dc.html`; xem nó nằm trong luồng nào ở các màn đánh số.

## Nền tảng

| File | Nội dung | Kích thước |
|---|---|---|
| `ds-foundations.dc.html` | Token chung: bảng màu gốc, màu vai trò sáng/tối, chữ, khoảng cách, bo góc, bóng, vùng chạm, trạng thái nghiệp vụ, màu biểu đồ, hoạ tiết sóng; mục 8: năm theme × sáng/tối và `ThemeSwitcher` | 1440×2560 |

## POS · `@fnb/ui-pos` (POS web + KDS)

| File | Nội dung | Kích thước |
|---|---|---|
| `spec-pos.dc.html` | Đặc tả component: ma trận trạng thái nút 56 px, danh mục theo nhóm (tên, việc, props, biến thể/trạng thái, màn dùng) | 1440×3000 |
| `ds-pos-components.dc.html` | Bảng component theme `pos` và `kds` | 1440×2140 |

Luồng ca bán hàng tại quầy (1280×800, KDS 1920×1080):

| Bước | File | Màn |
|---|---|---|
| 1 | `pos-login.dc.html` | Đăng nhập: chọn nhân viên + PIN 6 số |
| 2 | `pos-open-shift.dc.html` | Mở ca: đếm tiền đầu ca theo mệnh giá |
| 3 | `pos-sale.dc.html` | Bán hàng (bấm được: chọn nhóm, +/−; chạm món có biến thể hoặc tuỳ chọn thì mở hộp chọn, món không có thì thêm thẳng; "Sửa tuỳ chọn" trên dòng giỏ). Quy tắc: plan 12 mục "Thêm món vào đơn" |
| 4 | `pos-modifier.dc.html` | Hộp chọn tuỳ chọn món, trạng thái tĩnh (bản bấm được nằm trong màn 3) |
| 5 | `pos-payment.dc.html` | Thanh toán tiền mặt khi mất mạng |
| 6 | `pos-paid.dc.html` | Thanh toán xong: số thứ tự, gửi bếp, in bill |
| 7 | `kds-board.dc.html` | Bếp nhận phiếu (bấm được) |
| 8 | `pos-orders.dc.html` | Gọi số tại quầy (bấm được) |
| 9 | `pos-close-shift.dc.html` | Đóng ca: dự kiến so với đếm được, chênh lệch |

Màn POS bổ sung (tablet 1280×800; máy cầm tay 400×860 theo D-35; KDS 1920×1080):

| Nhóm | Màn (file) |
|---|---|
| Bán hàng và thanh toán | P10 Danh sách đơn (`pos-order-list`) · P11 Chi tiết đơn (`pos-order-detail`) · P12 Quản lý duyệt tại chỗ (`pos-approval`) · P13 Gắn khách và áp ưu đãi (`pos-customer`) · P14 Thanh toán QR (`pos-pay-qr`) · P15 Chia nhiều cách trả (`pos-split-pay`) |
| Máy cầm tay | P16 Bán hàng (`pos-handheld-sale`) · P17 Thanh toán (`pos-handheld-pay`) |
| Ca, máy in, thiết bị | P20 Nộp/rút tiền (`pos-cash-inout`) · P21 Xem nhanh ca, báo cáo ca (`pos-shift-summary`) · P22 Máy in (`pos-printers`) · P23 Hàng đợi in (`pos-print-queue`) · P24 Đăng ký thiết bị (`pos-device-register`, quản lý đăng nhập tên + PIN theo plan 10) · P25 Cài đặt thiết bị và đồng bộ (`pos-device-settings`) |
| KDS | P26 Phiếu đã xong, hoàn tác (`kds-history`) |

Mã QR trong mockup là hình minh hoạ, vẽ bằng màu cố định tối trên nền sáng ở cả hai chế độ; khi làm thật cần token riêng cho QR.

### POS web (M3-16 → M3-31): chỗ code khác mockup, chờ sửa trên canvas

Code POS web làm theo các màn trên; những điểm dưới đây khác mockup vì quyết định mới hoặc chưa có dữ liệu. Plan đã ghi (12 mục "POS web", 14 mục "POS web", 18 mục "POS web"); lần sửa canvas tới cần vẽ lại cho khớp:

| Màn | Khác biệt |
|---|---|
| `pos-sale` | Nút giảm giá cả đơn ghi "Giảm cả đơn" (dòng giỏ đã có nút "Giảm giá"); thêm nút "Phụ thu" và "Khách" ở chân giỏ; hộp chọn có chip ghi chú mẫu (lấy từ snapshot, M3-38) và thêm ô ghi chú tự do, chip được ghép vào ô đó; hộp ghi chú của dòng giỏ cũng có chip |
| `pos-payment` | Có dòng "Làm tròn tiền mặt" khi khoản tiền mặt trả nốt bị làm tròn lên (D-46); chia nhiều cách nằm ngay trên màn thanh toán thay cho màn `pos-split-pay` riêng. Ô tip (M3-37, D-54) đã vẽ trong file `pos-payment.dc.html` của repo (nút "Thêm tip"/"Bỏ tip", ô "Tiền tip", dòng Tip dưới "Cần thu"; tiền thừa trừ cả tip), chưa đưa lên canvas |
| `pos-paid` | Nút "In lại" in bản có dấu BẢN IN LẠI; số thứ tự offline có tiền tố máy (`P01-015`). In lại cần `order.reprint`, thiếu thì mở `ApprovalDialog` như `pos-approval` (M3-36) |
| `pos-shift-summary` | Dưới tiêu đề có mã ca `CA-…` (mã tạm của máy kèm nhãn "Số tạm" khi chưa đồng bộ, M3-41); báo cáo ca và phiếu nộp/rút in mã. Thêm nút "Mở két" (quyền `order.open_drawer`) mở hộp nhập lý do; lần mở két được ghi nhật ký (M3-36, D-53) |
| `pos-order-detail` | M3-39 (D-56): nút "Hoàn tiền" ở chân hộp chi tiết đơn của máy mở hộp hoàn tiền (cả đơn hoặc chọn món bằng `QuantityStepper`, tiền hoàn, "Tiếp tục") → `ConfirmDialog` nguy hiểm có chip lý do → `ApprovalDialog` khi thiếu quyền hoặc vượt hạn mức → in phiếu hoàn. Danh sách các lần hoàn có mã `HT-…` (nhãn "Số tạm" khi chưa đồng bộ). Đã sửa chữ trong file của repo (dòng hoàn tiền có mã, mô tả khối hoàn tiền); chưa vẽ hộp hoàn tiền riêng. Chi tiết đơn POS là hộp thoại, không phải trang riêng như mockup. M3-42 (D-60): đơn của máy khác mở từ "Cả chi nhánh" tải đủ từ `GET /orders/:id` (món, đã thu, đã hoàn, các lần hoàn có mã), dòng "Đơn thu trên máy khác, xem từ máy chủ.", nút "Hoàn tiền" dùng cùng hộp hoàn tiền; offline nút vô hiệu kèm "Đơn của máy khác chỉ hoàn được khi có mạng."; không có "In lại hoá đơn" cho đơn của máy khác. D-62 (2026-12-04): có mạng thì mọi đơn đọc lại từ máy chủ trước khi mở và xác nhận hoàn; lần hoàn trên máy khác hiện trong danh sách kèm "hoàn trên máy khác"; hộp hoàn có dòng "Còn hoàn được"; máy chủ từ chối thì không in phiếu, báo lỗi và tải lại đơn. Đã sửa chữ trong file của repo, chưa đưa lên canvas |
| `pos-order-list` | Hai nguồn "Máy này" (offline) và "Cả chi nhánh" (cần mạng); dòng của "Cả chi nhánh" có nút "Xem" (M3-42) |
| `pos-close-shift` | Người không có `cash.view_expected` không thấy tiền dự kiến nhưng vẫn phải ghi chú khi có chênh lệch (D-47) |
| `pos-printers` | Thêm kết nối "Xem trước trên màn hình" và cảnh báo LAN/Bluetooth chưa dùng được trên web (chờ M3-00) |

### Admin M3 (M3-27 →): chỗ code khác mockup, chờ sửa trên canvas

| Màn | Khác biệt |
|---|---|
| `admin-orders` | Chưa có "Xuất Excel" (M7, `report.export`); nguồn chỉ có POS kèm mã máy (kênh khách ở GĐ 3); bộ lọc ngày là ô chọn ngày kinh doanh; thẻ "Đang ở bếp" không có số phiếu quá giờ (M4) |
| `admin-shifts` | Cột và panel ca hiện mã `CA-<mã chi nhánh>-<số>` (M3-41). Lọc một ngày kinh doanh (không có "7 ngày qua"), thêm trạng thái "Đang đồng bộ"; panel không có nút "In báo cáo ca" (máy in gắn với POS); duyệt qua `ConfirmDialog`. D-66 (M3-44, sửa trong repo ngày 2026-12-04, chưa đưa lên canvas): dòng ca có `Badge` nguy hiểm "n lần hoàn cần kiểm tra"; panel ca có lần hoàn bị gắn cờ hiện khối cảnh báo (mã `HT-…`, số hoá đơn, số tiền, lý do), ô ghi chú đổi thành "Ghi chú xác nhận (bắt buộc)" và nút duyệt khoá tới khi có ghi chú. Mockup chỉ vẽ khối cảnh báo và ô ghi chú |
| `admin-cashbook` | Mã chứng từ có mã chi nhánh (`PC-Q1-0033`, M3-41, D-58; đã sửa trong file của repo, dòng bút toán đảo hiện mã của phiếu bị huỷ thay cho `DC-…`); dòng bán hàng hiện số hoá đơn; chưa có ảnh chứng từ; không có tab "Phiếu thu chi" riêng (phiếu nằm trong sổ theo ngày, huỷ ngay trên dòng); thẻ quỹ bấm để chọn quỹ xem sổ; tab "Quỹ và loại thu chi" là hai bảng có thêm/sửa/ngừng dùng |
| `admin-payments` | Chỉ có khối "Phương thức thanh toán" (M3-29) cho chi nhánh đang làm việc: mỗi phương thức một công tắc và quỹ ghi sổ (tiền mặt luôn vào két), không có cột cho từng chi nhánh; cổng QR, đối soát, hoàn chuyển khoản ở M5 |
| `admin-devices` | Khối "Máy in" theo chi nhánh đang làm việc (không có nút lọc chi nhánh); chưa có cột "Vai trò" và "Gắn với thiết bị", nút "In thử" (gán máy in với thiết bị chưa đồng bộ lên server, in thử làm trên POS) |
| Lý do huỷ, giảm giá, hoàn (`/order-reasons`, M3-29, M3-40) | Chưa có artboard; tab Hoàn tiền có cột "Hoàn kho" và công tắc "Tự hoàn kho món bếp chưa làm" trong hộp thêm/sửa (D-68, M6-18); màn theo mẫu danh sách chuẩn: lọc loại, lọc phạm vi "Tất cả"/"Mọi chi nhánh"/"Riêng chi nhánh" (M3-40), cột phạm vi, hộp thêm có ô chọn phạm vi (mọi chi nhánh với người có bản gán tất cả chi nhánh, các chi nhánh người dùng quản lý), sửa tên vi/en, xoá có xác nhận; nút sửa/xoá chỉ trên lý do người dùng được quản lý (D-57) |
| `admin-branches` | Mục "Thuế và phí" có thêm ô "Bước làm tròn tiền mặt" (D-46, M3-29) |
| `admin-print-templates` | Áp dụng cho chi nhánh đang làm việc (chọn ở thanh trên, không có nút "Áp dụng cho" riêng); chỉ "Bill thanh toán và tạm tính" sửa được, các mẫu khác ghi "Có ở M4" hoặc "Bố cục cố định"; thêm ô wifi, chọn cỡ chữ, số bản, ngôn ngữ dạng nút; xem trước dạng chữ nên không có logo |
| `admin-order-detail` | Chỉ xem: không có nút "Hoàn tiền" và "In lại bill" (hoàn tiền mặt cần két của ca trên POS, hoàn chuyển khoản ở M5, in lại trên POS); chưa có khối "Phiếu chế biến" (M4); thêm khối "Hoàn tiền" và cột người duyệt trong lịch sử. M6-09 (D-59, D-68): mỗi lần hoàn có trạng thái kho ("Đã tự hoàn kho", "Đã hoàn kho") hoặc nút "Hoàn kho" (`inventory.adjust`, `ConfirmDialog` nguy hiểm) thay cho ô "Hoàn kho nguyên liệu" trong hộp hoàn tiền của mockup |

### Bếp M4 (M4-11 →): chỗ code khác mockup, chờ sửa trên canvas

Theo quyết định ngày 2026-12-02 (D-56), các khác biệt dưới đây chỉ ghi ở đây và trong plan 13, **chưa vẽ lại trên canvas**.

| Màn | Khác biệt |
|---|---|
| `admin-stations` | Dùng chi nhánh đang làm việc (không có tab Quận 1/Quận 3/Thủ Đức); không có danh sách máy in/màn hình gắn với trạm (gắn máy in với thiết bị chưa đồng bộ lên server), thẻ ghi máy in gắn trên từng POS; cách nhận phiếu đổi là lưu ngay; hai mốc phút sửa trong hộp "Sửa trạm" thay cho ô số trên thẻ; bảng định tuyến liệt kê mọi nhóm món, nhóm con và món (chọn "Không xuống bếp", "Theo nhóm cha", "Theo nhóm món"), cột "Món đi về" cho kết quả thực tế; không có dòng combo (thực đơn chưa có combo); nút cuối trang là "Lưu định tuyến" |
| `pos-printers` | Hộp thêm/sửa máy in có hai nhóm chip "In phiếu bếp cho trạm" và "Dự phòng phiếu bếp cho trạm" (thay cho vai trò "Bếp · Bếp nóng" chọn một); thẻ máy in hiện "Bếp · <trạm>", "Dự phòng bếp · <trạm>" (M4-14) |
| `pos-print-queue` | Phiếu bếp lỗi hẳn ở máy chính tự chuyển một lần sang máy dự phòng của trạm; còn lỗi thì dải cảnh báo đỏ dưới thanh trạng thái "Phiếu bếp in lỗi: bếp chưa nhận món" kèm "Mở hàng đợi in" (M4-14) |
| `pos-paid` | Dòng "Đã gửi bếp: Bếp nóng 3 món, Bar 1 món" lấy từ cách chia của máy; đơn không có món nào xuống bếp ghi "Không có món nào cần làm ở bếp." (M4-14) |
| `pos-order-detail` | Thêm nút "In lại phiếu bếp" (KDS-14) với đơn của máy có phiếu bếp (M4-14) |
| `admin-print-templates` | Phiếu chế biến, phiếu huỷ ghi "Bố cục cố định, in tiếng Việt, không in giá" thay cho "Có ở M4" (M4-14) |
| `pos-orders` | Màn "Gọi số" là route `/pickup` mở từ menu thiết bị; mỗi dòng "Đang ở bếp" có thêm menu "Gọi gấp", "Ra món sau", "Bỏ đánh dấu", "Đã giao cho khách" (KDS-12); thanh tiến độ chia đoạn theo món; đơn chỉ có trạm in giấy ghi "Bếp in phiếu giấy" thay cho tiến độ; dòng cảnh báo khi mất kết nối socket (M4-09) |
| `kds-board` | Lưới phiếu co theo bề rộng (1 → 5 cột); trạm chỉ in giấy không có tab; thêm cờ "Sắp quá giờ" (mốc `warn_minutes`); thiếu `kitchen.update` thì không có nút và có dòng "Chỉ xem"; mất kết nối có nhãn đỏ và dải cảnh báo; nút cuối thanh trên là menu thiết bị (khoá máy, ngôn ngữ, sáng/tối) (M4-15) |
| `kds-board` (M4-16) | Hoàn tác nằm ở màn "Phiếu đã xong", không có toast "Hoàn tác" ngay trên bảng; cột "Tổng món cần làm" gộp theo tên kèm tuỳ chọn; "Báo tạm hết món" mở hộp danh sách món của các trạm đang xem, có ô tìm |
| `kds-history` | Khoảng giờ là 15 phút, 1 giờ, 24 giờ (thay "Cả ngày"); thẻ ghi giờ xong ở góc đầu phiếu và cờ "Xong · quá giờ"; thiếu `kitchen.update` thì không có nút "Hoàn tác" |

### Kho M6 (M6-11 →): chỗ code khác mockup, chờ sửa trên canvas

Theo quyết định của chủ quán (phần B của M6), các khác biệt dưới đây chỉ ghi ở đây, trong plan 16 và trong file của repo khi cần, **chưa vẽ lại trên canvas**.

| Màn | Khác biệt |
|---|---|
| Menu trái nhóm Kho | Có thêm "Định lượng" (`/recipes`) và "Báo cáo kho" (`/stock-reports`) cạnh Nguyên liệu, Phiếu kho, Kiểm kê, Tồn kho; "Báo cáo" chung ở M7 |
| `admin-ingredients` | Chưa có "Nhập từ Excel" (chờ thư viện Excel như M2-14); thêm nút "Nhóm nguyên liệu" mở hộp thêm/đổi tên/xoá nhóm; cột "Tồn" cộng các chi nhánh người dùng được xem, "Giá vốn BQ" là của chi nhánh đang làm việc; thao tác dòng gom vào menu "…" (Thẻ kho, Sửa, Ngừng dùng/Dùng lại); tab Nhà cung cấp là bảng (liên hệ, nguyên liệu thường mua, nhập gần nhất) kèm hộp "Giá gần nhất" thay cho các thẻ |
| `admin-recipes` | Ô "Định lượng cho" là danh sách chọn (món, từng biến thể, từng tuỳ chọn) thay cho hai chip biến thể; nút "Xem lịch sử phiên bản" nằm cạnh ô đó và "Lưu định lượng" ở cuối bảng nguyên liệu (không ở đầu trang); có ô "Ghi chú phiên bản"; bảng tuỳ chọn có nút "Sửa định lượng" chuyển ô chọn sang tuỳ chọn đó; khối giá vốn là bảng theo món/biến thể (giá bán, giá vốn, tỉ lệ, lãi gộp) cùng giá vốn ước tính của bản đang sửa; danh sách trái là bảng có lọc "Chỉ món thiếu định lượng" và tìm theo tên hoặc mã |
| `admin-menu-edit` | Thêm khối "Định lượng" cuối form món (M6-12, đã thêm vào file của repo): cùng trình sửa như `admin-recipes`, lưu riêng bằng "Lưu định lượng"; chỉ hiện với món đã lưu và người có `inventory.view` |
| `admin-stock-docs` | Danh sách chỉ có phiếu của chi nhánh đang làm việc nên không có cột "Chi nhánh"; tab không ghi số phiếu và chân bảng không có tổng nhập/chưa trả trong kỳ; cột "Thanh toán" ghi Đã trả/Chưa trả (không ghi tiền mặt hay chuyển khoản); kỳ là hai ô ngày kinh doanh, mặc định 30 ngày; phiếu xuất huỷ và điều chỉnh mở hộp chi tiết có nút "Đảo phiếu", tạo mới trong hộp thoại |
| `admin-stock-in` | Chọn cách trả là một ô chọn: "Chưa trả" và từng quỹ két/ngân hàng đang dùng (trả ngay chỉ cần `inventory.receive`, D-67); ảnh hoá đơn tối đa 10 MB (`MAX_UPLOAD_BYTES`); thêm nút "Xoá nháp"; "Hoàn tất và ghi sổ" hỏi lại qua `ConfirmDialog`; phiếu đã ghi sổ mở ở chế độ chỉ xem với "Trả nhà cung cấp" (khi chưa trả) và "Đảo phiếu" |
| `admin-stocktake` | Chưa có "In phiếu đếm" và danh sách người đếm ở đầu trang; số đếm lưu theo lô bằng nút "Lưu số đếm" ở chân bảng ("Chốt kiểm kê" khoá khi còn số chưa lưu); thêm nút "Huỷ phiếu"; thêm dải cảnh báo khi còn đơn đã trả chưa trừ kho; hộp chốt không biết trước mã `DC` (ghi "một phiếu điều chỉnh"), có ô ghi chú điều chỉnh và giá trị chênh lệch. Danh sách phiếu kiểm kê `/stocktakes` chưa có artboard, dựng theo mẫu danh sách chuẩn |
| `admin-stock` | Chưa có "Xuất Excel"; thẻ "Giá trị tồn" không có so sánh với tuần trước; "Giá vốn BQ" và "Giá trị tồn" là của chi nhánh đang làm việc; dòng "tối thiểu N" của chi nhánh đang làm việc là nút mở hộp sửa mức riêng (M6-15, cần `inventory.receive`), chi nhánh khác chỉ xem; trạng thái hiện bằng `StockStatusBadge` dưới số tồn; "Tạo phiếu kiểm kê" mở danh sách kiểm kê; nút thẻ kho là icon |
| `admin-stock-card` | Chưa có "Xuất Excel"; tồn đầu và tồn cuối kỳ nằm ở hàng thẻ số liệu (cùng nhập, bán, huỷ-đảo-điều chỉnh) thay cho dòng đầu/cuối bảng; có ô chọn nguyên liệu; kỳ là hai ô ngày kinh doanh, mặc định 7 ngày; thêm loại dòng "Hoàn kho" |
| Báo cáo kho (`/stock-reports`, M6-16) | Chưa có artboard; màn theo mẫu danh sách chuẩn: hai tab Nhập–xuất–tồn và Chênh lệch tiêu hao, lọc kỳ theo ngày kinh doanh và nhóm, thẻ tổng giá trị khi có quyền xem giá vốn, dòng ghi các phiếu kiểm kê chốt trong kỳ |

### Báo cáo M7 (M7-02 →): chỗ code khác mockup, chờ sửa trên canvas

| Màn | Khác biệt |
|---|---|
| `admin-dashboard` | Phạm vi chọn bằng công tắc "Chi nhánh đang làm việc / Tất cả chi nhánh" ở đầu trang (chỉ với `report.all_branches`) thay cho ô chi nhánh của thanh trên; thêm nút "So sánh chi nhánh"; chế độ tất cả chi nhánh có thêm bảng hôm nay theo chi nhánh; cột "Đồng bộ POS" ghi lần đẩy lệnh gần nhất và số lệnh bị từ chối (máy chủ không biết số lệnh còn nằm trên máy); dòng số đơn chưa thanh toán và đang ở bếp ở đầu bảng ca; không có bàn đang có khách (D-26) |
| `admin-reports` | Các tab là Doanh thu, Món, Kiểm soát, Kho (Kho mở màn Báo cáo kho); bộ lọc có thêm ô phạm vi (tất cả chi nhánh) và hai ô ngày bên cạnh phím tắt; biểu đồ theo kỳ chọn được ngày/tuần/tháng; bảng tách doanh thu có thêm phí dịch vụ và dòng tip; thêm biểu đồ theo thứ và bảng theo ca, theo thu ngân; lãi gộp nằm ở tab Món (không ở tab Doanh thu) |
| `admin-menu` | Thêm nút "Nhập từ Excel" cạnh "Xuất Excel" (M2-14, đã sửa trong file của repo); hai nút chỉ hiện với `menu.import_export` |
| `admin-report-branches` | Chọn ngày bằng ô ngày kinh doanh; chưa có khung "Cần xem lại trong ngày" (xem ở tab Kiểm soát, nút "Xem chi tiết" của dòng cảnh báo) và "Báo cáo cuối ngày tự động" (M7-07) |

## Web · `@fnb/ui-web` (Admin + web khách)

| File | Nội dung | Kích thước |
|---|---|---|
| `spec-web.dc.html` | Đặc tả component: ma trận trạng thái nút 40 px, danh mục theo nhóm, đánh dấu dùng chung / chỉ admin / chỉ khách | 1440×3000 |
| `ds-web-components.dc.html` | Bảng component theme `admin` | 1440×2200 |
| `ds-web-customer.dc.html` | Bảng component theme `customer` | 1440×1640 |

Luồng Admin (trang co giãn, mẫu 1440):

| Bước | File | Màn |
|---|---|---|
| A1 | `admin-login.dc.html` | Đăng nhập: tên đăng nhập + một ô "PIN hoặc mật khẩu" (plan 10, D-29; super admin dùng mật khẩu, màn hình không tiết lộ loại) |
| A2 | `admin-dashboard.dc.html` | Tổng quan |
| A3 | `admin-menu.dc.html` | Danh sách món |
| A4 | `admin-menu-edit.dc.html` | Sửa món (vi/en, loại món, đơn vị tính, thuế suất riêng, biến thể, tuỳ chọn, giá theo chi nhánh) |

Màn tính năng Admin (trang co giãn, mẫu 1440; menu trái chuẩn giống nhau ở mọi màn):

| Nhóm | Màn (file `admin-*.dc.html`) |
|---|---|
| HT · Hệ thống | HT1 Chi nhánh (`branches`) · HT2 Nhân viên (`staff`) · HT3 Phân quyền nhân viên (`staff-access`) · HT4 Nhóm quyền (`roles`) · HT5 Sửa nhóm quyền (`role-edit`) · HT6 So sánh nhóm quyền (`role-compare`) · HT7 Thiết bị và máy in (`devices`) · HT8 Mẫu in (`print-templates`) · HT9 Nhật ký (`audit-log`) |
| TD · Thực đơn | TD1 Nhóm món (`categories`) · TD2 Nhóm tuỳ chọn (`modifiers`) · TD3 Giá theo chi nhánh (`branch-prices`) · TD4 Trạm chế biến (`stations`) · TD5 Ghi chú mẫu (`note-presets`, M3-38, chỉ có trong repo) |
| BH · Bán hàng | BH1 Đơn hàng (`orders`) · BH2 Chi tiết đơn, hoàn tiền (`order-detail`) · BH3 Ca thu ngân (`shifts`) · BH4 Sổ quỹ (`cashbook`) · BH5 Thanh toán (`payments`) |
| KH · Kho | KH1 Nguyên liệu và nhà cung cấp (`ingredients`) · KH2 Định lượng (`recipes`) · KH3 Phiếu kho (`stock-docs`) · KH4 Tạo phiếu nhập (`stock-in`) · KH5 Kiểm kê (`stocktake`) · KH6 Tồn kho (`stock`) · KH7 Thẻ kho (`stock-card`) |
| BC · Báo cáo | BC1 Báo cáo bán hàng (`reports`) · BC2 So sánh chi nhánh và cuối ngày (`report-branches`) |
| NS · Nhân sự | NS1 Hồ sơ (`hr-profile`) · NS2 Lịch làm việc (`schedule`) · NS3 Bảng công GPS (`timesheet`) · NS4 Yêu cầu chờ duyệt (`hr-requests`) · NS5 Kỳ lương (`payroll`) · NS6 Trang của tôi `/me`, 390×844 (`me`) |
| KC · Khách hàng | KC1 Khách hàng (`customers`) · KC2 Ưu đãi (`vouchers`) · KC3 Đặt món online (`online-config`) · KC4 Thành viên (`membership`) |

Đặt bàn và mọi tính năng bàn không vẽ (hoãn, EXT-47).

Luồng web khách (trang co giãn, mẫu 1440):

| Bước | File | Màn |
|---|---|---|
| K1 | `customer-web-home.dc.html` | Trang chủ và thực đơn |
| K2 | `customer-web-product.dc.html` | Chi tiết món, chọn tuỳ chọn |
| K3 | `customer-web-login.dc.html` | Đăng nhập khách (khi cần): SĐT + PIN, quên PIN qua email |
| K4 | `customer-web-checkout.dc.html` | Giỏ và thông tin nhận món |
| K5 | `customer-web-pay-qr.dc.html` | Quét QR chuyển khoản |
| K6 | `customer-web-order.dc.html` | Theo dõi đơn theo số thứ tự |

## Mobile · `@fnb/ui-mobile` (Zalo Mini App)

App khách là vỏ WebView bọc web khách (D-42), nên giao diện app là web khách theme `customer` ở bề rộng điện thoại. `@fnb/ui-mobile` là thiết kế chung, Zalo viết bản React DOM (D-43). Các màn M dưới đây minh hoạ kênh khách trên điện thoại; Zalo dùng lại M2 → M7.

| File | Nội dung | Kích thước |
|---|---|---|
| `spec-mobile.dc.html` | Đặc tả component: ma trận trạng thái nút 52 px, danh mục theo nhóm, đánh dấu dùng chung / chỉ bản native (chưa làm) / chỉ Zalo | 1440×3000 |
| `ds-mobile-components.dc.html` | Bảng component theme `mobile` | 1280×1960 |

Luồng kênh khách trên điện thoại (390×844):

| Bước | File | Màn |
|---|---|---|
| M1 | `mobile-login.dc.html` | Đăng nhập SĐT + PIN 6 số (web khách trong app WebView; Zalo dùng Z1) |
| M2 | `mobile-menu.dc.html` | Thực đơn |
| M3 | `mobile-product.dc.html` | Chọn món (Sheet) |
| M4 | `mobile-cart.dc.html` | Giỏ hàng |
| M5 | `mobile-checkout-qr.dc.html` | Thanh toán QR |
| M6 | `mobile-order-status.dc.html` | Theo dõi đơn |
| M7 | `mobile-account.dc.html` | Tài khoản, sáng/tối, ngôn ngữ |

Luồng Zalo Mini App: `zalo-login.dc.html` (Z1: đăng nhập bằng Zalo, xin quyền số điện thoại), sau đó dùng lại M2 → M7.

`canvas.json`: vị trí các artboard và ghi chú trên bốn trang. Mỗi màn có tweak `dark` để xem chế độ còn lại.

## Tên component mới trong mockup

Bảng đặc tả có vài tên chưa có trong `plans/03-design-system.md` mục 7.3, đánh dấu "đề xuất": `StaffPicker`, `QueueNumber`, `ItemTotals` (POS); `CartPanel` (web khách); `MemberCard`, `PermissionCard` (mobile). Đã thêm vào plan 03 mục 7.3.

## Quyết định nghiệp vụ đã áp dụng

- **D-26**: giai đoạn 1 gọi món và trả tiền tại quầy, không có bàn. Đơn chưa có số thứ tự cho tới khi thanh toán xong (POS-09); thu xong thì tự gửi bếp (KDS-10).
- **D-29**: nhân viên đăng nhập bằng tên + PIN 6 số (POS chọn nhân viên rồi nhập PIN). **D-30**: khách dùng SĐT + PIN 6 số, quên PIN qua email; Zalo đăng nhập bằng tài khoản Zalo.
- **D-14, D-31**: ba nền tảng component, theme theo app, sáng/tối chọn được.
- Màu trạng thái theo `plans/07-brand.md` mục 3.4; mọi trạng thái có icon và chữ.
- Nút chính đỏ thương hiệu, một nút mỗi màn; `DangerButton` kiểu viền, đặt xa nút chính (07 mục 3.3).
- Phí dịch vụ (POS-12) chưa thể hiện trong mockup.

Giá, số liệu, tên nhân viên, ngân hàng là **dữ liệu mẫu**; mã QR là hình vẽ minh hoạ, không phải mã thật.

## Định dạng file

Mỗi file `.dc.html` là một artboard của canvas Design: HTML có `<x-dc>`, template `{{ … }}`, `<sc-for>`/`<sc-if>` và một class `Component extends DCLogic`. File cần runtime của canvas (`./support.js`) nên **mở thẳng bằng trình duyệt sẽ không hiển thị đúng**; xem trên canvas.

| Chỗ trong file | Ý nghĩa |
|---|---|
| `.fnb { --bg: … }` và `.fnb.dark { … }` | Token màu sáng/tối chép từ `plans/07-brand.md` mục 3. Khi có `packages/design-tokens`, đó mới là nguồn; mockup không phải nguồn token |
| `/_blob/dbbc95b08d47870e1964f1322682c11f` | Logo nhỏ nền trong suốt, tức `brands/logo-icon-transparent.png` |
| `/_blob/5bc8172d66702a09b8368bb2966b5020` | Logo đầy đủ nền trong suốt, tức `brands/banhkepchonong-logo-transparent.png` |

Trên canvas, màn bán hàng tên `Main.dc.html` (artboard gốc của canvas). Trong repo đổi thành `pos-sale.dc.html` cho đúng quy tắc tên file `kebab-case`; các liên kết giữa artboard và `canvas.json` đã đổi theo. Muốn đưa lại lên canvas thì đổi ngược tên này.

## Đồng bộ với plan

Quy tắc ở `AGENTS.md`, mục Quy trình:

- Mockup là thứ dev xem để dựng UI. Plan (03, 07, plan tính năng) và mockup luôn khớp.
- Sửa mockup mà đụng tới nghiệp vụ, luồng, tên component, props hay token: sửa plan liên quan trong cùng thay đổi.
- Sửa plan mà đổi màn hình, luồng hay component: sửa mockup trên canvas, chép lại file về đây, cập nhật bảng ở trang này.
- Sau mỗi lần sửa canvas: chép các file đã đổi về đây (đổi `Main.dc.html` thành `pos-sale.dc.html`) và cập nhật ngày, phiên bản ở đầu trang.
