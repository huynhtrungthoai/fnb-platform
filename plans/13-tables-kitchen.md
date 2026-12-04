# 13. Bếp (KDS) và bàn

Giai đoạn: **GĐ 1 (M4)** · Module API: `tables`, `kitchen`, `realtime`

**Cách nhận phiếu (D-63):** bếp dùng cả phiếu in và màn hình bếp; mỗi trạm chọn nhận bằng máy in, màn hình, hoặc cả hai. Phiếu in được ưu tiên làm trước. Phiếu in ra từ máy POS thu tiền (chạy cả khi mất mạng); màn hình bếp là route `/kitchen` của `apps/pos`.

**Phạm vi GĐ 1 (D-26):** quán gọi món tại quầy và thanh toán ngay, nên M4 **chỉ làm phần bếp** (KDS-01 → KDS-27). Toàn bộ phần bàn (TABLE-01 → TABLE-19) **hoãn sang GĐ 6** (EXT-47); đặc tả giữ lại dưới đây để dùng khi cần. Phiếu chế biến hiện **số thứ tự gọi món** (12: POS-09) thay cho tên bàn.

## Mục tiêu

Bếp và bar nhận đúng món của mình ngay khi đơn thanh toán xong, theo thứ tự, không sót; món xong thì quầy biết để gọi số. (Hoãn: phục vụ tại bàn, nhìn sơ đồ biết bàn nào trống, bàn nào đang chờ món.)

## Chức năng

### Khu vực và bàn (hoãn, EXT-47)

| Mã | Chức năng |
|---|---|
| TABLE-01 | Tạo khu vực theo chi nhánh (Tầng 1, Sân vườn, Phòng lạnh) |
| TABLE-02 | Tạo bàn: tên/số, sức chứa, khu vực; tạo hàng loạt (Bàn 1–20) |
| TABLE-03 | Sắp xếp sơ đồ bàn bằng kéo thả trên lưới |
| TABLE-04 | Tạo mã QR cho từng bàn (dùng cho khách tự gọi món ở GĐ 3) |
| TABLE-05 | Tạm khoá bàn (hỏng, giữ chỗ) |

### Thao tác bàn trên POS (hoãn, EXT-47)

| Mã | Chức năng |
|---|---|
| TABLE-10 | Sơ đồ bàn realtime: trống, có khách, chờ món, đã ra đủ, yêu cầu thanh toán, đã đặt trước |
| TABLE-11 | Hiển thị trên bàn: số khách, thời gian ngồi, tổng tiền tạm tính |
| TABLE-12 | Mở bàn, gọi món, gọi thêm nhiều đợt |
| TABLE-13 | Chuyển bàn |
| TABLE-14 | Gộp bàn (gộp đơn) |
| TABLE-15 | Tách đơn: chuyển một số món sang đơn/bàn khác |
| TABLE-16 | Tách thanh toán: chia đều theo số người hoặc theo món |
| TABLE-17 | Chuyển món giữa các bàn |
| TABLE-18 | Khoá đơn khi một máy đang thao tác, tránh hai máy sửa cùng lúc. Khoá tự hết sau 60 giây không có thao tác; người có `table.operate` giành lại khoá được, máy kia nhận thông báo |
| TABLE-19 | Tách bàn đã gộp: chọn món về lại từng bàn, hoặc trả các bàn phụ về trống |

### Trạm chế biến

| Mã | Chức năng |
|---|---|
| KDS-01 | Tạo trạm theo chi nhánh: Bếp nóng, Bếp nguội, Bar |
| KDS-02 | Định tuyến: món → trạm (theo món, mặc định theo nhóm món) |
| KDS-03 | Mỗi trạm chọn nhận phiếu bằng máy in, màn hình, hoặc cả hai |

### Phiếu chế biến

| Mã | Chức năng |
|---|---|
| KDS-10 | Gửi bếp tự động khi đơn thanh toán xong: tách món của đơn thành phiếu theo trạm |
| KDS-11 | In phiếu chế biến: số thứ tự, loại đơn (ăn tại quán/mang đi/giao), giờ gọi, món, tuỳ chọn, ghi chú in đậm |
| KDS-12 | Đánh dấu ưu tiên, gọi gấp, "ra món sau" |
| KDS-13 | In phiếu huỷ khi món đã gửi bị huỷ |
| KDS-14 | In lại phiếu |

### Màn hình bếp

| Mã | Chức năng |
|---|---|
| KDS-20 | Hiển thị phiếu theo thứ tự thời gian, lọc theo trạm |
| KDS-21 | Đổi trạng thái theo món hoặc cả phiếu: chờ → đang làm → xong |
| KDS-22 | Cảnh báo màu khi phiếu quá thời gian (cấu hình theo trạm) |
| KDS-23 | Chế độ xem gộp: tổng số lượng từng món đang chờ |
| KDS-24 | Đơn xong đủ món thì POS ở quầy nhận thông báo kèm số thứ tự để gọi khách |
| KDS-25 | Xem lại phiếu đã xong, hoàn tác |
| KDS-26 | Bếp báo tạm hết món ngay trên màn hình |
| KDS-27 | Âm báo khi có phiếu mới |

## Trạm và định tuyến (M4-07)

| Phần | Cách làm |
|---|---|
| Trạm (KDS-01, 03) | Theo chi nhánh; tên `{vi,en}`, cách nhận phiếu `printer`/`screen`/`both` (mặc định `both`, D-63), "sắp quá giờ" và "quá giờ" tính bằng phút (mặc định 8 và 12, `warn ≤ overdue`), thứ tự, đang dùng. Trạm thêm sau đứng cuối. Xoá là xoá mềm và bỏ luôn định tuyến về trạm đó |
| Định tuyến (KDS-02) | Món đi về trạm của **chính món** nếu có, không thì trạm của **nhóm món**, không thì trạm của **nhóm cha**. Trạm ngừng dùng không nhận gì. Món không có định tuyến nào **không xuống bếp** (nước đóng chai); màn Admin cảnh báo nhóm món chưa có trạm. Một món chỉ về một trạm. Thực đơn chưa có combo nên không có dòng "tách theo món trong combo" của mockup |
| Logic dùng chung | `createKitchenRouter(routing, { categoryOf, parentOf })` và `splitByStation(lines, router)` trong `pos-core` (`src/kitchen/routing.ts`): POS chia phiếu để in, server chia phiếu để lưu, cùng một luật |
| API | `GET /kitchen/routing` (`kitchen.view`): trạm còn sống và định tuyến của chi nhánh trong `X-Branch-Id`. `POST /kitchen/stations`, `PATCH /kitchen/stations/:id`, `DELETE /kitchen/stations/:id`, `PUT /kitchen/routes` (thay toàn bộ định tuyến, mỗi nhóm món/món tối đa một lần) cần `kitchen.manage_stations`; audit `kitchen_station.create/update/delete`, `kitchen_routing.update` |
| Snapshot | `GET /sync/snapshot` có `kitchen: { stations, routes }`: trạm đang dùng và định tuyến về chúng, để POS chia và in phiếu cả khi mất mạng (D-63) |
| Client | `useKitchenRouting`, `useCreateKitchenStation`, `useUpdateKitchenStation`, `useDeleteKitchenStation`, `useReplaceKitchenRoutes` (`packages/api-client/src/kitchen`) |

## Gửi bếp và phiếu huỷ (M4-08)

| Phần | Cách làm |
|---|---|
| Khi nào gửi (KDS-10) | Đơn trả đủ tiền thì `OrderSettlementService.applyPayment` chuyển đơn sang `sent`, món `pending` sang `sent` và, **trong cùng transaction**, module `kitchen` tạo phiếu: mỗi trạm một phiếu `order` (trạng thái `waiting`) với các món về trạm đó, chép tên, biến thể, tuỳ chọn, ghi chú, số lượng, số thứ tự, loại đơn; `sent_at` = giờ thanh toán trên máy. Đơn trả một phần chưa có phiếu. Gửi lại cùng lệnh không tạo thêm phiếu |
| Ranh giới module | `orders` không phụ thuộc `kitchen`: `OrderKitchenRelay` (module `orders`) nhận hai hook `sent` và `takenBack` mà `KitchenModule` đăng ký lúc khởi động; mỗi module chỉ ghi bảng của mình. Sự kiện realtime gửi **sau khi commit** (`afterCommit` của `CommandContext`, chạy trong `OrdersService.publish`) để màn hình tải lại là thấy phiếu |
| Phiếu POS đã in (D-63) | Thanh toán có thể mang `kitchenTickets: [{ id, stationId, itemIds }]`: cách máy thu tiền đã chia và in (kể cả offline). Server giữ nguyên cách chia và id đó nếu mọi trạm còn sống ở chi nhánh, mọi món thuộc phần vừa gửi và không món nào nằm ở hai phiếu; không thì tự chia bằng định tuyến hiện tại (`createKitchenRouter`). Nhờ vậy phiếu in và màn hình bếp là một |
| Đơn trả offline | Máy chia và in ngay bằng định tuyến trong snapshot; phiếu trên server tạo khi lệnh `payment.create` lên tới `/sync/push` (kèm `kitchenTickets` của máy), màn hình bếp chỉ thấy phiếu từ lúc đó (đã ghi ở quy tắc mất mạng) |
| Ưu tiên (KDS-12) | `POST /kitchen/orders/:orderId/priority { priority: normal \| rush \| later }` (`order.create`: người bán đánh dấu theo yêu cầu khách) đổi mọi phiếu đang mở của đơn; `404` khi đơn không còn phiếu mở |
| Phiếu huỷ (KDS-13) | Theo D-26 món đã gửi bếp chỉ bị lấy lại bằng **hoàn tiền**. Khi hoàn món (cả đơn hoặc từng món), phần chưa làm xong (`waiting`/`preparing`) được huỷ trên phiếu gốc (`cancelled_quantity`, hết thì món `cancelled`, hết món thì phiếu `cancelled`) và trạm nhận một phiếu `void` (`voids_ticket_id` trỏ phiếu gốc, trạng thái `done`, dòng `cancelled` ghi số lượng huỷ). Món đã xong không sinh phiếu huỷ. `POST /orders/:id/items/:itemId/void` chỉ dùng cho chế độ trả sau (EXT-47) nên chưa sinh phiếu huỷ |
| Xem phiếu | `GET /kitchen/tickets?state=open\|done\|all&stationId=&orderId=&since=` (`kitchen.view`): `open` = phiếu `order` đang chờ hoặc đang làm, cũ trước; `done` = phiếu đã xong, mới trước, từ `since`; `all` gồm cả phiếu huỷ |
| Realtime | `ticket.created { ticketId, stationId, orderId, kind }`, `ticket.updated { ticketId, stationId, orderId }` (khai báo ở `REALTIME_EVENT_SCHEMAS`) |

## Admin: Trạm và định tuyến (M4-11)

Route `/kitchen-stations` (TD4, mockup `admin-stations`), mục "Trạm chế biến" trong nhóm Thực đơn, mở với `kitchen.view`; sửa cần `kitchen.manage_stations` (không có thì chỉ xem và có dòng nhắc).

| Phần | Cách làm |
|---|---|
| Thẻ trạm | Tên, số món đang về trạm (tính bằng `createKitchenRouter` trên bản nháp), "Ngừng dùng" khi tắt, cách nhận phiếu bằng `SegmentedControl` (đổi là lưu ngay, có toast), hai mốc phút; trạm chỉ nhận bằng màn hình có cảnh báo nên gắn máy in dự phòng (quy tắc mất mạng). Sửa tên, phút, đang dùng trong hộp `StationDialog`; xoá qua `ConfirmDialog` nguy hiểm |
| Định tuyến | `DataTable` liệt kê nhóm món, nhóm con và món của thực đơn chi nhánh (`useMenuSnapshot`); mỗi dòng một `Select`: nhóm món chọn trạm hoặc "Không xuống bếp", nhóm con "Theo nhóm cha", món "Theo nhóm món"; cột "Món đi về" cho kết quả thực tế; huy hiệu "Món chưa về trạm nào: n". Nút "Lưu định tuyến" gửi `PUT /kitchen/routes` cả bảng, "Huỷ thay đổi" bỏ bản nháp |
| Khác mockup | Chi nhánh là chi nhánh đang làm việc ở thanh trên (không có tab chi nhánh riêng); không có danh sách thiết bị/máy in của trạm vì việc gắn máy in với thiết bị chưa đồng bộ lên server (18, `device_printers`), thẻ ghi "Máy in của trạm gắn trên từng máy POS"; mốc phút sửa trong hộp thoại thay cho ô số trên thẻ; không có dòng combo (chưa có combo) |

## In phiếu chế biến và phiếu huỷ (M4-14)

Phiếu in đi từ **máy POS thu tiền**, qua hàng đợi in, có mạng hay không (D-63). Chi tiết mẫu in, máy in theo trạm và máy dự phòng: 18 mục "`PrintDocument` trong `pos-core`" và "POS web".

| Tình huống | Phiếu giấy | Màn hình bếp |
|---|---|---|
| Có mạng, trạm `printer` | In ra máy của trạm (không có thì máy dự phòng) | Không hiện |
| Có mạng, trạm `screen` | Không in | Nhận ngay (`ticket.created`) |
| Có mạng, trạm `both` | In | Nhận ngay |
| Mất mạng, trạm `printer`/`both` | In như trên | Nhận khi lệnh thanh toán lên server |
| Mất mạng, trạm `screen` | In ra **máy dự phòng của trạm** nếu có; không có thì cảnh báo thu ngân | Nhận khi lệnh thanh toán lên server |

Đường truyền LAN/Bluetooth thật chờ spike M3-00; tới lúc đó phiếu đi qua máy in "Xem trước trên màn hình".

## Trạng thái phiếu và gọi số (M4-09)

| Phần | Cách làm |
|---|---|
| Đổi trạng thái (KDS-21) | `POST /kitchen/tickets/:id/start` (món `waiting` → `preparing`), `POST /kitchen/tickets/:id/done` (mọi món còn làm → `done`), `POST /kitchen/tickets/:id/items/:itemId/status { status }` (một món), cần `kitchen.update` (QL, Bếp). Chỉ phiếu `order` đang mở (`409 TICKET_NOT_OPEN`). Trạng thái phiếu suy từ món (`ticketStatusOf`); ghi `started_at`, `done_at`, `done_by`. Món của đơn đi theo: `waiting`→`sent`, `preparing`→`preparing`, `done`→`ready` (`OrderServingService.setKitchenProgress`, module `orders`) |
| Báo quầy (KDS-24) | Khi mọi phiếu của đơn ở trạm **có dùng màn hình** (`screen`/`both`) đã xong: sự kiện `order.ready { orderId, queueNumber, queuePrefix }` sau commit và dòng lịch sử `ready`. Trạm chỉ in giấy không được chờ (không ai bấm xong ở đó); đơn chỉ có trạm in giấy thì không tự "xong", quầy giao tay |
| Giao cho khách | `POST /orders/:id/hand-over` (`order.create`): món còn ở bếp → `served`, đơn `sent` → `served` → `completed` (đã trả đủ), lịch sử `handed_over`; phiếu còn mở (trạm in giấy) đóng thành `done`. Đơn không ở bếp: `409 ORDER_NOT_IN_KITCHEN` |
| Bảng quầy | `GET /kitchen/pickup` (`kitchen.view`): đơn `sent` thanh toán trong 18 giờ qua; mỗi đơn có trạng thái `waiting`/`preparing`/`ready`, số món xong/tổng (chỉ trạm có màn hình), `overdueAt` (giờ gửi + số phút "quá giờ" nhỏ nhất của các trạm), ưu tiên cao nhất, danh sách món; đơn `ready` trước (theo giờ xong), còn lại theo giờ gửi; `handedOverToday` |
| POS "Gọi số" | Route `/pickup` (menu thiết bị, cần `kitchen.view`; mockup `pos-orders`): cột "Món xong · gọi số" (số lớn, "Đủ món", giờ xong, món, "Gọi lại" phát âm báo, "Đã giao cho khách") và cột "Đang ở bếp" (trạng thái chờ/đang làm/quá giờ, cờ gọi gấp/ra món sau, thanh tiến độ theo món, thời gian chờ, menu "Gọi gấp"/"Ra món sau"/"Bỏ đánh dấu"/"Đã giao"). `order.ready` phát âm báo và toast. Cần mạng; offline hiện lời nhắc |
| Realtime trên POS | `_app` mở socket (`useRealtimeConnection`) khi phiên nhân viên online; hook `usePickupBoard`, `useKitchenTickets` (`api-client`) tải lại khi có `ticket.created`, `ticket.updated`, `order.ready`, `order.updated` và tự hỏi lại mỗi 10 giây khi socket mất (04 "Realtime"); màn hình hiện dòng "Mất kết nối" |

## Màn hình bếp (M4-15)

KDS là route `/kitchen` của `apps/pos` (04, D-63), bộ `@fnb/ui-pos`, theme `kds` (mặc định tối, chữ một bậc lớn hơn POS). Thiết bị đăng ký loại `kds` (10, CORE-30) mở thẳng vào `/kitchen` sau khi mở khoá và mặc theme `kds`; máy POS có `kitchen.view` mở được từ menu thiết bị.

| Phần | Cách làm |
|---|---|
| Khung | `KdsShell`: tên chi nhánh, mốc quá giờ của trạm đang chọn, tab "Tất cả" + các trạm **có dùng màn hình** (trạm chỉ in giấy không hiện) kèm số phiếu, đếm chờ/đang làm/quá giờ, trạng thái kết nối, đồng hồ, menu thiết bị (khoá máy, ngôn ngữ, sáng/tối) |
| Phiếu (KDS-20) | `useKitchenTickets({ state: 'open' })`: phiếu `order` đang chờ/đang làm, cũ trước, lọc theo trạm. `TicketCard`: số thứ tự, loại đơn và giờ gọi, thời gian chờ, món chữ lớn kèm biến thể/tuỳ chọn, ghi chú đậm màu `danger`, món huỷ gạch ngang có chữ "Đã huỷ" |
| Màu (KDS-22) | Đầu phiếu `warning` khi chờ, `accent` khi đã có món bắt đầu, `danger` khi quá `overdue_minutes` của trạm; quá `warn_minutes` thì cờ "Sắp quá giờ". Cờ khác: "Phiếu mới" (60 giây đầu), "Gọi gấp", "Ra món sau" (KDS-12) |
| Thao tác (KDS-21) | Cần `kitchen.update`; thiếu thì chỉ xem kèm dòng nhắc. Chạm một món: chờ → đang làm → xong → chờ. Nút lớn "Bắt đầu làm" khi còn món chờ, sau đó "Xong · báo quầy gọi số" |
| Âm báo (KDS-27) | `ticket.created` loại `order` của trạm đang hiện phát chuông (Web Audio, `lib/chime.ts`; trình duyệt chỉ cho phát sau lần chạm đầu) |
| Mất kết nối | Socket hoặc mạng mất: nhãn "Mất kết nối" đỏ và dải cảnh báo "màn hình không nhận phiếu mới"; danh sách tự hỏi lại mỗi 10 giây; mất quá 10 giây thì phát chuông cảnh báo một lần (04 "Realtime"); kết nối lại thì tải lại toàn bộ |

## Xem gộp, lịch sử, báo tạm hết (M4-16)

| Phần | Cách làm |
|---|---|
| Xem gộp (KDS-23) | Cột phải của bảng phiếu `ItemTotals` "Tổng món cần làm": cộng số lượng còn làm (món chờ/đang làm, trừ phần đã huỷ) của các phiếu đang hiện, gộp theo tên kèm biến thể/tuỳ chọn, nhiều trước (`itemTotals`) |
| Lịch sử (KDS-25) | Route `/kitchen/history` (nút "Phiếu đã xong"; mockup `kds-history`): `GET /kitchen/tickets?state=done&since=` trong 15 phút, 1 giờ hoặc 24 giờ, mới trước, lọc theo trạm; thẻ ghi giờ xong và "Xong · quá giờ" khi làm lâu hơn mốc quá giờ của trạm. "Hoàn tác" `POST /kitchen/tickets/:id/undo` (`kitchen.update`, audit `kitchen_ticket.undo`): phiếu `done` → `preparing`, món xong → đang làm (món của đơn về `preparing`), phát `ticket.updated` và `order.updated` để quầy bỏ số khỏi cột "Món xong". Phiếu chưa xong: `409 TICKET_NOT_DONE`; đơn đã giao: `409 ORDER_NOT_IN_KITCHEN` |
| Báo tạm hết (KDS-26) | Nút "Báo tạm hết món" dưới cột tổng (cần `menu.availability`, nhóm Bếp có sẵn) mở hộp liệt kê món về các trạm đang xem (định tuyến của snapshot, trạng thái thật từ `useMenuSnapshot`), có ô tìm; mỗi món "Báo hết"/"Mở bán lại" gọi `POST /branches/:id/menu/sold-out` (tới ngày kinh doanh sau) hoặc `back-in-stock` có sẵn từ M2-07; POS nhận qua `catalog.changed` |

## Kiểm thử (M4-17)

| Loại | Nội dung |
|---|---|
| Tích hợp API | `apps/api/src/kitchen-flows.int.test.ts`: máy POS và màn hình bếp chạy cùng lúc trên socket thật (bếp nhận `ticket.created`, bấm xong thì quầy nhận `order.ready` có số thứ tự, trạm chỉ in giấy không bị chờ, giao đơn thì đơn `completed` và hết phiếu mở); thanh toán offline giữ cách chia của máy dù định tuyến đã đổi trước khi đồng bộ; hoàn tiền sinh phiếu huỷ. Thêm `kitchen-stations`, `kitchen-tickets`, `kitchen-serving` `.int.test.ts` theo từng phần |
| Màn hình | Admin `kitchen-stations-page.test.tsx`; POS `pickup-page`, `kitchen-board-page`, `kitchen-history-page`, `kitchen-tickets` (in phiếu, máy dự phòng), `take-payment` (cách chia gửi kèm thanh toán); `ui-pos` `kds-components.test.tsx`; `pos-core` `routing.test.ts`, snapshot `kitchen-*`, `void-*` |
| Chạy thật (2026-12-04) | `pnpm dev`, Admin tạo hai trạm (Bếp nóng cả hai, Bar chỉ in giấy) và định tuyến; một trình duyệt đăng ký máy POS, một trình duyệt đăng ký máy `kds`: bán và thu tiền trên POS → bảng bếp hiện phiếu ngay (Bar không hiện, in ra máy in xem trước), bếp bắt đầu/xong → màn "Gọi số" trên POS chuyển đơn sang "Món xong" kèm toast; hoàn tác ở "Phiếu đã xong" đưa đơn về "Đang ở bếp"; "Đã giao cho khách" tăng "Đã giao hôm nay". Theme `kds` tối trên máy bếp |
| Chờ phần cứng | In phiếu ra máy in LAN/Bluetooth thật, thử màn hình bếp trên TV/tablet thật (M3-00) |

## Quy tắc nghiệp vụ

- Một bàn chỉ có một phiên đang mở. Gộp bàn thì các bàn cùng trỏ về một đơn.
- Chỉ món chưa gửi bếp mới được sửa tự do. Sau khi gửi, thay đổi là huỷ và gọi lại.
- Chuyển bàn không gửi lại phiếu bếp, nhưng bếp thấy tên bàn mới.
- Thanh toán xong thì bàn về trạng thái trống.
- Trạng thái bàn: trống, có khách, chờ món, đã ra đủ, yêu cầu thanh toán, đã đặt trước, tạm khoá. Màu của từng trạng thái: 03 mục 2.3.
- Khoá đơn (TABLE-18) cần mạng. Khi offline, thiết bị chỉ sửa đơn do chính nó tạo (04 mục "Quy tắc khi đồng bộ").
- Khi mất mạng: máy POS vẫn in phiếu bếp trực tiếp ra máy in LAN; màn hình bếp không nhận phiếu mới cho tới khi có mạng. Vì vậy chi nhánh dùng KDS nên có máy in bếp dự phòng.

## Dữ liệu chính

Phần bàn (hoãn): `areas`, `tables`, `table_sessions`.

Phần bếp (module `kitchen`, migration `0023_kitchen`, M4-01):

| Bảng | Cột chính |
|---|---|
| `kitchen_stations` | `branch_id`, `name` `{vi,en}`, `receive_mode` (`printer`/`screen`/`both`, KDS-03), `warn_minutes` (sắp quá giờ, mặc định 8), `overdue_minutes` (quá giờ, mặc định 12; `warn ≤ overdue`, KDS-22), `sort_order`, `is_active`, xoá mềm |
| `kitchen_routes` | `branch_id`, `station_id`, **một trong hai** `category_id` hoặc `product_id` (KDS-02); mỗi nhóm món và mỗi món có tối đa một trạm ở một chi nhánh. Thay cho tên `product_stations` dự kiến trước đây, vì một dòng định tuyến cả nhóm món lẫn món |
| `kitchen_tickets` | `branch_id`, `order_id`, `station_id`, `kind` (`order`/`void`), `voids_ticket_id`, `status` (`waiting`/`preparing`/`done`/`cancelled`), `priority` (`normal`/`rush`/`later`, KDS-12), `queue_number` + `queue_prefix` và `order_type` chép từ đơn, `business_date`, `sent_at` (giờ thanh toán trên máy), `started_at`, `done_at`, `done_by`, `device_id` (máy thu tiền và in phiếu). Id có thể do POS sinh để phiếu in và màn hình là một |
| `kitchen_ticket_items` | `branch_id`, `ticket_id`, `order_item_id`, `product_id`, `name`/`variant_name` `{vi,en}`, `modifiers` (jsonb: tên `{vi,en}`, số lượng), `note`, `quantity`, `cancelled_quantity` (≤ `quantity`, KDS-13), `status`, `sort_order` |

## Sự kiện realtime

Quy tắc khi mất kết nối socket: 04 mục "Realtime".

Đã dùng (M4): `ticket.created`, `ticket.updated`, `order.ready` (thay cho `item.ready`: quầy cần biết cả đơn xong), `order.updated`; tạm hết món dùng `catalog.changed` có sẵn (thay cho `product.availability_changed`, M2-07). Hoãn cùng phần bàn: `table.updated`.

## Mã quyền

`table.manage` (cấu hình), `table.operate` (mở, chuyển, gộp, tách), `kitchen.view`, `kitchen.update`, `kitchen.manage_stations`.

## Màn hình

- Admin: Khu vực và bàn · Thiết kế sơ đồ · Trạm chế biến và định tuyến · In mã QR bàn.
- POS: Sơ đồ bàn · Chi tiết bàn · Hộp thoại chuyển/gộp/tách.
- KDS: Bảng phiếu · Xem gộp · Lịch sử.

## Để sau

Toàn bộ phần bàn (EXT-47). Đặt bàn trước và khách tự gọi món bằng QR tại bàn (21) phụ thuộc phần bàn nên cũng chờ EXT-47. Màn hình gọi số cho khách (EXT-40), ra món theo lượt (khai vị → món chính → tráng miệng).

## Câu hỏi mở

Không còn. Đã chốt (D-63, 2026-12-04): bếp dùng **cả phiếu in và màn hình**, mỗi trạm chọn máy in, màn hình hoặc cả hai (KDS-03); phiếu in làm trước, màn hình bếp sau.
