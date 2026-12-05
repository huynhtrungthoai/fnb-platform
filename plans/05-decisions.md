# 05. Quyết định

Trạng thái: **Đã chốt** · **Đề xuất** (chờ bạn xác nhận) · **Mở** (chưa cần quyết ngay).

## Đã chốt

| # | Quyết định | Ghi chú |
|---|---|---|
| D-01 | Một doanh nghiệp, nhiều chi nhánh | Không multi-tenant |
| D-02 | POS offline mức cơ bản | Outbox + đồng bộ khi có mạng |
| D-03 | POS Android là app Expo riêng, **giao diện native riêng cho mượt**, thiết kế lấy từ POS web (cùng màn hình, cùng tên component, cùng token) | Dùng chung `pos-core` với POS web. Xác nhận lại ngày 2026-11-26 (đóng O-17): không làm vỏ WebView cho POS |
| D-04 | Viết mới, không mang code cũ | Chỉ rút kinh nghiệm từ `hotdog-web-app` |
| D-05 | Dữ liệu mới, hệ thống cũ chạy song song | Có thể import menu bằng script sau |
| D-06 | PostgreSQL + Drizzle ORM | Thay TypeORM |
| D-07 | Zod làm contract dùng chung | Thay cho contract chỉ có type |
| D-08 | Admin và POS là hai app tách biệt | Hệ thống cũ gộp chung |
| D-09 | Tiền là số nguyên VND, id là UUID v7 | |
| D-13 | Hai ngôn ngữ: tiếng Việt (mặc định) và tiếng Anh, cho giao diện và dữ liệu danh mục | Plan 40 |
| D-14 | Màu và metric dùng chung (`packages/design-tokens`). Component chia theo **ba nền tảng giao diện**, mỗi nền tảng một bộ: **Web** (`admin`, `customer-web`) → `packages/ui-web`; **POS** (POS web + KDS) → `packages/ui-pos`; **Mobile** (`customer-app`, `zalo-mini-app`) → `packages/ui-mobile`. App chỉ dùng bộ của nền tảng mình; không import bộ của nền tảng khác | Plan 03 mục 7, `docs/ui-rules.md`. Sửa lần hai ngày 2026-11-26 theo yêu cầu: thay "mỗi app một bộ riêng". Cách dùng chung của `ui-mobile`: D-43; app khách là vỏ WebView nên dùng `ui-web` (D-42); POS Android viết bản native theo thiết kế của `ui-pos` (D-03) |
| D-31 | **Theme theo nền tảng, sáng/tối chọn được.** Token có ba lớp: bảng màu gốc → màu vai trò (sáng và tối) → theme (`admin`, `customer`, `pos`, `kds`, `mobile`). Mọi app có `ThemeSwitcher` (Theo hệ thống / Sáng / Tối), lưu trên thiết bị. **Admin** theme gọn, thương hiệu thấp; **web khách** theme `customer` riêng, thương hiệu cao | Chốt ngày 2026-11-26. Plan 03 mục 5, 07 mục 7. Trả lời câu hỏi "POS có cần tối mặc định": không, mặc định sáng, đổi được |
| D-21 | Thương hiệu **Banhkepchonong Burger&Co**; màu lấy theo mã đo từ logo: `primary` đỏ `#CA0404`, `accent` cam `#ED6F03`, `warning` vàng `#F5BC09`; nút chính màu đỏ ở mọi app | Plan 07 |
| D-20 | Zalo Mini App là app riêng `apps/zalo-mini-app`, không build từ `customer-web` | Plan 32 |
| D-15 | Giá trị có thể thiếu truy cập bằng `?.` và `??`; không dùng `!`; dữ liệu từ ngoài parse bằng Zod | `docs/code-style.md` mục 3 |
| D-16 | Lint (ESLint), format (Prettier) và typecheck bắt buộc: pre-commit hook + CI | Plan 02 mục 3.1 |
| D-17 | Tên file tiếng Anh `kebab-case` ASCII; comment tiếng Anh; tài liệu tiếng Việt | Plan 01 mục 3 |
| D-19 | Mỗi tính năng có quyền riêng; quyền chỉ cấp qua nhóm quyền (mặc định + tuỳ chỉnh), gán theo chi nhánh; API mặc định cấm | Plan 06 |
| D-18 | Plan đánh số trong `plans/`; `AGENTS.md` là nguồn quy tắc duy nhất, `CLAUDE.md` chỉ import | `plans/README.md`, `AGENTS.md` |
| D-26 | Quán **gọi món tại quầy và thanh toán ngay**: đơn trả tiền trước rồi mới gửi bếp; không có phục vụ tại bàn, không trả sau. Toàn bộ phần bàn (sơ đồ, phiên bàn, chuyển/gộp/tách) hoãn sang GĐ 6 (EXT-47); M4 chỉ còn bếp | Trả lời O-16 ngày 2026-11-26. Plan 12, 13 |
| D-27 | Hoá đơn điện tử **làm sau**, ở GĐ 6 (EXT-20); GĐ 1 không phát hành | Trả lời O-09 ngày 2026-11-26. Plan 29 |
| D-28 | Quán là **hộ kinh doanh**, **giá niêm yết đã gồm thuế**: giá bán là giá cuối, bill không có dòng VAT, không cộng thêm thuế. Thuế suất mặc định của chi nhánh là 0% | Trả lời O-05 ngày 2026-11-26. Bộ tính VAT vẫn có trong `pos-core` nhưng tắt, để bật lại bằng cấu hình nếu sau này chuyển thành doanh nghiệp. Plan 12 |
| D-22 | Trên POS **chọn nhân viên rồi nhập PIN**; PIN không cần duy nhất; mã băm PIN trộn khoá bí mật của thiết bị; snapshot offline hết hạn sau 72 giờ | Xác nhận ngày 2026-11-26. Plan 06 mục 7.3, plan 10 |
| D-29 | Tài khoản nhân viên = **tên đăng nhập + mã PIN 6 số**; PIN là mật khẩu duy nhất, dùng cho cả Admin và POS, không có mật khẩu riêng; PIN đặt tuỳ ý, không chặn PIN dễ đoán. **Riêng super admin đăng nhập Admin bằng mật khẩu** (tối thiểu 10 ký tự) và có thêm PIN 6 số để dùng trên POS. Sai 5 lần thì **khoá tài khoản**, admin mở lại; admin đặt lại PIN cho nhân viên. Có **một tài khoản super admin** do chủ quán giữ; cấp dưới là Quản lý → Thu ngân → Nhân viên | Chốt ngày 2026-11-26. Plan 10 mục "Tài khoản nhân viên" |
| D-30 | Tài khoản khách = **số điện thoại + mã PIN 6 số**, kèm **email** lúc đăng ký; quên PIN thì đặt lại qua email. Số điện thoại là khoá chuẩn cho mọi nguồn (web, app, Zalo, POS). Không dùng OTP qua tin nhắn | Chốt ngày 2026-11-26. Plan 21 |
| D-23 | Đơn có **hai trạng thái độc lập**: `status` (chế biến, phục vụ) và `payment_status` (thanh toán) | Xác nhận ngày 2026-11-26. Plan 12 mục "Vòng đời đơn" |
| D-24 | `pos-core` dựng nội dung in (`PrintDocument`, khổ K57 và K80); mỗi app dựng lệnh in (ảnh mặc định, chữ khi máy hỗ trợ) và lo đường truyền | Xác nhận ngày 2026-11-26; chi tiết cập nhật sau khi thử trên máy in thật (spike M3-00). Plan 18 |
| D-25 | **Realtime làm ngay từ đầu.** Gateway Socket.IO và hàng đợi BullMQ dựng ở M1 (M1-25, M1-26); bếp, quầy, thanh toán QR và thay đổi quyền đều cập nhật tức thời qua socket | Xác nhận ngày 2026-11-26. Môi trường triển khai vẫn làm ở M7-10. Plan 04 mục "Realtime" |
| D-33 | Dịch vụ ngoài: **Brevo** gửi email (đặt lại PIN của khách, xác nhận email); **Firebase Cloud Messaging** gửi thông báo đẩy tới app và trình duyệt; **Discord** (webhook vào kênh của quán) nhận thông báo nội bộ: báo cáo cuối ngày, cảnh báo vận hành | Trả lời O-10 ngày 2026-11-26. Khoá của ba dịch vụ nằm trong biến môi trường; test dùng bản giả lập. Plan 04 mục "Thông báo" |
| D-34 | Triển khai lần đầu trên **Vercel** (ba web app, API NestJS chạy bằng Vercel Functions có Fluid compute, worker BullMQ chạy dạng daemon) và **Neon** (PostgreSQL). Khi tải tăng thì chuyển nơi chạy sau | Trả lời O-01 ngày 2026-11-26. Ràng buộc và việc phải giữ để chuyển được: 04 mục "Môi trường" |
| D-35 | POS chạy trên **hai dạng thiết bị**: tablet (quầy thu ngân) và máy cầm tay; cả POS web lẫn POS Android đều có hai bố cục đó | Trả lời O-04. Máy cầm tay có máy in liền hay không: hỏi cùng O-03 |
| D-36 | Quán mở cửa **10:00–22:00**, không bán qua nửa đêm; giờ chốt ngày kinh doanh mặc định **00:00** (cấu hình được theo chi nhánh) | Trả lời O-06. Plan 10: CORE-02 |
| D-37 | Chấm công bằng **GPS trên trang web của nhân viên** sau khi đăng nhập; trang này là nhóm route `/me` trong `apps/admin`. Không chấm bằng QR động hay PIN trên POS | Trả lời O-07, O-19. Plan 20 |
| D-38 | Lương tính **cả theo giờ và theo tháng** (chọn theo từng nhân viên), có phụ cấp, phạt và trừ đi trễ | Trả lời O-08. Con số cụ thể (mức phạt, ân hạn, hệ số) nhập khi cấu hình ở M9. Plan 20 |
| D-39 | Bill in cho khách **chỉ tiếng Việt** | Trả lời O-12. Giao diện vẫn hai ngôn ngữ (D-13). Plan 18 |
| D-40 | **Quyền tách biệt theo chi nhánh**: mỗi người có một nhóm quyền ở mỗi chi nhánh được gán; quyền ở chi nhánh này không có hiệu lực ở chi nhánh khác, dữ liệu vận hành của các chi nhánh không lẫn nhau | Trả lời O-14. Plan 06 mục 3.3 |
| D-41 | Quản lý chi nhánh **không** sửa thực đơn chung; chỉ sửa giá và bật/tắt bán ở chi nhánh mình | Trả lời O-15. Plan 06 mục 4.2, plan 11 |
| D-42 | Kênh khách: làm **web khách responsive trước**; app khách là **vỏ WebView** bọc web khách, không viết giao diện native riêng | Trả lời O-20. Plan 32 |
| D-43 | `ui-mobile` là **một bộ thiết kế chung** (tên component, kiểu props, token, theme `mobile`); mỗi công nghệ tự viết bản component của mình theo đúng thiết kế đó để đồng bộ, không ép một bộ code chạy mọi nơi | Trả lời O-21 (phương án c). Với D-42, app khách chạy web khách nên dùng `ui-web` theme `customer`; bản code `ui-mobile` đầu tiên là cho Zalo Mini App. Plan 03 mục 7 |
| D-44 | Cổng QR đầu tiên là **SePay** | Trả lời O-02 ngày 2026-11-26. Gói miễn phí chỉ khoảng 50 giao dịch tiền vào mỗi tháng, nên tính là dịch vụ trả phí; chọn gói theo số giao dịch thật ở M5-01. Lớp `PaymentProvider` (PAY-18) giữ khả năng đổi cổng. Plan 15 |
| D-45 | Sắp xếp kéo thả trên web dùng **`@dnd-kit/core` + `@dnd-kit/sortable`** (bản ổn định 6.x / 10.x), bọc trong `SortableList` của `ui-web` | Người dùng chọn ngày 2026-12-01 (M2-08). Có sẵn kéo bằng bàn phím và thông báo cho trình đọc màn hình (mockup TD1). Thế hệ mới `@dnd-kit/react` còn ở 0.x; đổi sau chỉ phải sửa `SortableList` |
| D-46 | **Phí dịch vụ** mặc định 0%, chỉnh theo chi nhánh (`serviceChargePercent`). **Làm tròn tiền mặt lên** (`mode: 'up'`) tới bội số của bước theo chi nhánh (`cashRoundingStep`, mặc định **1.000đ**, 1 = không làm tròn); chỉ làm tròn khoản tiền mặt trả nốt số còn lại của đơn, chuyển khoản và thẻ trả đúng số | Trả lời O-05 và câu hỏi làm tròn ngày 2026-12-02 (M3-35). **Bước mặc định 1.000đ đã được chủ quán xác nhận ngày 2026-12-02.** Plan 12 mục "Quy tắc tính tiền", 15 mục "API thanh toán". Màn cấu hình ở Admin làm ở M3-29 |
| D-47 | **Đóng ca:** mọi chênh lệch tiền (khác 0) đều phải ghi chú (ngưỡng = 0); **đếm mù luôn bật** với người không có `cash.view_expected` (không thấy tiền dự kiến, kể cả lúc đóng ca), không có công tắc cấu hình | Trả lời câu hỏi mở của 14 ngày 2026-12-02. Plan 14 |
| D-48 | Đơn **hoàn một phần** vẫn ở `served` (không thành `completed`) vì `completed` cần `payment_status = paid` | Trả lời câu hỏi mở của 12 ngày 2026-12-02; giữ đúng cách `pos-core` đang làm (M3-03) |
| D-49 | **Bỏ đơn nháp** (chưa trả đồng nào) không cần quyền riêng (chỉ cần quyền bán hàng `order.create`); **huỷ đơn có lý do** cần `order.void_order` | Xác nhận ngày 2026-12-02; khớp API M3-09 (`/discard` và `/void`). Plan 12 |
| D-50 | POS web băm PIN offline bằng **`hash-wasm`** (Argon2id bằng WebAssembly, không phụ thuộc) | Xác nhận ngày 2026-12-02. M3-16. Cần Argon2id trên trình duyệt để kiểm PIN theo 06 mục 7.3; Web Crypto không có Argon2. Chỉ dùng trong `apps/pos/src/features/session/offline-pin.ts`, đổi thư viện chỉ phải sửa file đó. POS Android (M8) dùng thư viện native |
| D-51 | Test của POS web dùng **`fake-indexeddb`** (IndexedDB trong bộ nhớ cho Vitest/jsdom) | Xác nhận ngày 2026-12-02. M3-16, M3-17. Chỉ là `devDependency`; nạp ở `apps/pos/src/test/setup.ts`. Bộ lưu Dexie chạy `outboxStorageContract` trên nó |
| D-52 | PWA của POS web dùng **`vite-plugin-pwa`** (Workbox `generateSW`) và **`workbox-window`** (bắt buộc cho `virtual:pwa-register/react`) | Xác nhận ngày 2026-12-02. M3-25. Bản mới không tự thay khi đang bán: hiện lời nhắc "Tải lại". Cấu hình gói trong `apps/pos/vite.config.ts` và `features/shell/update-prompt.tsx` |
| D-53 | Quyền chỉ dùng trên máy POS (`order.print_bill`, `order.reprint`, `order.open_drawer`, `printer.manage`) là **quyền thật có endpoint API** (phương án a): POS ghi nhận in bill, in lại và mở két không qua bán hàng lên server (nhật ký đơn, audit log), khi mất mạng thì qua outbox như mọi lệnh ghi khác. `printer.manage` dùng cho bảng `printers` và mẫu in trên server | Trả lời câu hỏi của M3-22, M3-26, M3-31 ngày 2026-12-02. Task M3-36 (in và két), M3-29 (`printer.manage`). Plan 06 mục 4, 18 mục "Ghi nhận in và mở két" |
| D-54 | POS có **ô tip** trên màn thanh toán (PAY-05): tip tách khỏi doanh thu, in trên bill, có trong báo cáo ca | Yêu cầu ngày 2026-12-02. Task M3-37. Plan 12, 14, 15 |
| D-55 | Có **danh mục ghi chú mẫu** cho món ("ít cay", "không hành"): quản lý ở Admin với `menu.manage`, tên hai ngôn ngữ, đi trong snapshot thực đơn, chọn bằng chip trong hộp chọn món của POS cạnh ô ghi chú tự do | Yêu cầu ngày 2026-12-02. Task M3-38. Plan 11, 12 |
| D-56 | **POS có màn hoàn tiền** (POS-23) trong chi tiết đơn: hoàn cả đơn hoặc từng món và số lượng, chọn lý do loại hoàn tiền, số hoàn tính bằng `pos-core`; cần `order.refund` trong `max_refund_amount` hoặc PIN quản lý (chạy offline), `ConfirmDialog` nguy hiểm; chỉ tiền mặt từ két của ca đang mở (GĐ 1, PAY-21 chờ M5); lệnh outbox `order.refund`; in phiếu hoàn; Admin xem các lần hoàn trong chi tiết đơn. Mockup chỉ sửa trong repo, **chưa cần đưa lên canvas** | Yêu cầu ngày 2026-12-02. Task M3-39. Plan 12, 14, 15, 18 |
| D-57 | **Quản lý chi nhánh tự thêm lý do riêng của chi nhánh**: lý do huỷ/giảm giá/hoàn là dùng chung (`branch_id` null) hoặc riêng chi nhánh. `order.manage_reasons` thành quyền cấp chi nhánh, có sẵn ở nhóm Quản lý; lý do dùng chung vẫn chỉ người có quyền ở bản gán tất cả chi nhánh (Chủ) sửa. Một mã quyền (không thêm mã mới) để bảng quyền gọn; phạm vi kiểm trong service. POS nhận lý do dùng chung và lý do của chi nhánh mình qua snapshot | Yêu cầu ngày 2026-12-02. Task M3-40. Plan 06 mục 4.3, 12 |
| D-58 | Mọi chứng từ Admin và POS hiển thị có **mã đọc được, đánh số riêng theo từng chi nhánh** thay cho id rút gọn: `<tiền tố>-<mã chi nhánh>-<số>` với `PT` phiếu thu, `PC` phiếu chi, `CQ` chuyển quỹ, `NT`/`RT` nộp/rút két trong ca, `CA` ca thu ngân, `HT` phiếu hoàn. Server cấp từ bộ đếm khoá dòng trong cùng transaction; chứng từ tạo offline trên POS hiện mã tạm `<tiền tố>-<mã máy>-<seq>` tới khi đồng bộ. Số hoá đơn của đơn giữ dạng `<mã thiết bị>-<6 chữ số>` (M3-15). Chứng từ kho của M6 dùng cùng dạng với tiền tố `PN`, `XH`, `DC`, `KK` (D-61) | Yêu cầu ngày 2026-12-02. Task M3-41. Plan 12 mục "Mã chứng từ", 14, 15 |
| D-59 | **Hoàn kho khi hoàn tiền do quản lý quyết định trên Admin**, thu ngân không chọn trên POS: POS luôn gửi `returnToStock = false`. Từ M6, chi tiết đơn Admin có hành động "Hoàn kho" trên từng lần hoàn: trả lại kho nguyên liệu theo định lượng tại lúc bán của các món trong lần hoàn, ghi sổ kho một lần theo id phiếu hoàn (bảng của module `inventory`, không sửa `refunds`), có audit log. Quyền: dùng mã có sẵn **`inventory.adjust`** (cấp chi nhánh, nhóm Quản lý), không thêm mã mới (xác nhận ngày 2026-12-04) | Trả lời câu hỏi của M3-39 ngày 2026-12-04. Task M6-09. Plan 12 (POS-23), 15, 16 (INV-31) |
| D-60 | **POS hoàn được đơn của máy khác cùng chi nhánh khi có mạng**: chi tiết đơn của máy khác tải đầy đủ từ `GET /orders/:id`; dùng lại hộp hoàn tiền của M3-39 (`planRefund`, `ApprovalDialog`, hạn mức), tiền mặt lấy từ két của ca đang mở trên máy đang hoàn. Chỉ làm khi online; offline nút bị khoá kèm lời giải thích. Server nhận lệnh `order.refund` của máy khác máy bán (phiếu hoàn mang máy và ca của máy hoàn) | Trả lời câu hỏi của M3-39 ngày 2026-12-04. Task M3-42. Plan 12, 15 |
| D-61 | **Chứng từ kho (M6) dùng mã theo chi nhánh của D-58**: `PN` phiếu nhập, `XH` phiếu xuất huỷ, `DC` phiếu điều chỉnh, `KK` phiếu kiểm kê, ví dụ `PN-Q1-0001`; không dùng dạng ngày + số (`PN-2611-03`) của mockup cũ. Cấp khi tạo phiếu (kể cả nháp) từ `document_counters` trong transaction tạo phiếu | Trả lời câu hỏi của M6 ngày 2026-12-04. Plan 16 mục "Mã chứng từ kho", 12 mục "Mã chứng từ"; mockup kho đã sửa |
| D-62 | **Hoàn tiền đối chiếu với server**: khi có mạng, POS đọc lại đơn và các lần hoàn (`GET /orders/:id`, `GET /orders/:id/refunds`) trước khi mở và trước khi xác nhận hoàn, kể cả đơn của chính máy; số còn hoàn được tính bằng `planRefund` trên số liệu đó; đơn đã được hoàn ở nơi khác thì hiện các lần hoàn đó và không cho hoàn quá phần còn lại. Lệnh hoàn **online** vượt số còn lại bị server **từ chối hẳn** (mã `REFUND_EXCEEDS_PAID`, `REFUND_QUANTITY_INVALID` hoặc `NOTHING_TO_REFUND`), không ghi gì; POS bỏ lần hoàn cục bộ (không in phiếu, tiền dự kiến của ca không trừ), báo lỗi và tải lại đơn. Online là: request trực tiếp `POST /orders/:id/refunds`, hoặc lệnh `order.refund` của `/sync/push` có `isOnline: true` (máy gắn khi tạo lệnh lúc có mạng và chờ server trả lời trước khi đưa tiền; đẩy không có trả lời thì máy xoá cờ trước khi đưa tiền và lệnh thành offline). Lệnh **offline** (không có cờ) vượt số còn lại: tiền đã ra khỏi két nên server vẫn ghi, theo số tiền máy đã đưa (`amount` trong payload, tối đa số đơn đã thu), gắn cờ `REFUND_EXCEEDS_PAID` trên đơn và `sync_commands`; Admin thấy cờ ở chi tiết đơn, báo cáo kiểm soát RPT-34 (M7-05) | Trả lời câu hỏi của M3-42 ngày 2026-12-04. Sửa M3-42. Plan 04 mục "Đồng bộ trên server", 12, 15 |
| D-63 | Bếp dùng **cả phiếu in và màn hình bếp (KDS)**: mỗi trạm chọn nhận phiếu bằng máy in, màn hình, hoặc cả hai (KDS-03). **Phiếu in được ưu tiên**: làm đường in phiếu chế biến và phiếu huỷ trước, rồi mới tới màn hình bếp. Thứ tự task M4: M4-01 → M4-07 → M4-08 → M4-11 → M4-14 → M4-09 → M4-15 → M4-16 → M4-17. Phiếu chế biến in ra từ **máy POS thu tiền**, qua hàng đợi in sẵn có, kể cả khi mất mạng (dữ liệu định tuyến nằm trong snapshot); phiếu trên server tạo khi lệnh thanh toán lên tới server. Màn hình bếp là route `/kitchen` của `apps/pos` (04, 03 mục 5: theme `kds`, bộ `ui-pos`) | Trả lời câu hỏi mở của 13 ngày 2026-12-04. Đường truyền LAN/Bluetooth thật vẫn chờ spike M3-00. Plan 13, 18 |
| D-64 | **Xác nhận D-62 cho lệnh offline**: lệnh `order.refund` offline vượt số còn lại vẫn được server ghi **theo số tiền máy đã đưa** (`amount` của payload, tối đa `paid_amount` của đơn), gắn cờ `REFUND_EXCEEDS_PAID`; sổ quỹ của két khớp tiền thật. Đây là cách code đang làm từ M3-42 | Chủ quán xác nhận ngày 2026-12-04. Plan 04, 12, 15 |
| D-65 | **Tiền đã ra khỏi két thì server luôn ghi lần hoàn** (phương án B). Trường hợp hiếm: server đã từ chối lệnh hoàn `isOnline` nhưng câu trả lời không về tới máy; máy chuyển lệnh sang offline, đưa tiền, in phiếu rồi gửi lại. Cách làm: khi đẩy ngay không có trả lời, máy gắn `cashHandedOut: true` (cùng `isOnline: false`) vào lệnh trong outbox **trước khi đưa tiền** (`syncEngine.markOffline`). Server: lệnh `order.refund` mang `cashHandedOut: true` không bao giờ bị từ chối vì vượt số còn lại; nếu `sync_commands` đã lưu kết quả `rejected` cho cùng id thì **chạy lại đúng một lần ở chế độ offline** thay vì trả kết quả cũ (lần từ chối không ghi gì nên vẫn đúng một lần; sau đó dòng `sync_commands` có kết quả cuối `flagged` và mọi lần gửi lại trả kết quả này). Giữ **cùng id lệnh, cùng id phiếu hoàn**, không cấp lệnh mới: `seq` và mã tạm `HT-<mã máy>-<seq>` đã in trên phiếu vẫn đúng. Lần hoàn được ghi theo số máy đã đưa, gắn cờ mới **`REFUND_AFTER_REJECT`** (thêm `REFUND_EXCEEDS_PAID` nếu vượt) trên đơn, phiếu hoàn và `sync_commands`; không dùng lại `REFUND_EXCEEDS_PAID` vì việc server đã từ chối mà thu ngân không biết là một sự kiện riêng cần quản lý xem. Sổ quỹ chỉ ghi thêm, audit `order.refund` ghi `recordedAfterReject`. POS: kết quả `rejected` về cho bản gửi chưa có cờ trong khi lệnh trong outbox đã có cờ (máy chuyển offline lúc lần đẩy đó đang chạy) thì lệnh được xếp lại và gửi ngay, không nằm ở danh sách bị từ chối | Chủ quán chọn phương án B ngày 2026-12-04. Task M3-43. Plan 04 mục "Đồng bộ trên server", 12, 15 |
| D-66 | **Báo quản lý chi nhánh khi có lần hoàn bị gắn cờ** (phương án C): lần hoàn được ghi với cờ hoàn tiền (`REFUND_EXCEEDS_PAID`, `REFUND_QUANTITY_INVALID`, `NOTHING_TO_REFUND`, `REFUND_AFTER_REJECT`; lưu ở cột mới `refunds.flags`) thì server phát sự kiện realtime `refund.flagged` (mã `HT-…`, số hoá đơn, số tiền, ca, cờ) sau khi commit, tới room `user:<id>` của những người có **`cash.approve_session`** ở chi nhánh (Quản lý, Kế toán, Chủ; cùng người duyệt ca, 06 mục 4.5). Admin hiện `Toast` cảnh báo và tải lại danh sách ca; danh sách ca có `Badge` "n lần hoàn cần kiểm tra" (`flaggedRefundCount`); panel ca chờ duyệt có khối cảnh báo liệt kê từng lần hoàn (mã `HT-…`, số hoá đơn, số tiền, lý do gắn cờ). **Vẫn duyệt được nhưng bắt buộc ghi chú xác nhận** (`400 CASH_FLAGGED_REFUNDS_NOTE_REQUIRED`). Kênh ngoài (Discord, thông báo đẩy) chưa có: nối vào module `notifications` ở M7 (task M7-15) | Chủ quán chọn phương án C ngày 2026-12-04. Task M3-44, M7-15. Plan 04 mục "Realtime", 06, 14, 15 |
| D-67 | **Người có `inventory.receive` tự trả tiền nhà cung cấp** của phiếu nhập (trả ngay khi hoàn tất hoặc trả sau), không cần thêm `cashbook.create`. Vẫn ghi sổ quỹ như cũ: phiếu chi `PC-<chi nhánh>-<số>` loại hệ thống `supplier_payment` từ quỹ két chính/ngân hàng của chi nhánh, audit `goods_receipt.complete`/`pay`. Danh sách quỹ để chọn lấy qua `GET /inventory/payment-accounts` (`inventory.receive`; chỉ id, loại, tên, không có số dư) vì thủ kho không có `cashbook.view` | Chủ quán trả lời câu hỏi của M6-06 ngày 2026-12-05. Plan 06, 14, 16 |
| D-10 | API dùng **NestJS 12** (ESM, import có đuôi `.js`, `module: nodenext`); tự viết pipe validate Zod và sinh OpenAPI từ `z.toJSONSchema` của Zod 4, không dùng `nestjs-zod` | Xác nhận ngày 2026-11-26. Chi tiết ở mục dưới |
| D-11 | Ghim **TypeScript 6.0.x**; nâng lên 7 khi `@nestjs/swagger`, `typescript-eslint`, `@nestjs/cli` hỗ trợ | Xác nhận ngày 2026-11-26 |
| D-12 | Ghim `packageManager: pnpm@11.29.0` | Xác nhận ngày 2026-11-26. Bản 12.23 lỗi qua corepack trên máy dev |

## Chi tiết D-10 → D-12 (kiểm tra phiên bản ngày 2026-11-26; đã xác nhận, không còn đề xuất nào đang chờ)

### D-10: NestJS 12 thay vì 11

- Kế hoạch ban đầu ghi NestJS 11. Bản mới nhất là 12.6, đã chuyển sang ESM (import phải có đuôi `.js`, `module: nodenext`).
- `nestjs-zod` 5.6 chưa khai báo hỗ trợ NestJS 12 (chỉ `^10 || ^11`).
- **Đã chốt:** dùng NestJS 12, tự viết pipe validate Zod (vài chục dòng) và sinh OpenAPI từ `z.toJSONSchema` của Zod 4. Tránh phải nâng major và chuyển ESM ngay sau khi làm xong.
- Phương án còn lại: NestJS 11 + `nestjs-zod`, ít việc hơn lúc đầu nhưng sẽ phải nâng cấp sớm.

### D-11: TypeScript 6.0, chưa dùng 7

- TypeScript 7.0.2 là bản mới nhất, nhưng `@nestjs/swagger` (`^5.5 || ^6`), `typescript-eslint` (`<6.1`) và `@nestjs/cli` (`~6.0`) chưa hỗ trợ.
- **Đã chốt:** ghim TypeScript 6.0.x, nâng lên 7 khi hệ sinh thái theo kịp.

### D-12: pnpm 11.29

- Trên máy hiện tại corepack không chạy được pnpm 12.23 (lỗi thiếu file sau khi tải). pnpm 11.29.0 chạy tốt.
- **Đã chốt:** ghim `packageManager: pnpm@11.29.0`.

### Phiên bản dự kiến khác

Node 24 · Turborepo 2.11 · Vite 8 · React 19.3 · TanStack Router 1.170 · TanStack Query 5 · Tailwind 4.3 · Zod 4.6 · Drizzle ORM 0.45 · Vitest 5 · ESLint 10.

## Đề xuất (chờ bạn xác nhận)

Không có đề xuất nào đang chờ.

## Mở

| # | Câu hỏi | Cần quyết trước |
|---|---|---|
| O-03 | Máy in đang dùng (hãng, khổ K57/K80, kết nối LAN/Bluetooth/USB, Bluetooth cổ điển hay BLE) | Spike M3-00 |
| O-13 | Bảng quyền của bảy nhóm mặc định và các hạn mức (06 mục 4, 5) đã khớp cách quán vận hành chưa | Mốc M1 |
| O-18 | POS web gửi lệnh tới máy in LAN bằng cách nào: cầu nối trên `localhost` của máy POS, hay cầu nối có chứng chỉ TLS; quầy cần in LAN cũng có thể dùng POS Android (in native) | Spike M3-00 |

## Rủi ro đã biết

| Rủi ro | Cách xử lý |
|---|---|
| Docker Desktop phải đang chạy thì hạ tầng local mới lên | `pnpm infra:up` trước `pnpm dev`. Không có hạ tầng thì API vẫn chạy, `/health` báo `degraded` |
| Cổng trên máy dev đã có dự án khác dùng: 3000 và 5432 | API dùng cổng **4000**; Postgres của compose ra cổng host **5433** (`POSTGRES_PORT`, `DATABASE_URL` trong `.env.example`); Redis 6379, MinIO 9000/9001, Admin 5173, POS 5174. Đổi cổng thì sửa `.env` |
| Image `minio/minio` không kéo được từ Docker Hub (kiểm tra bằng `docker manifest inspect` ngày 2026-11-26) | `docker-compose.yml` dùng bản MinIO của Chainguard `cgr.dev/chainguard/minio:latest`; đã chạy thử ngày 2026-11-26 (bản `RELEASE.2026-11-23`, `/minio/health/live` trả 200). Image này chỉ có tag `latest` miễn phí nên không ghim được phiên bản; code chỉ phụ thuộc giao thức S3 |
| In Bluetooth trên web bị giới hạn theo trình duyệt (Web Bluetooth chỉ hỗ trợ máy in BLE) | Spike M3-00; Android in native |
| Trang HTTPS không gọi thẳng được máy in hay cầu nối trong mạng LAN | Spike M3-00 trước khi làm in ấn; phương án ở O-18 |
| Máy in không có bảng mã tiếng Việt | In dạng ảnh là mặc định (D-24) |
| Offline gây lệch tồn kho | Cho phép tồn âm, cảnh báo, kiểm kê định kỳ |
| Hai máy sửa cùng một đơn khi một máy offline | Offline chỉ sửa đơn do chính thiết bị tạo; quy tắc ở 04 mục "Quy tắc khi đồng bộ" |
| PIN 6 số là mật khẩu duy nhất của nhân viên (D-29), kể cả khi đăng nhập Admin qua internet | Khoá tài khoản sau 5 lần sai, giới hạn tần suất theo IP, mã băm trộn khoá thiết bị (D-22), audit log mọi lần đăng nhập sai và mở khoá |
| Số điện thoại của khách không được xác minh khi tự đăng ký (D-30 bỏ OTP) | Tài khoản tự đăng ký chỉ được gộp với lịch sử mua và điểm có sẵn của số đó sau khi xác minh (qua Zalo hoặc nhân viên xác nhận tại quầy); plan 21 |
| Hai bộ giao diện POS (web và Android) phải giữ đồng bộ tính năng (D-03) | Logic nằm hết trong `pos-core`; cùng tên màn hình và component; tính năng mới làm ở POS web trước |
| Vercel Functions khởi động nguội và giới hạn thời lượng kết nối (D-34); hệ thống cũ từng gặp vấn đề này | Bật Fluid compute; socket client tự kết nối lại và tải lại dữ liệu (04); đo độ trễ ở M7-10, không đạt thì chuyển API sang máy chạy liên tục |
| Chấm công GPS trên web dễ giả vị trí và phụ thuộc quyền định vị của trình duyệt (D-37) | Lưu toạ độ và độ chính xác mỗi lần chấm; quản lý xem được trên bảng công; tuỳ chọn chụp ảnh (HR-22) |
| Gần 150 task của GĐ 0 và GĐ 1 trước lần chạy thật đầu tiên | Chấp nhận; giữ từng mốc chạy được trên máy dev và có E2E |
| Mất kết nối socket làm màn hình bếp hay quầy đứng hình mà không ai biết | Client tự kết nối lại và tải lại dữ liệu; hiện rõ trạng thái mất kết nối (04 mục "Realtime") |
| Hoá đơn điện tử làm sau (D-27) nhưng quy định có thể buộc làm sớm | Đơn lưu sẵn thuế theo từng thuế suất và `invoice_number`, nên thêm EXT-20 sau không phải đổi dữ liệu đơn |
| Chưa có kế hoạch chuyển từ hệ thống cũ | 00 mục 2.1, task M7-14 |
