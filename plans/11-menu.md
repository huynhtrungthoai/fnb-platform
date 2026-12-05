# 11. Thực đơn: nhóm món, món, tuỳ chọn

Giai đoạn: **GĐ 1 (M2)** · Module API: `catalog`

## Mục tiêu

Quản lý thực đơn một lần ở cấp doanh nghiệp, bán được ở mọi chi nhánh, mỗi chi nhánh chỉnh được giá và bật/tắt món. Tuỳ chọn món theo kiểu GrabFood: nhóm tuỳ chọn có ràng buộc số lượng chọn.

## Khái niệm

| Khái niệm | Ví dụ |
|---|---|
| Nhóm món | Hotdog, Đồ uống, Món thêm |
| Món | Hotdog phô mai |
| Biến thể | Size M, Size L (mỗi biến thể một giá) |
| Nhóm tuỳ chọn | "Chọn sốt" (bắt buộc, chọn 1), "Thêm topping" (tuỳ chọn, tối đa 3) |
| Tuỳ chọn | Sốt cay (+0đ), Thêm phô mai (+10.000đ) |

## Chức năng

### Nhóm món

| Mã | Chức năng |
|---|---|
| MENU-01 | Tạo, sửa, ẩn nhóm món; ảnh, màu hiển thị trên POS |
| MENU-02 | Sắp xếp thứ tự bằng kéo thả |
| MENU-03 | Nhóm con một cấp (ví dụ Đồ uống → Trà, Cà phê) |

### Món

| Mã | Chức năng |
|---|---|
| MENU-10 | Tạo, sửa món: tên, mã (SKU), mô tả, ảnh, nhóm, giá, đơn vị tính |
| MENU-11 | Biến thể (size): tên, giá, mã riêng; chọn biến thể mặc định |
| MENU-12 | Loại món: món thường, món theo cân/thời giá (nhập giá lúc bán), món thêm (chỉ bán kèm) |
| MENU-13 | Gắn trạm chế biến (bếp, bar) để định tuyến phiếu |
| MENU-14 | Thuế suất riêng cho món nếu khác mặc định chi nhánh |
| MENU-15 | Ngừng bán vĩnh viễn (ẩn), khác với tạm hết |
| MENU-16 | Nhân bản món |
| MENU-17 | Nhập/xuất thực đơn bằng Excel (M2-14, làm sau M7-06 với `exceljs`, D-70); lần nhập đầu từ hệ thống cũ vẫn dùng script ở 00 mục 2.1 |
| MENU-18 | Tìm kiếm, lọc theo nhóm, trạng thái, chi nhánh |

### Tuỳ chọn

| Mã | Chức năng |
|---|---|
| MENU-20 | Tạo nhóm tuỳ chọn: tên, bắt buộc hay không, chọn tối thiểu, chọn tối đa |
| MENU-21 | Tuỳ chọn trong nhóm: tên, giá cộng thêm, mặc định được chọn, thứ tự |
| MENU-22 | Cho phép chọn một tuỳ chọn nhiều lần (ví dụ thêm phô mai x2), có giới hạn; đặt ở cấp nhóm (`max_repeat`, mockup TD2) |
| MENU-23 | Gán một nhóm tuỳ chọn cho nhiều món; một món có nhiều nhóm, có thứ tự |
| MENU-24 | Tạm hết một tuỳ chọn mà không ảnh hưởng món |
| MENU-25 | Xem nhóm tuỳ chọn đang được dùng ở những món nào |
| MENU-26 | Ghi chú mẫu ("ít cay", "không hành"): danh sách dùng chung mọi chi nhánh, tên hai ngôn ngữ, thứ tự kéo thả, ẩn khỏi POS hoặc xoá mềm; POS chọn bằng chip cạnh ô ghi chú tự do (D-55, M3-38) |

### Theo chi nhánh

| Mã | Chức năng |
|---|---|
| MENU-30 | Bật/tắt bán một món ở từng chi nhánh |
| MENU-31 | Giá riêng theo chi nhánh cho món, biến thể, tuỳ chọn; không đặt thì dùng giá chung |
| MENU-32 | Tạm hết món: thao tác nhanh từ POS hoặc Admin, tự mở lại vào ngày kinh doanh sau hoặc mở tay |
| MENU-33 | Sao chép cấu hình thực đơn từ chi nhánh này sang chi nhánh khác |

### Phát hành cho POS

| Mã | Chức năng |
|---|---|
| MENU-40 | Mỗi thay đổi thực đơn tăng `version` của chi nhánh bị ảnh hưởng; POS thấy `version` mới thì **tải lại toàn bộ** thực đơn của chi nhánh và thay trong một transaction cục bộ, không cần đăng nhập lại. Không làm đồng bộ từng phần: thực đơn chỉ khoảng vài trăm dòng, tải lại rẻ hơn nhiều so với rủi ro lệch dữ liệu |
| MENU-41 | Xem trước thực đơn như POS sẽ thấy, theo chi nhánh |

## Quy tắc nghiệp vụ

- Tên nhóm món, món, biến thể, nhóm tuỳ chọn, tuỳ chọn và mô tả món nhập được hai ngôn ngữ (`vi` bắt buộc, `en` tuỳ chọn); xem 40 mục 4.
- Nhóm tuỳ chọn: `0 ≤ tối thiểu ≤ tối đa`. Bắt buộc nghĩa là tối thiểu ≥ 1.
- POS không cho thêm món vào đơn nếu chưa chọn đủ nhóm bắt buộc.
- Giá hiệu lực = giá chi nhánh nếu có, không thì giá chung.
- Xoá món, biến thể, tuỳ chọn là xoá mềm. Đơn cũ giữ nguyên nhờ snapshot.
- Món đang nằm trong đơn chưa thanh toán vẫn ngừng bán được; đơn đó không bị ảnh hưởng.
- Nhóm bắt buộc mà mọi tuỳ chọn đều tạm hết thì món tự chuyển tạm hết. Đây là trạng thái **tính ra** lúc hiển thị, không lưu; tuỳ chọn có lại thì món tự bán lại.
- POS giữ các phiên bản thực đơn mà đơn chưa đồng bộ còn dùng, để lệnh mang đúng `catalogVersion` (12).
- Tìm kiếm tên bỏ dấu trên cả `vi` và `en`: cột sinh sẵn `name_search` (đã bỏ dấu, viết thường, gộp hai ngôn ngữ) có chỉ mục trigram; làm ở M2-01.

## Dữ liệu chính

`categories`, `products`, `product_variants`, `modifier_groups`, `modifiers`, `product_modifier_groups`, `branch_products` (bật/tắt, tạm hết), `branch_modifiers` (tạm hết tuỳ chọn, MENU-24), `branch_prices`, `catalog_versions`, `note_presets` (MENU-26).

Schema (M2-01, `apps/api/src/modules/catalog/schema.ts`, migration `0010_catalog-search`, `0011_catalog`):

| Bảng | Điểm cần biết |
|---|---|
| `categories` | `parent_id` (một cấp, service kiểm), `color` là **tên màu** trong `CATEGORY_COLORS` (`red`, `orange`, `amber`, `blue`, `green`, `brown`, mockup TD1) chứ không phải mã màu, `sort_order`, `show_on_pos` và `show_online` (hiện trên POS, trên kênh khách; migration `0012`), xoá mềm |
| `products` | `kind`: `standard` / `open_price` (nhập giá lúc bán, `price` null) / `addon` (chỉ bán kèm); `price` là giá chung khi món không có biến thể; `sku` duy nhất trong các món chưa xoá; `tax_rate_bps` null = theo chi nhánh; `is_active = false` là ngừng bán vĩnh viễn |
| `product_variants` | Giá riêng mỗi biến thể; tối đa một biến thể mặc định mỗi món |
| `modifier_groups` | `min_select`, `max_select` có ràng buộc `0 ≤ min ≤ max`, `max ≥ 1`; bắt buộc = `min_select ≥ 1`, không có cờ riêng; `max_repeat` 1–10: số lần tối đa chọn **một** tuỳ chọn (MENU-22, migration `0013`, trước là `modifiers.max_quantity`) |
| `modifiers` | `price_delta ≥ 0` |
| `branch_products`, `branch_modifiers` | Không có dòng = bán theo cấu hình chung. Tạm hết khi `sold_out_at` có giá trị và `sold_out_until` null (mở tay) hoặc còn ở tương lai (đầu ngày kinh doanh sau) |
| `branch_prices` | Mỗi dòng đúng một trong `product_id`, `variant_id`, `modifier_id`; mỗi chi nhánh một giá cho mỗi đối tượng |
| `catalog_versions` | Một dòng mỗi chi nhánh, `version` tăng khi thực đơn chi nhánh đó đổi |
| `note_presets` | Ghi chú mẫu (MENU-26, migration `0018`): `name` hai ngôn ngữ (tối đa 40 ký tự mỗi ngôn ngữ, `NOTE_PRESET_MAX`), `sort_order`, `is_active` (ẩn khỏi POS), xoá mềm; trigger tăng phiên bản thực đơn của mọi chi nhánh. Bước seed `default note presets` thêm 6 ghi chú khi bảng chưa từng có dòng |

Phiên bản (MENU-40, migration `0014`): trigger trong CSDL tăng `catalog_versions.version` **trong cùng transaction** với thay đổi, nên không đường ghi nào quên được. Bảng thực đơn chung (`categories`, `products`, `product_variants`, `modifier_groups`, `modifiers`, `product_modifier_groups`) tăng mọi chi nhánh, mỗi câu lệnh một lần; bảng theo chi nhánh (`branch_products`, `branch_prices`, `branch_modifiers`) tăng đúng chi nhánh đó. Sau khi ghi, service phát `catalog.changed` qua socket (`CatalogEvents`); mất sự kiện chỉ làm POS cập nhật chậm, không làm sai thực đơn. Tạm hết hết hạn theo giờ không đổi `version`: POS tự so `until`.

Tìm kiếm: cột sinh sẵn `name_search = fnb_search_text(name)` (ghép `vi` và `en`, chữ thường, bỏ dấu bằng extension `unaccent`, `đ` → `d`) trên `categories`, `products`, `modifier_groups`, có chỉ mục GIN `gin_trgm_ops` (extension `pg_trgm`); tìm bằng `ILIKE '%…%'` trên chuỗi đã bỏ dấu.

## API

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /categories`, `GET /categories/:id` | `menu.view` ở chi nhánh bất kỳ | Danh sách theo thứ tự hiển thị: mỗi nhóm gốc rồi tới các nhóm con; kèm `productCount` |
| `POST /categories`, `PATCH /categories/:id` | `menu.manage` | Nhóm mới đứng cuối trong cấp của nó; chuyển sang nhóm cha khác thì đứng cuối ở đó. Nhóm cha phải là nhóm gốc, nhóm đã có nhóm con không thành nhóm con (`VALIDATION_FAILED`, `parentId: max_depth`) |
| `PUT /categories/order` | `menu.manage` | `{ parentId, categoryIds }`: phải đủ đúng các nhóm cùng cấp, sai thì `categoryIds: mismatch` (màn hình đã cũ, tải lại) |
| `DELETE /categories/:id` | `menu.manage` | Xoá mềm; nhóm còn món hoặc nhóm con trả `409 CATEGORY_NOT_EMPTY` |
| `GET /products` | `menu.view` ở chi nhánh bất kỳ (có `branchId` thì cần `menu.view` ở chi nhánh đó) | Phân trang; `search` khớp tên vi/en không dấu hoặc mã; `categoryId` gồm cả nhóm con; `status` `active`/`inactive`/`all`; `kind`. Có `branchId` (M2-09): mỗi món kèm `atBranch` (bật/tắt, giá riêng của món và biến thể, dấu tạm hết đang hiệu lực) và lọc được `availability` `available`/`sold_out`/`disabled` |
| `GET /products/:id` | `menu.view` ở chi nhánh bất kỳ | Kèm danh sách biến thể |
| `POST /products`, `PATCH /products/:id` | `menu.manage` | `variants` là **toàn bộ** danh sách: có `id` thì sửa, không có thì thêm, biến thể không còn trong danh sách bị xoá mềm. Quy tắc giá (`checkProductPricing` trong contract, dùng chung cho form Admin) kiểm trên món **sau khi sửa**: món không biến thể cần `price`; món có biến thể lấy giá ở biến thể và `price` lưu null; `open_price` không có giá và biến thể; tối đa một biến thể mặc định, không chọn thì biến thể đầu là mặc định. Mã trùng trả `409 SKU_TAKEN`. Thuế suất riêng gửi bằng `taxRatePercent` (null = theo chi nhánh) |
| `POST /products/:id/duplicate` | `menu.manage` | MENU-16: chép tên, giá, biến thể, nhóm tuỳ chọn; bỏ mã (vì phải duy nhất); bản sao ở trạng thái ngừng bán để không bán trước khi sửa |
| `POST /products/:id/deactivate`, `/activate` | `menu.manage` | MENU-15: ngừng bán vĩnh viễn / bán lại ở mọi chi nhánh |
| `DELETE /products/:id` | `menu.manage` | Xoá mềm món và biến thể; mã được giải phóng |
| `PUT /products/:id/modifier-groups` | `menu.manage` | MENU-23: `{ groupIds }` theo thứ tự; món trả về có `modifierGroupIds` |
| `GET /modifier-groups` | `menu.view` ở chi nhánh bất kỳ | Kèm tuỳ chọn, `isRequired`, `usedByCount` |
| `GET /modifier-groups/:id` | `menu.view` ở chi nhánh bất kỳ | Thêm `usedBy`: các món đang dùng nhóm (MENU-25) |
| `POST /modifier-groups`, `PATCH /modifier-groups/:id` | `menu.manage` | `modifiers` là toàn bộ danh sách (như biến thể). Quy tắc `checkModifierGroup` (contract) kiểm trên nhóm sau khi sửa: `min ≤ max`, `min` không quá số tuỳ chọn, số tuỳ chọn chọn sẵn không quá `max` |
| `DELETE /modifier-groups/:id` | `menu.manage` | Xoá mềm; nhóm còn gán cho món trả `409 MODIFIER_GROUP_IN_USE` |
| `GET /branches/:branchId/menu` | `menu.view` tại chi nhánh | Chỉ những gì chi nhánh làm khác thực đơn chung: món tắt bán, giá riêng của món/biến thể/tuỳ chọn, dấu tạm hết **đang có hiệu lực** (`soldOut: { since, until }`). Không có trong danh sách = bán theo cấu hình chung |
| `PATCH /branches/:branchId/menu` | `menu.price` tại chi nhánh | MENU-30, 31: chỉ gửi mục thay đổi; `price: null` trả về giá chung. Món có biến thể đặt giá ở biến thể (`has_variants`), món `open_price` không có giá (`open_price`) |
| `POST /branches/:branchId/menu/sold-out` | `menu.availability` tại chi nhánh | MENU-24, 32: `{ productIds, modifierIds, until }`; `until` mặc định `next_business_day` (hết hạn lúc bắt đầu ngày kinh doanh sau, theo múi giờ và giờ chốt ngày của chi nhánh), `manual` thì chờ mở tay |
| `POST /branches/:branchId/menu/back-in-stock` | `menu.availability` tại chi nhánh | Mở bán lại ngay |
| `GET /branches/:branchId/menu/version` | `menu.view` tại chi nhánh | `{ branchId, version, updatedAt }`; chi nhánh chưa có thay đổi nào là `0` và `updatedAt: null` |
| `GET /branches/:branchId/menu/snapshot` | `menu.view` tại chi nhánh | MENU-40: toàn bộ thực đơn POS bán ở chi nhánh, đọc trong một transaction `repeatable read` nên luôn khớp `version`. Kèm `notePresets` (ghi chú mẫu đang hiện, theo thứ tự; MENU-26). Chỉ gồm nhóm hiện trên POS (nhóm con cần nhóm cha cũng hiện), món đang bán và bật ở chi nhánh; giá đã áp giá chi nhánh; món có `nameSearch` để POS tìm không dấu khi offline; dấu tạm hết đang hiệu lực kèm `until` để POS tự mở lại; chỉ các nhóm tuỳ chọn có món dùng. Món tự tạm hết khi nhóm bắt buộc hết sạch tuỳ chọn: POS tính (`pos-core`, M3) |
| `GET /note-presets` | `menu.view` ở chi nhánh bất kỳ | MENU-26: mọi ghi chú mẫu còn sống, theo thứ tự |
| `POST /note-presets`, `PATCH /note-presets/:id`, `DELETE /note-presets/:id` | `menu.manage` | Ghi chú mới đứng cuối; `isActive: false` ẩn khỏi POS; xoá mềm (đơn cũ giữ chữ đã ghi). Audit `note_preset.*` |
| `PUT /note-presets/order` | `menu.manage` | `{ presetIds }` phải đủ đúng các ghi chú còn sống, sai thì `presetIds: mismatch` |
| `POST /branches/:branchId/menu/copy` | `menu.price` tại chi nhánh đích **và** `menu.view` tại chi nhánh nguồn | MENU-33: `{ sourceBranchId, prices, isEnabled }` (mặc định chép cả hai). Thay toàn bộ giá riêng và/hoặc trạng thái bật/tắt của chi nhánh đích bằng của chi nhánh nguồn; dấu tạm hết không chép |

## Nhập, xuất Excel (MENU-17, M2-14)

| Việc | Cách làm |
|---|---|
| Endpoint | `GET /menu/export?lang` trả `menu.xlsx`; `POST /menu/import?mode=preview\|apply`, thân là file `.xlsx` thô (`Content-Type` của workbook, tối đa 5 MB: `413 IMPORT_FILE_TOO_LARGE`; không đọc được: `400 IMPORT_FILE_INVALID`; tối đa 2.000 dòng). Cả hai cần `menu.import_export` (DN, cần `menu.manage`); audit `menu.export`, `menu.import` |
| Bố cục file | Một sheet, dòng 1 là tiêu đề (theo ngôn ngữ, chỉ để đọc), từ dòng 2 mỗi dòng một món không biến thể hoặc một biến thể (cột của món lặp lại). Cột theo thứ tự cố định `MENU_EXCEL_COLUMNS`: mã món, tên vi, tên en, nhóm món (tên tiếng Việt), loại (`standard`, `open_price`, `addon`), đơn vị tính, giá, thuế suất riêng (%), đang bán (1/0), tên biến thể vi, tên biến thể en, mã biến thể, giá biến thể, biến thể mặc định (1/0). Nhập đọc theo vị trí cột nên file xuất bằng tiếng Anh nhập lại vẫn đúng |
| Khớp món | Theo mã món; món không có mã thì theo tên tiếng Việt (không phân biệt hoa thường). Khớp thì cập nhật (biến thể giữ id khi trùng mã hoặc tên tiếng Việt; biến thể không còn trong file bị xoá mềm như form món), không khớp thì thêm. Nhóm món theo tên tiếng Việt; tên chưa có thì tạo nhóm gốc mới. Ảnh, mô tả, nhóm tuỳ chọn, giá theo chi nhánh không nằm trong file và không bị đổi |
| Kiểm tra | Mỗi món kiểm bằng `createProductSchema` và `checkProductPricing` như form món; lỗi trả theo cột và quy tắc (`required`, `invalid`, `open_price`, `one_default`). `preview` không ghi gì; `apply` chỉ ghi khi không món nào lỗi, qua `ProductsService`/`CategoriesService` nên giữ phiên bản thực đơn và `catalog.changed` |
| Màn hình | Danh sách món `/products`: nút "Xuất Excel" và "Nhập từ Excel" (chỉ với `menu.import_export`); hộp nhập: chọn file → xem trước (số món thêm, cập nhật, lỗi, nhóm mới, bảng từng món kèm lỗi) → "Nhập vào thực đơn" (khoá khi còn lỗi). Mockup `admin-menu` thêm nút "Nhập từ Excel" trong file của repo |

## Mã quyền

`menu.view`, `menu.manage`, `menu.price`, `menu.availability` (tạm hết, dành cho thu ngân/bếp), `menu.import_export`.

## Màn hình

- Admin: Nhóm món (`/categories`, M2-08; kéo thả trong từng cấp, panel sửa bên phải, ảnh nhóm từ M2-10) · Danh sách món (`/products`, M2-09; trạng thái và giá theo chi nhánh đang làm việc ở thanh trên, thay cho bộ lọc chi nhánh riêng của mockup) · Form món (`/products/new`, `/products/$id`, M2-10: thông tin, loại món, đơn vị tính, thuế suất riêng, ảnh, biến thể, nhóm tuỳ chọn; giá chi nhánh sửa ở màn Giá theo chi nhánh, trạm ở M4; định lượng ở M6-12: khối "Định lượng" cuối form món, lưu riêng, xem 16 mục "Màn hình Admin") · Nhóm tuỳ chọn (`/modifier-groups`, M2-11; bảng và panel sửa bên phải, tạm hết tuỳ chọn theo chi nhánh ở màn Giá theo chi nhánh) · Ghi chú mẫu (`/note-presets`, M3-38: danh sách kéo thả, hộp thêm/sửa tên vi/en và "Hiện trên POS", xoá qua `ConfirmDialog` nguy hiểm; mockup `admin-note-presets`) · Giá theo chi nhánh (`/branch-prices`, M2-12: sửa ở chi nhánh đang làm việc, lưu theo lô; tạm hết món và tuỳ chọn; chi nhánh khác chỉ xem; sao chép từ chi nhánh khác) · Xem trước thực đơn POS (`/menu-preview`, M2-13, MENU-41: snapshot của chi nhánh đang làm việc; chưa có mockup) · Nhập/xuất Excel (nút ở danh sách món, M2-14, mục "Nhập, xuất Excel").
- Ảnh món và ảnh nhóm tải lên qua `POST /media?purpose=menu_image` (cần `menu.manage`); `imageMediaId` của món và nhóm chỉ nhận ảnh có mục đích này, sai thì `VALIDATION_FAILED` (`imageMediaId: not_found`). Ảnh hoá đơn của phiếu nhập dùng mục đích riêng `stock_invoice` (16, M6-13).
- POS: Lưới món theo nhóm · Hộp chọn biến thể và tuỳ chọn (có chip ghi chú mẫu) · Danh sách tạm hết.

## Dữ liệu mẫu

`pnpm db:seed` có bước `sample menu` (M2-16, `apps/api/src/db/seed-menu.ts`): thực đơn mẫu hai ngôn ngữ (Hotdog, Burger, Đồ uống → Trà, Cà phê, Món thêm; 9 món, 4 nhóm tuỳ chọn) để chạy thử và demo. Chỉ tạo khi CSDL chưa từng có nhóm món, không chạy ở production.

## Để sau (GĐ 6)

Combo/set, bảng giá theo kênh bán (tại quán, mang đi, giao hàng), giá theo khung giờ, thực đơn theo lịch (sáng/trưa/tối).

## Câu hỏi mở

- Có món bán theo cân hoặc thời giá không?
- Giá mang đi/giao hàng có khác giá tại quán không? Nếu có thì bảng giá theo kênh cần kéo về GĐ 1.
