# 12. POS bán hàng, offline

Giai đoạn: **GĐ 1 (M3)** · Module API: `orders`, `sync` · Package: `pos-core` · App: `apps/pos` · Liên quan: ca thu ngân [14](14-cash.md), thanh toán [15](15-payments.md), in ấn [18](18-printing.md)

## Mục tiêu

Thu ngân tạo đơn nhanh, ít thao tác, không bị dừng khi mất mạng. Logic tính tiền nằm trong `pos-core` để POS web và POS Android cho cùng kết quả; server tính lại để kiểm chứng.

## Loại đơn

| Loại | Mô tả |
|---|---|
| Ăn tại quán | Gọi món và thanh toán tại quầy, nhận món theo số thứ tự; không gắn bàn (D-26) |
| Mang đi | Thanh toán ngay, có số thứ tự gọi món |
| Giao hàng | Có thông tin khách, địa chỉ, phí giao (nhập tay ở GĐ 1) |

## Vòng đời đơn

Quán gọi món tại quầy và **thanh toán ngay** (D-26): mọi đơn trả tiền trước rồi mới gửi bếp. Đơn có **hai trạng thái độc lập** (D-23), vì thanh toán đi trước chế biến và một đơn đã trả tiền vẫn còn đang làm, còn có thể hoàn một phần:

| Trường | Giá trị |
|---|---|
| `status` (chế biến, phục vụ) | `draft` (nháp) → `sent` (đã gửi bếp) → `served` (đã ra đủ) → `completed` (hoàn tất) · `voided` (đã huỷ) |
| `payment_status` (thanh toán) | `unpaid` → `partially_paid` → `paid` · `partially_refunded` · `refunded` |

| Loại đơn | Trình tự thường gặp |
|---|---|
| Ăn tại quán, mang đi | thanh toán → gửi bếp → gọi số, ra món → hoàn tất |
| Giao hàng | thanh toán (hoặc ghi nhận thu khi giao) → gửi bếp → giao → hoàn tất |
| Online trả trước (21) | thanh toán được xác nhận → gửi bếp |

- Đơn `completed` khi đã ra đủ món **và** `payment_status = paid`.
- "Thanh toán trước khi gửi bếp" là mặc định và bật cho mọi loại đơn. Phục vụ tại bàn trả sau không thuộc GĐ 1 (EXT-47).
- Đơn nháp chưa thanh toán thì chưa xuống bếp và chưa có số thứ tự; bỏ đơn nháp không cần quyền riêng, huỷ đơn có lý do cần `order.void_order` (D-49).
- Đơn hoàn một phần dừng ở `served`: `completed` cần `payment_status = paid` (D-48).
- Máy trạng thái của cả hai trường nằm trong `pos-core`.

Món trong đơn có trạng thái riêng: chờ gửi, đã gửi bếp, đang làm, xong, đã ra, đã huỷ.

## Chức năng

### Tạo đơn

| Mã | Chức năng |
|---|---|
| POS-01 | Lưới món theo nhóm, tìm theo tên/mã, món hay bán lên đầu |
| POS-02 | Chọn biến thể và tuỳ chọn, kiểm tra ràng buộc tối thiểu/tối đa |
| POS-03 | Sửa số lượng, ghi chú từng món, ghi chú đơn |
| POS-04 | Sửa lại tuỳ chọn của món chưa gửi bếp |
| POS-05 | Lưu đơn tạm, mở nhiều đơn song song |
| POS-06 | Gắn khách hàng vào đơn (tìm theo số điện thoại, tạo nhanh) |
| POS-07 | Số khách của đơn (tuỳ chọn, cho báo cáo) |
| POS-08 | Nhập giá lúc bán cho món thời giá |
| POS-09 | Số thứ tự gọi món: cấp khi đơn thanh toán xong, đếm lại từ 1 mỗi ngày kinh doanh theo chi nhánh (khi offline thêm tiền tố thiết bị để không trùng), in lớn trên bill và phiếu chế biến |

### Thêm món vào đơn (POS-02, POS-04)

Mockup: `ui-mockup/pos-sale.dc.html` (bấm được) và `pos-modifier.dc.html` (hộp chọn ở trạng thái tĩnh).

| Tình huống | Hành vi |
|---|---|
| Chạm món chỉ có một biến thể và không có nhóm tuỳ chọn | Thêm thẳng vào đơn, số lượng 1 |
| Chạm món có từ hai biến thể hoặc có nhóm tuỳ chọn | Mở hộp chọn tuỳ chọn (`Dialog` chứa `ModifierGroupPicker`); chưa thêm gì vào đơn. Ô món ghi giá dạng "Từ …" |
| Biến thể (size) | Hiện như nhóm đầu tiên, bắt buộc chọn 1, chọn sẵn biến thể mặc định (MENU-11) |
| Nhóm có tối đa = 1 | Chọn một: chạm tuỳ chọn khác thì đổi; nhóm không bắt buộc thì chạm lại để bỏ chọn |
| Nhóm có tối đa > 1 | Chọn nhiều; đủ tối đa thì các tuỳ chọn còn lại vô hiệu cho tới khi bỏ bớt |
| Tuỳ chọn "mặc định được chọn" (MENU-21) | Chọn sẵn khi mở hộp; nhóm bắt buộc không có mặc định thì thu ngân phải chọn |
| Tuỳ chọn tạm hết | Vẫn hiện, mờ, ghi "Tạm hết", không chọn được |
| Nút "Thêm vào đơn" | Hiện thành tiền của dòng (giá biến thể + tuỳ chọn, nhân số lượng). Còn nhóm bắt buộc chưa đủ tối thiểu thì nút vô hiệu và nhóm đó ghi "chưa chọn" |
| Trong hộp còn có | Số lượng, ghi chú món: chip ghi chú mẫu (`ChipGroup`, MENU-26, D-55) cạnh ô ghi chú tự do; chạm chip thì thêm hoặc bỏ chữ của mẫu (tiếng Việt, D-39) trong ghi chú, ngăn bằng dấu phẩy, chữ gõ tay giữ nguyên; không vượt 200 ký tự |
| Huỷ hoặc đóng hộp | Không thêm gì vào đơn |
| Trùng cấu hình | Cùng món, cùng biến thể, cùng tuỳ chọn, cùng ghi chú với một dòng chưa gửi bếp thì cộng số lượng; khác thì tạo dòng mới |
| Sửa lại (POS-04) | Dòng chưa gửi bếp có nút "Sửa tuỳ chọn": mở lại hộp với lựa chọn hiện tại, nút chính thành "Cập nhật" |
| Số trên ô món | Tổng số lượng của mọi dòng thuộc món đó |

### Giảm giá và phụ thu

| Mã | Chức năng |
|---|---|
| POS-10 | Giảm giá theo món: theo % hoặc số tiền, cần quyền, có lý do |
| POS-11 | Giảm giá cả đơn: theo % hoặc số tiền |
| POS-12 | Phí dịch vụ theo % (cấu hình chi nhánh, mặc định 0%, D-46), bật/tắt theo loại đơn |
| POS-13 | VAT: quán là hộ kinh doanh, giá đã gồm thuế (D-28) nên mặc định **tắt**, thuế suất 0%, bill không có dòng VAT. Bộ tính vẫn hỗ trợ giá đã gồm và chưa gồm thuế theo cấu hình chi nhánh, bật khi cần |
| POS-14 | Phụ thu tuỳ ý (ví dụ phí hộp, phí giao) |
| POS-15 | Làm tròn tiền mặt **lên** tới bước của chi nhánh (`cashRoundingStep`, mặc định 1.000đ, D-46) |

### Huỷ và trả

| Mã | Chức năng |
|---|---|
| POS-20 | Huỷ món chưa gửi bếp: không cần quyền |
| POS-21 | Huỷ món đã gửi bếp: cần quyền, bắt buộc lý do, in phiếu huỷ xuống bếp |
| POS-22 | Huỷ cả đơn chưa thanh toán |
| POS-23 | Hoàn tiền đơn đã thanh toán (toàn bộ hoặc một phần): cần quyền, ghi sổ quỹ. Thu ngân không chọn hoàn kho: POS gửi `returnToStock = false`, quản lý quyết định hoàn kho trên Admin từ M6 (D-59); lý do hoàn có cờ `returnsToStock` thì máy chủ tự hoàn kho các món bếp chưa làm (D-68) |
| POS-24 | Danh mục lý do huỷ/giảm giá/hoàn tiền cấu hình ở Admin; lý do hoàn tiền có cờ "Tự hoàn kho món bếp chưa làm" (`returnsToStock`, D-68) |

### Thanh toán (chi tiết ở tài liệu 15)

| Mã | Chức năng |
|---|---|
| POS-30 | Thanh toán tiền mặt, tính tiền thừa, gợi ý mệnh giá |
| POS-31 | Thanh toán nhiều phương thức cho một đơn |
| POS-32 | In tạm tính trước khi thanh toán |

### Tra cứu

| Mã | Chức năng |
|---|---|
| POS-40 | Danh sách đơn trong ca/ngày, lọc theo trạng thái, loại đơn |
| POS-41 | Xem chi tiết, in lại bill (đánh dấu "bản in lại") |

### Ca thu ngân trên POS

Mở ca, nộp/rút tiền, đóng ca và đếm tiền, in báo cáo ca đều làm trên POS. Đặc tả: [14-cash.md](14-cash.md) (CASH-01 → CASH-10 và mục "Luồng trên POS").

### In ấn

Quản lý máy in trên POS (Bluetooth, LAN), mẫu in, khổ giấy K57 và K80, hàng đợi in: [18-printing.md](18-printing.md) (PRINT-01 → PRINT-26).

### Offline

| Mã | Chức năng |
|---|---|
| SYNC-01 | Tải snapshot thực đơn, bàn, cấu hình, nhân viên (PIN đã băm) vào DB cục bộ |
| SYNC-02 | Thấy `version` mới thì tải lại toàn bộ snapshot của chi nhánh (11: MENU-40); không đồng bộ từng phần |
| SYNC-03 | Mọi thao tác ghi đi qua outbox, có idempotency key |
| SYNC-04 | Tự đẩy outbox khi có mạng, theo đúng thứ tự `seq`, thử lại có giãn cách; xử lý lệnh lỗi theo 04 mục "Quy tắc khi đồng bộ" |
| SYNC-05 | Hiển thị trạng thái: online/offline, số lệnh chờ đồng bộ, lệnh lỗi |
| SYNC-06 | Sinh số hoá đơn cục bộ theo thiết bị; bộ đếm khôi phục từ server khi thiết bị bị xoá dữ liệu |
| SYNC-07 | Server xử lý đúng một lần, trả về kết quả từng lệnh |
| SYNC-08 | PWA: cài được, mở được khi không có mạng |

## Quy tắc tính tiền

Thứ tự cố định, cài trong `pos-core` và kiểm tra lại ở server:

1. Tiền món = (giá biến thể + tổng giá tuỳ chọn) × số lượng
2. Trừ giảm giá theo món
3. Cộng các món thành tạm tính
4. Trừ khuyến mãi tự động, voucher và điểm đổi (GĐ 3; bước này có sẵn từ M3, mặc định bằng 0)
5. Trừ giảm giá đơn
6. Cộng phí dịch vụ
7. Tính VAT (tách ra nếu giá đã gồm thuế)
8. Cộng phụ thu
9. Làm tròn

Chi tiết từng bước:

| Điểm | Quy định |
|---|---|
| Phân bổ giảm giá đơn (bước 4, 5) | Chia về từng món theo tỷ lệ tiền món, làm tròn xuống tới đồng; phần dư cộng vào món có tiền lớn nhất. Tổng phân bổ luôn bằng đúng số giảm |
| Thuế theo món | Món có thuế suất riêng (MENU-14) tính thuế trên tiền món sau phân bổ giảm giá; VAT của đơn là tổng theo từng thuế suất |
| VAT (bước 7) | Tắt theo D-28: thuế suất 0%, bước này cho kết quả 0 và không in ra bill. Khi bật (chuyển thành doanh nghiệp): phí dịch vụ chịu VAT theo thuế suất chi nhánh, phụ thu có cờ "chịu thuế" theo từng loại |
| Làm tròn (bước 9) | Chỉ áp dụng cho khoản tiền mặt trả nốt số còn lại của đơn; làm tròn **lên** tới bội số của `cashRoundingStep` của chi nhánh (D-46, mặc định 1.000đ; 1 = không làm tròn). Chuyển khoản, thẻ và tiền mặt trả một phần trả đúng số. Chênh lệch làm tròn lưu thành dòng riêng `rounding_amount` (trên thanh toán và đơn), không nằm trong `total`, có trong báo cáo (17: RPT-15) |
| Tip (PAY-05) | Không nằm trong tổng đơn; ghi ở thanh toán |
| Hoàn một phần (POS-23) | Số hoàn của một món = tiền món sau phân bổ giảm giá + thuế và phí dịch vụ tương ứng của món đó; không hoàn phần làm tròn |

Kiểm chứng ở server:

- Mỗi lệnh tạo/sửa đơn mang `catalogVersion` (phiên bản thực đơn POS đang dùng) và `calcVersion` (phiên bản bộ tính của `pos-core`). Server tính lại bằng đúng giá của phiên bản thực đơn đó.
- **Đang online:** server tính ra khác client thì từ chối lệnh với mã `ORDER_TOTAL_MISMATCH`; POS tải lại thực đơn và tính lại. Không nhận số của client.
- **Lệnh offline qua `/sync/push`:** nhận số của client (bill đã in cho khách), đánh dấu đơn để kiểm tra (RPT-34).
- Server và POS dùng chung `pos-core` nên việc tính lại chủ yếu bắt lệch phiên bản và dữ liệu bị sửa, không bắt lỗi logic. Lỗi logic bắt bằng bộ ví dụ tính tiền cố định trong unit test (`totals.test.ts`).

## Quy tắc nghiệp vụ

- Phải có ca thu ngân đang mở mới thanh toán được.
- Đơn đã thanh toán không sửa được; chỉ hoàn tiền.
- Mọi lần huỷ món đã gửi bếp, giảm giá, hoàn tiền đều ghi audit log kèm người duyệt.
- Giảm giá có hạn mức theo nhóm quyền (ví dụ thu ngân tối đa 10%); vượt thì xin duyệt tại chỗ (06 mục 5, 6).
- Khi offline: không thanh toán QR, không tra cứu khách hàng mới, không xem đơn của máy khác. Quy tắc xung đột khi đồng bộ: 04 mục "Offline POS".
- Đơn lưu `business_date` (ngày kinh doanh) tại lúc tạo, tính theo giờ chốt ngày đang áp dụng; đổi giờ chốt ngày sau này không làm đổi ngày của đơn cũ.
- Gắn khách vào đơn (POS-06) ở GĐ 1 chỉ lưu tên và số điện thoại trên đơn; bảng `customers` có từ GĐ 3 và gộp theo số điện thoại (21: CUS-06).
- Hoá đơn điện tử làm sau, ở GĐ 6 (D-27, EXT-20). Đơn vẫn lưu thuế theo từng thuế suất và số hoá đơn, để thêm sau không phải đổi dữ liệu.

## Dữ liệu chính

Tạo ở M3-07 (migration 0015, 0016). Module `orders` (`apps/api/src/modules/orders/schema.ts`), `sync` (`modules/sync/schema.ts`):

| Bảng | Cột chính |
|---|---|
| `orders` | id do POS sinh, `branch_id`, `device_id`, `cash_session_id`, `invoice_number` (duy nhất), `queue_number` + `queue_prefix` (tiền tố thiết bị khi cấp offline), `order_type`, `status`, `payment_status`, `business_date`, `occurred_at`, `catalog_version`, `calc_version`, khách (`customer_name`, `customer_phone`, `delivery_address`, `guest_count`), `note`, `order_discount` (+ lý do), các tổng của bộ tính (`items_gross`, `item_discount`, `subtotal`, `promotion_discount`, `order_discount_amount`, `service_charge`, `surcharge_total`, `tax_total`, `taxes` theo thuế suất, `total`), `computed_total` (số server tự tính; khác `total` chỉ ở đơn offline bị đánh dấu), `paid_amount`, `refunded_amount` (≤ `paid_amount`), `tip_amount`, `rounding_amount`, `is_offline`, `flags` (mã lỗi dữ liệu của lệnh offline, cho RPT-34), `paid_at`, `voided_*` |
| `order_items` | snapshot `name`, `variant_name`, `unit_price`, `quantity`, `note`, `tax_rate_bps`, `discount` (+ lý do), `status`, `sort_order`, `gross`, `item_discount`, `line_total` (tiền dòng sau mọi giảm giá, cơ sở hoàn một phần), `refunded_quantity`, `refunded_amount`, `voided_*`. Không khoá ngoại tới thực đơn: đơn offline có thể mang món đã xoá |
| `order_item_modifiers` | snapshot tuỳ chọn: `modifier_id`, `group_id`, `name`, `price_delta`, `quantity` |
| `order_surcharges` | `label`, `amount`, `is_taxable`, `tax` |
| `order_events` | lịch sử, **chỉ ghi thêm** (trigger): `type` (`orderEventTypeSchema`), người làm, người duyệt, thiết bị, lý do, `data`, `is_offline` |
| `order_reasons` | lý do cấu hình (POS-24) cho `void`, `discount`, `refund`; `branch_id` null = mọi chi nhánh; xoá mềm. Thay cho tên `void_reasons` cũ vì dùng chung cho cả giảm giá và hoàn |
| `invoice_counters` | số hoá đơn lớn nhất server đã nhận của mỗi thiết bị (SYNC-06) |
| `queue_counters` | số thứ tự gọi món đã cấp theo chi nhánh và ngày kinh doanh (POS-09) |
| `sync_commands` | mọi lệnh thiết bị đã đẩy, khoá chính là id lệnh (idempotency), duy nhất theo (`device_id`, `seq`), `outcome`, `error_code`, `flags` |
| `device_sync_states` | `contiguous_seq`: số lớn nhất mà mọi lệnh tới đó đã có kết quả cuối (14: ca chờ đủ lệnh) |

Không có bảng `order_discounts`: giảm giá nằm trên dòng (`order_items.discount`) và đơn (`orders.order_discount`); ai giảm, ai duyệt, lý do ghi ở `order_events`.

## `pos-core` (M3-01 → M3-06)

Package `packages/pos-core` (build ra `dist/` như `utils`), chỉ import `@fnb/contract` và `@fnb/utils`. Hình dạng dữ liệu đi qua mạng nằm ở `packages/contract/src/orders/`; logic nằm ở `pos-core`.

### Giỏ hàng và ràng buộc tuỳ chọn (M3-01)

| Phần | Tên | Ghi chú |
|---|---|---|
| Dòng đơn (contract) | `orderLineSchema` / `OrderLine` | `id` (UUID v7 do client sinh), `productId`, `variantId`, snapshot tên `name`/`variantName` hai ngôn ngữ, `unitPrice` (giá biến thể, giá món hoặc giá nhập lúc bán), `modifiers` (`groupId`, `modifierId`, tên, `priceDelta`, `quantity` 1–10), `quantity` 1–999 (`ORDER_LINE_MAX_QUANTITY`), `note` (tối đa 200 ký tự, rỗng → `null`), `taxRatePercent` (null = theo chi nhánh), `discount`, `status` |
| Enum (contract) | `orderTypeSchema` (`dine_in`, `takeaway`, `delivery`), `orderItemStatusSchema` (`pending`, `sent`, `preparing`, `ready`, `served`, `voided`), `discountSchema` (`{ kind: 'percent', percent }` hoặc `{ kind: 'amount', amount }`) | |
| Thực đơn | `createMenuIndex(snapshot)`, `getProductGroups` | Đánh chỉ mục snapshot (11: MENU-40) theo id |
| Tạm hết | `isSoldOutAt(mark, now)`, `getProductAvailability(menu, product, now)` | Dấu tạm hết có hiệu lực khi `until` null hoặc còn ở tương lai. Món tính là tạm hết (`required_group_sold_out`) khi một nhóm bắt buộc còn ít tuỳ chọn bán được hơn `minSelect` (11); tính ra lúc gọi, không lưu |
| Kiểm tra | `checkSelection(menu, selection, now)` → danh sách lỗi | Mã lỗi: `unknown_product`, `product_sold_out`, `variant_required`, `unknown_variant`, `price_missing` (snapshot thiếu giá, không coi là 0), `open_price_required`, `unexpected_open_price`, `unknown_modifier`, `duplicate_modifier`, `modifier_sold_out`, `invalid_modifier_quantity`, `above_max_repeat`, `below_min`, `above_max`, `invalid_quantity`, `note_too_long` |
| Đếm tối thiểu/tối đa | | `minSelect`/`maxSelect` đếm **số tuỳ chọn khác nhau**; số lần chọn lặp một tuỳ chọn giới hạn bởi `maxRepeat` (MENU-22) và không tính thêm vào tối đa |
| Dựng dòng | `buildOrderLine(menu, selection, now, lineId)`, `selectionFromLine(menu, line)` | Tuỳ chọn xếp theo thứ tự nhóm của món rồi thứ tự trong nhóm |
| Hộp chọn | `requiresPicker`, `getDefaultSelection`, `toggleModifier`, `setModifierQuantity`, `getGroupState` | Theo bảng "Thêm món vào đơn". Mở hộp khi có từ hai biến thể, có nhóm tuỳ chọn, hoặc món `open_price` (cần nhập giá) |
| Giỏ | `Cart` (`lines`, `note`), `addLine`, `setLineQuantity` (0 = xoá), `setLineNote`, `replaceLine` (POS-04, giữ `id`, vị trí, giảm giá), `removeLine` (POS-20), `setOrderNote`, `getProductQuantity` | Không đổi giỏ cũ; trả `{ ok: false, code }` với `line_not_found`, `line_locked` (dòng không còn `pending`), `invalid_quantity`. Trùng cấu hình (`getLineKey`: món, biến thể, tuỳ chọn và số lần, ghi chú, đơn giá, giảm giá) với dòng `pending` thì cộng dồn vào dòng có trước |

### Bộ tính tiền (M3-02)

| Phần | Tên | Ghi chú |
|---|---|---|
| Hàm chính | `calculateTotals({ lines, orderDiscount, promotionDiscount, surcharges, settings })` → `OrderTotals` | Chạy đúng 9 bước ở "Quy tắc tính tiền"; dòng `voided` không tính. Mỗi dòng có `LineTotals`: `gross`, `itemDiscount`, `net`, `promotionShare`, `orderDiscountShare`, `afterDiscount`, `serviceCharge`, `taxRatePercent`, `tax`, `total` |
| Phiên bản | `CALC_VERSION = 1`, có trong kết quả (`calcVersion`) | Tăng khi một thay đổi có thể làm đổi tổng tiền |
| Cấu hình | `PricingSettings { serviceChargePercent, vat: { enabled, ratePercent, pricesIncludeTax } }`; `DEFAULT_PRICING_SETTINGS`; `pricingSettingsFromBranch(branchSettings, { vatEnabled, pricesIncludeTax, applyServiceCharge })` | Mặc định: không phí dịch vụ, VAT tắt, giá đã gồm thuế (D-28). Chưa có cấu hình chi nhánh cho "bật VAT", "giá chưa gồm thuế" và "phí dịch vụ theo loại đơn": hàm nhận tham số, mặc định theo quy tắc hiện tại. Phí dịch vụ đọc từ `serviceChargePercent` của chi nhánh, mặc định 0 (D-46) |
| Giảm giá | `discountAmount(discount, base)` | Phần trăm làm tròn nửa lên tới đồng (`percentOfVnd`); không bao giờ lớn hơn số tiền gốc. Giảm giá đơn theo % tính trên tạm tính sau khuyến mãi (bước 4) |
| Phân bổ | `allocateProportionally(amount, weights)` | Chia theo tỷ lệ, làm tròn xuống, đồng dư chia lần lượt từ dòng lớn nhất (bằng nhau thì dòng trước); không dòng nào nhận quá tiền của nó. Dùng cho khuyến mãi, giảm giá đơn và phí dịch vụ |
| VAT | `computeTax(amount, ratePercent, pricesIncludeTax)` | Tính trên basis point bằng BigInt, làm tròn nửa lên. Thuế của từng dòng tính trên `afterDiscount` theo thuế suất của món (null = chi nhánh); phần phí dịch vụ của dòng và phụ thu có `isTaxable` chịu thuế suất chi nhánh. `taxes` gộp theo thuế suất. VAT tắt thì mọi thuế bằng 0, kể cả món có thuế suất riêng |
| Phụ thu (contract) | `surchargeSchema { id, label, amount, isTaxable }` | Cộng sau VAT (bước 8) |
| Làm tròn | `roundCashAmount(amount, { step, mode: 'nearest' \| 'down' \| 'up' })` → `{ amount, roundingAmount }`; `NO_CASH_ROUNDING`; `cashRoundingFromBranch(settings)` (D-46: luôn `up`, bước `cashRoundingStep`, thiếu thì `DEFAULT_CASH_ROUNDING` 1.000đ); `cashPaymentRounding({ method, amount, due }, rule)` | Không nằm trong tổng đơn nên không đổi `CALC_VERSION` (M3-35): bước thanh toán gọi cho khoản tiền mặt trả nốt số còn lại; POS và server cùng dùng `cashPaymentRounding` |
| Hoàn một phần | `getLineRefundAmount(lineTotals, quantity, alreadyRefunded, refundQuantity)` | Tổng của dòng chia theo số lượng, làm tròn xuống; các lần hoàn cộng lại đúng bằng tổng của dòng |

### Máy trạng thái đơn và món (M3-03)

| Phần | Tên | Quy tắc |
|---|---|---|
| Enum (contract) | `orderStatusSchema` (`draft`, `sent`, `served`, `completed`, `voided`), `paymentStatusSchema` (`unpaid`, `partially_paid`, `paid`, `partially_refunded`, `refunded`) | D-23 |
| Đơn | `transitionOrder(state, event, items, { requirePaymentBeforeKitchen })` → `{ ok, state }` hoặc `{ ok: false, code }` | `send_to_kitchen`: `draft` → `sent`, cần `payment_status = paid` (D-26; tắt được bằng tham số, mặc định bật). `mark_served`: `sent` → `served` khi mọi món chưa huỷ đã `served` (ít nhất một món). `complete`: `served` → `completed` khi `paid`. `void`: `draft`/`sent`/`served` → `voided` khi `unpaid`; đơn đã trả tiền (kể cả một phần) trả lỗi `order_paid`, phải hoàn tiền. Mã lỗi: `invalid_transition`, `payment_required`, `order_paid`, `items_not_served` |
| Tự chuyển | `reconcileOrderStatus(state, items)` | `sent` → `served` → `completed` khi món và thanh toán cho phép |
| Sửa đơn | `canEditOrder(state)` | Chỉ đơn `draft` và `unpaid` |
| Thanh toán | `derivePaymentStatus({ total, paid, refunded })` | Tính từ số tiền (đã trừ tiền thừa trả khách). Đơn tổng 0 đồng (giảm 100%) coi là `paid` |
| Món | `transitionItem(status, event)` | `send`: chỉ từ `pending`. `start` / `ready` / `serve`: chỉ tiến, từ `sent` trở đi, được bỏ bước (bếp bấm xong thẳng). `void`: mọi trạng thái trước `served` |
| Huỷ món | `getItemVoidRequirement(status)` | `pending` → `free` (POS-20); `sent`, `preparing`, `ready` → `needs_permission` (POS-21: quyền `order.void_item`, lý do, phiếu huỷ); `served` → `not_allowed` (hoàn tiền thay cho huỷ) |

### Test (M3-06)

| File | Kiểm |
|---|---|
| `cart/*.test.ts` | Ràng buộc tuỳ chọn (tối thiểu, tối đa, lặp đúng bằng `maxRepeat`, tuỳ chọn tạm hết, nhóm không có trong snapshot), món tự tạm hết, giá nhập lúc bán, cộng dồn và sửa dòng, giỏ không bị đổi |
| `totals/totals.test.ts` | Bộ ví dụ tính tay cố định (đổi một số là đổi tiền khách trả: phải tăng `CALC_VERSION`) |
| `totals/totals-invariants.test.ts` | 500 giỏ ngẫu nhiên có seed: mọi số là số nguyên không âm, các phần cộng đúng bằng tổng, phân bổ đúng bằng số giảm; hoàn một phần nhiều lần cộng đúng tổng dòng; làm tròn tiền mặt |
| `order-state/transition-table.test.ts` | Đủ 5 × 5 × 4 tổ hợp trạng thái đơn, trạng thái thanh toán, sự kiện |
| `outbox/*.test.ts` | Bộ test hợp đồng lưu trữ, thứ tự theo đơn qua nhiều lần thử lại khi các đơn đan xen |
| `print/*.test.ts` | Snapshot K57/K80, tên rất dài, số tiền rất lớn, bill rỗng, song ngữ |

### Test tích hợp (M3-30)

`apps/api/src/pos-flows.int.test.ts` chạy trên CSDL test như các test `*.int.test.ts` khác:

| Phần | Kiểm |
|---|---|
| Tính tiền | Chi nhánh có phí dịch vụ 5%: đơn có giảm giá món theo %, giảm giá đơn theo tiền, phụ thu; tổng `calculateTotals` tính trên máy bằng đúng số server lưu (từng phần: tiền món, giảm giá, phí dịch vụ, phụ thu, tổng, `computedTotal`). Online gửi sai tổng: `409 ORDER_TOTAL_MISMATCH`. Offline sai tổng: giữ số của máy, `computedTotal` là số server, cờ `ORDER_TOTAL_MISMATCH` |
| Idempotency | Một ca offline (mở ca, hai đơn, thu tiền mặt có tip và làm tròn, thu thẻ, in bill, rút tiền, đóng ca) đẩy hai lần: lần hai trả đúng kết quả lần một, mỗi thanh toán một dòng, két chỉ có một dòng `sale`, một `tip`, một `pay_out` |
| Đối soát ca | Tiền dự kiến = đầu ca + bán tiền mặt (gồm làm tròn) + tip tiền mặt − rút; tổng dòng sổ quỹ của ca bằng dự kiến − đầu ca; đếm đúng số đó thì chênh lệch 0, ca sang chờ duyệt rồi duyệt được; báo cáo ca đúng doanh thu theo phương thức và tip |

Thử offline thủ công trên trình duyệt và in thử trên máy in thật K57/K80 chờ người dùng (cần máy in, M3-00).

## API đơn hàng (M3-08 →)

Module `apps/api/src/modules/orders`. Mỗi thao tác chạy cùng một code cho request online và lệnh offline qua `/sync/push` (`CommandContext` ở `apps/api/src/common/commands/command-context.ts`): online thì lỗi dữ liệu bị từ chối; offline thì vẫn nhận, ghi mã lỗi vào `orders.flags` (và `sync_commands.flags`) để kiểm tra (RPT-34).

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `POST /orders` | `order.create` | Body `createOrderSchema`: `id` và `invoiceNumber` do POS sinh, `orderType`, `lines` (`orderLineSchema`), `note`, khách, `guestCount`, `surcharges`, `catalogVersion`, `calcVersion`, `clientTotal`. Cần phiên nhân viên trên thiết bị (`403 DEVICE_SESSION_REQUIRED`). Gửi lại cùng `id` và cùng số hoá đơn trả đơn đã lưu (idempotent); cùng `id` khác số: `409 CONFLICT` |
| `PUT /orders/:id` | `order.create` | Thay toàn bộ giỏ của đơn `draft` + `unpaid` (`409 ORDER_NOT_EDITABLE`). Dòng giữ giảm giá theo `id`; dòng bị bỏ ra là huỷ món chưa gửi bếp (POS-20, không cần quyền) |
| `GET /orders` | `order.view` | Lọc `businessDate`, `status`, `paymentStatus`, `orderType`, `cashSessionId`, `deviceId`, `search` (số hoá đơn, số thứ tự, SĐT khách); phân trang (POS-40). Mỗi dòng (`orderListItemSchema`) kèm `createdByName`, `deviceCode` (M3-27) |
| `GET /orders/day-summary?businessDate=` | `order.view` | M3-27: số liệu một ngày kinh doanh của chi nhánh: `paidOrders` (đơn có thu tiền), `collected` (đã thu trừ hoàn, không gồm tip, làm tròn), `inKitchen` (`sent`), `voided` (huỷ có lý do, không tính bỏ nháp), `refunded` (đơn có hoàn) |
| `POST /orders/:id/hand-over` | `order.create` | M4-09: quầy giao đơn cho khách: món còn ở bếp thành `served`, đơn `sent` → `served` → `completed` khi đã trả đủ, lịch sử `handed_over`; phiếu bếp còn mở đóng lại. Đơn không ở `sent`: `409 ORDER_NOT_IN_KITCHEN`. Bếp xong cả đơn ghi lịch sử `ready` (13 mục "Trạng thái phiếu và gọi số") |
| `GET /orders/:id` | `order.view` | Đơn kèm dòng, tuỳ chọn, phụ thu |
| `GET /orders/:id/events` | `order.view` | M3-27: lịch sử đơn (`order_events`) cũ trước, kèm tên người làm và người duyệt |
| `PUT /orders/:id/items/:itemId/discount` | `order.discount_item` | POS-10. `{ discount \| null, reason, reasonId?, clientTotal? }`; giảm giá cần lý do, bỏ giảm giá thì không. Chỉ đơn nháp chưa trả |
| `PUT /orders/:id/discount` | `order.discount_order` | POS-11, như trên; % tính trên tạm tính sau khuyến mãi |
| `POST /orders/:id/items/:itemId/void` | `order.void_item` | POS-21. `{ reason, reasonId? }`. Chỉ món `sent`/`preparing`/`ready` của đơn chưa trả (`409 ITEM_NOT_VOIDABLE`, `409 ORDER_PAID`). Món `pending` bỏ khỏi giỏ bằng `PUT /orders/:id` (POS-20); món đã ra hoặc đơn đã trả thì hoàn tiền (POS-23). Theo D-26 đơn chỉ gửi bếp sau khi trả đủ, nên endpoint này dành cho chế độ trả sau (EXT-47) |
| `POST /orders/:id/void` | `order.void_order` | POS-22. Đơn chưa trả đồng nào (`409 ORDER_PAID`; đã hoàn tất hay đã huỷ: `409 ORDER_NOT_VOIDABLE`); có lý do |
| `POST /orders/:id/discard` | `order.create` | Bỏ đơn nháp chưa trả ("huỷ đơn nháp không cần quyền"); đơn chuyển `voided`, không cần lý do |
| `GET /order-reasons?kind=` | `order.view` | Lý do của chi nhánh (dùng chung + riêng). Bước seed `default order reasons` thêm 9 lý do mặc định khi bảng chưa từng có dòng |
| `POST /order-reasons`, `PATCH /order-reasons/:id`, `DELETE /order-reasons/:id` | `order.manage_reasons` (cấp chi nhánh, `{ branch: 'any' }`, M3-40) | M3-40 (D-57): lý do riêng cần quyền ở chi nhánh của lý do, lý do dùng chung cần quyền ở bản gán tất cả chi nhánh (`403 PERMISSION_DENIED`). Màn Admin "Lý do": cột phạm vi, lọc Tất cả/Mọi chi nhánh/Riêng chi nhánh đang làm việc, hộp thêm có ô chọn phạm vi (mọi chi nhánh nếu được, các chi nhánh người dùng quản lý), nút sửa/xoá chỉ hiện trên lý do người dùng được quản lý. M3-29: `{ kind, name {vi,en}, branchId \| null }` (null = mọi chi nhánh); sửa tên, thứ tự; xoá mềm (đơn cũ giữ chữ). Audit `order_reason.*`. POS nhận qua snapshot. Màn Admin `/order-reasons` (lọc theo loại, phạm vi "Mọi chi nhánh"/"Riêng chi nhánh"), chưa có trong mockup |

Hạn mức và duyệt (06 mục 5, 6), `PermissionGate` ở `apps/api/src/modules/approvals/permission-gate.ts`:

- Giảm giá so `max_discount_percent` với % giảm; giảm theo số tiền đổi ra % của tiền dòng (`gross`) hoặc tạm tính.
- Online: thiếu quyền thì guard nhận token duyệt (`X-Approval-Token`); có quyền mà vượt hạn mức thì service dùng token đó, không có token trả `403 LIMIT_EXCEEDED` (`params.requiredPermission`, `params.limit`).
- Offline: server kiểm tra lại bằng quyền hiện tại của người làm; sai quyền hoặc vượt hạn mức mà không có người duyệt hợp lệ (`approval.approverUserId` có quyền tại chi nhánh, khác người làm) thì vẫn nhận và gắn cờ `OFFLINE_PERMISSION_VIOLATION`.
- Mỗi lần giảm giá, huỷ món, huỷ đơn ghi `order_events` (người làm, người duyệt, lý do) và audit log (`order.discount_item`, `order.discount_order`, `order.void_item`, `order.void`) trong cùng transaction.

Server kiểm chứng (12 "Kiểm chứng ở server"):

| Bước | Online | Offline |
|---|---|---|
| Dựng lại từng dòng từ snapshot thực đơn hiện tại (`buildOrderLine`) | Dòng của server thay dòng của máy (tên, giá lấy từ thực đơn). Dòng không dựng được: `400 ORDER_LINE_INVALID`, `issues` = `lines.<i>` + mã của `pos-core`. Dòng đã có trên đơn không bị chặn vì tạm hết | Giữ dòng của máy; lệch giá cờ `PRICE_MISMATCH`, dòng sai cờ `ORDER_LINE_INVALID` |
| `calcVersion` khác `CALC_VERSION` | `409 CALC_VERSION_MISMATCH` | cờ cùng mã |
| Tổng của server khác `clientTotal` | `409 ORDER_TOTAL_MISMATCH` (`params.total`, `params.catalogVersion`); POS tải lại thực đơn | Lưu `total` = số của máy, `computed_total` = số của server, cờ `ORDER_TOTAL_MISMATCH` |
| `catalog_version` lưu | phiên bản server vừa dùng | phiên bản máy gửi |
| Ngày kinh doanh | giờ server | `occurredAt` của lệnh |

- Đơn chỉ tạo trên thiết bị POS đã đăng ký; số hoá đơn trùng: `409 INVOICE_NUMBER_TAKEN`.
- Phí dịch vụ và VAT lấy từ `pricingSettingsFromBranch(branchSettings)`: chưa có cấu hình bật VAT, giá chưa gồm thuế, phí dịch vụ theo loại đơn nên dùng mặc định của `pos-core` (D-28; phí dịch vụ theo `serviceChargePercent`, mặc định 0, D-46). Làm tròn tiền mặt kiểm ở `POST /orders/:id/payments` (15).
- Mỗi thay đổi ghi `order_events` và phát `order.updated` `{ orderId }` cho room chi nhánh.

### Số hoá đơn và số thứ tự (M3-15)

| Phần | Quy tắc |
|---|---|
| Số hoá đơn (SYNC-06) | `<mã thiết bị>-<6 chữ số>`, ví dụ `Q1-P01-000123` (`INVOICE_NUMBER_PATTERN`, `formatInvoiceNumber`, `parseInvoiceNumber` trong contract). Máy tự đếm, kể cả khi offline. Online: số không đúng mã của máy hoặc sai dạng trả `400 INVOICE_NUMBER_INVALID` (`params.deviceCode`), số đã dùng trả `409 INVOICE_NUMBER_TAKEN` (`params.lastNumber`). Offline: bill đã in nên đơn nhận số trống kế tiếp của máy, gắn cờ cùng mã, `order_events` (`created`) giữ số máy đã in trong `data.deviceInvoiceNumber` |
| Khôi phục bộ đếm | `invoice_counters.last_number` = số lớn nhất server đã nhận của máy (cập nhật trong transaction tạo đơn); trả về ở `GET /sync/snapshot` (`counters.lastInvoiceNumber`, cùng `counters.lastSeq` cho outbox). Máy bị xoá dữ liệu đếm tiếp từ đó; máy đăng ký lại nhận mã mới nên bắt đầu từ 1 |
| Số thứ tự gọi món (POS-09) | Cấp khi đơn được trả đủ (cùng lúc chuyển `sent`), đếm từ 1 theo chi nhánh và `business_date` của đơn (`queue_counters`, tăng nguyên tử). Lệnh `payment.create` offline mang `queueNumber` máy đã cấp: lưu kèm `queue_prefix` = phần mã máy sau mã chi nhánh (`P01`), in là `P01-15`, không trùng số server cấp. Offline không mang số thì server cấp |

### Mã chứng từ (M3-41, D-58)

Mọi chứng từ Admin và POS hiển thị (trừ đơn hàng) có **mã đọc được, đánh số riêng theo chi nhánh**, thay cho id rút gọn. Số hoá đơn của đơn giữ nguyên dạng `<mã thiết bị>-<6 chữ số>` của M3-15 (mục trên): đã đánh số theo thiết bị, in trên bill từ lúc bán kể cả offline.

| Chứng từ | Tiền tố | Ví dụ | Bảng giữ mã | Sinh ở |
|---|---|---|---|---|
| Phiếu thu (Admin) | `PT` | `PT-Q1-0012` | `cash_vouchers` | Online |
| Phiếu chi (Admin) | `PC` | `PC-Q1-0033` | `cash_vouchers` | Online |
| Chuyển quỹ (Admin) | `CQ` | `CQ-Q1-0004` | `cash_vouchers` | Online |
| Nộp tiền vào két trong ca (POS) | `NT` | `NT-Q1-0007` | `cash_vouchers` | POS, có thể offline |
| Rút tiền khỏi két trong ca (POS) | `RT` | `RT-Q1-0009` | `cash_vouchers` | POS, có thể offline |
| Ca thu ngân | `CA` | `CA-Q1-0005` | `cash_sessions.code` | POS, có thể offline |
| Phiếu hoàn tiền | `HT` | `HT-Q1-0003` | `refunds.code` | POS, có thể offline |

| Quy tắc | Cách làm |
|---|---|
| Dạng mã | `<tiền tố>-<mã chi nhánh>-<số>`, số đệm tối thiểu 4 chữ số (`formatDocumentCode`, `DOCUMENT_CODE_PATTERN`, `DOCUMENT_CODE_PREFIXES` trong `packages/contract/src/document-codes.ts`). Tiền tố chỉ chữ ASCII viết hoa, lấy từ chữ đầu tiếng Việt. Mã chi nhánh đã là ASCII hoa (`branchCodeSchema`). Mã đã cấp không đổi kể cả khi đổi mã chi nhánh |
| Bộ đếm | Bảng `document_counters` (`branch_id`, `kind`, `last_number`) của module `branches`; `DocumentNumbersService.next(tx, branchId, kind)` chạy `INSERT … ON CONFLICT DO UPDATE SET last_number = last_number + 1 RETURNING` **trong transaction ghi chứng từ**: dòng đếm bị khoá tới khi commit nên không trùng số, rollback thì trả số lại. Không dùng `MAX()+1` |
| Phiếu của sổ quỹ | `cash_vouchers` (`id` = `voucher_id` của các dòng sổ, `kind`, `code`, `provisional_code`): sổ quỹ chỉ ghi thêm nên mã không nằm trên `cash_entries`. Dòng bút toán đảo dùng chung `voucher_id` nên hiện mã của phiếu bị huỷ. Mỗi dòng sổ quỹ trả `documentCode`: mã phiếu; mã phiếu hoàn với dòng `refund`; số hoá đơn của đơn với dòng `sale`, `tip` |
| Chứng từ tạo trên POS | Đi qua outbox nên có thể offline. Máy hiện và in **mã tạm** `<tiền tố>-<mã máy>-<seq outbox>` (ví dụ `HT-Q1-P01-1532`, `formatProvisionalCode`), gắn nhãn "Số tạm"; `seq` không trùng trên máy và khôi phục được sau khi xoá dữ liệu nên không cần bộ đếm riêng. Server cấp mã thật khi nhận lệnh, trả trong kết quả `/sync/push` (`documentCode`); máy thay mã tạm bằng mã thật (`applyDocumentCodes`). Server lưu mã tạm ở `provisional_code` nên tra được phiếu đã in offline. Mã ca còn về qua snapshot (`cashSessionCode`) |
| Mã về trước chứng từ | Một lần đẩy đang chạy (của thao tác khác hay của bộ hẹn giờ) có thể nhận mã thật trước khi máy lưu xong chứng từ vừa tạo. `applyDocumentCodes` vì thế ghi mọi mã nhận được vào bảng nhớ `received-document-codes` (khoá `kv`, theo id chứng từ, giữ 500 mã gần nhất) **trong cùng transaction Dexie** với việc gắn mã; mở ca, nộp/rút và hoàn tiền lưu chứng từ trong transaction `rw` trên cùng bảng và lấy `receivedCode(id)` trước mã tạm. Hai transaction chạy nối tiếp nên mã thật luôn tới chứng từ (sửa ngày 2026-12-04, `document-codes-race.test.ts`) |
| Online | POS vẫn đi qua outbox nhưng đẩy ngay; màn hình in sau khi đẩy xong nên phiếu in có mã thật (giống số thứ tự gọi món, M3-21) |
| Dữ liệu cũ | Migration `0021_document-codes` đánh số các ca, phiếu hoàn, phiếu thu/chi/chuyển quỹ, nộp/rút đã có theo thời gian xảy ra trong từng chi nhánh, rồi đặt bộ đếm bằng số cuối |
| Tìm | Ô tìm của danh sách đơn Admin nhận cả mã phiếu hoàn (và mã tạm) để ra đơn của nó. Màn ca và sổ quỹ chưa có ô tìm |
| Chứng từ kho (M6, D-61) | Cùng dạng và cùng bộ đếm: `PN` phiếu nhập, `XH` phiếu xuất huỷ, `DC` phiếu điều chỉnh, `KK` phiếu kiểm kê (ví dụ `PN-Q1-0001`). Chi tiết ở 16 mục "Mã chứng từ kho" |
| Chưa đổi | Nhật ký (audit log) vẫn hiện loại và id rút gọn của đối tượng vì dùng cho mọi loại dữ liệu, kể cả loại không có mã |

## POS web (M3-16 →)

App `apps/pos`. Mọi thao tác ghi đi qua outbox (SYNC-03, 04 mục "Đồng bộ trên POS web"), online hay offline đều cùng một đường; đọc danh sách đơn và báo cáo ca thì gọi API khi có mạng.

| Phần | Cách làm |
|---|---|
| Đơn trên màn hình | `draftStore` (`features/sale/draft-store.ts`), lưu vào `kv` mỗi lần đổi để tải lại trang không mất. `DraftOrder` (`draft-schema.ts`) giữ giỏ, khách, số khách, phụ thu, giảm giá kèm lý do và người duyệt, và `synced`: phần server đã có |
| Gửi đơn | `sendDraft` (`features/orders/order-commands.ts`): lần đầu cấp số hoá đơn và gửi `order.create`; sau đó chỉ gửi `order.update` khi giỏ đổi, rồi mỗi giảm giá đổi một lệnh `order.discount_item` / `order.discount_order`. `clientTotal` tính đúng như server sẽ tính (lệnh giỏ bỏ qua giảm giá gửi kèm, giữ giảm giá server đã có) |
| Đơn tạm (POS-05) | "Lưu tạm" gửi đơn lên outbox (để không mất), cất vào bảng `drafts` và mở đơn mới; "Đơn đang làm" mở lại hoặc bỏ đơn tạm. Bỏ đơn đã gửi thì gửi `order.discard` (D-49, qua `ConfirmDialog` nguy hiểm) |
| Khách, số khách (POS-06, 07) | Hộp "Khách": số điện thoại, tên, địa chỉ (đơn giao hàng), số khách; lưu trên đơn |
| Món thời giá (POS-08) | Món `open_price` không có lựa chọn mở hộp nhập giá (`MoneyInput`); món có lựa chọn nhập giá trong hộp chọn (M3-19) |
| Giảm giá, phụ thu (POS-10, 11, 14) | `DiscountDialog`: theo % (mức nhanh hoặc nhập) hoặc số tiền, lý do chọn từ snapshot (`kind = discount`) hoặc gõ tay. % để so hạn mức tính như server (giảm theo tiền đổi ra % của tiền dòng hoặc tạm tính). Phụ thu tuỳ ý qua `SurchargeDialog` (chưa chịu thuế vì VAT tắt) |
| Duyệt tại chỗ (06 mục 6) | `useApproval` (`features/approval`): thiếu quyền hoặc vượt `maxDiscountPercent` thì mở `ApprovalDialog` với người trong snapshot có quyền và hạn mức đủ, khác người làm, có dữ liệu PIN offline. PIN người duyệt **luôn kiểm trên máy** bằng snapshot (Argon2id + khoá thiết bị), có mạng hay không; sai 5 lần thì khoá người đó trên máy. Lệnh mang `approval.approverUserId` + lý do; server kiểm lại quyền của người duyệt (M3-14). Không dùng token duyệt online (`X-Approval-Token`) vì mọi lệnh đi qua outbox |
| Thanh toán (POS-30 → 32) | `/payment` (`features/payment`): cần ca đang mở trên máy (`shiftStore`, id ca do máy sinh). Phương thức tiền mặt, thẻ, chuyển khoản ghi tay; QR vô hiệu (M5, và khi mất mạng). Tiền mặt: `MoneyInput` "Khách đưa" có số gợi ý (đúng số cần thu, rồi bội số 50k/100k/200k/500k), tiền thừa; làm tròn lên theo `cashPaymentRounding` chỉ khi khoản tiền mặt trả nốt số còn lại (D-46). "Chia nhiều cách" nhập số tiền từng lần; đã thu một phần thì giỏ bị khoá. `takePayment` gửi `sendDraft` rồi `payment.create` qua outbox. "In tạm tính" mở xem trước bill `provisional` (gửi máy in ở M3-26) |
| Thu đủ | Đơn lưu vào bảng Dexie `orders` (lịch sử của máy, dùng khi offline), mở `/paid/$id`: số thứ tự lớn, tiền khách đưa, tiền thừa, "In hoá đơn" (xem trước), "Đơn mới". Số thứ tự: mất mạng thì máy tự cấp theo ngày kinh doanh, tiền tố mã máy (`P01-015`); có mạng thì lệnh mang `queueNumber: null`, máy đẩy outbox rồi đọc lại đơn để lấy số server cấp; không đọc được thì hiện "sẽ có khi đồng bộ" |
| Tip (PAY-05, D-54, M3-37) | Nút "Thêm tip" trên màn thanh toán mở ô "Tiền tip" (`MoneyInput`, số gợi ý 5k/10k/20k/50k). Tip đi kèm lần thu đang nhập: khách trả `amount + làm tròn + tip`, tiền thừa trừ cả tip; lệnh `payment.create` mang `tipAmount`, `LocalPayment.tipAmount` lưu trên máy. Tip không nằm trong tổng đơn, doanh thu; in dòng "Tip" trên bill (`BillData.tipAmount`). Tip tiền mặt vào két (tiền dự kiến của ca cộng `cashTips`), tip thẻ/chuyển khoản vào quỹ của phương thức như tiền bán |
| Danh sách đơn (POS-40, 41) | `/orders`: "Máy này" đọc bảng Dexie `orders` (chạy offline), "Cả chi nhánh" gọi `GET /orders` khi có mạng (offline hiện trạng thái cần mạng). Lọc loại đơn, tìm số hoá đơn/số thứ tự/SĐT. Chi tiết đơn của máy: món, tổng, các lần trả, "In lại hoá đơn" tăng `reprintCount` và in dấu "BẢN IN LẠI (lần n)" (PRINT-24). Đơn của máy khác (nguồn "Cả chi nhánh") mở chi tiết từ server (M3-42). In lại cần `order.reprint` (thiếu thì quản lý duyệt tại chỗ), ghi nhận lên server bằng lệnh `order.reprint` (M3-36, 18 mục "Ghi nhận in và mở két") |
| Hoàn tiền (POS-23, PAY-20, 22; M3-39, D-56) | Chi tiết đơn của máy (`OrderDetailDialog`) có nút "Hoàn tiền" (`DangerButton`) khi đơn còn tiền hoàn được. `RefundDialog` (`features/orders/refund-dialog.tsx`): chọn "Cả đơn" hoặc "Chọn món" (`SegmentedControl`, số lượng từng món bằng `QuantityStepper`, tối đa phần còn lại), tiền hoàn tính bằng `planRefund` của `pos-core` (cả đơn = toàn bộ tiền đã trả còn lại, kể cả phụ thu; từng món theo `getLineRefundAmount`), POS không tự tính tiền. Cần ca đang mở trên máy (tiền lấy từ két; không có ca thì báo và khoá nút). "Tiếp tục" mở `ConfirmDialog` kiểu nguy hiểm, bắt buộc lý do (chip lý do loại `refund` từ snapshot hoặc gõ tay). Thiếu `order.refund` hoặc tổng đã hoàn của đơn sau lần này vượt `maxRefundAmount` thì `ApprovalDialog` (PIN quản lý, chạy offline như M3-20). Lệnh `order.refund` (`items: null` khi cả đơn, `cashSessionId` của ca, `approval`) qua outbox; lần hoàn lưu trên đơn của máy (`LocalOrder.refunds`: mã, tiền, món, lý do, người làm, người duyệt) với mã tạm `HT-<mã máy>-<seq>`, đẩy ngay khi có mạng để lấy mã thật (M3-41) rồi in phiếu hoàn (`buildRefundSlipDocument`) ra máy in bill. Chi tiết đơn liệt kê các lần hoàn kèm mã (nhãn "Số tạm" khi chưa đồng bộ). Xem nhanh và báo cáo ca trừ hoàn tiền mặt vào tiền dự kiến. Hoàn kho: POS luôn gửi `returnToStock = false`, quản lý quyết định trên Admin ở M6 (D-59). Chưa làm: hoàn chuyển khoản (PAY-21, M5) |
| Hoàn đơn của máy khác (M3-42, D-60) | Ở "Cả chi nhánh", nút "Xem" của một đơn: đơn có trên máy thì mở chi tiết của máy; đơn của máy khác mở `BranchOrderDetailDialog` (`features/orders/branch-order-detail-dialog.tsx`) tải `GET /orders/:id` và `GET /orders/:id/refunds` (món, đã thu, đã hoàn, các lần hoàn có mã; tải/lỗi bằng `Skeleton`/`ErrorState`). Nút "Hoàn tiền" mở cùng `RefundDialog` của M3-39: số hoàn từ `planRefund` trên số liệu của server (`refundTargetOfServer`: `lineTotal`, `refundedQuantity`, món đã huỷ coi như hết; `paidAmount`, `refundedAmount` của đơn), cùng `ApprovalDialog`, hạn mức `maxRefundAmount`, `ConfirmDialog` nguy hiểm. **Chỉ khi có mạng**: offline nút "Hoàn tiền" và "Tiếp tục" vô hiệu kèm dòng "Đơn của máy khác chỉ hoàn được khi có mạng.". Lệnh vẫn là `order.refund` qua outbox (`aggregateId` = đơn của máy khác, `cashSessionId` = ca đang mở trên máy này, `returnToStock: false`), đẩy ngay. Máy không lưu đơn của máy khác; lần hoàn lưu ở `kv` `branch-refunds` (`giveBranchRefund`, giữ 200 lần gần nhất) để xem nhanh và báo cáo ca của máy trừ tiền mặt đã hoàn. Server trả `documentCode` khi ghi được lần hoàn: lệnh bị từ chối (D-62) hoặc không có mã sau khi đẩy thì máy bỏ lần hoàn khỏi `branch-refunds`, báo lỗi và không in phiếu; mạng rớt giữa chừng thì lệnh chờ trong outbox như lệnh offline, phiếu in mã tạm. `RefundsService.refund` kiểm đơn theo chi nhánh, lấy két và ca theo máy gửi lệnh (`sessionForMoney`), phiếu hoàn ghi `device_id` của máy hoàn (test `refunds.int.test.ts` "refund from another device"). Không có "In lại hoá đơn" cho đơn của máy khác |
| Đối chiếu với server khi hoàn (D-62) | Có mạng thì chi tiết đơn của máy cũng tải bản server (`useServerOrder`: `GET /orders/:id` và `/refunds`); các lần hoàn máy chưa có hiện thêm trong danh sách kèm mã và "hoàn trên máy khác". `refundTargetOfOwn` lấy số lớn hơn giữa máy và server (đã thu, đã hoàn, số món đã hoàn; lần hoàn của máy chưa lên server cộng vào số của server) nên không bao giờ cho hoàn quá phần còn lại; không đọc được server (offline, đơn chưa đồng bộ) thì dùng số của máy. Nút "Hoàn tiền" (cả đơn của máy và đơn của máy khác) đọc lại đơn rồi mới mở hộp; hộp hiện dòng "Còn hoàn được" (`plan.left`). Sau khi duyệt và trước khi ghi, `RefundDialog` gọi `refresh` đọc lại lần nữa: kế hoạch hoàn tính lại bằng `planRefund` khác kế hoạch đang chọn (`isSamePlan`) thì báo "Đơn vừa được hoàn ở nơi khác…", xoá lựa chọn và dừng; đơn của máy khác không đọc lại được thì báo lỗi và dừng. Lệnh `order.refund` mang `amount` (số `planRefund`) và `isOnline` (có mạng lúc tạo lệnh). Máy đẩy ngay và chờ (`settleRefund`, `giveBranchRefund`): có mã thì in phiếu; `rejected` thì bỏ lần hoàn khỏi đơn (hoặc `branch-refunds`), lệnh chuyển `done` (`syncEngine.dismissRejected`, không nằm lại màn đồng bộ), không in phiếu, tiền dự kiến của ca không trừ, báo "Máy chủ từ chối lần hoàn này: <lý do>" và tải lại đơn; không có trả lời thì máy xoá cờ và gắn `cashHandedOut: true` (`syncEngine.markOffline`, D-65) rồi in phiếu mã tạm như lệnh offline; server luôn ghi lệnh đó, kể cả khi đã từ chối lần gửi online mà máy không nhận được trả lời (cờ `REFUND_AFTER_REJECT`). Lệnh đã gắn `cashHandedOut` mà nhận `rejected` cho bản gửi trước khi gắn thì máy xếp lại và gửi ngay, không để ở danh sách bị từ chối. Lệnh tạo khi offline không bao giờ bị bỏ cục bộ |
| Hộp chọn (POS-02, 04) | `ProductPicker` (`features/sale/product-picker.tsx`): `Dialog` + `ModifierGroupPicker`; biến thể là nhóm đầu (giá hiện là phần chênh so với cỡ rẻ nhất), quy tắc chọn dùng `toggleModifier`/`setModifierQuantity`/`getGroupState` của `pos-core`; nút chính hiện tiền dòng và chỉ bật khi `buildOrderLine` hợp lệ. Ghi chú món: chip ghi chú mẫu từ `snapshot.menu.notePresets` (`toggleNotePreset` ở `features/sale/note-presets.ts`) và ô gõ tự do; hộp ghi chú của dòng giỏ (`NoteDialog`) cũng có chip (M3-38) |

## Admin (M3-27)

| Màn | Cách làm (`apps/admin/src/features/orders`) |
|---|---|
| BH1 Đơn hàng `/orders` | Mẫu danh sách chuẩn: `PageHeader` (ngày kinh doanh, chi nhánh) → bốn `StatCard` từ `/orders/day-summary` → `FilterBar` (tìm số TT/mã đơn/SĐT, ngày kinh doanh, loại đơn, thanh toán, chế biến; lọc giữ trên URL) → `DataTable` (số TT, mã đơn và giờ, loại, nguồn = POS + mã máy, người tạo và khách, tổng, `Badge` thanh toán và chế biến có icon) → `Pagination`. Ngày mặc định tính theo múi giờ và giờ chốt mặc định (D-36) |
| BH2 Chi tiết đơn `/orders/$id` | Món như đã bán (tuỳ chọn, ghi chú, huỷ, đã hoàn), tiền (tiền món, giảm giá, phí dịch vụ, phụ thu, tổng, đã thu, đã hoàn, tip ngoài doanh thu, làm tròn), thông tin (loại, ngày kinh doanh, khách, phiên bản thực đơn, offline, cờ cần kiểm tra dịch qua `errors`), các lần thu, các lần hoàn, lịch sử (người làm, người duyệt, offline; in bill, in lại, mở két kèm bill từ M3-36). **Chỉ xem**: hoàn tiền làm trên POS (cần két của ca), hoàn chuyển khoản ở M5 (PAY-21), in lại trên POS |
| Quyền | `order.view` (menu "Bán hàng → Đơn hàng", route có `PermissionGate`) |

Khác mockup `admin-orders`, `admin-order-detail`: chưa có "Xuất Excel" (M7, `report.export`), nguồn chỉ có POS (kênh khách ở GĐ 3), chưa có phiếu chế biến (M4), không có nút hoàn tiền và in lại trên Admin (lý do ở trên). Ghi ở `ui-mockup/README.md`.

## Mã quyền

`order.create`, `order.view`, `order.print_bill`, `order.discount_item`, `order.discount_order`, `order.void_item`, `order.void_order`, `order.refund`, `order.reprint`, `order.open_drawer`.

## Màn hình POS

Bán hàng (lưới món + giỏ) · Chọn tuỳ chọn · Thanh toán · Danh sách đơn · Chi tiết đơn · Mở ca · Nộp/rút tiền · Đóng ca và đếm tiền (14) · Máy in, hàng đợi in, xem trước mẫu in (18) · Cài đặt thiết bị · Trạng thái đồng bộ.

## Câu hỏi mở

- Máy in đang dùng loại gì? (O-03)
- Có cần màn hình phụ hiển thị cho khách không?
- Đã chốt ngày 2026-12-02: ô tip trên màn thanh toán (D-54, M3-37), danh mục ghi chú mẫu cho món (D-55, M3-38), in bill/in lại/mở két là quyền thật có endpoint ghi nhận (D-53, M3-36).
- Đã chốt ngày 2026-12-02: phí dịch vụ mặc định 0%, làm tròn tiền mặt lên tới bước của chi nhánh (D-46; bước mặc định 1.000đ, chủ quán xác nhận cùng ngày); đơn hoàn một phần dừng ở `served` (D-48); bỏ đơn nháp không cần quyền riêng, huỷ đơn có lý do cần `order.void_order` (D-49).
