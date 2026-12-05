# 16. Kho và định lượng

Giai đoạn: **GĐ 1 (M6) cơ bản**, **GĐ 6 nâng cao** · Module API: `inventory`

## Mục tiêu

Biết tồn kho nguyên liệu theo từng chi nhánh, tự trừ khi bán theo định lượng, tính được giá vốn món và phát hiện thất thoát qua kiểm kê.

## Khái niệm

| Khái niệm | Giải thích |
|---|---|
| Nguyên liệu | Thứ nhập về và tiêu hao: xúc xích, bánh mì, phô mai, ly, ống hút |
| Đơn vị cơ sở | Đơn vị nhỏ nhất dùng để tính tồn: gram, ml, cái |
| Đơn vị quy đổi | Đơn vị mua hàng: thùng = 24 cái, kg = 1000 g |
| Định lượng | Một món/biến thể/tuỳ chọn tiêu hao bao nhiêu nguyên liệu |
| Sổ kho | Bảng ghi mọi biến động tồn, chỉ ghi thêm |

## Chức năng GĐ 1

### Danh mục

| Mã | Chức năng |
|---|---|
| INV-01 | Nguyên liệu: tên, mã, nhóm, đơn vị cơ sở, mức tồn tối thiểu |
| INV-02 | Đơn vị và quy đổi theo từng nguyên liệu |
| INV-03 | Nhà cung cấp: tên, liên hệ, nguyên liệu thường mua, giá gần nhất |
| INV-04 | Kho theo chi nhánh (mặc định mỗi chi nhánh một kho) |

### Định lượng

| Mã | Chức năng |
|---|---|
| INV-10 | Định lượng cho món và từng biến thể |
| INV-11 | Định lượng cho tuỳ chọn (thêm phô mai = +20 g phô mai) |
| INV-12 | Tỷ lệ hao hụt theo nguyên liệu |
| INV-13 | Giá vốn món = tổng định lượng × giá vốn bình quân; hiển thị lãi gộp |
| INV-14 | Món không có định lượng thì không trừ kho, có cảnh báo trong danh sách |

### Phiếu kho

| Mã | Chức năng |
|---|---|
| INV-20 | Phiếu nhập hàng: nhà cung cấp, nguyên liệu, số lượng theo đơn vị mua, đơn giá, chiết khấu, ảnh hoá đơn |
| INV-21 | Trạng thái phiếu: nháp → hoàn tất; hoàn tất mới ghi sổ kho |
| INV-22 | Thanh toán phiếu nhập: trả ngay (ghi sổ quỹ) hoặc đánh dấu "chưa trả" rồi ghi nhận trả sau. GĐ 1 chỉ có cờ đã trả/chưa trả trên từng phiếu; sổ công nợ theo nhà cung cấp là INV-54 |
| INV-23 | Phiếu xuất huỷ: hỏng, hết hạn, đổ vỡ, có lý do |
| INV-24 | Phiếu điều chỉnh tồn |
| INV-25 | Huỷ phiếu đã hoàn tất bằng bút toán đảo |

### Trừ kho khi bán

| Mã | Chức năng |
|---|---|
| INV-30 | Khi đơn thanh toán xong: tính tiêu hao theo định lượng của món, biến thể, tuỳ chọn và ghi sổ kho (chạy qua hàng đợi) |
| INV-31 | Hoàn kho khi hoàn tiền: **quản lý quyết định trên Admin** (D-59), không phải thu ngân trên POS. Chi tiết đơn Admin có nút "Hoàn kho" trên từng lần hoàn chưa hoàn kho; xác nhận thì ghi sổ kho trả lại nguyên liệu của các món trong lần hoàn |
| INV-32 | Món đã gửi bếp rồi huỷ: ghi nhận hao hụt hay không tuỳ lý do huỷ. Lý do hoàn tiền có cờ `returnsToStock` thì máy chủ tự hoàn kho các món bếp chưa làm (D-68, M6-18) |
| INV-33 | Cho phép tồn âm, đánh dấu để kiểm tra |
| INV-34 | Ghi giá vốn vào từng món trong đơn tại thời điểm bán |

### Kiểm kê và theo dõi

| Mã | Chức năng |
|---|---|
| INV-40 | Phiếu kiểm kê: chọn toàn bộ hoặc theo nhóm, nhập số thực tế, hệ thống tính chênh lệch |
| INV-41 | Chốt kiểm kê tạo bút toán điều chỉnh |
| INV-42 | Tồn kho hiện tại theo chi nhánh, giá trị tồn |
| INV-43 | Thẻ kho: lịch sử biến động từng nguyên liệu |
| INV-44 | Cảnh báo tồn dưới mức tối thiểu |
| INV-45 | Báo cáo nhập–xuất–tồn theo kỳ |
| INV-46 | Báo cáo chênh lệch: tiêu hao lý thuyết (theo định lượng) so với thực tế (theo kiểm kê) |

## Chức năng GĐ 6

| Mã | Chức năng |
|---|---|
| INV-50 | Chuyển kho giữa chi nhánh: yêu cầu → xuất → đang chuyển → nhận, xử lý chênh lệch khi nhận |
| INV-51 | Bán thành phẩm: nguyên liệu được chế biến từ nguyên liệu khác (nước sốt, nhân bánh), lệnh sản xuất |
| INV-52 | Bếp trung tâm cấp hàng cho chi nhánh |
| INV-53 | Đơn đặt hàng nhà cung cấp, gợi ý số lượng đặt theo tồn tối thiểu và mức bán |
| INV-54 | Công nợ nhà cung cấp |
| INV-55 | Lô và hạn sử dụng, xuất theo hạn gần nhất |
| INV-56 | Tự tạm hết món khi nguyên liệu chính hết |

## Quy tắc nghiệp vụ

- Tồn kho lưu theo đơn vị cơ sở, số thập phân cố định (3 chữ số).
- Đơn giá vốn theo đơn vị cơ sở là `numeric(18,4)` (ngoại lệ của nguyên tắc tiền số nguyên, 04); giá trị của một biến động = số lượng × đơn giá, làm tròn về đồng.
- Giá vốn tính theo bình quân gia quyền, cập nhật mỗi lần nhập.
- **Nhập khi tồn bằng 0 hoặc âm:** giá bình quân mới = đơn giá của phiếu nhập (không lấy bình quân với số âm). Phần đã xuất âm trước đó giữ giá lúc xuất; không tính lại ngược.
- **Đảo phiếu nhập (INV-25):** ghi biến động ngược theo đơn giá của chính phiếu đó, rồi tính lại giá bình quân từ tồn còn lại; không tính lại giá vốn của đơn đã bán.
- **Giá vốn và định lượng "tại lúc bán":** job trừ kho dùng định lượng có hiệu lực tại `occurred_at` của đơn (định lượng lưu theo phiên bản có ngày hiệu lực) và giá bình quân **tại lúc job chạy**. Đơn offline về muộn vì vậy dùng đúng định lượng lúc bán, còn giá vốn là giá gần nhất; chấp nhận sai số này.
- Người có `inventory.receive` nhập và thấy đơn giá trên phiếu nhập mình lập; `inventory.view_cost` là quyền xem giá vốn bình quân, giá trị tồn và lãi gộp.
- Sổ kho chỉ ghi thêm. Tồn hiện tại là bảng tổng hợp, cập nhật cùng transaction với sổ.
- Mỗi biến động có nguồn gốc: loại chứng từ + id chứng từ.
- Trừ kho idempotent theo id đơn: xử lý lại không trừ hai lần.
- Thay đổi định lượng chỉ áp dụng cho đơn sau thời điểm thay đổi.
- **Hoàn kho khi hoàn tiền (INV-31, D-59, D-68):** POS luôn gửi `returnToStock = false` (thu ngân không chọn); lý do hoàn có cờ `returnsToStock` thì máy chủ tự hoàn kho các món bếp chưa làm (D-68, mục "Hoàn kho và hao hụt khi huỷ món"). Quản lý chọn "Hoàn kho" trên một lần hoàn ở chi tiết đơn Admin. Module `inventory` ghi bảng riêng `refund_stock_returns` (`refund_id` duy nhất, người quyết định, thời điểm) và biến động sổ kho loại `refund_return` với nguồn = phiếu hoàn: số lượng = định lượng có hiệu lực tại `occurred_at` của đơn × số lượng món trong lần hoàn (`refund_items`; hoàn cả đơn = mọi món còn lại lúc hoàn), giá = giá vốn đã ghi trên món lúc bán (INV-34). Idempotent theo id phiếu hoàn: bấm hai lần không cộng hai lần. Không sửa bảng `refunds` của module `payments`; Admin đọc trạng thái hoàn kho từ `inventory`. Ghi audit log `inventory.refund_return`. Quyền: `inventory.adjust` có sẵn (D-59, xác nhận ngày 2026-12-04), không thêm mã riêng; API `@RequirePermission('inventory.adjust')`, nút bọc `<Can permission="inventory.adjust">`.
- Kiểm kê: mỗi dòng lưu số đếm và **tồn sổ sách tại lúc nhập số đếm của dòng đó**. Khi chốt, điều chỉnh = số đếm − tồn sổ sách lúc đếm; biến động ghi sau thời điểm đếm (kể cả đơn offline về muộn) cộng trừ bình thường lên tồn sau điều chỉnh. Nên kiểm kê ngoài giờ bán và sau khi mọi POS đã đồng bộ; màn hình kiểm kê cảnh báo nếu còn thiết bị chưa đồng bộ.

## API nguyên liệu (M6-02)

Module `inventory`, `IngredientsService`. Dữ liệu dùng chung mọi chi nhánh: đọc cần `inventory.view` ở một chi nhánh bất kỳ, sửa cần `inventory.manage_items` (cấp doanh nghiệp).

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /inventory/ingredient-groups` | `inventory.view` | Nhóm kèm số nguyên liệu đang dùng |
| `POST /inventory/ingredient-groups`, `PATCH /:id`, `DELETE /:id` | `inventory.manage_items` | Xoá mềm; nhóm còn nguyên liệu: `409 INGREDIENT_GROUP_IN_USE` |
| `GET /inventory/ingredients?search&groupId&includeInactive` | `inventory.view` | Kèm đơn vị mua và nhà cung cấp thường mua; tìm theo tên không dấu hoặc mã |
| `GET /inventory/ingredients/:id` | `inventory.view` | |
| `POST /inventory/ingredients` | `inventory.manage_items` | `{ code, name, groupId, baseUnit, minStock, note, units: [{ name, factor }] }`; mã viết hoa, trùng: `409 INGREDIENT_CODE_TAKEN` |
| `PATCH /inventory/ingredients/:id` | `inventory.manage_items` | Sửa từng trường, `isActive` để ngừng dùng; `units` gửi lên là danh sách đầy đủ (đơn vị có `id` giữ nguyên, thiếu thì xoá mềm) |

Nguyên liệu không xoá, chỉ ngừng dùng (sổ kho và định lượng cũ còn trỏ tới). Phiếu và định lượng mới chọn nguyên liệu đã ngừng: `409 INGREDIENT_INACTIVE`. Audit: `ingredient.create`, `update`, `ingredient_group.create`, `update`, `delete`.

## API nhà cung cấp và kho (M6-03)

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /inventory/suppliers?includeInactive` | `inventory.view` (chi nhánh bất kỳ) | Kèm nguyên liệu thường mua, ngày và tổng tiền phiếu nhập hoàn tất gần nhất (mọi chi nhánh) |
| `GET /inventory/suppliers/:id` | `inventory.view` | |
| `GET /inventory/suppliers/:id/prices` | `inventory.view` | INV-03 "giá gần nhất": mỗi nguyên liệu một dòng từ phiếu nhập hoàn tất mới nhất (đơn vị mua, hệ số, đơn giá, mã phiếu) |
| `POST /inventory/suppliers`, `PATCH /:id` | `supplier.manage` (DN) | `{ name, contactName, phone, email, address, taxCode, note, ingredientIds }`; `ingredientIds` thay cả danh sách; `isActive: false` để ngừng dùng, không xoá |
| `GET /inventory/warehouses` | `inventory.view` | Kho của chi nhánh trong `X-Branch-Id`; GĐ 1 một kho mặc định, tên `Kho <tên chi nhánh>`, tự tạo lần đầu (`WarehousesService.defaultFor`) |

Tên nhà cung cấp là tên riêng nên lưu một chuỗi, không tách vi/en. Audit: `supplier.create`, `update`.

## Lõi sổ kho và màn tồn kho (M6-04)

`StockLedgerService` là nơi duy nhất ghi `stock_movements` và `stock_levels`. Mỗi phiếu gọi `post(tx, posting)` trong transaction của chính phiếu: với từng dòng, khoá dòng tồn (`SELECT … FOR UPDATE`, theo thứ tự id nguyên liệu để hai phiếu cùng lúc không deadlock), tính bằng `applyStockChange`, thêm một dòng sổ và cập nhật tồn cùng giá bình quân. Phiếu lỗi thì cả sổ lẫn tồn quay lại. Ngày kinh doanh của dòng sổ do người gọi đọc trước khi mở transaction (`businessDate()`).

| Biến động | Đơn giá ghi sổ | Giá bình quân sau |
|---|---|---|
| Vào có đơn giá (nhập, hoàn kho, đảo phiếu xuất) khi tồn ≤ 0 | Đơn giá của dòng | = đơn giá của dòng (không lấy bình quân với số âm) |
| Vào có đơn giá khi tồn > 0 | Đơn giá của dòng | Bình quân gia quyền theo giá trị |
| Ra theo giá bình quân (bán, xuất huỷ, điều chỉnh, kiểm kê) | Giá bình quân hiện tại | Không đổi |
| Vào theo giá bình quân (điều chỉnh tăng) | Giá bình quân hiện tại | Không đổi |
| Ra có đơn giá (đảo phiếu nhập) | Đơn giá của phiếu nhập | Tính lại từ giá trị còn lại nếu tồn sau > 0 và giá trị ≥ 0; ngược lại giữ nguyên |

- Tồn âm được phép (INV-33): dòng sổ làm tồn xuống dưới 0 có `is_negative = true`; màn tồn kho hiện trạng thái `negative`.
- Đảo phiếu (`reverse`): mỗi dòng sổ chưa đảo của chứng từ sinh một dòng `reversal` ngược dấu, đúng đơn giá đã ghi, `reverses_movement_id` trỏ về dòng gốc (chỉ mục duy nhất: mỗi dòng đảo một lần), giữ mã chứng từ gốc.
- Số lượng tính bằng phần nghìn (số nguyên) khi cộng trừ để không lệch số thập phân.

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /inventory/stock?groupId&alertsOnly&branchId` | `inventory.view` (chi nhánh bất kỳ) | Mỗi nguyên liệu kèm tồn ở từng chi nhánh người gọi có `inventory.view` (D-40), hoặc chỉ `branchId`; trạng thái `ok`/`low`/`out`/`negative` so với `min_stock` (INV-44); `avgCost`, `value` là `null` ở chi nhánh không có `inventory.view_cost` |
| `GET /inventory/stock/value` | `inventory.view_cost` | Giá trị tồn của chi nhánh (phần tồn dương × giá bình quân), số nguyên liệu tồn thấp/hết, tồn âm |
| `GET /inventory/stock-card?ingredientId&from&to&groupSales` | `inventory.view` | INV-43 theo ngày kinh doanh: tồn đầu kỳ, các dòng theo thời điểm phát sinh (đơn offline về muộn nằm đúng ngày bán) kèm số dư chạy, tổng nhập/xuất, tồn cuối kỳ, tồn và giá bình quân hiện tại; `groupSales=true` gộp các dòng bán cùng ngày |
| `PUT /inventory/stock/min-stock` | `inventory.receive` hoặc `inventory.manage_items` (D-69) | M6-15 `{ ingredientId, minStock \| null }`: mức tồn tối thiểu của nguyên liệu ở chi nhánh trong `X-Branch-Id`; `null` quay về mức chung của nguyên liệu; nguyên liệu không có `404`; audit `ingredient.branch_min_stock` (trước/sau) |

### Mức tồn tối thiểu theo chi nhánh (M6-15)

Mockup `admin-stock` hiện mức tối thiểu riêng ở từng chi nhánh (cột chi nhánh "tối thiểu N"), nên M6-15 thêm bảng `ingredient_branch_min_stocks` (migration `0026_branch-min-stock`, khoá (`ingredient_id`, `branch_id`)). `ingredients.min_stock` là mức mặc định cho chi nhánh chưa đặt riêng. Mỗi mức tồn trong `GET /inventory/stock` có `minStock` (mức đang áp dụng ở chi nhánh đó) và `isBranchMinStock`; trạng thái `low`/`out` và số đếm của `GET /inventory/stock/value` so với mức đang áp dụng. Đặt mức riêng cần `inventory.receive` ở chi nhánh (thủ kho và quản lý chi nhánh tự đặt điểm đặt hàng của mình) **hoặc** `inventory.manage_items` (người quản lý danh mục nguyên liệu, cấp doanh nghiệp), chủ quán xác nhận ngày 2026-12-05 (D-69). Endpoint khai báo `inventory.view`, service kiểm tra một trong hai quyền.

## API định lượng (M6-05)

`RecipesService`. Định lượng thuộc thực đơn chung: đọc cần `inventory.view` (chi nhánh bất kỳ), lưu cần `inventory.manage_recipes` (DN).

| Quy tắc | Chi tiết |
|---|---|
| Đối tượng | `product` (món), `variant` (biến thể), `modifier` (tuỳ chọn). Bán một dòng: dùng định lượng của biến thể nếu có (và không rỗng), không thì của món; cộng thêm định lượng của từng tuỳ chọn × số lượng tuỳ chọn |
| Phiên bản | Mỗi lần lưu là một phiên bản mới, `effective_from` = lúc lưu; trừ kho dùng phiên bản mới nhất có `effective_from` ≤ thời điểm của đơn. Lưu đúng như phiên bản hiện tại thì không tạo phiên bản. Lưu danh sách rỗng = từ nay không trừ kho cho đối tượng đó |
| Hao hụt (INV-12) | Theo từng dòng định lượng (`waste_percent`, 0–100, hai chữ số thập phân); lượng trừ = số lượng × (1 + hao hụt/100), làm tròn ba chữ số |
| INV-14 | `GET /inventory/recipes`: mỗi món `complete` (món có định lượng, hoặc mọi biến thể có), `partial` (một số biến thể thiếu, kèm `missingVariantIds`), `missing` (bán không trừ kho) |

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /inventory/recipes` | `inventory.view` | Danh sách trạng thái định lượng (INV-14) |
| `GET /inventory/recipes/products/:productId` | `inventory.view` | Định lượng hiện hành của món, từng biến thể và mọi tuỳ chọn trong các nhóm tuỳ chọn của món |
| `GET /inventory/recipes/history?targetType&targetId` | `inventory.view` | Mọi phiên bản, mới trước ("Xem lịch sử phiên bản") |
| `PUT /inventory/recipes` | `inventory.manage_recipes` | `{ targetType, targetId, items: [{ ingredientId, quantity, wastePercent }], note }`; đối tượng không tồn tại: `400 RECIPE_TARGET_INVALID`; nguyên liệu trùng: `400`; audit `recipe.update` (trước/sau) |
| `GET /inventory/recipes/products/:productId/cost` | `inventory.view_cost` | INV-13 tại chi nhánh: giá vốn từng biến thể (hoặc món) theo giá bình quân hiện tại, giá bán chung, tỷ lệ giá vốn, lãi gộp; giá vốn thêm của từng tuỳ chọn; nguyên liệu chưa có giá vốn ở chi nhánh |

## API phiếu nhập (M6-06)

`GoodsReceiptsService`, chi nhánh theo `X-Branch-Id`, kho mặc định của chi nhánh.

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `POST /inventory/goods-receipts` | `inventory.receive` | Tạo nháp, `id` do client sinh (gửi lại trả phiếu đã có); cấp mã `PN-<chi nhánh>-<số>` ngay (D-61). `{ supplierId, supplierInvoiceNumber, invoiceMediaId, receivedAt, note, lines: [{ ingredientId, unitId (null = đơn vị cơ sở), quantity, unitPrice (theo đơn vị mua), discount }] }`; thành tiền dòng = làm tròn(số lượng × đơn giá) − chiết khấu (≥ 0), số lượng cơ sở = số lượng × hệ số |
| `GET /inventory/goods-receipts/:id` | `inventory.view` | Tiền (đơn giá, chiết khấu, thành tiền, tổng) chỉ hiện với `inventory.receive` hoặc `inventory.view_cost`, còn lại `null` |
| `PATCH /inventory/goods-receipts/:id`, `DELETE /:id` | `inventory.receive` | Chỉ phiếu nháp (`409 STOCK_DOCUMENT_NOT_DRAFT`); `lines` thay toàn bộ; xoá là xoá mềm, số đã cấp không dùng lại |
| `POST /inventory/goods-receipts/:id/complete` | `inventory.receive` | INV-21: ghi sổ kho mỗi dòng loại `receipt` với đơn giá vốn = thành tiền ÷ số lượng cơ sở (bốn chữ số), thời điểm = `receivedAt`; phiếu rỗng `400 STOCK_DOCUMENT_EMPTY`. `{ payment: { accountId, note } \| null }`: trả ngay (INV-22) |
| `POST /inventory/goods-receipts/:id/pay` | `inventory.receive` (D-67) | INV-22 trả sau cho phiếu đã hoàn tất chưa trả (`409 GOODS_RECEIPT_ALREADY_PAID`, `409 STOCK_DOCUMENT_NOT_COMPLETED`) |
| `POST /inventory/goods-receipts/:id/reverse` | `inventory.adjust` | INV-25 `{ reason }`: dòng `reversal` đúng đơn giá của phiếu, giá bình quân tính lại từ phần còn lại; phiếu `reversed`; đảo lần hai `409 STOCK_DOCUMENT_ALREADY_REVERSED` |

Ảnh hoá đơn (INV-20, M6-13): tải lên qua `POST /media?purpose=stock_invoice` (cần `inventory.receive`); `invoiceMediaId` chỉ nhận ảnh có mục đích này, sai thì `400 VALIDATION_FAILED` (`invoiceMediaId: not_found`).

Trả tiền nhà cung cấp (trả ngay hoặc trả sau) ghi sổ quỹ qua `CashLedgerService.paySupplier` của module `cash`: một phiếu chi `PC-<chi nhánh>-<số>` một dòng loại `payment`, loại thu chi hệ thống `supplier_payment` ("Trả nhà cung cấp"), từ quỹ `safe` hoặc `bank` của chi nhánh (không dùng két `drawer` của ca; quỹ ngừng dùng `409 CASH_ACCOUNT_INACTIVE`), nguồn = phiếu nhập. Người có `inventory.receive` tự trả được, không cần thêm `cashbook.create` (D-67); phiếu chi và audit vẫn ghi như trên. Quỹ để chọn: `GET /inventory/payment-accounts` (`inventory.receive`, quỹ `safe`/`bank` đang dùng của chi nhánh: id, loại, tên). Đảo phiếu nhập đã trả không tự huỷ phiếu chi: quản lý huỷ phiếu chi ở sổ quỹ nếu nhà cung cấp trả lại tiền. Audit: `goods_receipt.create`, `update`, `delete`, `complete`, `pay`, `reverse`.

## API phiếu xuất huỷ, điều chỉnh và danh sách phiếu (M6-07)

`StockIssuesService`. Phiếu xuất huỷ (`XH`) và điều chỉnh (`DC`) không có nháp: tạo là ghi sổ ngay theo giá bình quân hiện tại, `id` do client sinh (gửi lại trả phiếu đã có, không ghi hai lần).

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `POST /inventory/stock-issues` | `inventory.issue` | INV-23 `{ id, reason: damaged \| expired \| broken \| other, note, lines: [{ ingredientId, quantity > 0, note }] }`; dòng sổ `issue` âm |
| `POST /inventory/stock-adjustments` | `inventory.adjust` | INV-24 `{ id, note (bắt buộc), lines: [{ ingredientId, quantity ≠ 0 (có dấu), note }] }`; dòng sổ `adjustment`, tăng hay giảm đều theo giá bình quân (không đổi giá bình quân) |
| `GET /inventory/stock-issues/:id`, `GET /inventory/stock-adjustments/:id` | `inventory.view` | Giá trị chỉ hiện với `inventory.view_cost` |
| `POST /inventory/stock-issues/:id/reverse` | `inventory.issue` | INV-25 `{ reason }` |
| `POST /inventory/stock-adjustments/:id/reverse` | `inventory.adjust` | INV-25 `{ reason }`, kể cả phiếu `DC` sinh từ kiểm kê |
| `GET /inventory/documents?type&status&unpaidOnly&from&to&page&pageSize` | `inventory.view` | Mockup "Phiếu kho": phiếu nhập (trừ nháp đã xoá), xuất huỷ, điều chỉnh của chi nhánh, mới trước; `from`/`to` là ngày kinh doanh; `unpaidOnly` = phiếu nhập hoàn tất chưa trả; kèm tên người lập, nhà cung cấp, trạng thái trả tiền; `value` là tổng phiếu nhập (với `receive`/`view_cost`) hoặc giá trị có dấu của phiếu xuất/điều chỉnh (với `view_cost`) |

Audit: `stock_issue.create`, `reverse`, `stock_adjustment.create`, `reverse`.

## Trừ kho khi bán (M6-08)

| Bước | Cách làm |
|---|---|
| Kích hoạt | `OrderSettlementService.applyPayment` gọi `OrderStockRelay.paid` khi đơn **lần đầu trả đủ** (`payment_status = paid`, `paid_at` chưa có, đơn chưa huỷ), trong transaction thanh toán; cùng một đường cho request online và lệnh `payment.create` của `/sync/push` (thanh toán offline trừ kho khi đồng bộ). `orders`/`payments` không phụ thuộc `inventory`: module `inventory` đăng ký hook như `OrderKitchenRelay` (M4-08) |
| Hàng đợi | Hook chỉ xếp việc `afterCommit` (sau khi transaction thanh toán commit): job `deduct-sale` trên queue `inventory` của BullMQ, `jobId = deduct-<orderId>`. Lưới an toàn: job lặp `sweep-sales` mỗi 10 phút (`upsertJobScheduler`) xếp lại đơn đã trả trong 7 ngày gần nhất mà chưa có `sale_deductions` (mất job giữa commit và xếp hàng) |
| Idempotent | Job chèn `sale_deductions(order_id)` (khoá chính) `ON CONFLICT DO NOTHING` đầu transaction; không chèn được là đã trừ, không làm gì. Chạy lại, thử lại, sweep hay nhiều job cùng lúc đều chỉ trừ một lần |
| Định lượng | Phiên bản có hiệu lực tại `orders.occurred_at` (lúc tạo đơn trên máy); biến thể dùng định lượng của mình nếu có, không thì của món; tuỳ chọn cộng định lượng × số lượng tuỳ chọn × số lượng món; dòng huỷ trước khi trả (`voided_at`) không trừ. Dòng hoàn tiền sau khi trả vẫn trừ đủ (hoàn kho là quyết định riêng, M6-09) |
| Ghi sổ | Một dòng sổ `sale` mỗi nguyên liệu của đơn, nguồn = đơn, mã = số hoá đơn, thời điểm = `paid_at`, giá bình quân **lúc job chạy** (16); tồn âm được phép và đánh dấu |
| INV-34 | `sale_consumptions`: nguyên liệu và giá vốn từng dòng đơn; `sale_deductions.total_cost`; dòng không có định lượng ghi vào `missing_recipe_item_ids` (INV-14) |

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /inventory/sale-costs/:orderId` | `inventory.view_cost` | Giá vốn của đơn và từng dòng, đã trừ kho chưa, dòng thiếu định lượng (cho chi tiết đơn và báo cáo lãi gộp) |

Job thất bại hết số lần thử nằm trong danh sách lỗi của queue `inventory` (`pnpm --filter @fnb/api cli jobs-failed`); khi còn đó, cùng `jobId` không được xếp lại nên sweep không chạy lại đơn ấy cho tới khi thử lại bằng tay.

## Hoàn kho và hao hụt khi huỷ món (M6-09)

`RefundStockReturnsService` (module `inventory`); chỉ đọc `refunds`, `refund_items` của `payments` và `order_items` của `orders`.

| Quy tắc | Chi tiết |
|---|---|
| Lượng trả lại | Theo `sale_consumptions` của dòng đơn (tức định lượng có hiệu lực lúc tạo đơn, cả tuỳ chọn và hao hụt) × số lượng hoàn ÷ số lượng bán, làm tròn ba chữ số |
| Đơn giá | Giá vốn đã ghi lúc bán (INV-34); dòng sổ `refund_return` vào kho có đơn giá nên giá bình quân tính theo giá trị như phiếu nhập |
| Chưa trừ kho | Nếu job trừ kho của đơn chưa chạy, hoàn kho gọi trừ kho trước (idempotent) rồi mới trả lại |
| Một lần | `refund_stock_returns.refund_id` khoá chính; bấm lần hai trả kết quả cũ, không cộng thêm |
| INV-32 (D-68, M6-18) | Lý do hoàn có cờ `returnsToStock`: job `return-refund` (xếp sau khi commit lần hoàn qua `OrderStockRelay.refunded`, lưới an toàn `sweep-sales`) tự trả lại kho phần các món bếp chưa làm xong (dòng `voided` do lần hoàn; hoàn một phần số lượng của dòng chưa ra món không tính), một lần (`refund_stock_returns` khoá (`refund_id`, `is_automatic`)), audit `inventory.refund_return_auto`, `returned_by` để trống. Lý do không có cờ, hoặc món đã ra: **giữ nguyên lượng đã trừ lúc bán** (hao hụt) trừ khi quản lý bấm "Hoàn kho"; nút chỉ trả các dòng chưa tự hoàn, hết dòng thì `409 REFUND_NOT_RETURNABLE`. Trạng thái `hasUnservedItems` báo cho quản lý lần hoàn có món chưa làm xong để quyết định. Báo cáo chênh lệch (M6-16) tính phần đã trừ của các lần hoàn không hoàn kho là hao hụt khi huỷ món |
| Audit | `inventory.refund_return` (mã phiếu hoàn, giá trị, các dòng, ghi chú) ghi trong cùng transaction |

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /inventory/refund-returns?orderId` | `order.view` | Mỗi lần hoàn của đơn: quản lý đã hoàn kho chưa (`isReturned`), ai, lúc nào, ghi chú, giá trị (chỉ với `inventory.view_cost`); D-68: `isAutoReturned`, `autoReturnedAt`, `autoValue`, `autoReturnedItemIds`, `canReturn` (nút còn dòng để trả); `hasUnservedItems`, nguyên liệu sẽ trả lại theo từng dòng |
| `POST /inventory/refund-returns` | `inventory.adjust` | `{ refundId, note }`; lần hoàn không có dòng món (chỉ phụ thu): `409 REFUND_NOT_RETURNABLE`; lần hoàn của chi nhánh khác: `404` |

Nút "Hoàn kho" trên Admin (chi tiết đơn `/orders/$id`, khối "Hoàn tiền", M6-09 phần B): mỗi lần hoàn có dòng trạng thái kho: "Đã tự hoàn kho (món bếp chưa làm)" khi `isAutoReturned` (D-68), "Đã hoàn kho <giờ>" khi `isReturned`, giá trị khi có `inventory.view_cost`; khi `canReturn` thì gợi ý hao hụt (có món bếp chưa làm, `hasUnservedItems`) và nút "Hoàn kho" bọc `<Can permission="inventory.adjust">`, qua `ConfirmDialog` nguy hiểm có ô ghi chú.

## API kiểm kê (M6-10)

`StockCountsService`, quyền `inventory.count`.

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `POST /inventory/stock-counts` | `inventory.count` | INV-40 `{ id, groupIds (null = mọi nguyên liệu đang dùng), note }`; cấp mã `KK-<chi nhánh>-<số>`; gửi lại cùng id trả phiếu đã có |
| `GET /inventory/stock-counts?status&page&pageSize` | `inventory.view` | Danh sách, số dòng và số dòng đã đếm, mã `DC` khi đã chốt |
| `GET /inventory/stock-counts/:id` | `inventory.view` | Từng dòng: tồn sổ sách lúc đếm, số đếm, chênh lệch, giá trị (chênh lệch × giá bình quân hiện tại, chỉ với `inventory.view_cost`), tồn hiện tại; `pendingDeductionCount` = số đơn đã trả trong 7 ngày chưa trừ kho (cảnh báo "còn dữ liệu chưa xử lý" trước khi chốt) |
| `POST /inventory/stock-counts/:id/counts` | `inventory.count` | `{ items: [{ ingredientId, countedQuantity \| null }] }`; mỗi lần nhập lưu tồn sổ sách đúng lúc đó; `null` xoá số đếm; nguyên liệu ngoài phiếu `400 STOCK_COUNT_ITEM_INVALID` |
| `POST /inventory/stock-counts/:id/close` | `inventory.count` | INV-41 `{ note }`: một phiếu `DC` (`stock_count_id` = phiếu kiểm kê) với `số đếm − tồn lúc đếm` của các dòng đã đếm có chênh lệch, theo giá bình quân; không chênh lệch thì không tạo `DC`; dòng chưa đếm giữ nguyên; chưa đếm dòng nào `400 STOCK_COUNT_EMPTY` |
| `POST /inventory/stock-counts/:id/cancel` | `inventory.count` | Huỷ phiếu đang mở |

Phiếu đã chốt hoặc huỷ: `409 STOCK_COUNT_CLOSED`. Muốn sửa kết quả đã chốt thì đảo phiếu `DC` (M6-07). Cảnh báo thiết bị chưa đồng bộ: server không biết outbox của máy, nên màn kiểm kê dùng `pendingDeductionCount` và hướng dẫn kiểm kê ngoài giờ bán sau khi mọi POS đồng bộ. Audit: `stock_count.create`, `close`, `cancel`.

## Báo cáo kho (M6-16)

`InventoryReportsService`, đọc sổ kho của kho mặc định chi nhánh trong `X-Branch-Id` theo `business_date`; kỳ là các ngày kinh doanh `from`…`to` (tính cả hai đầu, tối đa 366 ngày; `from > to` hoặc dài hơn: `400 VALIDATION_FAILED`). Lọc `groupId` tuỳ chọn. Mỗi báo cáo liệt kê mọi nguyên liệu đang dùng (kể cả số 0) và nguyên liệu đã ngừng nhưng có số liệu, theo mã. Giá trị lấy từ cột `value` có dấu của sổ kho, chỉ hiện với `inventory.view_cost` (không có thì `null`, cả dòng tổng). Quyền xem là `report.inventory` từ M7-01 (06 đã khai báo mã này; trước đó tạm dùng `inventory.view`): Quản lý, Kho, Kế toán; bếp không còn thấy màn này.

| Endpoint | Quyền | Ghi chú |
|---|---|---|
| `GET /inventory/reports/stock-movements?from&to&groupId` | `inventory.view` | INV-45 nhập–xuất–tồn |
| `GET /inventory/reports/consumption-variance?from&to&groupId` | `inventory.view` | INV-46 chênh lệch tiêu hao |

| Cột INV-45 | Cách tính |
|---|---|
| Tồn đầu | Tổng số lượng (và giá trị) các dòng sổ trước `from` |
| Nhập, Hoàn kho | Dòng `receipt`, `refund_return` trong kỳ |
| Bán, Xuất huỷ | Dòng `sale`, `issue` trong kỳ, ghi số dương |
| Điều chỉnh, Đảo | Dòng `adjustment` (tay và kiểm kê), `reversal`, có dấu |
| Vào / Ra | Tổng các dòng dương / âm trong kỳ (ra ghi số dương) |
| Tồn cuối | Tồn đầu + vào − ra (giá trị tương tự) |

| Cột INV-46 | Cách tính |
|---|---|
| Lý thuyết | Tiêu hao theo định lượng của dòng `sale` trong kỳ, trừ phần các lần hoàn tiền **có ngày kinh doanh trong kỳ** đã dùng (`sale_consumptions` × số lượng hoàn ÷ số lượng bán, như hoàn kho M6-09), dù có hoàn kho hay không. Hoàn tiền tính theo ngày hoàn như doanh thu (17), không theo ngày của dòng `refund_return` |
| Hao hụt do hoàn | INV-32: phần đã dùng của các lần hoàn trong kỳ chưa hoàn kho |
| Xuất huỷ | Dòng sổ của phiếu `XH` (cả dòng đảo của chúng), ghi số dương |
| Chênh lệch kiểm kê | Dòng sổ của phiếu `DC` sinh từ kiểm kê (`stock_count_id`), cả dòng đảo, có dấu; âm là thiếu |
| Thực tế | Lý thuyết + hao hụt do hoàn + xuất huỷ − chênh lệch kiểm kê |
| Chênh lệch, % | Thực tế − lý thuyết; % = chênh lệch ÷ lý thuyết, một chữ số thập phân, `null` khi lý thuyết bằng 0 |

Báo cáo INV-46 kèm `countCodes`: mã `KK` của các phiếu kiểm kê chốt trong kỳ (theo ngày kinh doanh của lúc chốt). Test `inventory-reports.int.test.ts`; luồng đầu–cuối M6-17 (nhập hai giá, bán có biến thể và tuỳ chọn trừ một lần, kiểm kê, thẻ kho khớp báo cáo) ở `inventory-flow.int.test.ts`.

## Việc cho phần B (Admin)

API phía server cho M6-11 → M6-16 đã có ở các mục trên, kể cả mức tồn tối thiểu theo chi nhánh (M6-15) và hai báo cáo kho (M6-16, mục "Báo cáo kho"); client `@fnb/api-client` (hàm gọi và hook Query) của các endpoint kho làm cùng màn hình ở phần B.

## Mã chứng từ kho (D-61)

Phiếu kho dùng mã theo chi nhánh như chứng từ tiền (D-58, 12 mục "Mã chứng từ"): `<tiền tố>-<mã chi nhánh>-<số>`, số đệm tối thiểu 4 chữ số, đếm riêng theo chi nhánh và loại trong `document_counters` (module `branches`, `DocumentNumbersService.next` trong transaction tạo phiếu). Không dùng dạng ngày + số (`PN-2611-03`).

| Phiếu | Tiền tố | Ví dụ | Cấp khi |
|---|---|---|---|
| Phiếu nhập (INV-20) | `PN` | `PN-Q1-0012` | Tạo phiếu, kể cả nháp |
| Phiếu xuất huỷ (INV-23) | `XH` | `XH-Q1-0003` | Tạo phiếu |
| Phiếu điều chỉnh (INV-24, INV-41) | `DC` | `DC-Q1-0003` | Tạo phiếu; chốt kiểm kê tạo một phiếu `DC` |
| Phiếu kiểm kê (INV-40) | `KK` | `KK-Q1-0004` | Tạo phiếu |

Phiếu nháp bị xoá vẫn giữ số đã cấp (số không dùng lại). Đảo phiếu (INV-25) không cấp mã mới: dòng đảo hiện mã của phiếu bị đảo. Thêm các loại `goods_receipt`, `stock_issue`, `stock_adjustment`, `stock_count` vào `DOCUMENT_CODE_PREFIXES` của contract khi làm M6. Mockup `admin-stock-docs`, `admin-stock-in`, `admin-stocktake`, `admin-stock-card` đã đổi theo dạng này.

## Dữ liệu chính

Module `inventory` (`apps/api/src/modules/inventory/schema.ts`, migration `0025_inventory`, M6-01):

| Bảng | Nội dung |
|---|---|
| `ingredient_groups` | Nhóm nguyên liệu dùng chung (tên hai ngôn ngữ), để lọc và kiểm kê theo nhóm |
| `ingredients` | `code` duy nhất (`NL-001`), `name` và `base_unit` hai ngôn ngữ, `group_id`, `min_stock`, `is_active`; dùng chung mọi chi nhánh |
| `ingredient_units` | Đơn vị mua của từng nguyên liệu: `name` hai ngôn ngữ, `factor` = số đơn vị cơ sở trong một đơn vị; xoá mềm để phiếu cũ vẫn đọc được |
| `suppliers`, `supplier_ingredients` | Nhà cung cấp (tên riêng, một chuỗi) và nguyên liệu thường mua |
| `warehouses` | Kho theo chi nhánh; GĐ 1 mỗi chi nhánh một kho mặc định (`is_default`, duy nhất theo chi nhánh), tự tạo khi dùng lần đầu |
| `ingredient_branch_min_stocks` | Mức tồn tối thiểu riêng của nguyên liệu ở từng chi nhánh (M6-15); không có dòng thì dùng `ingredients.min_stock` |
| `stock_levels` | Tồn và giá vốn bình quân theo (kho, nguyên liệu); chỉ đổi cùng transaction với một dòng sổ kho |
| `stock_movements` | Sổ kho, **trigger chỉ ghi thêm**: `kind` (`receipt`, `sale`, `issue`, `adjustment`, `refund_return`, `reversal`), `quantity` có dấu, `unit_cost`, `value` (đồng, có dấu), `balance_after`, `avg_cost_after`, `is_negative` (INV-33), nguồn `source_type` + `source_id` (+ `source_line_id`, `source_code`), `reverses_movement_id` (mỗi dòng đảo tối đa một lần), `business_date`, `occurred_at` |
| `recipes`, `recipe_items` | Định lượng theo phiên bản: `target_type` (`product`, `variant`, `modifier`) + `target_id`, `version`, `effective_from`; dòng có `quantity` (đơn vị cơ sở) và `waste_percent` (INV-12) |
| `goods_receipts`, `goods_receipt_items` | Phiếu nhập `PN`: trạng thái `draft`/`completed`/`reversed`, cờ trả tiền `unpaid`/`paid` kèm quỹ và phiếu chi; dòng giữ đơn vị mua, hệ số quy đổi, số lượng mua, số lượng cơ sở, đơn giá, chiết khấu, thành tiền |
| `stock_issues`, `stock_issue_items` | Phiếu xuất huỷ `XH` (`kind = issue`, lý do `damaged`/`expired`/`broken`/`other`) và phiếu điều chỉnh `DC` (`kind = adjustment`, có `stock_count_id` khi sinh từ kiểm kê); ghi sổ ngay khi tạo, trạng thái `completed`/`reversed` |
| `stock_counts`, `stock_count_items` | Phiếu kiểm kê `KK`: phạm vi `group_ids` (null = tất cả), mỗi dòng giữ `book_quantity` lúc nhập số đếm và `counted_quantity` |
| `sale_deductions` | Một dòng mỗi đơn đã trừ kho (khoá idempotent của INV-30), tổng giá vốn `total_cost`, các dòng đơn chưa có định lượng (INV-14) |
| `sale_consumptions` | Nguyên liệu từng dòng đơn đã dùng, giá vốn lúc bán (INV-34) |
| `refund_stock_returns` | Lần hoàn đã hoàn kho (D-59, D-68), khoá (`refund_id`, `is_automatic`): tối đa một lần tự hoàn theo lý do và một lần quản lý hoàn phần còn lại (migration `0027_refund-auto-return`) |

Đơn vị và độ chính xác: số lượng luôn tính theo đơn vị cơ sở, `numeric(18,3)` (đọc ghi trong code là số, contract kiểm tra tối đa ba chữ số thập phân, `quantitySchema`); đơn giá vốn `numeric(18,4)`; giá trị một dòng sổ = số lượng × đơn giá làm tròn về đồng. Tiền trên phiếu nhập (đơn giá theo đơn vị mua, chiết khấu, thành tiền) là số nguyên VND.

## Mã quyền

`inventory.view`, `inventory.manage_items`, `inventory.manage_recipes`, `inventory.receive`, `inventory.issue`, `inventory.adjust`, `inventory.count`, `inventory.view_cost`, `supplier.manage`.

## Màn hình Admin

Nguyên liệu · Nhà cung cấp · Định lượng (theo món) · Phiếu nhập · Phiếu xuất huỷ · Kiểm kê · Tồn kho · Thẻ kho · Báo cáo kho. Menu trái có nhóm **Kho**; mỗi mục cần `inventory.view`.

| Màn | Route | Mockup | Ghi chú |
|---|---|---|---|
| Nguyên liệu và nhà cung cấp (M6-11) | `/ingredients`, `?tab=suppliers` | `admin-ingredients` | Giá vốn bình quân là của chi nhánh đang làm việc, tồn cộng các chi nhánh được xem, trạng thái lấy chi nhánh xấu nhất. Thêm/sửa nguyên liệu, đơn vị mua, nhóm (`inventory.manage_items`); nhà cung cấp (`supplier.manage`); "Giá gần nhất" theo `GET /inventory/suppliers/:id/prices`. Chưa có "Nhập từ Excel" (chờ thư viện Excel như M2-14) |
| Định lượng (M6-12) | `/recipes?product=&missing=`; khối "Định lượng" cuối form món `/products/$id` | `admin-recipes`, `admin-menu-edit` | Danh sách món kèm trạng thái INV-14 (Đủ, Thiếu một phần, Chưa có), lọc "Chỉ món thiếu định lượng"; trình sửa chung cho món, biến thể, tuỳ chọn: dòng nguyên liệu, số lượng theo đơn vị cơ sở, hao hụt %, giá vốn bình quân và thành tiền ước tính (chỉ `inventory.view_cost`), ghi chú phiên bản, lịch sử phiên bản; bảng giá vốn và lãi gộp từ `GET .../cost`. Lưu cần `inventory.manage_recipes`, thiếu thì chỉ xem |
| Phiếu kho (M6-13) | `/stock-documents?type&status&unpaid&from&to&page`; phiếu nhập `/stock-documents/receipts/new`, `/stock-documents/receipts/$id` | `admin-stock-docs`, `admin-stock-in` | Danh sách phiếu của chi nhánh đang làm việc, mặc định 30 ngày kinh doanh gần nhất, tab theo loại, lọc trạng thái và "Chưa trả nhà cung cấp"; bấm mã phiếu nhập mở trang phiếu, mã `XH`/`DC` mở hộp chi tiết có "Đảo phiếu" (`ConfirmDialog` nguy hiểm, bắt buộc lý do). Phiếu nhập nháp: nhà cung cấp, ngày nhập (giờ của quán), số và ảnh hoá đơn, dòng theo đơn vị mua (quy đổi, đơn giá, chiết khấu, thành tiền xem trước), trả ngay từ quỹ két/ngân hàng (D-67: chỉ cần `inventory.receive`) hoặc chưa trả, lưu nháp, xoá nháp, "Hoàn tất và ghi sổ" qua xác nhận. Phiếu đã ghi sổ chỉ xem, có "Trả nhà cung cấp" và "Đảo phiếu" (`inventory.adjust`). Phiếu xuất huỷ (`inventory.issue`) và điều chỉnh (`inventory.adjust`) tạo trong hộp thoại, ghi sổ ngay |
| Kiểm kê (M6-14) | `/stocktakes?status&page`, `/stocktakes/$id` | `admin-stocktake` (màn đếm; danh sách chưa có mockup, theo mẫu danh sách chuẩn) | Tạo phiếu `KK` theo toàn bộ hoặc nhóm (`inventory.count`), có nhắc kiểm kê sau khi mọi POS đồng bộ; màn đếm: tồn sổ sách lúc đếm, ô số đếm theo đơn vị cơ sở (lưu theo lô bằng "Lưu số đếm"), chênh lệch, giá trị (chỉ `inventory.view_cost`), kết quả Khớp/Thiếu/Dư/Chưa đếm, giờ đếm; số liệu đã đếm, dòng chênh lệch, giá trị chênh lệch; cảnh báo `pendingDeductionCount` > 0. "Chốt kiểm kê" (khoá khi còn số đếm chưa lưu) qua `ConfirmDialog` nguy hiểm có ô ghi chú điều chỉnh, tạo một phiếu `DC`; "Huỷ phiếu" qua `ConfirmDialog` nguy hiểm |
| Tồn kho, thẻ kho (M6-15) | `/stock?group&alerts`, `/stock/card?ingredient&from&to&group` | `admin-stock`, `admin-stock-card` | Một cột mỗi chi nhánh người dùng được xem (D-40): tồn, trạng thái, "tối thiểu N" theo mức của chi nhánh; mức của chi nhánh đang làm việc bấm để sửa (`inventory.receive` hoặc `inventory.manage_items`, D-69, `PUT /inventory/stock/min-stock`, "Dùng mức mặc định" trả về mức của nguyên liệu). Giá vốn BQ, giá trị tồn là của chi nhánh đang làm việc (chỉ `inventory.view_cost`); thẻ số liệu: giá trị tồn các chi nhánh được xem, số nguyên liệu dưới mức tối thiểu, tồn âm, món chưa có định lượng; lọc nhóm và "Có cảnh báo" (INV-44). Thẻ kho: chọn nguyên liệu, kỳ theo ngày kinh doanh (mặc định 7 ngày), "Gộp dòng bán theo ngày", tồn đầu/nhập/bán/huỷ-đảo-điều chỉnh/tồn cuối, các dòng có số dư chạy, đơn giá và giá trị (chỉ `inventory.view_cost`). Màn Nguyên liệu mở thẻ kho và tồn kho từ đây |
| Báo cáo kho (M6-16; `report.inventory` từ M7-01) | `/stock-reports?tab=movements\|variance&from&to&group` | Chưa có artboard; dựng theo mẫu danh sách chuẩn | Hai tab: Nhập–xuất–tồn (tồn đầu, nhập, hoàn kho, bán, xuất huỷ, điều chỉnh và đảo, tổng vào/ra, tồn cuối; giá trị cuối và thẻ tổng giá trị chỉ với `inventory.view_cost`) và Chênh lệch tiêu hao (lý thuyết, hao hụt do hoàn, xuất huỷ, chênh lệch kiểm kê, thực tế, chênh lệch và %, giá trị chênh lệch; dòng ghi mã các phiếu kiểm kê chốt trong kỳ hoặc cảnh báo khi chưa có). Kỳ mặc định 30 ngày kinh doanh, lọc nhóm. Màn Tồn kho có nút "Báo cáo nhập–xuất–tồn" mở màn này. "Xuất Excel" từ M7-06 (`report.export`, `GET /reports/export?report=stock-movements\|consumption-variance`) |

## Câu hỏi mở

- Có bán thành phẩm tự làm (sốt, nhân) cần quản lý ngay từ GĐ 1 không?
- Chi nhánh tự nhập hàng, hay có kho tổng cấp phát?
