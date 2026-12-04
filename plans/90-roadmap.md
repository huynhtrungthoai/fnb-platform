# 90. Roadmap

Cập nhật lần cuối: **2026-12-04**

## Cách dùng

- `[ ]` chưa làm · `[~]` đang làm · `[x]` xong · `[-]` bỏ/hoãn (ghi lý do)
- Mỗi task có mã riêng (`M2-05`) và tham chiếu mã chức năng trong plan tính năng (`MENU-20`).
- Một task chỉ được tick `[x]` khi: code xong, có test, `pnpm verify` xanh (typecheck, lint, Prettier, test, build), chuỗi mới có đủ `vi` và `en`, và đã thử chạy thật.
- Cuối mỗi mốc: cập nhật bảng tiến độ, ghi vào nhật ký ở cuối file.
- Task tính năng nào cũng gồm phần quyền của nó: khai báo mã quyền, guard API, `<Can>` ở giao diện, gán nhóm mặc định, tên vi/en ([06](06-permissions.md) mục 11). Không tách thành task riêng.
- Task GĐ 0 và GĐ 1 chia chi tiết. Các giai đoạn sau chia ở mức nhóm việc, sẽ tách nhỏ khi tới lượt.

## Tiến độ tổng

| Giai đoạn | Mốc | Nội dung | Trạng thái | Task |
|---|---|---|---|---|
| Chuẩn bị | P | Tài liệu, quy chuẩn, chốt quyết định | Đang làm | 10/13 |
| GĐ 0 | M0 | Scaffold monorepo | Đang làm | 13/14 |
| GĐ 0 | M1 | Nền tảng: auth, phân quyền, chi nhánh, realtime, hàng đợi | Xong | 26/26 |
| GĐ 1 | M2 | Thực đơn | Xong | 15/16 (1 hoãn) |
| GĐ 1 | M3 | POS bán hàng, ca, sổ quỹ, máy in và mẫu in, offline | Đang làm | 38/44 |
| GĐ 1 | M4 | Bếp (phần bàn hoãn, D-26) | Xong | 9/9 (6 hoãn) |
| GĐ 1 | M5 | Thanh toán QR | Chưa bắt đầu | 0/10 |
| GĐ 1 | M6 | Kho cơ bản | Chưa bắt đầu | 0/17 |
| GĐ 1 | M7 | Báo cáo, E2E, chạy thử | Chưa bắt đầu | 0/15 |
| GĐ 1.5 | M8 | POS Android | Chưa bắt đầu | 0/10 |
| GĐ 2 | M9 | Nhân sự, chấm công, lương | Chưa bắt đầu | 0/9 |
| GĐ 3 | M10 | Web khách hàng | Chưa bắt đầu | 0/11 |
| GĐ 4 | M11 | App khách hàng | Chưa bắt đầu | 0/5 |
| GĐ 5 | M12 | Zalo Mini App | Chưa bắt đầu | 0/5 |
| GĐ 6 | — | Mở rộng | Chưa lên lịch | — |

Thứ tự phụ thuộc: `M0 → M1 → M2 → M3 → (M4, M5, M6 song song được) → M7 → M8 → M9 → M10 → M11 → M12`.

- M4, M5, M6 song song được vì gateway Socket.IO và hàng đợi BullMQ đã có từ M1 (M1-25, M1-26; D-25).
- Quán bán tại quầy, thanh toán ngay (D-26): nên làm **M5 (QR) trước M4 (bếp)** vì thanh toán là bước đầu của mọi đơn; phần bàn của M4 hoãn sang GĐ 6.

---

## P. Chuẩn bị

- [x] **P-01** Chốt phạm vi và các quyết định lớn (D-01 → D-09)
- [x] **P-02** Viết tài liệu kiến trúc và đặc tả tính năng
- [x] **P-03** Lập roadmap
- [x] **P-07** Quy chuẩn: `AGENTS.md`, `CLAUDE.md`, `docs/code-style.md`, `docs/ui-rules.md`, plan 00–03 và 40
- [x] **P-08** Plan phân quyền: quyền theo tính năng, nhóm quyền mặc định và tuỳ chỉnh, hạn mức ([06](06-permissions.md))
- [x] **P-11** Phân tích logo và mặt tiền quán, đề xuất bộ màu và nhận diện ([07](07-brand.md))
- [ ] **P-04** Bạn rà soát plan tính năng và bộ quy chuẩn, chỉnh phạm vi GĐ 1 nếu cần
- [x] **P-05** Xác nhận các đề xuất D-10 (NestJS 12), D-11 (TypeScript 6.0), D-12 (pnpm 11.29)
- [ ] **P-06** Trả lời các câu hỏi cần cho M3: máy in và mẫu máy cầm tay (O-03). Đã trả lời: thuế (D-28), giờ chốt ngày (D-36), phí dịch vụ và làm tròn (D-46), đóng ca (D-47)
- [ ] **P-09** Bạn rà bảng quyền của bảy nhóm mặc định và hạn mức (06 mục 4, 5; O-13). Đã trả lời: O-14 (D-40), O-15 (D-41)
- [x] **P-10** Duyệt bộ màu (theo mã đo từ logo), nút chính đỏ, tên thương hiệu; nhận logo 1297 px (07, D-21)
- [x] **P-12** Rà soát chéo toàn bộ plan, bổ sung phần thiếu; thêm plan in ấn ([18](18-printing.md))
- [x] **P-13** Xác nhận D-22, D-23, D-24; D-25 (realtime và hàng đợi làm từ M1); trả lời O-16, O-09, O-05 (thuế), O-10

---

## GĐ 0 — Nền móng

### M0. Scaffold monorepo

Kết quả: clone repo, chạy 3 lệnh là có API + Admin + POS trống chạy được, CI xanh.

- [x] **M0-01** Khởi tạo pnpm workspace + Turborepo, ghim `packageManager`, `.nvmrc`, `.editorconfig`
- [x] **M0-02** `packages/config`: tsconfig strict, ESLint flat config với các rule bắt buộc (`docs/code-style.md` mục 5), Prettier
- [x] **M0-03** `docker-compose.yml`: Postgres 17, Redis, MinIO; file `.env.example`
- [x] **M0-04** `apps/api`: NestJS khung, endpoint `/health`, đọc và kiểm tra biến môi trường
- [x] **M0-05** `packages/contract`, `packages/utils` (tiền VND, ngày giờ, UUID v7) kèm unit test
- [x] **M0-06** `packages/design-tokens`: `tokens.json` ba lớp `palette` → `semantic` (sáng/tối) → `theme` (`admin`, `pos` trước) + bộ sinh biến CSS/Tailwind 4 theo `data-theme` × `data-mode` và theme native (03 mục 5); giá trị màu, bo góc, phông lấy từ 07; `contrast.test.ts` kiểm tương phản mọi theme × hai chế độ (07 mục 3)
- [x] **M0-07** `packages/ui-web` và `packages/ui-pos` nền (shadcn trên token, README); `apps/admin` (theme `admin`) và `apps/pos` (theme `pos`): Vite + React + TanStack Router, trang mẫu `/dev/components`; `LanguageSwitcher` và `ThemeSwitcher` (Theo hệ thống / Sáng / Tối, lưu trên thiết bị) chạy được (03 mục 5.3, 7, 10)
- [x] **M0-08** Script gốc: `dev`, `build`, `typecheck`, `lint`, `lint:fix`, `format`, `format:check`, `test`, `verify`, `db:*`, `infra:*`
- [~] **M0-09** GitHub Actions chạy `pnpm verify` — *Đã thêm `.github/workflows/ci.yml` (YAML hợp lệ; cùng chuỗi lệnh `pnpm install --frozen-lockfile && pnpm verify` đã chạy xanh trên một bản clone sạch ở máy dev). **Chưa kiểm:** workflow chưa chạy trên GitHub vì chưa push. Tick sau lần push đầu tiên có CI xanh.*
- [x] **M0-10** Cập nhật `AGENTS.md` (trạng thái, lệnh thật) và `README.md` (cách chạy); ghi rõ `brands/` không thuộc giấy phép MIT (01 mục 1)
- [x] **M0-11** `packages/i18n`: i18next, `locales/vi` và `locales/en`, kiểu của key, `formatMoney`, `formatDate`, `localize` (40 mục 10)
- [x] **M0-12** `scripts/check-filenames.mjs` và `scripts/check-i18n.mjs`, gắn vào `pnpm lint`
- [x] **M0-13** `.githooks/pre-commit`: ESLint + Prettier trên file đã stage, kiểm tra tên file
- [x] **M0-14** Rule ESLint ranh giới: thư viện UI gốc chỉ trong `packages/ui-*`, app chỉ import `ui-*` của nền tảng mình, không import chéo app, không chuỗi hiển thị viết cứng, không mã màu, ngoại lệ cho biến thể trạng thái và biến CSS của shadcn (03 mục 7.4); ràng buộc import giữa các package (02 mục 2)

### M1. Nền tảng (đặc tả: [10](10-foundation.md), phân quyền: [06](06-permissions.md))

Kết quả: đăng nhập Admin, tạo chi nhánh, nhân viên, nhóm quyền (mặc định và tuỳ chỉnh); API chặn đúng theo quyền và chi nhánh.

API khung
- [x] **M1-01** Drizzle: kết nối, helper cột chuẩn, quy trình migration, lệnh seed
- [x] **M1-02** Định dạng phản hồi chung, bộ lọc lỗi, mã lỗi nghiệp vụ, phân trang
- [x] **M1-03** Pipe validate Zod + sinh tài liệu OpenAPI
- [x] **M1-04** Logging có request id; giới hạn tần suất cho đăng nhập
- [x] **M1-05** Hạ tầng test tích hợp với Postgres thật — *CSDL riêng `fnb_test` trên Postgres của compose, không dùng Testcontainers (02 mục 3.4). Workflow CI đã thêm service Postgres và Redis nhưng **chưa chạy trên GitHub** (cùng tình trạng với M0-09).*

Nghiệp vụ
- [x] **M1-06** Chi nhánh và cấu hình chi nhánh — CORE-01, 02
- [x] **M1-07** Nhân viên, gán nhóm quyền theo chi nhánh hoặc tất cả chi nhánh — CORE-10, 11
- [x] **M1-08** Đăng nhập bằng tên đăng nhập + PIN 6 số, refresh token xoay vòng, đăng xuất, thu hồi phiên — CORE-12, 15
- [x] **M1-09** PIN 6 số: quy tắc PIN, PIN tạm buộc đổi, tự đổi PIN, admin đặt lại và mở khoá, khoá tài khoản sau 5 lần sai; super admin đăng nhập Admin bằng mật khẩu (`credential_type`), tự mở khoá sau 30 phút, lệnh đặt lại mật khẩu trên server — CORE-13, 14; 10 mục "Tài khoản nhân viên"
- [x] **M1-10** `definePermissions` + kiểu `PermissionCode` trong contract, đồng bộ vào CSDL, seed bảy nhóm quyền mặc định — CORE-20, 21
- [x] **M1-11** Guard mặc định cấm (`@RequirePermission` / `@Authenticated` / `@Public`), ngữ cảnh chi nhánh, quyền cấp doanh nghiệp — CORE-23
- [x] **M1-12** Duyệt tại chỗ bằng PIN của người có quyền — CORE-24
- [x] **M1-23** Nhóm quyền tuỳ chỉnh, nhân bản, khôi phục mặc định, hạn mức, chống tự nâng quyền; cache quyền + tín hiệu `permissions.changed` — CORE-22, 25 → 28
- [x] **M1-13** Thiết bị POS: đăng ký, thu hồi, token thiết bị, phiên nhân viên bằng PIN — CORE-30, 31, 33
- [x] **M1-14** Audit log: interceptor ghi + API tra cứu — CORE-40
- [x] **M1-15** Upload ảnh lên lưu trữ S3 — CORE-42
- [x] **M1-16** Seed: tài khoản Chủ, một chi nhánh mẫu
- [x] **M1-25** Hạ tầng hàng đợi BullMQ trên Redis: module chung, thử lại, job lỗi (D-25)
- [x] **M1-26** Gateway Socket.IO (xác thực, room chi nhánh, Redis adapter) và socket client trong `api-client`: tự kết nối lại, tải lại dữ liệu khi kết nối lại, trạng thái mất kết nối (D-25) — *gateway gắn trên HTTP server của API (không qua `@nestjs/websockets`), chỉ WebSocket; Admin mở socket theo chi nhánh đang chọn; chỉ báo mất kết nối trên màn hình làm ở POS/KDS (M3, M4) bằng `useRealtimeStatus`. Chưa chạy trên Vercel (M7-10)*

Admin
- [x] **M1-17** `packages/api-client`: HTTP client, tự refresh token, hook Query — *dùng thẳng mã nguồn như `ui-web` (không build); refresh dùng chung một lần và khoá Web Lock giữa các tab; Admin đã gắn `ApiProvider`, POS gắn ở M3 (phiên thiết bị). Socket client làm ở M1-26.*
- [x] **M1-18** Đăng nhập, layout, menu theo quyền, bộ chọn chi nhánh — CORE-03 — *một ô "PIN hoặc mật khẩu" theo plan 10 (mockup A1 đã sửa trong repo); chi nhánh đang chọn lưu trên máy (`fnb.admin.branch`), đổi chi nhánh thì xoá cache dữ liệu; quyền của màn hình = quyền tại chi nhánh đang chọn + quyền cấp doanh nghiệp*
- [x] **M1-19** Màn hình Chi nhánh — *tab Thiết bị của mockup làm ở M1-21*
- [x] **M1-20** Màn hình Nhân viên (phân quyền theo chi nhánh, xem quyền thực tế), Nhóm quyền (`PermissionMatrix`, hạn mức, so sánh) — CORE-29
- [x] **M1-21** Màn hình Thiết bị, Nhật ký — CORE-41 — *chưa có "Xuất CSV" của mockup Nhật ký*
- [x] **M1-22** Test tích hợp: phân quyền theo chi nhánh, vòng đời token, khoá tài khoản sau 5 lần sai PIN và mở khoá — *`apps/api/src/foundation-flows.int.test.ts`*
- [x] **M1-24** `route-permissions.test.ts` (mọi endpoint có khai báo quyền) và `scripts/check-permissions.mjs` — 06 mục 11 — *file test là `apps/api/src/route-permissions.int.test.ts` vì khởi động `AppModule` thật (02 mục 3.4)*

---

## GĐ 1 — Web Admin + POS web

### M2. Thực đơn (đặc tả: [11](11-menu.md))

Kết quả: tạo được thực đơn đầy đủ có tuỳ chọn, giá theo chi nhánh; có API snapshot cho POS.

- [x] **M2-01** Schema và migration nhóm `catalog` (tên hai ngôn ngữ `{vi, en}`, cột tìm kiếm bỏ dấu có chỉ mục) — *thêm bảng `branch_modifiers` cho tạm hết tuỳ chọn theo chi nhánh; mô tả ở 11 mục "Dữ liệu chính"*
- [x] **M2-02** API nhóm món, sắp xếp — MENU-01, 02, 03 — *theo mockup TD1: màu chọn trong 6 màu thương hiệu, hai cờ hiện trên POS / kênh khách (migration `0012`). Tăng phiên bản thực đơn làm ở M2-07 (`TODO(M2-07)`); mục đích ảnh `menu` cho upload làm cùng màn hình ở M2-08; trạm chế biến mặc định của nhóm làm ở M4*
- [x] **M2-03** API món và biến thể — MENU-10, 11, 12, 14, 15, 16 — *mockup form món (`admin-menu-edit`) chưa có loại món, đơn vị tính, thuế suất riêng: thêm vào mockup khi dựng form ở M2-10. Trạm chế biến (MENU-13) làm ở M4*
- [x] **M2-04** API nhóm tuỳ chọn, tuỳ chọn, gán cho món — MENU-20 → 25 — *MENU-24 (tạm hết tuỳ chọn) là theo chi nhánh, làm cùng M2-05; chọn lặp đặt ở cấp nhóm theo mockup TD2*
- [x] **M2-05** API bật/tắt, giá theo chi nhánh, tạm hết — MENU-30, 31, 32 — *gồm MENU-24 (tạm hết tuỳ chọn). Lọc danh sách món theo chi nhánh và trạng thái tạm hết (mockup danh sách món) làm cùng màn hình ở M2-09; món tự chuyển tạm hết khi mọi tuỳ chọn bắt buộc tạm hết tính ở snapshot (M2-07)*
- [x] **M2-06** Sao chép cấu hình giữa chi nhánh — MENU-33
- [x] **M2-07** Phiên bản thực đơn theo chi nhánh + API snapshot trả toàn bộ thực đơn của chi nhánh — MENU-40 — *`/sync/snapshot` của POS (M3-14) gói snapshot này cùng nhân viên, quyền, cấu hình chi nhánh*
- [x] **M2-08** Admin: Nhóm món (kéo thả sắp xếp) — *`/categories` theo mockup TD1. Chưa có: ảnh nhóm (làm cùng `ImageUpload` ở M2-10), trạm chế biến mặc định (M4)*
- [x] **M2-09** Admin: Danh sách món, tìm và lọc — MENU-18 — *chi nhánh là chi nhánh đang làm việc (thanh trên) thay cho ô lọc chi nhánh của mockup; chưa có: cột trạm (M4), nút Thêm món và mở form khi bấm tên (M2-10), Xuất Excel (M2-14), chọn nhiều dòng (mockup chưa nói thao tác hàng loạt)*
- [x] **M2-10** Admin: Form món (thông tin, ảnh, biến thể, nhóm tuỳ chọn) — *`/products/new`, `/products/$id` theo mockup A4, thêm loại món, đơn vị tính, thuế suất riêng (đã thêm vào mockup). Chưa có: tab Theo chi nhánh (giá chi nhánh làm ở màn TD3, M2-12), trạm chế biến (M4), tab Lịch sử (nhật ký chung đã có ở `/audit-log`); nút Lưu chỉ đặt ở cuối form (một nút chính mỗi màn hình)*
- [x] **M2-11** Admin: Nhóm tuỳ chọn — *`/modifier-groups` theo mockup TD2. Cột Trạng thái (Đang bán/Tạm hết) của bảng tuỳ chọn là theo chi nhánh (MENU-24), đặt ở màn Giá theo chi nhánh (M2-12) thay vì panel này*
- [x] **M2-12** Admin: Giá và trạng thái theo chi nhánh — *`/branch-prices` theo mockup TD3; cột sửa được là chi nhánh đang làm việc (thanh trên), các chi nhánh khác người dùng xem được là cột chỉ xem. Khác mockup: bật/tắt bán và tạm hết tách thành cột riêng cạnh cột giá (để ô giá thẳng hàng giữa món và biến thể); tạm hết tuỳ chọn (MENU-24) nằm ở tab Tuỳ chọn; chưa có ô "Chỉ hiện giá riêng" (API danh sách món chưa lọc được theo giá riêng, lọc trên một trang sẽ sai)*
- [x] **M2-13** Admin: Xem trước thực đơn như POS — MENU-41 — *`/menu-preview` đọc snapshot của chi nhánh đang làm việc. Chưa có mockup riêng: bố cục theo màn bán hàng POS (tab nhóm, lưới món, hộp chi tiết) dựng bằng `ui-web`. Món tự tạm hết vì nhóm bắt buộc hết sạch tuỳ chọn chưa hiện (quy tắc nằm ở `pos-core`, M3)*
- [-] **M2-14** Nhập/xuất Excel — MENU-17 (ưu tiên thấp, hoãn được sang sau M3) — *hoãn sang sau M3: cần chọn thư viện đọc/ghi Excel (quyết định của người dùng, ghi vào 05 khi chốt); lần nhập đầu dùng script ở 00 mục 2.1. Quyền `menu.import_export` khai báo cùng endpoint khi làm*
- [x] **M2-15** Test tích hợp: ràng buộc tuỳ chọn, giá hiệu lực, xoá mềm, phiên bản — *từng quy tắc đã có test ở module `catalog` (M2-02 → M2-07); thêm luồng đầu cuối qua HTTP `apps/api/src/menu-flows.int.test.ts`*
- [x] **M2-16** Seed thực đơn mẫu — *bước seed `sample menu` (`apps/api/src/db/seed-menu.ts`): chỉ chạy khi chưa từng có nhóm món và không chạy ở production*

### M3. POS bán hàng (đặc tả: [12](12-pos-sales.md), [14](14-cash.md), [15](15-payments.md))

Kết quả: thu ngân ghép máy in, mở ca, bán mang đi bằng tiền mặt, in bill trên giấy K57 hoặc K80, đóng ca và in báo cáo ca; bán được khi mất mạng.

Đặc tả in ấn: [18](18-printing.md).

Spike (làm trước, kết quả ghi vào 05)
- [ ] **M3-00** Spike in ấn trên máy in thật của quán: POS web HTTPS gửi lệnh tới máy in LAN, Bluetooth cổ điển và BLE, in tiếng Việt dạng ảnh, tốc độ trên K57 và K80 — O-03, O-18

`pos-core`
- [x] **M3-01** Mô hình giỏ hàng, kiểm tra ràng buộc tuỳ chọn — POS-02, 03, 04 — *tối thiểu/tối đa đếm số tuỳ chọn khác nhau, lặp giới hạn bởi `maxRepeat`; món `open_price` mở hộp chọn để nhập giá; thiết kế ở 12 mục `pos-core`*
- [x] **M3-02** Bộ tính tiền: giảm giá, phí dịch vụ, VAT, phụ thu, làm tròn — POS-10 → 15 — *`CALC_VERSION = 1`; phí dịch vụ đọc từ chi nhánh (mặc định 0, O-05 còn mở); VAT tắt mặc định; làm tròn tiền mặt mặc định tắt, chờ chốt bước và chiều làm tròn*
- [x] **M3-03** Máy trạng thái đơn (hai trường `status`, `payment_status`, D-23) và món — *đơn đã trả tiền (kể cả một phần) không huỷ được, chỉ hoàn; món đã ra không huỷ được; quy tắc ở 12 mục `pos-core`*
- [x] **M3-04** Outbox (đánh số `seq`, quy tắc thử lại theo 04) + giao diện adapter lưu trữ kèm bộ test hợp đồng — SYNC-03, 04 — *thiết kế ở 04 mục "Outbox trong `pos-core`"; bản Dexie làm ở M3-17 và phải qua `outboxStorageContract`*
- [x] **M3-05** `PrintDocument` và các mẫu bill, tạm tính, báo cáo ca, phiếu nộp/rút, trang in thử; test snapshot ở K57 và K80 — PRINT-01, 02, 20, 24, 26 — *thiết kế ở 18 mục "`PrintDocument` trong `pos-core`"; nhãn in qua tham số, namespace i18n `print` thêm khi app nối vào (M3-26, M3-32); cỡ chữ của mẫu làm ở M3-32*
- [x] **M3-06** Unit test đầy đủ cho các mục trên — *235 test; danh sách ở 12 mục `pos-core` "Test"; không đo độ phủ vì chưa có thư viện coverage trong catalog*

API
- [x] **M3-07** Schema `orders`, `payments`, `cash` — *20 bảng trong 4 module (`orders`, `payments`, `cash`, `sync`), migration 0015, 0016 (sổ quỹ và lịch sử đơn chỉ ghi thêm); danh sách bảng ở 12, 14, 15 mục "Dữ liệu chính"*
- [x] **M3-08** Tạo/sửa đơn, server tính lại tiền, snapshot món — *`POST /orders`, `PUT /orders/:id`, `GET /orders`, `GET /orders/:id`; online lệch tổng thì `ORDER_TOTAL_MISMATCH`, offline giữ số của máy và gắn cờ; thiết kế ở 12 mục "API đơn hàng"*
- [x] **M3-09** Giảm giá, huỷ món, huỷ đơn, lý do, hạn mức theo nhóm quyền — POS-20 → 24 — *`PermissionGate` kiểm quyền và hạn mức trong service (online cần token duyệt, offline gắn cờ); bỏ đơn nháp qua `/discard` không cần quyền; lý do mặc định qua bước seed*
- [x] **M3-10** Thanh toán tiền mặt và nhiều phương thức, tip — PAY-01 → 05 — *`POST /orders/:id/payments`; trả đủ thì đơn tự xuống bếp; ghi sổ quỹ tự động; chưa làm tròn tiền mặt (chờ chốt); thiết kế ở 15 mục "API thanh toán"*
- [x] **M3-11** Hoàn tiền toàn bộ và một phần — POS-23, PAY-20, 22 — *`POST /orders/:id/refunds`, tiền mặt từ két của ca; hoàn chuyển khoản (PAY-21) làm ở M5; thiết kế ở 15 mục "API thanh toán"*
- [x] **M3-12** Ca thu ngân: mở, nộp/rút, đóng, chuyển đơn sang ca sau, duyệt; ca gắn với két và quỹ; ca chỉ duyệt được khi đã nhận đủ lệnh — CASH-01 → 10 — *thiết kế ở 14 mục "API ca thu ngân"; ngưỡng ghi chú chênh lệch tạm là 0 (mọi chênh lệch cần ghi chú) chờ chốt*
- [x] **M3-13** Sổ quỹ: quỹ, loại, phiếu thu chi, tự ghi sổ — CASH-20 → 26 — *thiết kế ở 14 mục "API sổ quỹ"; huỷ phiếu bằng dòng đảo; thanh toán nhà cung cấp và trả lương tự ghi sổ ở M6, M9*
- [x] **M3-14** `/sync/snapshot` (kèm nhân viên, quyền, hạn mức, mã băm PIN của chi nhánh) và `/sync/push` idempotent theo `seq`, `catalogVersion`, `calcVersion`; đánh dấu lệnh offline trái quyền; quy tắc đồng bộ ở 04 — SYNC-01, 02, 07; 06 mục 7.3 — *thiết kế ở 04 mục "Đồng bộ trên server"; lệnh sau số `seq` còn thiếu nhận `retry` `SYNC_SEQ_GAP`; PIN offline = HMAC của mã băm bằng khoá thiết bị (06 mục 7.3)*
- [x] **M3-15** Sinh số hoá đơn theo thiết bị, khôi phục bộ đếm từ server; số thứ tự gọi món theo ngày — SYNC-06, POS-09 — *thiết kế ở 12 mục "Số hoá đơn và số thứ tự"*
- [x] **M3-35** Phí dịch vụ và làm tròn tiền mặt theo chi nhánh (D-46): cấu hình `cashRoundingStep` (mặc định 1.000đ, làm tròn lên; chủ quán xác nhận ngày 2026-12-02), `pos-core` `cashRoundingFromBranch`/`cashPaymentRounding`, server kiểm `roundingAmount` của thanh toán — POS-12, POS-15 — *phí dịch vụ đã có từ M1 (`serviceChargePercent`, mặc định 0); màn cấu hình Admin ở M3-29; bước 1.000đ đã xác nhận*
- [x] **M3-36** Quyền `order.print_bill`, `order.reprint`, `order.open_drawer` thành quyền thật (D-53): endpoint và lệnh outbox ghi nhận in bill, in lại, mở két không qua bán hàng vào nhật ký đơn và audit log; POS đổi khỏi quyền tạm — PRINT-07, 24; 06 mục 4.3 — *`POST /orders/:id/prints`, `/reprints`, `POST /cash-drawer/openings`, lệnh `order.print`, `order.reprint`, `cash_drawer.open`, ghi một lần theo id máy sinh; `printer.manage` khai báo ở M3-29 cùng bảng `printers`; thiết kế ở 18 mục "Ghi nhận in và mở két"*
- [x] **M3-37** Ô tip trên màn thanh toán POS, tip trên bill và báo cáo ca (D-54) — PAY-05 — *API đã nhận tip từ M3-10; POS gửi `tipAmount`, bill in dòng Tip, xem nhanh và báo cáo ca cộng tip tiền mặt vào tiền dự kiến; thiết kế ở 12 mục "POS web"*
- [x] **M3-38** Danh mục ghi chú mẫu cho món (D-55): Admin quản lý, đi trong snapshot, chọn bằng chip trên POS — POS-03, MENU-26 — *bảng `note_presets` (migration 0018), `/note-presets` với `menu.manage`, snapshot có `notePresets`; màn Admin `/note-presets`; chip `ChipGroup` trong hộp chọn món và hộp ghi chú; thiết kế ở 11 (MENU-26) và 12 mục "Thêm món vào đơn"*

POS web
- [x] **M3-16** Đăng ký thiết bị, màn hình khoá (chọn nhân viên, nhập PIN), hạn offline của snapshot — CORE-33 — *thiết bị lưu đăng ký và khoá bí mật dạng `CryptoKey` không xuất được trong IndexedDB; mở khoá online qua `/devices/session` rồi tải snapshot, mất mạng thì kiểm PIN bằng Argon2id (`hash-wasm`) + HMAC khoá thiết bị; sai 5 lần offline thì khoá trên máy, số lần sai báo lên server sau; phiên nhân viên chỉ trong bộ nhớ*
- [x] **M3-17** DB cục bộ (Dexie), tải và cập nhật snapshot — *bảng `kv` và `outbox` trên Dexie, `createDexieOutboxStorage` qua `outboxStorageContract`; `syncEngine` đẩy lệnh và tải lại snapshot mỗi 5 phút; thiết kế ở 04 mục "Đồng bộ trên POS web"*
- [x] **M3-18** Màn hình bán hàng: lưới món, tìm kiếm, giỏ; bố cục tablet và máy cầm tay (D-35) — POS-01 — *route `/sale`; tablet: lưới món + cột giỏ; màn hẹp và máy cầm tay: thanh tổng ở dưới mở giỏ trong `Dialog`; tìm không dấu theo `nameSearch`, tên và mã; "món hay bán lên đầu" chờ báo cáo bán chạy (M7)*
- [x] **M3-33** Đơn tạm và nhiều đơn song song, gắn khách vào đơn, số khách, nhập giá món thời giá — POS-05 → 08 — *đơn trên màn hình lưu cục bộ, `sendDraft` gửi `order.create`/`order.update`/giảm giá qua outbox; đơn tạm ở bảng Dexie `drafts`; thiết kế ở 12 mục "POS web"*
- [x] **M3-19** Hộp chọn biến thể và tuỳ chọn: mở khi chạm món có biến thể hoặc tuỳ chọn, chọn 1 hoặc chọn nhiều theo tối thiểu/tối đa, sửa lại từ dòng giỏ (12 mục "Thêm món vào đơn") — POS-02, 04 — *`ProductPicker`; ghi chú món nhập tự do vì chưa có danh mục ghi chú mẫu (làm ở M3-38)*
- [x] **M3-20** Giảm giá, phụ thu, hạn mức, duyệt tại chỗ bằng PIN (chạy được khi offline) — *`DiscountDialog`, `SurchargeDialog`, `useApproval`; PIN người duyệt kiểm trên máy bằng snapshot cả khi có mạng, lệnh mang `approval`*
- [x] **M3-21** Màn hình thanh toán — POS-30, 31, 32 — *`/payment` và `/paid/$id`; làm tròn lên theo D-46; số thứ tự offline có tiền tố máy, online lấy số server cấp sau khi đẩy outbox; ô tip làm ở M3-37*
- [x] **M3-22** Danh sách và chi tiết đơn, in lại — POS-40, 41 — *`/orders`: đơn của máy (offline) và cả chi nhánh (online); in lại có dấu bản in lại; quyền `order.reprint` chưa khai báo (câu hỏi mới)*
- [x] **M3-23** Mở ca, xem nhanh ca, nộp/rút, đóng ca và đếm tiền theo mệnh giá, in báo cáo ca; chạy được khi offline — 14 mục "Luồng trên POS", CASH-10 — *`/shift`; tính nhanh trên máy từ đơn và phiếu của máy; đếm mù và ghi chú chênh lệch theo D-47; thiết kế ở 14 mục "POS web"*
- [x] **M3-24** Thanh trạng thái đồng bộ, xử lý lệnh lỗi — SYNC-05 — *`/sync`; gửi lại lệnh bị từ chối, đồng bộ ngay, nhắc đăng nhập online*
- [x] **M3-25** PWA: cài đặt, chạy khi không có mạng — SYNC-08 — *`vite-plugin-pwa` + `workbox-window` (D-52); bản mới chờ thu ngân tải lại*
- [~] **M3-26** In: renderer ảnh và chữ, đường truyền LAN và Bluetooth theo kết quả M3-00, hàng đợi in lưu cục bộ, mở két — PRINT-04 → 09 — ***đã làm phần không phụ thuộc máy in**: renderer chữ ESC/POS và ảnh (canvas → `GS v 0`), giao diện `PrintTransport` + máy in xem trước, hàng đợi in Dexie, mở két kèm bill tiền mặt; **còn lại**: đường truyền LAN và Bluetooth, bảng mã tiếng Việt, đo tốc độ ảnh — chờ spike M3-00 (O-03, O-18); thiết kế ở 18 mục "POS web"*
- [~] **M3-31** POS: màn hình Máy in (thêm Bluetooth/LAN, khổ K57/K80, gán vai trò, in thử, trạng thái, tự kết nối lại, hàng đợi in) — PRINT-10 → 18 — ***đã làm**: `/printers` (danh sách, thêm/sửa/gỡ, khổ, kiểu dựng lệnh, vai trò bill chính/dự phòng, ngăn kéo, in thử, kết nối lại, hàng đợi in với in lại/chuyển máy dự phòng/huỷ), `PrinterStatus` mở màn này; **còn lại**: quét và ghép Bluetooth, in LAN thật, trạng thái hết giấy/mở nắp, tự kết nối lại theo sự kiện của máy in — chờ M3-00; cấu hình máy in lưu trên thiết bị, chưa đồng bộ lên server (M3-29)*

Admin
- [x] **M3-27** Danh sách đơn và chi tiết — *`/orders` (số liệu ngày, lọc, bảng) và `/orders/$id` (chỉ xem: món, tiền, thu, hoàn, lịch sử); API thêm `/orders/day-summary`, `/orders/:id/events`, tên người tạo và mã máy trong danh sách; thiết kế ở 12 mục "Admin (M3-27)"*
- [x] **M3-28** Ca thu ngân và duyệt; sổ quỹ, phiếu thu chi — *`/cash-sessions` (lọc trạng thái, báo cáo ca, duyệt và khoá) và `/cash-book` (quỹ, sổ theo ngày, phiếu thu/chi/chuyển quỹ, huỷ bằng bút toán đảo, quỹ và loại thu chi); API thêm tên và doanh thu vào danh sách ca, tên người ghi vào sổ quỹ; thiết kế ở 14 mục "Admin (M3-28)"*
- [x] **M3-29** Cấu hình: lý do huỷ, phương thức thanh toán, máy in theo chi nhánh — CORE-32 — *`/order-reasons` (`order.manage_reasons`, DN), `/payments` (`payment.manage_methods`), khối Máy in ở màn Thiết bị (`printer.manage`, bảng `printers` migration 0019, snapshot `printers`), ô bước làm tròn tiền mặt ở màn Chi nhánh (phí dịch vụ đã có); POS Máy in đổi sang `printer.manage`; gắn máy in với thiết bị chưa đồng bộ (cùng M3-31)*
- [x] **M3-32** Mẫu in theo chi nhánh: bật/tắt khối, nội dung hai ngôn ngữ, tuỳ chọn, xem trước K57/K80 trên Admin và POS — PRINT-03, 21 → 23 — *bảng `print_templates` (migration 0020), `/print-templates/receipt` (`printer.manage`), snapshot `receiptTemplate`; Admin HT8 với xem trước bằng `pos-core`; POS in theo mẫu và có "Xem trước mẫu in"; `fontSize` lớn trong `pos-core`; thiết kế ở 18 mục "Mẫu in theo chi nhánh"*

Bổ sung sau khi làm xong M3 (yêu cầu ngày 2026-12-02)
- [x] **M3-39** Hoàn tiền trên POS (D-56): chi tiết đơn → hoàn cả đơn hoặc từng món, lý do, số hoàn từ `pos-core` (`planRefund`), `order.refund` và `maxRefundAmount` hoặc duyệt PIN tại chỗ (offline), `ConfirmDialog` nguy hiểm, tiền mặt từ két của ca, lệnh outbox `order.refund`, phiếu hoàn in K57/K80; Admin xem các lần hoàn trong chi tiết đơn — POS-23, PAY-20, 22 — *API và lệnh `order.refund` của `/sync/push` đã có từ M3-11, M3-14; hoàn kho do quản lý quyết định trên Admin ở M6 (D-59), hoàn đơn của máy khác ở M3-42; thiết kế ở 12 mục "POS web" dòng "Hoàn tiền"*
- [x] **M3-40** Quản lý chi nhánh tự thêm lý do riêng của chi nhánh (D-57): `order.manage_reasons` thành quyền cấp chi nhánh, có ở nhóm Quản lý; lý do dùng chung cần bản gán tất cả chi nhánh; màn Admin "Lý do" có lọc phạm vi và ô chọn chi nhánh — POS-24; 06 mục 4.3 — *endpoint `{ branch: 'any' }`, `canManageReasonsOf` trong `OrderReasonsService`; migration 0022 thêm quyền cho nhóm Quản lý đã có; snapshot POS giữ nguyên (dùng chung + riêng chi nhánh)*
- [x] **M3-41** Mã chứng từ đánh số theo chi nhánh (D-58): phiếu thu/chi/chuyển quỹ `PT`/`PC`/`CQ`, nộp/rút két `NT`/`RT`, ca `CA`, phiếu hoàn `HT` thay cho id rút gọn trên Admin, POS và bản in — *bộ đếm `document_counters` (module `branches`, khoá dòng trong transaction), bảng `cash_vouchers`, cột `code`/`provisional_code` của `cash_sessions` và `refunds`, migration 0021 đánh số dữ liệu cũ; POS hiện mã tạm `<tiền tố>-<mã máy>-<seq>` tới khi `/sync/push` trả `documentCode`; tìm đơn theo mã phiếu hoàn; số hoá đơn giữ dạng M3-15; thiết kế ở 12 mục "Mã chứng từ"*
- [x] **M3-42** Hoàn đơn của máy khác cùng chi nhánh trên POS khi có mạng (D-60; sửa theo D-62: đọc lại đơn từ server trước khi hoàn, server từ chối lệnh online vượt số còn lại): chi tiết đơn tải từ `GET /orders/:id`, dùng lại hộp hoàn tiền của M3-39, tiền mặt từ két của ca đang mở trên máy hoàn; offline khoá nút kèm lời giải thích; test tích hợp API và test màn POS — POS-23, PAY-20, 22 — *`BranchOrderDetailDialog`, `RefundTarget` chung cho đơn của máy và của server, lần hoàn lưu ở `kv` `branch-refunds` cho báo cáo ca; server không phải sửa; thiết kế ở 12 mục "POS web" dòng "Hoàn đơn của máy khác"*
- [ ] **M3-43** Tiền đã ra khỏi két thì server luôn ghi lần hoàn (D-65): lệnh `order.refund` mang `cashHandedOut`, server chạy lại một lần lệnh đã `rejected` khi lần gửi lại mang cờ, cờ `REFUND_AFTER_REJECT`; POS gắn cờ khi chuyển lệnh sang offline và không để lệnh nằm ở danh sách bị từ chối — POS-23, SYNC-04
- [ ] **M3-44** Báo quản lý khi có lần hoàn bị gắn cờ (D-66): cột `refunds.flags`, sự kiện `refund.flagged` tới người có `cash.approve_session`, `Toast` trên Admin, badge ở danh sách ca, khối cảnh báo và ghi chú bắt buộc khi duyệt ca — CASH-09, POS-23

Kiểm chứng
- [~] **M3-30** Test tích hợp (tính tiền, idempotency, đối soát ca) + thử offline thủ công + in thử trên máy in thật ở K57 và K80 — ***đã làm** phần tự động: `apps/api/src/pos-flows.int.test.ts` (tổng của `pos-core` khớp server có phí dịch vụ, giảm giá, phụ thu; sai tổng online bị từ chối, offline bị gắn cờ; một ca offline đẩy hai lần chỉ ghi một lần; tiền dự kiến của ca khớp sổ quỹ, đếm đúng thì chênh lệch 0 và duyệt được); **còn lại, chờ bạn**: thử offline thủ công trên máy POS thật và in thử K57/K80 trên máy in thật (cần máy in, M3-00); thiết kế ở 12 mục "Test tích hợp (M3-30)"*

### M4. Bếp (đặc tả: [13](13-tables-kitchen.md))

Kết quả: đơn thanh toán xong thì phiếu xuống đúng trạm, bếp bấm xong thì quầy biết để gọi số, các máy thấy cùng trạng thái. Các task phần bàn đánh dấu `[-]`: hoãn sang GĐ 6 theo D-26 (EXT-47).

Bếp dùng cả phiếu in và màn hình, mỗi trạm chọn một hoặc cả hai; phiếu in làm trước (D-63). Thứ tự làm: M4-01 → M4-07 → M4-08 → M4-11 → M4-14 → M4-09 → M4-15 → M4-16 → M4-17.

- [x] **M4-01** Schema `kitchen` — *4 bảng `kitchen_stations`, `kitchen_routes`, `kitchen_tickets`, `kitchen_ticket_items` (migration `0023_kitchen`); `kitchen_routes` thay tên `product_stations` vì định tuyến cả nhóm món và món; enum trạng thái, loại phiếu, ưu tiên ở `packages/contract/src/kitchen.ts`; thiết kế ở 13 mục "Dữ liệu chính"*
- [-] **M4-04** API khu vực, bàn, tạo hàng loạt, QR bàn — TABLE-01 → 05
- [-] **M4-05** Phiên bàn: mở, gọi thêm, khoá đơn có hết hạn và giành lại — TABLE-12, 18
- [-] **M4-06** Chuyển, gộp, tách đơn, chuyển món, tách bàn đã gộp — TABLE-13 → 17, 19
- [x] **M4-07** Trạm chế biến và định tuyến — KDS-01, 02, 03 — *`/kitchen/routing`, `/kitchen/stations`, `PUT /kitchen/routes`; quyền `kitchen.view`, `kitchen.manage_stations`; định tuyến món → nhóm món → nhóm cha bằng `createKitchenRouter` của `pos-core`, món không định tuyến không xuống bếp; snapshot POS có `kitchen`; thiết kế ở 13 mục "Trạm và định tuyến"*
- [x] **M4-08** Gửi bếp tự động khi đơn thanh toán xong: tách phiếu theo trạm, phiếu huỷ — KDS-10, 12, 13 — *phiếu tạo trong transaction thanh toán qua `OrderKitchenRelay`; giữ cách chia và id phiếu POS đã in (`kitchenTickets` của thanh toán, D-63), không dùng được thì server tự chia; hoàn tiền món chưa xong sinh phiếu huỷ; `GET /kitchen/tickets`, `POST /kitchen/orders/:orderId/priority`; sự kiện `ticket.created`/`ticket.updated` sau commit; thiết kế ở 13 mục "Gửi bếp và phiếu huỷ"*
- [x] **M4-09** Trạng thái phiếu và món, báo quầy đơn xong kèm số thứ tự qua socket — KDS-21, 24 — *`/kitchen/tickets/:id/start|done|items/:itemId/status` (`kitchen.update`), món của đơn theo phiếu; `order.ready` khi mọi phiếu ở trạm có màn hình xong; `GET /kitchen/pickup`, `POST /orders/:id/hand-over`; POS route `/pickup` (mockup `pos-orders`) sống qua socket, hỏi lại mỗi 10 giây khi socket mất; thiết kế ở 13 mục "Trạng thái phiếu và gọi số"*
- [-] **M4-10** Admin: Khu vực, bàn, thiết kế sơ đồ
- [x] **M4-11** Admin: Trạm và định tuyến — *`/kitchen-stations` (TD4): thẻ trạm có cách nhận phiếu, mốc phút, cảnh báo trạm chỉ dùng màn hình; bảng định tuyến nhóm món/nhóm con/món với kết quả thực tế; khác mockup ghi ở 13 mục "Admin: Trạm và định tuyến" và `ui-mockup/README.md`*
- [-] **M4-12** POS: Sơ đồ bàn realtime — TABLE-10, 11
- [-] **M4-13** POS: Chi tiết bàn, chuyển/gộp/tách, tách thanh toán
- [x] **M4-14** Mẫu phiếu chế biến và phiếu huỷ ở K57/K80, máy in theo trạm và máy dự phòng — KDS-11, 14; PRINT-13, 25 — *`buildKitchenTicketDocument` (snapshot `kitchen-*`, `void-*`); POS thu tiền chia phiếu bằng snapshot, gửi cách chia kèm thanh toán, in qua hàng đợi (trạm màn hình chỉ in ra máy dự phòng khi offline), phiếu huỷ khi hoàn món, in lại phiếu bếp; máy in có trạm chính/dự phòng, tự chuyển sang máy dự phòng khi hỏng, cảnh báo phiếu bếp lỗi. **Chỉ còn thiếu phần cứng**: in LAN/Bluetooth thật chờ spike M3-00 (`TODO(M3-00)`), hiện in qua máy in xem trước; thiết kế ở 13 mục "In phiếu chế biến", 18*
- [x] **M4-15** KDS: bảng phiếu, cảnh báo quá giờ, âm báo — KDS-20, 22, 27 — *route `/kitchen` của `apps/pos`, theme `kds`, thiết bị `kds` mở thẳng vào bảng; tab trạm có màn hình, `TicketCard` tô theo trạng thái và hai mốc phút của trạm, chạm món đổi trạng thái, nút bắt đầu/xong; chuông khi có phiếu mới và khi mất kết nối quá 10 giây; socket + hỏi lại mỗi 10 giây; thiết kế ở 13 mục "Màn hình bếp"*
- [x] **M4-16** KDS: xem gộp, lịch sử, báo tạm hết — KDS-23, 25, 26 — *cột `ItemTotals` gộp món còn làm; `/kitchen/history` với `POST /kitchen/tickets/:id/undo` (audit, quầy bỏ số); hộp "Báo tạm hết món" dùng sold-out của M2-07; thiết kế ở 13 mục "Xem gộp, lịch sử, báo tạm hết"*
- [x] **M4-17** Test tích hợp: định tuyến, gửi bếp sau thanh toán; thử POS và KDS cùng lúc — *`kitchen-flows.int.test.ts` (POS và màn hình bếp cùng lúc trên socket thật, thanh toán offline giữ cách chia khi định tuyến đã đổi, phiếu huỷ khi hoàn); chạy thật hai trình duyệt POS + KDS với `pnpm dev` ngày 2026-12-04; in ra máy in thật chờ M3-00; thiết kế ở 13 mục "Kiểm thử"*

### M5. Thanh toán QR (đặc tả: [15](15-payments.md))

Kết quả: khách quét QR, vài giây sau POS tự báo đã thanh toán.

- [ ] **M5-01** Đăng ký SePay (D-44), nối tài khoản ngân hàng nhận tiền, chọn gói theo số giao dịch, lấy khoá thử
- [ ] **M5-02** Giao diện `PaymentProvider` + adapter SePay — PAY-18
- [ ] **M5-03** Yêu cầu thanh toán: sinh VietQR, mã tham chiếu, hết hạn — PAY-10, 14
- [ ] **M5-04** Webhook: kiểm tra chữ ký, lưu thô, xử lý qua hàng đợi (M1-25), idempotent — PAY-12
- [ ] **M5-05** Khớp giao dịch, xử lý thiếu/thừa/trùng — PAY-13, 15
- [ ] **M5-06** POS: hiển thị QR, chờ xác nhận realtime (hỏi lại khi socket mất), in QR lên tạm tính — PAY-11
- [ ] **M5-07** Xác nhận tay có quyền — PAY-16
- [ ] **M5-08** Admin: cấu hình cổng theo chi nhánh — PAY-19
- [ ] **M5-09** Admin: đối soát chuyển khoản, hoàn chuyển khoản — PAY-17, 21
- [ ] **M5-10** Test tích hợp với webhook giả lập; thử một giao dịch thật

### M6. Kho cơ bản (đặc tả: [16](16-inventory.md))

Kết quả: bán một món thì nguyên liệu tự giảm đúng định lượng; kiểm kê ra chênh lệch.

- [ ] **M6-01** Schema `inventory`
- [ ] **M6-02** Nguyên liệu, đơn vị, quy đổi — INV-01, 02
- [ ] **M6-03** Nhà cung cấp, kho theo chi nhánh — INV-03, 04
- [ ] **M6-04** Lõi sổ kho: ghi biến động + cập nhật tồn + giá vốn bình quân trong một transaction; quy tắc khi tồn âm và khi đảo phiếu (16)
- [ ] **M6-05** Định lượng món, biến thể, tuỳ chọn; giá vốn món — INV-10 → 14
- [ ] **M6-06** Phiếu nhập, thanh toán phiếu nhập — INV-20, 21, 22 — *mã `PN-<chi nhánh>-<số>` theo D-61*
- [ ] **M6-07** Phiếu xuất huỷ, điều chỉnh, đảo phiếu — INV-23, 24, 25 — *mã `XH`, `DC` theo D-61*
- [ ] **M6-08** Job trừ kho khi đơn thanh toán (hàng đợi từ M1-25), idempotent, định lượng theo ngày hiệu lực — INV-30, 33, 34
- [ ] **M6-09** Hoàn kho khi hoàn tiền do quản lý quyết định trên Admin (nút "Hoàn kho" trên lần hoàn ở chi tiết đơn, D-59; POS giữ `returnToStock = false`); hao hụt khi huỷ món — INV-31, 32
- [ ] **M6-10** Kiểm kê — INV-40, 41 — *mã `KK`, chốt tạo phiếu `DC` theo D-61*
- [ ] **M6-11** Admin: Nguyên liệu, nhà cung cấp
- [ ] **M6-12** Admin: Định lượng trong form món
- [ ] **M6-13** Admin: Phiếu nhập, phiếu xuất huỷ
- [ ] **M6-14** Admin: Kiểm kê
- [ ] **M6-15** Admin: Tồn kho, thẻ kho, cảnh báo tồn thấp — INV-42, 43, 44
- [ ] **M6-16** Báo cáo nhập–xuất–tồn, chênh lệch tiêu hao — INV-45, 46
- [ ] **M6-17** Test tích hợp: trừ kho theo định lượng, không trừ hai lần, giá vốn bình quân, kiểm kê

### M7. Báo cáo và hoàn thiện GĐ 1 (đặc tả: [17](17-reports.md))

Kết quả: chạy thử thật ở một chi nhánh.

- [ ] **M7-01** Lớp truy vấn báo cáo theo `business_date` và chỉ mục; đo tốc độ trên dữ liệu mẫu lớn (bảng tổng hợp chỉ làm nếu chậm quá 2 giây, 17)
- [ ] **M7-02** Dashboard, chế độ "tất cả chi nhánh" — RPT-01 → 04, CORE-04
- [ ] **M7-03** Báo cáo doanh thu — RPT-10 → 15
- [ ] **M7-04** Báo cáo món — RPT-20 → 23
- [ ] **M7-05** Báo cáo kiểm soát — RPT-30 → 34
- [ ] **M7-06** Bộ lọc chung, xuất Excel — RPT-50, 51
- [ ] **M7-07** Module `notifications` + Discord webhook: báo cáo cuối ngày và cảnh báo vận hành — RPT-52, D-33
- [ ] **M7-08** Playwright E2E toàn luồng: tạo món → mở ca → gọi món tại quầy → thanh toán → KDS → gọi số → kho giảm → báo cáo khớp
- [ ] **M7-09** Rà soát quyền: mọi endpoint có guard, mọi nút có kiểm tra quyền, bảng 06 mục 4 khớp code và khớp cách quán vận hành
- [ ] **M7-10** Triển khai lên Vercel + Neon (D-34): web tĩnh, API trên Functions có Fluid compute, worker BullMQ dạng daemon, Redis, lưu trữ S3; Dockerfile; sao lưu CSDL và thử khôi phục; đo khởi động nguội và độ trễ socket; viết `plans/42-release-ops.md`
- [ ] **M7-11** Giám sát lỗi và log trên môi trường thật; viết `plans/41-testing.md`
- [ ] **M7-12** Tài liệu hướng dẫn sử dụng cho thu ngân, bếp, quản lý
- [ ] **M7-13** Chạy thử tại một chi nhánh, thu phản hồi, sửa lỗi
- [ ] **M7-14** Kế hoạch và script chuyển từ hệ thống cũ: thực đơn, nhân viên, tồn đầu kỳ, quỹ đầu kỳ, ngày chuyển, quay lui (00 mục 2.1)
- [ ] **M7-15** Gửi cảnh báo lần hoàn bị gắn cờ (`refund.flagged`, D-66) ra Discord và thông báo đẩy qua module `notifications` của M7-07, tới quản lý chi nhánh — D-33, D-66

---

## GĐ 1.5 — POS Android

### M8 (đặc tả: [31](31-pos-android.md))

- [ ] **M8-01** Chọn mẫu tablet và máy cầm tay (D-35, O-03); khởi tạo app Expo trong monorepo, development build; component native trong `src/shared-components` theo thiết kế và tên của nền tảng POS (D-03)
- [ ] **M8-02** Adapter lưu trữ expo-sqlite cho outbox và snapshot — MPOS-05
- [ ] **M8-03** Đăng ký thiết bị, đăng nhập, PIN — MPOS-01
- [ ] **M8-04** Bán hàng và thanh toán — MPOS-02, 08 (tách theo màn hình khi tới M8)
- [ ] **M8-05** Bố cục tablet và máy cầm tay — MPOS-04, D-35 (sơ đồ bàn MPOS-03 hoãn theo D-26)
- [ ] **M8-06** In nhiệt Bluetooth/LAN/USB (renderer và đường truyền native cho `PrintDocument`), màn hình Máy in, mở két — MPOS-06, 07
- [ ] **M8-07** Ca thu ngân — MPOS-09
- [ ] **M8-08** Thông báo đẩy, quét mã — MPOS-10, 11
- [ ] **M8-09** Kiosk, giữ màn hình, OTA, log lỗi — MPOS-12 → 15
- [ ] **M8-10** Thử trên thiết bị thật, phát hành APK nội bộ

---

## GĐ 2 — Nhân sự

### M9 (đặc tả: [20](20-hr.md))

- [ ] **M9-01** Lấy con số cụ thể cho lương: mức phạt đi trễ, ân hạn, phụ cấp, hệ số tăng ca (cách làm đã chốt ở D-37, D-38)
- [ ] **M9-02** Hồ sơ nhân viên, mức lương theo ngày hiệu lực — HR-01 → 04
- [ ] **M9-03** Mẫu ca, xếp lịch tuần, yêu cầu đổi ca/nghỉ — HR-10 → 15
- [ ] **M9-04** Trang `/me` trong Admin cho nhân viên, bố cục điện thoại — HR-12, D-37
- [ ] **M9-05** Chấm công GPS trên `/me`: bán kính theo chi nhánh, lưu toạ độ và độ chính xác, đánh dấu lần chấm cần xem lại — HR-20, 21, 22, 28
- [ ] **M9-06** Ghép ca, quy tắc trễ/sớm/tăng ca, sửa công, bảng công — HR-23 → 27
- [ ] **M9-07** Bộ tính lương: giờ, tháng, hệ số, phụ cấp, thưởng phạt, tạm ứng — HR-30 → 36
- [ ] **M9-08** Bảng lương: nháp, chỉnh, chốt, trả lương, phiếu lương — HR-37 → 41
- [ ] **M9-09** Trang nhân viên tự xem lịch, công, lương; báo cáo chi phí lương

---

## GĐ 3 — Web khách hàng

### M10 (đặc tả: [21](21-customers.md))

- [ ] **M10-01** Chốt hình thức giao hàng; tạo tài khoản Brevo và dự án Firebase (D-33); tách plan 21 thành plan 22 → 26 và chia lại task của M10
- [ ] **M10-02** Tài khoản khách: số điện thoại + PIN 6 số, email, đặt lại PIN qua email (Brevo), khoá sau 5 lần sai, hồ sơ, địa chỉ — CUS-01 → 04, 07
- [ ] **M10-03** Quản lý khách ở Admin, gộp khách POS và online — CUS-05, 06
- [ ] **M10-04** Web khách: khởi tạo `apps/customer-web` trên `ui-web` với theme `customer` (đầu trang thương hiệu, hoạ tiết sóng, `ProductCard`, `BottomBar`; 03 mục 5.2, 10); chọn chi nhánh, thực đơn, giỏ, đặt đơn — ORD-01 → 06
- [ ] **M10-05** Nhận đơn online ở POS, theo dõi trạng thái, thông báo đẩy qua Firebase — ORD-07 → 12
- [ ] **M10-06** Gọi món tại bàn bằng QR — QR-01 → 07
- [ ] **M10-07** Đặt bàn phía khách: chỗ trống, đặt, cọc, nhắc lịch — RSV-01 → 06
- [ ] **M10-08** Đặt bàn phía quán: lịch, gán bàn, khách đến, không đến — RSV-07 → 12
- [ ] **M10-09** Voucher và khuyến mãi — PROMO-01 → 07
- [ ] **M10-10** Tích điểm và hạng thành viên — LOY-01 → 05
- [ ] **M10-11** Báo cáo khách hàng và khuyến mãi; E2E luồng đặt món và đặt bàn

---

## GĐ 4 — App khách hàng

### M11 (đặc tả: [32](32-customer-app-zalo.md))

- [ ] **M11-01** Khởi tạo app Expo là vỏ WebView bọc web khách, giữ phiên đăng nhập, màn hình mất mạng — APP-01, 02, D-42
- [ ] **M11-02** Rà web khách ở bề rộng điện thoại trong WebView: thanh dưới, vùng chạm, cử chỉ quay lại — APP-02
- [ ] **M11-03** Thông báo đẩy, liên kết sâu — APP-03, 07
- [ ] **M11-04** Cầu nối native cho web: thẻ thành viên QR, camera quét mã, định vị — APP-04, 05, 06
- [ ] **M11-05** Xoá tài khoản, OTA, phát hành lên cửa hàng ứng dụng — APP-08, 09, 10

---

## GĐ 5 — Zalo Mini App

### M12 (đặc tả: [32](32-customer-app-zalo.md))

- [ ] **M12-01** Chuẩn bị Zalo OA, đăng ký Mini App, mẫu ZNS
- [ ] **M12-02** Khởi tạo `apps/zalo-mini-app`; `ui-mobile`: đặc tả thiết kế chung và bản React DOM cho Mini App, theme `mobile` (D-43); lớp nền tảng Zalo — ZMA-01, 02
- [ ] **M12-03** Đăng nhập Zalo, lấy số điện thoại, gộp khách — ZMA-03
- [ ] **M12-04** Đặt món, đặt bàn, voucher, điểm, thanh toán — ZMA-04, 07, 09
- [ ] **M12-05** ZNS, quan tâm OA, chia sẻ; gửi kiểm duyệt và phát hành — ZMA-05, 06, 08

---

## GĐ 6 — Mở rộng

Danh sách ứng viên ở [29-extensions.md](29-extensions.md). Chọn và lên lịch sau khi GĐ 1 chạy ổn định ở quán.

---

## Việc đang chờ bạn

| Việc | Cần cho |
|---|---|
| Rà soát plan tính năng và bộ quy chuẩn (P-04) | Bắt đầu M0 |
| Rà bảng quyền của nhóm mặc định và hạn mức (P-09) | M1-10 |
| Bật Docker Desktop trên máy dev | M0-03 |
| Thông tin máy in (hãng, K57/K80, LAN/Bluetooth), mẫu máy cầm tay; cho mượn một máy in thật để làm spike | M3-00 |
| Mở tài khoản SePay và tài khoản ngân hàng nhận tiền (D-44) | M5-01 |
| Thử thủ công trên máy POS thật: tắt mạng giữa ca, bán, thu tiền, đóng ca rồi bật mạng và xem đồng bộ; in thử bill, tạm tính, báo cáo ca trên máy in thật ở khổ K57 và K80 (cần máy in của spike M3-00) | M3-30 |
| In thử phiếu chế biến và phiếu huỷ K57/K80 trên máy in bếp thật (LAN/Bluetooth), tự chuyển máy dự phòng khi rút dây máy chính; chạy màn hình bếp trên TV hoặc tablet thật của bếp | M3-00, M4-14 |
| M4: phiếu chế biến in tiếng Việt, không in giá, bố cục cố định (một bản). Có cần tuỳ chọn theo trạm (ngôn ngữ, in giá, số bản, PRINT-22) không? | Mẫu in phiếu bếp |
| M4: máy POS không biết bếp đã làm xong món chưa, nên khi hoàn món luôn in phiếu huỷ ra trạm (bếp bỏ qua phiếu huỷ của món đã ra). Giữ vậy, hay chỉ in khi có mạng và server báo món chưa xong? | Phiếu huỷ (KDS-13) |
| M4: đơn chỉ có món ở trạm in giấy không tự chuyển "Món xong" ở quầy (không ai bấm xong trên màn hình); quầy giao tay bằng "Đã giao cho khách". Có cần nút "Xong" cho các đơn này ở màn Gọi số không? | Màn Gọi số (KDS-24) |
| M4: gọi gấp/ra món sau do người bán đánh dấu ở màn Gọi số với quyền `order.create`; có cần quyền riêng hoặc cho bếp tự đổi không? | KDS-12 |
| M4: máy in nào in phiếu của trạm nào vẫn lưu trên từng máy POS, chưa đồng bộ lên server, nên Admin chưa thấy máy in của trạm (`device_printers`, cùng phần còn lại của M3-31) | Sau spike M3-00 |

## Nhật ký

| Ngày | Nội dung |
|---|---|
| 2026-11-26 | Chốt phạm vi và kiến trúc. Viết bộ tài liệu và roadmap. Kiểm tra phiên bản thư viện: phát sinh đề xuất D-10, D-11, D-12. Chưa viết code. |
| 2026-11-26 | Chuyển tài liệu sang `plans/` đánh số, tên file tiếng Anh. Thêm `AGENTS.md`, `docs/code-style.md`, `docs/ui-rules.md`, plan 00–03 và 40. Chốt D-13 → D-18 (hai ngôn ngữ, shared-components, an toàn giá trị thiếu, lint/Prettier, tên file tiếng Anh). M0 tăng lên 14 task. |
| 2026-11-26 | Thêm plan 06 phân quyền: 84 quyền theo tính năng, bảy nhóm quyền mặc định, nhóm tuỳ chỉnh, hạn mức, duyệt tại chỗ, API mặc định cấm. Chốt D-19; mở O-13 → O-15. M1 tăng lên 24 task. Đổi thuật ngữ "vai trò" thành "nhóm quyền". |
| 2026-11-26 | Đổi design system: chỉ màu và metric dùng chung (`packages/design-tokens`); mỗi app có `src/shared-components` riêng, bỏ package component chung và Storybook (thay bằng trang mẫu trong app). Zalo Mini App thành app riêng (D-20). Sửa D-14, plan 02, 03, 32, `AGENTS.md`, `docs/ui-rules.md`. |
| 2026-11-26 | Phân tích `brands/` (logo, phối cảnh quán). Thêm plan 07: bảng màu đỏ/cam/nâu ấm, màu theo vai trò sáng/tối đã đo tương phản AA, phông, cách dùng logo. Thêm token `accent`; trạng thái "đang phục vụ" chuyển sang `accent`; `danger` dùng đỏ hồng để tách khỏi đỏ thương hiệu. |
| 2026-11-26 | Chốt thương hiệu (D-21): tên Banhkepchonong Burger&Co, nút chính đỏ, màu lấy mẫu lại từ logo 1297 px (`#CA0404`, `#ED6F03`, `#F99903`, `#F5BC09`). Cập nhật plan 07, 01, 05. |
| 2026-11-26 | Rà soát chéo toàn bộ plan (P-12). Thêm plan 18 in ấn: quản lý máy in Bluetooth/LAN trên POS, mẫu in, khổ K57 và K80, `PrintDocument`; chuyển PRINT-01 → 07 từ plan 12 sang. Bổ sung luồng mở ca/đóng ca trên POS (14). Đề xuất D-22 → D-25; mở O-16 → O-20; O-09 kéo về trước M3. Thêm quy tắc đồng bộ offline (04), xác thực POS (10), quyền `cash.carry_over_orders` (85 quyền). Roadmap: Socket.IO và BullMQ về M1 (M1-25, M1-26, bỏ M4-02, M4-03); M3 thêm M3-00, M3-31 → M3-34; thêm M7-14. Báo cáo GĐ 1 truy vấn trực tiếp, hoãn bảng tổng hợp. |
| 2026-11-26 | Chốt D-26: gọi món tại quầy, thanh toán ngay; mọi đơn trả tiền trước rồi gửi bếp, có số thứ tự gọi món (POS-09). Phần bàn hoãn sang GĐ 6 (EXT-47): M4 còn 9 task bếp, 6 task bàn đánh dấu hoãn; nên làm M5 trước M4. Chốt D-27: hoá đơn điện tử làm sau (EXT-20). Đóng O-16, O-09. |
| 2026-11-26 | Chốt D-28: hộ kinh doanh, giá đã gồm thuế; VAT tắt mặc định, bill không có dòng VAT. O-05 chỉ còn câu hỏi phí dịch vụ. |
| 2026-11-26 | Xác nhận D-22. Chốt D-29: nhân viên dùng tên đăng nhập + PIN 6 số cho cả Admin và POS, không có mật khẩu riêng; sai 5 lần khoá tài khoản, admin mở và đặt lại; một super admin do chủ giữ; nhóm `waiter` đổi thành `staff` (Nhân viên). Chốt D-30: khách dùng số điện thoại + PIN 6 số, email để đặt lại, bỏ OTP; số điện thoại là khoá chuẩn mọi kênh. Sửa plan 06, 10, 21, 32. |
| 2026-11-26 | Đổi design system lần hai theo yêu cầu: component chia ba nền tảng **Web** (`admin`, `customer-web` → `packages/ui-web`), **POS** (POS + KDS → `packages/ui-pos`), **Mobile** (`customer-app`, `zalo-mini-app` → `packages/ui-mobile`). Chốt D-31: token ba lớp có theme `admin` (đơn giản), `customer` (kiểu riêng), `pos`, `kds`, `mobile`; mọi app có `ThemeSwitcher` sáng/tối. Mở O-21 (dùng chung code giữa Expo và Zalo). Sửa D-14, plan 00, 02, 03, 04, 06, 07, 18, 31, 32, README, `AGENTS.md`, `docs/ui-rules.md`, `docs/code-style.md`, M0-06, M0-07, M0-14, M8-01, M10-04, M11-01, M12-02. Mockup trang Design system trong `ui-mockup/`. |
| 2026-11-26 | Xác nhận D-23, D-24. D-25 không làm sớm, thay bằng D-32: GĐ 1 dùng polling, realtime nâng cấp sau chạy thử (M7-15); bỏ M1-25, M1-26, M3-34; thêm M4-18; BullMQ dựng ở M5-04. Chốt D-33: Brevo (email), Firebase (thông báo đẩy), Discord (thông báo nội bộ, báo cáo cuối ngày); đóng O-10. Sửa D-29: PIN đặt tuỳ ý; super admin đăng nhập Admin bằng mật khẩu, server phân biệt theo `credential_type`. |
| 2026-11-26 | Đổi lại: chốt D-25, realtime làm ngay. Socket.IO và BullMQ dựng ở M1 (M1-25, M1-26); bỏ D-32, M4-18, M7-15 và phần polling. Thêm quy tắc khi mất kết nối socket (04). Môi trường triển khai vẫn ở M7-10. |
| 2026-11-26 | Mockup theo ba nền tảng (`ui-mockup/`, canvas bốn trang Nền tảng / POS / Web / Mobile): thêm đặc tả component chi tiết cho từng nền tảng (`spec-pos`, `spec-web`, `spec-mobile`) và luồng màn hình đánh số: POS 9 bước (đăng nhập → đóng ca), Admin 4 bước, web khách 6 bước, app 7 bước, Zalo. Logo nền trong suốt `brands/*-transparent.png`. Thêm tên `StaffPicker`, `QueueNumber`, `ItemTotals`, `CartPanel`, `MemberCard`, `PermissionCard` vào plan 03 mục 7.3; cập nhật 07 mục 1.4, 6. |
| 2026-11-26 | Chốt D-34 (Vercel + Neon; đã tra tài liệu Vercel: Functions có Fluid compute chạy được WebSocket, worker BullMQ chạy dạng daemon), D-35 (POS trên tablet và máy cầm tay), D-36 (mở 10:00–22:00, chốt ngày 00:00), D-37 (chấm công GPS trên `/me` trong Admin), D-38 (lương theo giờ và tháng), D-39 (bill tiếng Việt), D-40 (quyền tách biệt theo chi nhánh), D-41 (quản lý không sửa thực đơn chung), D-42 (web khách responsive trước, app là vỏ WebView), D-43 (`ui-mobile` là thiết kế chung, mỗi công nghệ một bản code). Xác nhận lại D-03 (POS Android giao diện native riêng). Đóng O-01, 04, 06, 07, 08, 12, 14, 15, 17, 19, 20, 21. |
| 2026-11-26 | Mockup Admin đủ màn tính năng (37 màn mới trong `ui-mockup/`, trang Web của canvas): hệ thống và phân quyền, thực đơn, bán hàng và quỹ, thanh toán, kho, báo cáo, nhân sự (kèm `/me`), khách hàng và ưu đãi; menu trái chuẩn chung cho mọi màn Admin. Sửa trang Mobile của mockup cho khớp D-42, D-43 (app khách là WebView của web khách; `ui-mobile` cho Zalo). |
| 2026-11-26 | Chốt D-44: cổng QR đầu tiên là SePay; đóng O-02. |
| 2026-11-26 | Bổ sung luồng thêm món trên POS: chạm món có biến thể hoặc nhóm tuỳ chọn thì mở hộp chọn (chọn 1 / chọn nhiều, bắt buộc, tạm hết, ghi chú, số lượng), món không có thì thêm thẳng; sửa lại tuỳ chọn từ dòng giỏ. Thêm mục "Thêm món vào đơn" vào plan 12, sửa mockup `pos-sale.dc.html` (trong repo, chưa đưa lên canvas), `ui-mockup/README.md`, M3-19. |
| 2026-11-26 | Mockup POS bổ sung 15 màn (P10–P17, P20–P26): danh sách và chi tiết đơn, duyệt tại chỗ, gắn khách và ưu đãi, thanh toán QR, chia tiền, bố cục máy cầm tay (D-35), nộp/rút tiền, báo cáo ca, máy in, hàng đợi in, đăng ký và cài đặt thiết bị, lịch sử phiếu KDS. Sửa giờ ca trong mockup cho khớp D-36. |
| 2026-11-26 | Xác nhận D-10 (NestJS 12), D-11 (TypeScript 6.0), D-12 (pnpm 11.29); tick P-05. Bắt đầu M0 trên nhánh `dev` (tách từ `main`): mỗi task một commit thẳng lên `dev`, không push. |
| 2026-11-26 | **M0 (scaffold) làm xong 13/14 task**, mỗi task một commit trên `dev`, chưa push. Có: workspace pnpm 11.29 + Turborepo; `packages/config` (tsconfig strict, ESLint 10 flat config, Prettier); Docker Compose (Postgres 17, Redis 8, MinIO) đã chạy thật; `apps/api` NestJS 12 ESM với `/health`; `contract`, `utils`, `i18n` (i18next 27), `design-tokens` (theme `admin`, `pos`, test tương phản), `ui-web`, `ui-pos`, `apps/admin`, `apps/pos` với `/dev/components`; script kiểm tên file và i18n; rule ESLint ranh giới; pre-commit hook; workflow CI. Còn `[~]` M0-09: workflow chưa chạy trên GitHub vì chưa push. Lệch so với plan, đã sửa plan: `eslint-plugin-import-x` thay `eslint-plugin-import`; NestJS 12.6.2, Vite 8.3.8, lucide 1.80 (pnpm chỉ cài bản phát hành quá 24 giờ); image MinIO của Chainguard; Postgres ra cổng host 5433; `localizedTextSchema` làm sớm ở M0-05; `pnpm db:*` chỉ là lệnh giữ chỗ tới M1-01. Phát hiện: hai cặp màu trung tính chưa đạt AA ở chế độ sáng (07 mục 3, chờ duyệt). |
| 2026-11-27 | Xong M1-17: `packages/api-client` (`createApiClient`, `createHttpClient` parse Zod và bóc `{ data }`, `ApiError` + `errorMessageKey`, `TokenStore`, `createQueryClient`, `ApiProvider`, hook `auth`). Tự refresh khi `TOKEN_EXPIRED`, dùng chung một lần refresh, khoá Web Lock giữa các tab để không dùng lại refresh token đã xoay. Thêm TanStack Query 5.108 vào catalog. Đã chạy thử với API thật: đăng nhập, `/auth/me`, tự refresh sau khi access token hết hạn, đăng xuất. |
| 2026-11-27 | Xong M1-24: `apps/api/src/route-permissions.int.test.ts` duyệt mọi endpoint của `AppModule`: phải khai báo `@Public` / `@Authenticated` / `@RequirePermission`, danh sách endpoint `@Public` cố định trong test (mở thêm phải sửa test), mã quyền đã khai báo và tham số chi nhánh có trên route; gọi thật: không token → `401`, nhóm không có quyền → `403`, sai chi nhánh → `403`. `scripts/check-permissions.mjs` (trong `pnpm lint`, test `scripts/check-permissions.test.mjs`) đọc mã nguồn contract: quyền thiếu tên/mô tả vi, en; quyền không endpoint nào dùng; `@RequirePermission` với mã chưa khai báo; bảng 06 mục 4 lệch nhóm mặc định hay ghi chú DN/N/D. |
| 2026-11-27 | Xong M1-18: Admin có màn đăng nhập (tên + một ô PIN hoặc mật khẩu, lỗi chung cho mọi trường hợp sai), màn đổi PIN/mật khẩu (bắt buộc khi PIN tạm), route guard `/_app` dựa trên `/auth/me` (chưa đăng nhập → `/login?redirect=`, PIN tạm → `/change-pin`), `AdminShell` với menu theo quyền, bộ chọn chi nhánh (gửi `X-Branch-Id`), ngôn ngữ, sáng/tối, menu tài khoản. `ui-web` thêm `AppShell`, `Sidebar`, `PageHeader`, `Select`, `Menu`, `Can`, `NoPermission`, `FormSection`, `FormActions`. Thêm react-hook-form 7.92 và `@hookform/resolvers` 7.0.9 vào catalog. Namespace i18n `admin`. |
| 2026-11-27 | Xong M1-19: màn Chi nhánh `/branches` (HT1): danh sách và trạng thái, tạo chi nhánh, sửa thông tin, giờ và ngày kinh doanh, thuế và phí, thông tin bill, tài khoản nhận QR; ngừng/hoạt động lại qua `ConfirmDialog`. Ô bị khoá theo quyền tại chính chi nhánh đang xem (`permissionsAt`). `api-client` thêm module `branches`; `ui-web` thêm `Badge`, `Tabs`, `DangerButton`, `IconButton`, `ConfirmDialog`. Namespace i18n `branches`. |
| 2026-11-27 | Xong M1-20: màn Nhân viên `/staff` (mẫu chuẩn cho các màn danh sách sau), chi tiết nhân viên (thông tin, phân quyền theo chi nhánh, quyền thực tế, đăng nhập và PIN; PIN tạm do màn hình sinh và hiện một lần), Nhóm quyền `/roles` (danh sách, nhân bản, xoá), sửa/tạo nhóm với `PermissionMatrix` và hạn mức, khôi phục mặc định, so sánh hai nhóm. `ui-web` thêm `DataTable`, `FilterBar`, `Pagination`, `Checkbox`, `LocalizedInput`; token `z-popover` (1350) để `Select`/`Menu` mở được trong hộp thoại. `api-client` thêm module `users`, `roles`. Namespace i18n `staff`, `roles`. |
| 2026-11-27 | Xong M1-21: màn Thiết bị `/devices` (lọc, thu hồi; hướng dẫn đăng ký trên máy POS), tab Thiết bị trong màn Chi nhánh, màn Nhật ký `/audit-log` (lọc người, loại, phạm vi, ngày; hộp thoại trước/sau), tab Nhật ký ở trang nhân viên. API: `GET /audit-logs` trả thêm `actorName` (trước đây luôn `null`). `api-client` thêm module `devices`, `audit`. Namespace i18n `devices`, `audit`. Còn thiếu so với mockup: nút "Xuất CSV" và ô tìm theo mã đơn ở Nhật ký. |
| 2026-11-27 | Xong M1-22: `apps/api/src/foundation-flows.int.test.ts` chạy ba luồng chỉ qua HTTP, đăng nhập thật: chủ tạo chi nhánh và quản lý (PIN tạm → buộc đổi PIN → chỉ làm được ở chi nhánh được gán; thêm, gỡ chi nhánh có hiệu lực ngay với token đang dùng; quyền không cộng dồn giữa chi nhánh); vòng đời token (access hết hạn, refresh xoay vòng, dùng lại refresh cũ kết thúc phiên, đăng xuất, refresh quá hạn); khoá sau 5 lần sai PIN, chủ thấy trong danh sách bị khoá, mở khoá, đặt lại PIN, nhật ký có đủ sự kiện kèm tên người làm. Test module chi tiết từng quy tắc vẫn ở các file `*.int.test.ts` của module. |
| 2026-12-01 | Xong M1-26, **xong M1**: module `realtime` (`RealtimeGateway`, `RealtimeAuthenticator`): Socket.IO 4.8 trên HTTP server của API, Redis adapter 8.3, handshake kiểm token, phiên, thiết bị, PIN tạm và chi nhánh như guard HTTP; room `user`, `session`, `branch`; `emitToBranch` / `emitToUsers`. `SessionStore` phát `events:sessions.revoked` để đóng socket khi đăng xuất, khoá, đặt lại PIN; `permissions.changed` đóng socket ở chi nhánh bị gỡ. Contract `realtime.ts` (`REALTIME_EVENT_SCHEMAS`). `api-client`: `RealtimeClient` (refresh token khi handshake báo `TOKEN_EXPIRED`, tự kết nối lại, `onReconnect` tải lại mọi query), hook `useRealtimeConnection`, `useRealtimeStatus`, `useRealtimeEvent`; Admin nối trong `AdminShell`. Đã chạy thử với API thật và Admin trong trình duyệt: đổi quyền → Admin tải lại `/auth/me`; đăng xuất → server đóng socket, token cũ bị từ chối. |
| 2026-12-01 | Bắt đầu M2. Xong M2-01: schema `catalog` (9 bảng, thêm `branch_modifiers` so với plan), migration `0010_catalog-search` (extension `unaccent`, `pg_trgm`; hàm `fnb_unaccent`, `fnb_search_text` IMMUTABLE) và `0011_catalog`; cột sinh sẵn `name_search` có chỉ mục trigram. Ràng buộc trong CSDL: khoảng chọn của nhóm tuỳ chọn, SKU duy nhất trong món chưa xoá, một biến thể mặc định, giá chi nhánh đúng một đối tượng. Test `schema.int.test.ts`. Câu hỏi mở của 11 (giá theo kênh bán) chưa ai trả lời: làm theo mặc định của plan, chưa có giá theo kênh. |
| 2026-12-01 | Xong M2-02: module `catalog` với `GET/POST/PATCH/DELETE /categories`, `PUT /categories/order`; khai báo `menu.view`, `menu.manage` (06 mục 4.2); mã lỗi `CATEGORY_NOT_EMPTY`; hành động audit `category.*`. Theo mockup TD1, `categories.is_hidden` đổi thành `show_on_pos` và `show_online` (migration `0012`), `color` là một trong 6 tên màu. Test `categories.int.test.ts`. |
| 2026-12-01 | Xong M2-03: `GET/POST/PATCH/DELETE /products`, `POST /products/:id/duplicate`, `/deactivate`, `/activate`. Biến thể gửi theo cả danh sách; quy tắc giá `checkProductPricing` nằm trong contract để form Admin dùng lại; tìm không dấu qua `matchesNameSearch` (`src/db/search.ts`, `escapeLike` dùng chung với `users`). Mã lỗi `SKU_TAKEN`, hành động audit `product.*`. Pipe validate trả tên quy tắc từ `params.rule` của lỗi tự định nghĩa (40 mục 5). Test `products.int.test.ts`, `products.test.ts`. |
| 2026-12-01 | Xong M2-04: `GET/POST/PATCH/DELETE /modifier-groups` (tuỳ chọn gửi theo cả danh sách, `usedBy` cho MENU-25), `PUT /products/:id/modifier-groups`; món trả về có `modifierGroupIds`. Quy tắc `checkModifierGroup` trong contract. Theo mockup TD2, chọn lặp một tuỳ chọn là cài đặt của nhóm: `modifier_groups.max_repeat` thay `modifiers.max_quantity` (migration `0013`). Mã lỗi `MODIFIER_GROUP_IN_USE`. |
| 2026-12-01 | Xong M2-05: `GET/PATCH /branches/:branchId/menu`, `POST .../sold-out`, `POST .../back-in-stock`. Khai báo `menu.price` (QL, nhạy cảm) và `menu.availability` (QL, TN, Bếp). Tạm hết mặc định hết hạn lúc bắt đầu ngày kinh doanh sau của chi nhánh (`getBusinessDayRange`), hoặc chờ mở tay. Giá chi nhánh chỉ đặt cho món một giá, biến thể và tuỳ chọn. Hành động audit `branch_menu.*`. |
| 2026-12-01 | Xong M2-06: `POST /branches/:branchId/menu/copy` chép giá riêng và/hoặc bật/tắt bán từ chi nhánh khác trong một transaction; cần `menu.price` ở chi nhánh đích và `menu.view` ở chi nhánh nguồn (để không lộ giá của chi nhánh mình không xem được); không chép dấu tạm hết. |
| 2026-12-01 | Xong M2-07: phiên bản thực đơn tăng bằng trigger CSDL trong cùng transaction (migration `0014`): bảng chung tăng mọi chi nhánh, bảng chi nhánh tăng đúng chi nhánh. `GET /branches/:branchId/menu/version`, `GET .../snapshot` (đọc `repeatable read`, giá đã áp, `nameSearch` cho tìm offline). Sự kiện socket `catalog.changed { branchId }` thay cho cặp `catalog.changed` / `product.availability_changed` của plan 04; gateway thêm `emitToAll`. Trước đó tách `isSoldOutAt` khỏi contract về service (contract chỉ giữ schema và quy tắc của schema). |
| 2026-12-01 | Xong M2-08: màn Admin `/categories` (TD1): danh sách hai cấp kéo thả trong từng cấp (chuột, chạm, bàn phím), panel thêm/sửa (tên vi/en, màu, nhóm cha, hiện trên POS/kênh khách), xoá qua `ConfirmDialog`; chỉ xem khi thiếu `menu.manage`. Chốt D-45: `@dnd-kit/core` + `sortable`. `ui-web` thêm `SortableList`, `Switch`, icon `grip`, `folder`, `utensils`; token `category-*` (6 màu nhóm món); `api-client` thêm module nhóm món (sắp xếp cập nhật lạc quan, tự tải lại khi có `catalog.changed`); namespace i18n `menu`; menu trái có nhóm Thực đơn. Đã xem trên trình duyệt ở vi/en, sáng/tối; kéo bằng bàn phím lưu đúng thứ tự. |
| 2026-12-01 | Xong M2-09: màn `/products`: tìm không dấu hoặc theo mã, lọc nhóm (gồm nhóm con) và trạng thái tại chi nhánh đang làm việc (Đang bán, Tạm hết, Không bán ở chi nhánh, Ngừng bán); giá áp giá chi nhánh; nhân bản, ngừng/bán lại, xoá qua xác nhận. API: `GET /products?branchId=&availability=` trả `atBranch`, `GET .../menu/version` trả `updatedAt`. `ui-web` thêm `Money`. Đã xem trên trình duyệt ở vi/en, sáng/tối. |
| 2026-12-01 | Xong M2-10: form món Admin `/products/new` và `/products/$id` (bấm tên món hoặc "Thêm món" ở danh sách): tên, mô tả vi/en, mã, nhóm, loại món, giá (`MoneyInput`), thuế suất riêng, đơn vị tính, ảnh, biến thể (một mặc định), gán và kéo thả thứ tự nhóm tuỳ chọn; ngừng bán/bán lại qua xác nhận; chỉ xem khi thiếu `menu.manage`. Quy tắc giá dùng `checkProductPricing` của contract. Ảnh: mục đích `menu_image` (cần `menu.manage`), món và nhóm món chỉ nhận ảnh của mục đích này; panel nhóm món có ảnh (hoãn từ M2-08). `ui-web` thêm `ImageUpload`, `MoneyInput`, `Textarea`; `api-client` thêm module ảnh (gửi `Blob` nguyên dạng), nhóm tuỳ chọn, lưu món. Mockup A4 thêm loại món, thuế suất riêng, đơn vị tính. Đã xem trên trình duyệt ở vi/en, sáng/tối; tải ảnh lên MinIO thật. |
| 2026-12-01 | Xong M2-11: màn `/modifier-groups` (TD2, menu trái "Tuỳ chọn"): bảng nhóm với quy tắc chọn và số món dùng, tìm không dấu ngay trên màn hình; panel thêm/sửa: tên vi/en, bắt buộc (đặt tối thiểu), tối thiểu/tối đa, chọn lặp (`maxRepeat`), tuỳ chọn kéo thả thứ tự với giá cộng thêm và chọn sẵn; danh sách món đang dùng (MENU-25) mở thẳng form món; xoá qua xác nhận (nhóm còn dùng báo `MODIFIER_GROUP_IN_USE`). Quy tắc dùng `checkModifierGroup` của contract. `DataTable` thêm tô hàng `selected`. Đã xem trên trình duyệt ở vi/en, sáng/tối. |
| 2026-12-01 | Xong M2-12: màn `/branch-prices` (TD3, menu trái "Giá theo chi nhánh"): hai tab Món và biến thể / Tuỳ chọn; sửa giá riêng (để trống là giá chung) và bật/tắt bán ở chi nhánh đang làm việc thành bản nháp, đếm thay đổi, lưu một lần qua `PATCH .../menu` (`menu.price`); tạm hết món và tuỳ chọn đến ngày kinh doanh sau hoặc tới khi mở lại, bán lại (`menu.availability`); cột chỉ xem của các chi nhánh khác; sao chép giá và/hoặc bật/tắt từ chi nhánh khác qua hộp thoại xác nhận (MENU-33). `ui-web`: `Input` và `Switch` thêm `hideLabel`, icon `tag`; `api-client` thêm module thực đơn chi nhánh (gồm snapshot). Đã xem trên trình duyệt ở vi/en, sáng/tối với hai chi nhánh. |
| 2026-12-01 | Xong M2-13: màn `/menu-preview` (menu trái "Xem trước POS", MENU-41): snapshot thực đơn của chi nhánh đang làm việc (phiên bản, giờ lấy), tab theo nhóm gốc rồi các khối nhóm con, thẻ món có giá đã áp giá chi nhánh, nhãn tạm hết (dấu còn hiệu lực), món thêm; bấm món mở hộp biến thể và nhóm tuỳ chọn (quy tắc chọn, giá cộng thêm, tuỳ chọn tạm hết). Không có mockup cho màn này: dựng theo bố cục màn bán hàng POS bằng component `ui-web`. Đã xem trên trình duyệt ở vi/en, sáng/tối. |
| 2026-12-01 | Hoãn M2-14 (nhập/xuất Excel, MENU-17) sang sau M3: cần quyết định thư viện đọc/ghi Excel. Không khai báo `menu.import_export` trước khi có endpoint. |
| 2026-12-01 | Xong M2-15: `menu-flows.int.test.ts` chạy luồng M2 chỉ qua HTTP với đăng nhập thật (chủ, quản lý Q1, thu ngân Q1): quy tắc nhóm tuỳ chọn kiểm trên nhóm sau khi sửa và đi vào snapshot; giá hiệu lực khác nhau giữa Q1 (giá riêng biến thể, tuỳ chọn) và Q3 (giá chung), `price: null` trả về giá chung, quyền theo chi nhánh; tạm hết tuỳ chọn; phiên bản chỉ tăng ở chi nhánh đổi và khớp snapshot; xoá mềm biến thể và món (mất khỏi danh sách và snapshot, còn dòng trong CSDL, mã được dùng lại). |
| 2026-12-01 | Xong M2-16, **xong M2** (M2-14 hoãn sau M3): bước seed `sample menu` (`src/db/seed-menu.ts`) tạo thực đơn mẫu hai ngôn ngữ: 4 nhóm gốc và 2 nhóm con (Đồ uống → Trà, Cà phê), 9 món (có biến thể, món thêm), 4 nhóm tuỳ chọn (sốt bắt buộc, topping chọn lặp, mức đá, mức đường). Chạy lại không đổi gì; bỏ qua khi CSDL đã từng có nhóm món (kể cả đã xoá) và ở production (thực đơn thật nhập bằng script, 00 mục 2.1). Đã chạy `pnpm db:seed` hai lần trên CSDL dev và đọc snapshot qua API, rồi xoá thực đơn mẫu để trả CSDL dev về như cũ. |
| 2026-12-01 | Bắt đầu M3. Tạo `packages/pos-core` (build ra `dist/`, chỉ import `contract` và `utils`; test ranh giới trong `scripts/eslint-boundaries.test.mjs`). Xong M3-01: contract `orders` (`orderLineSchema` có snapshot tên và giá, `discountSchema`, `orderTypeSchema`, `orderItemStatusSchema`); `pos-core` có chỉ mục snapshot, tạm hết tính tại thời điểm (`isSoldOutAt`, món tự tạm hết khi nhóm bắt buộc không còn đủ tuỳ chọn), `checkSelection` / `buildOrderLine`, hàm cho hộp chọn (mặc định, chọn một/chọn nhiều, chọn lặp) và giỏ hàng bất biến (cộng dồn dòng trùng cấu hình, sửa tuỳ chọn dòng chưa gửi bếp). Ghi thiết kế vào 12 mục `pos-core`. |
| 2026-12-01 | Xong M3-02: `calculateTotals` chạy 9 bước của 12 (giảm giá món, khuyến mãi mặc định 0, giảm giá đơn, phí dịch vụ, VAT gồm/chưa gồm thuế theo thuế suất từng món, phụ thu, làm tròn tiền mặt tách riêng ở `roundCashAmount`), trả tiền từng dòng (cơ sở để hoàn một phần, `getLineRefundAmount`) và VAT theo thuế suất; `CALC_VERSION = 1`. Contract thêm `surchargeSchema`. Bộ ví dụ tính tay trong `totals.test.ts`. Chưa chốt (để mặc định trung tính): có thu phí dịch vụ không (O-05, mặc định 0), bước và chiều làm tròn tiền mặt (mặc định không làm tròn), cờ bật VAT và phí dịch vụ theo loại đơn chưa có trong cấu hình chi nhánh. |
| 2026-12-01 | Xong M3-03: contract `orderStatusSchema`, `paymentStatusSchema`; `pos-core` có `transitionOrder` (gửi bếp cần đã trả đủ theo D-26, ra đủ món, hoàn tất khi `paid`, huỷ chỉ khi `unpaid`), `reconcileOrderStatus`, `canEditOrder`, `derivePaymentStatus` (tính từ số đã thu và đã hoàn), `transitionItem` (chỉ tiến, bếp được bỏ bước) và `getItemVoidRequirement` (POS-20, 21). Theo đúng chữ của 12, đơn chỉ `completed` khi `payment_status = paid`: đơn hoàn một phần trước khi ra đủ món sẽ dừng ở `served` (đã ghi vào câu hỏi mở). |
| 2026-12-01 | Xong M3-04: contract `syncCommandSchema`, `syncCommandResultSchema` (`accepted`, `flagged`, `rejected`, `retry`); `pos-core` có lớp `Outbox` (lưu trước rồi gửi theo `seq`, lệnh lỗi hệ thống chặn các lệnh sau của cùng đơn còn đơn khác vẫn đi, lệnh bị từ chối hẳn giữ lại và không chặn, gửi lại lệnh `in_flight` sau khi mở lại app, quản lý gửi lại lệnh lỗi), giãn cách 2 giây nhân đôi tới 5 phút có jitter, giao diện `OutboxStorage`, bản trong bộ nhớ và bộ test hợp đồng `outboxStorageContract` cho Dexie (M3-17) và SQLite (M8). Ghi vào 04 việc M3-14 cần chốt: server nhận lệnh đến sau số `seq` còn thiếu thế nào. |
| 2026-12-01 | Xong M3-05: `PrintDocument` (khối `line` đã dàn sẵn theo khổ, `divider`, `logo`, `qr`, `feed`, `cut`; `charsPerLine` theo máy in), `DocumentBuilder` (xuống dòng không mất chữ, số tiền không bao giờ xuống dòng), mẫu bill và tạm tính (K57 hai dòng mỗi món, K80 bốn cột; bật/tắt khối PRINT-21; bản in lại PRINT-24; tên món `vi`/`en`/song ngữ), báo cáo ca (tạm khi ca còn mở, ẩn tiền dự kiến khi không được xem), phiếu nộp/rút, trang in thử; `printDocumentToText` cho xem trước. Nhãn và định dạng do app truyền vào (`PrintText`), `pos-core` không import i18n. Snapshot chữ ở `src/print/snapshots/` cho cả K57 và K80. |
| 2026-12-01 | Xong M3-06, **xong phần `pos-core` của M3** (M3-01 → M3-06; M3-00 chờ máy in thật và O-03, O-18): thêm test bất biến trên 500 giỏ ngẫu nhiên có seed, bảng đủ tổ hợp chuyển trạng thái đơn, ca biên của giỏ, outbox và mẫu in; tổng 235 test. Test outbox lộ ra một điểm M3-14 phải làm: trong một lô, khi một lệnh bị `retry` thì các lệnh sau của cùng đơn cũng phải `retry` (ghi vào contract `syncOutcomeSchema` và 04). |
| 2026-12-02 | Bắt đầu phần API của M3. Xong M3-07: migration 0015 tạo 20 bảng: `orders` (tiền đã tính, `computed_total` của server, `flags` cho lệnh offline lệch), `order_items` (snapshot tên, giá, tiền dòng làm cơ sở hoàn một phần), `order_item_modifiers`, `order_surcharges`, `order_events`, `order_reasons` (thay cho `void_reasons`: lý do huỷ, giảm giá, hoàn), `invoice_counters`, `queue_counters`; `payments`, `refunds`, `refund_items`, `branch_payment_methods`; `cash_accounts`, `cash_account_balances`, `cash_categories`, `cash_sessions` (một ca mở mỗi thiết bị, `last_seq`), `cash_session_counts`, `cash_entries` (sổ cái có dấu); `sync_commands` (khoá idempotency), `device_sync_states`. Migration 0016 gắn trigger chỉ ghi thêm cho `cash_entries`, `order_events`. Contract thêm `paymentMethodSchema`, enum của sổ quỹ và ca, `orderEventTypeSchema`, `reasonKindSchema`. Không có bảng `order_discounts`: giảm giá nằm trên dòng và đơn, lịch sử ở `order_events`. |
| 2026-12-02 | Xong M3-08: module `orders` (`OrdersService` dùng chung cho request online và lệnh offline qua `CommandContext`), `POST /orders`, `PUT /orders/:id` (thay giỏ của đơn nháp chưa trả), `GET /orders`, `GET /orders/:id`. Server dựng lại dòng từ snapshot thực đơn bằng `buildOrderLine` và tính lại bằng `calculateTotals`; online lệch thì từ chối (`ORDER_LINE_INVALID`, `ORDER_TOTAL_MISMATCH`, `CALC_VERSION_MISMATCH`), offline giữ số của máy, lưu `computed_total` và cờ. Đơn chỉ tạo trên thiết bị (`DEVICE_SESSION_REQUIRED`). Khai báo quyền `order.create`, `order.view` (module `sales`); sự kiện realtime `order.updated`. |
| 2026-12-02 | Xong M3-09: giảm giá món và đơn (`PUT .../discount`), huỷ món đã gửi bếp, huỷ đơn chưa trả, bỏ đơn nháp (`/discard`, chỉ cần `order.create` theo 12), `GET /order-reasons` và bước seed 9 lý do mặc định hai ngôn ngữ. `PermissionGate` (module `approvals`) kiểm quyền và hạn mức `max_discount_percent` (giảm theo tiền đổi ra %); vượt hạn mức trả `LIMIT_EXCEEDED`, có token duyệt thì qua; lệnh offline trái quyền vẫn nhận và gắn cờ `OFFLINE_PERMISSION_VIOLATION`. Ghi `order_events` và audit trong cùng transaction. Theo D-26 đơn chỉ xuống bếp sau khi trả đủ, nên huỷ món đã gửi bếp và huỷ đơn có quyền chỉ dùng được khi có chế độ trả sau (EXT-47); với đơn đã trả thì hoàn tiền (M3-11). |
| 2026-12-02 | Xong M3-10: module `payments` (`POST /orders/:id/payments`, `GET /orders/:id/payments`, quyền `payment.take`), `OrderSettlementService` (module `orders`) cộng tiền vào đơn và chuyển đơn trả đủ sang `sent` (D-26), `CashLedgerService` (module `cash`) là nơi duy nhất ghi `cash_entries` cùng số dư quỹ: tiền mặt và tip vào két của ca, phương thức khác vào quỹ ngân hàng. Một đơn nhiều lần, nhiều phương thức, trả một phần; `qr` chờ M5. Làm tròn tiền mặt chưa bật vì chưa chốt bước và chiều. |
| 2026-12-02 | Xong M3-11: `POST /orders/:id/refunds` (quyền `order.refund`, hạn mức `max_refund_amount` tính trên tổng đã hoàn của đơn) và `GET /orders/:id/refunds`. Hoàn hết (`items: null`) hoặc từng dòng theo `getLineRefundAmount`; tiền mặt từ két của ca đang mở, ghi dòng sổ quỹ số âm; dòng hoàn hết khi chưa ra món chuyển `voided`; lưu `return_to_stock` cho M6. GĐ 1 chỉ hoàn tiền mặt; hoàn chuyển khoản (PAY-21) làm cùng M5. Đơn hoàn một phần dừng ở `served` theo đúng chữ của 12 (câu hỏi mở). |
| 2026-12-02 | Xong M3-12: `CashSessionsService` và 8 endpoint `/cash-sessions` (mở, ca hiện tại, nộp/rút, chuyển đơn chưa trả sang ca sau, đóng có đếm theo mệnh giá, duyệt, danh sách, báo cáo); khai báo sáu quyền `cash.*`. Két của máy tự tạo ở ca đầu tiên; máy không phải `pos` không mở ca. Tiền dự kiến = đầu ca + dòng sổ quỹ của ca trong két, ẩn với người không có `cash.view_expected`. Đóng ca mang `lastSeq`: ca ở `syncing` tới khi nhận đủ lệnh. Tiền về muộn của ca đã duyệt ghi ngoài ca và gắn cờ. Thêm vào "Việc đang chờ bạn": ngưỡng ghi chú chênh lệch (đang 0) và đếm mù. |
| 2026-12-02 | Xong M3-13: `CashbookService` với quỹ (`/cash-accounts`), loại thu chi (`/cash-categories`, loại của hệ thống không sửa được), phiếu thu, chi, chuyển quỹ (`/cash-vouchers`, chuyển quỹ là hai dòng cùng `voucher_id`), huỷ phiếu bằng dòng `reversal` (`/cash-vouchers/:id/void`), sổ quỹ theo ngày (`/cash-book`: tồn đầu, thu, chi, tồn cuối). Khai báo `cashbook.view`, `cashbook.create`, `cashbook.void`, `cashbook.manage_accounts` (cấp doanh nghiệp vì loại thu chi dùng chung). |
| 2026-12-02 | Xong M3-14: module `sync`. `GET /sync/snapshot` gói thực đơn, nhân viên (quyền, hạn mức, dữ liệu PIN offline: salt và tham số Argon2id kèm HMAC của mã băm bằng khoá bí mật thiết bị), lý do, phương thức, bộ đếm, ca đang mở, hạn 72 giờ. `POST /sync/push` chạy 14 loại lệnh (`SYNC_PAYLOAD_SCHEMAS`) bằng chính các dịch vụ online ở chế độ offline: đúng một lần theo id lệnh, theo `seq`, lệnh sau số còn thiếu nhận `retry` `SYNC_SEQ_GAP`, một lệnh `retry` kéo theo các lệnh sau cùng `aggregateId`, lỗi dữ liệu và trái quyền vẫn ghi và gắn cờ, sai định dạng thì `rejected`, lỗi hệ thống thì `retry`; sau mỗi lô cập nhật `contiguous_seq` và chuyển ca `syncing` đủ lệnh sang chờ duyệt. PIN sai lúc offline cộng vào bộ đếm khoá (`staff.pin_failed`). |
| 2026-12-02 | Xong M3-15, **xong phần API của M3** (M3-07 → M3-15): số hoá đơn `<mã máy>-<6 số>` kiểm theo mã của máy (`INVOICE_NUMBER_INVALID`, `INVOICE_NUMBER_TAKEN` kèm số lớn nhất đã nhận), bộ đếm `invoice_counters` trả về trong snapshot để máy bị xoá dữ liệu đếm tiếp; đơn offline trùng số nhận số trống kế tiếp và gắn cờ, lịch sử giữ số đã in. Số thứ tự gọi món cấp khi trả đủ, đếm lại theo ngày kinh doanh của chi nhánh; số máy cấp lúc offline giữ tiền tố máy (`P01`). |
| 2026-12-02 | Chốt các câu hỏi của M3: phí dịch vụ mặc định 0% chỉnh theo chi nhánh, làm tròn tiền mặt lên (D-46); ngưỡng chênh lệch đóng ca 0 và luôn đếm mù với người không có `cash.view_expected` (D-47); đơn hoàn một phần dừng ở `served` (D-48); bỏ đơn nháp không cần quyền riêng, huỷ đơn có lý do cần `order.void_order` (D-49). Đóng O-05. Thêm và xong M3-35: cột `branch_settings.cash_rounding_step` (migration 0017, mặc định 1.000đ, 1 = tắt), contract `cashRoundingStep` và `createPaymentSchema.roundingAmount`, `pos-core` `cashRoundingFromBranch`, `cashPaymentRounding` (chỉ khoản tiền mặt trả nốt số còn lại; không đổi `calculateTotals` nên giữ `CALC_VERSION = 1`); `POST /orders/:id/payments` tính lại làm tròn (`409 PAYMENT_ROUNDING_MISMATCH` khi online, cờ khi offline), lưu `rounding_amount` trên thanh toán và đơn, dòng `sale` của két gồm phần làm tròn. Bước 1.000đ chờ chủ quán xác nhận. |
| 2026-12-02 | Bắt đầu phần POS web của M3. Xong M3-16: `apps/pos` có `/register` (quản lý đăng nhập, chọn chi nhánh và loại máy, nhận token và khoá bí mật một lần), `/lock` (`StaffPicker` + `PinInput`; danh sách từ `/devices/staff`, mất mạng thì từ snapshot), nhóm route `/_app` cần thiết bị và phiên nhân viên, `PosScreen` (`PosShell` + menu Khoá máy). Kiểm PIN offline theo 06 mục 7.3 (thư viện `hash-wasm` cho Argon2id, đề xuất ở 05); snapshot quá hạn 72 giờ thì không đăng nhập offline được. Package dùng chung (`ui-pos`: 29 component POS; `api-client`: `posDevice`, `sync`, `orders`, `cashSessions`; i18n `pos`, `print`) đi trong commit chung trước. |
| 2026-12-02 | Xong M3-17: DB cục bộ Dexie (`kv`, `outbox`), bộ lưu outbox Dexie chạy đủ `outboxStorageContract` (trên `fake-indexeddb`), `syncEngine` (ghi outbox rồi đẩy `/sync/push` theo `seq`, giãn cách khi lỗi, giữ lệnh bị từ chối cho quản lý, chờ đăng nhập online nếu phiên offline, báo số lần sai PIN offline), tải lại toàn bộ snapshot khi đăng nhập và mỗi 5 phút, khôi phục bộ đếm `seq` và số hoá đơn từ snapshot. `PosShell` hiện số lệnh chờ và lỗi. |
| 2026-12-02 | Xong M3-18: màn bán hàng `/sale` (`features/sale`): chọn loại đơn, `CategoryTabs` (thêm tab Tất cả), tìm không dấu, lưới `ProductTile` (giá "Từ …" cho món có lựa chọn, món tạm hết mờ và không chạm được, số lượng trên ô), giỏ `CartLine` với số lượng, ghi chú, bỏ dòng, tổng theo `calculateTotals` và cấu hình chi nhánh; huỷ đơn nháp qua `ConfirmDialog` kiểu nguy hiểm, không cần lý do (D-49). Màn hẹp (máy cầm tay, D-35) mở giỏ từ thanh dưới. `PosScreen` chuyển sang `features/shell` vì `shared-components` không được import tính năng (rule ranh giới). Chưa có: lựa chọn món (M3-19), thanh toán (M3-21). "Món hay bán lên đầu" (POS-01) chờ số liệu bán chạy ở M7. |
| 2026-12-02 | Xong M3-33: `DraftOrder` (giỏ, khách, số khách, phụ thu, giảm giá kèm lý do, phần server đã có) lưu trong `kv` để tải lại không mất; `sendDraft` cấp số hoá đơn và gửi lệnh `order.create` rồi chỉ phần đổi (`order.update`, `order.discount_*`) với `clientTotal` đúng cách server tính; "Lưu tạm" và "Đơn đang làm" (bảng Dexie `drafts`, DB lên phiên bản 2), bỏ đơn đã gửi bằng `order.discard`; hộp Khách (POS-06, 07) và hộp nhập giá món thời giá (POS-08). |
| 2026-12-02 | Xong M3-19: hộp chọn `ProductPicker` mở khi chạm món có từ hai biến thể, có nhóm tuỳ chọn hoặc là món thời giá có lựa chọn: biến thể là nhóm bắt buộc đầu tiên chọn sẵn cỡ mặc định, nhóm chọn một/chọn nhiều theo tối thiểu/tối đa và chọn lặp, tuỳ chọn tạm hết mờ, nút "Thêm vào đơn" hiện tiền dòng và chỉ bật khi đủ nhóm bắt buộc; "Sửa tuỳ chọn" trên dòng chưa gửi bếp mở lại hộp với lựa chọn cũ, nút thành "Cập nhật" và giữ id, vị trí, giảm giá của dòng. Ghi chú món nhập tự do: mockup có ghi chú mẫu nhưng chưa có dữ liệu cấu hình (câu hỏi mới). |
| 2026-12-02 | Xong M3-20: giảm giá dòng (nút trên `CartLine`) và cả đơn (nút "Giảm cả đơn") theo % hoặc số tiền, lý do có sẵn hoặc gõ tay; phụ thu tuỳ ý; vượt hạn mức `maxDiscountPercent` hoặc thiếu quyền thì `ApprovalDialog` (người duyệt lấy từ snapshot, PIN kiểm offline bằng Argon2id + khoá thiết bị, sai 5 lần khoá trên máy); lệnh `order.discount_*` mang lý do và `approval.approverUserId`. Khác 06 mục 6: không xin token duyệt online vì mọi lệnh đi qua outbox, server kiểm lại người duyệt khi nhận lệnh (đã ghi vào 12 mục "POS web"). |
| 2026-12-02 | Xong M3-21: màn thanh toán (`PaymentMethodTile`, `MoneyInput` có số gợi ý, tiền thừa, làm tròn tiền mặt lên theo bước của chi nhánh, chia nhiều lần nhiều phương thức, QR vô hiệu chờ M5, cần ca đang mở), `takePayment` gửi đơn rồi `payment.create` qua outbox; thu đủ thì lưu đơn vào bảng Dexie `orders` (DB phiên bản 3) và mở màn "Thanh toán xong" với số thứ tự (offline: máy cấp theo ngày, tiền tố `P01`; online: đọc lại số server cấp). Xem trước tạm tính và hoá đơn bằng `buildBillDocument` + `ReceiptPreview`; chuỗi in ở namespace `print` (tiếng Việt theo D-39). Chưa có: ô tip (PAY-05) trên POS — ghi vào câu hỏi mới. |
| 2026-12-02 | Xong M3-22: `/orders` có hai nguồn: "Máy này" từ bảng Dexie `orders` (chạy offline) và "Cả chi nhánh" từ `GET /orders` (cần mạng); lọc loại đơn, tìm số hoá đơn/số thứ tự/SĐT; chi tiết đơn (món, tổng, các lần trả) và "In lại hoá đơn" (xem trước, đánh dấu BẢN IN LẠI lần n, gửi máy in ở M3-26). Menu của `PosShell` có Bán hàng, Đơn hàng. Lệch kế hoạch: `order.reprint` chưa khai báo vì `check-permissions` đòi endpoint API; tạm dùng `order.view` (câu hỏi mới ở "Việc đang chờ bạn"). |
| 2026-12-02 | Xong M3-23: màn ca thu ngân `/shift`: mở ca đếm theo mệnh giá (`cash_session.open`, id ca do máy sinh), xem nhanh ca tính trên máy, nộp/rút có duyệt tại chỗ khi vượt `maxPayOutAmount`, đóng ca đếm theo mệnh giá với `ConfirmDialog` nguy hiểm, cảnh báo và chuyển đơn tạm sang ca sau, đếm mù với người không có `cash.view_expected` nhưng vẫn buộc ghi chú khi có chênh lệch (D-47), `lastSeq` gửi kèm lệnh đóng; xem trước báo cáo ca, phiếu nộp/rút. Màn thanh toán có nút "Mở ca" khi chưa có ca. Báo cáo ca từ server trên POS chưa làm (máy tự tính). |
| 2026-12-02 | Xong M3-24: màn `/sync` và nút `SyncStatus` trên `PosShell`: số lệnh chờ, lỗi, lần đồng bộ cuối, phiên bản thực đơn, hạn bản lưu offline, danh sách lệnh chưa lên server với trạng thái và mã lỗi đã dịch, "Đồng bộ ngay", "Gửi lại" lệnh bị từ chối (không tự xoá), nhắc khoá máy và đăng nhập online khi phiên đang là offline (`/sync/push` cần phiên server). |
| 2026-12-02 | Xong M3-25: PWA của POS web bằng `vite-plugin-pwa` (đề xuất D-52, kèm `workbox-window`): manifest và icon 192/512 dựng từ logo, service worker precache vỏ ứng dụng và trả `index.html` cho mọi route khi mất mạng, không cache API; `UpdatePrompt` báo sẵn sàng offline và chờ thu ngân bấm "Tải lại" khi có bản mới. Test giả `virtual:pwa-register/react` qua alias trong `vitest.config.ts`. |
| 2026-12-02 | M3-26 làm phần không phụ thuộc máy in (giữ `[~]`): `renderText` (ESC/POS, bỏ dấu khi chưa biết bảng mã), `renderRaster` (canvas → `GS v 0`), `PrintTransport` với máy in "xem trước" và hai bản LAN/Bluetooth trả `not_supported` (`TODO(M3-00)`), hàng đợi in trong bảng Dexie `printJobs` (thử lại 3 lần, in lại, chuyển máy, huỷ, khôi phục sau khi tải lại), lệnh mở két kèm bill có tiền mặt; bill tự in khi thu đủ, in lại, tạm tính, báo cáo ca, phiếu nộp/rút đều vào hàng đợi; `PrinterStatus` trên `PosShell`. Còn lại chờ máy in thật và spike M3-00. |
| 2026-12-02 | M3-31 làm phần không cần phần cứng (giữ `[~]`): màn `/printers` (máy in lưu trên thiết bị: kết nối xem trước/LAN/Bluetooth, địa chỉ IP cổng mặc định 9100, K57/K80, ảnh/chữ, số ký tự mỗi dòng, vai trò bill chính hoặc dự phòng, ngăn kéo; lưu xong in thử; gỡ qua `ConfirmDialog`; kết nối lại; hàng đợi in với in lại, in ở máy dự phòng, huỷ). Thêm/sửa/gỡ tạm cần `device.manage` (`printer.manage` chưa khai báo, câu hỏi chung với `order.reprint`). Còn lại chờ M3-00: quét Bluetooth, in LAN thật, trạng thái giấy/nắp, tự kết nối lại. |
| 2026-12-02 | Chạy thử POS web thật (bản build + API dev): đăng ký máy `Q1-P03`, mở khoá bằng PIN, bán 2 món, mở ca 500.000đ, thu tiền mặt 74.300đ làm tròn lên 75.000đ (server nhận, `rounding_amount = 700`, số thứ tự 002 do server cấp), tắt mạng bán thêm một đơn (số `P03-001`, 2 lệnh chờ), có mạng lại thì đồng bộ không cờ, đóng ca đếm 600.000đ so với dự kiến 604.000đ, ghi chú chênh lệch, ca sang `pending_approval`. Sửa sau lần chạy: khi có mạng lại, lệnh đang chờ giãn cách được đẩy ngay. |
| 2026-12-02 | Chủ quán trả lời các câu hỏi của phần C: bước làm tròn tiền mặt mặc định 1.000đ được xác nhận (D-46); xác nhận thư viện `hash-wasm` (D-50), `fake-indexeddb` (D-51), `vite-plugin-pwa` + `workbox-window` (D-52), 05 không còn đề xuất chờ; quyền chỉ dùng trên máy POS theo phương án (a): thêm endpoint ghi nhận in và mở két (D-53, task mới M3-36; `printer.manage` khai báo cùng bảng `printers` ở M3-29); muốn có ô tip trên POS (D-54, M3-37) và danh mục ghi chú mẫu (D-55, M3-38). Bỏ hai dòng tương ứng khỏi "Việc đang chờ bạn". |
| 2026-12-02 | Xong M3-36 (D-53): khai báo `order.print_bill` (QL, TN), `order.reprint` (QL, TN; nhạy cảm, duyệt tại chỗ được), `order.open_drawer` (QL, TN; nhạy cảm) cùng ba endpoint ghi nhận và ba lệnh outbox; `order_events` thêm loại `printed`, `reprinted` (chèn theo id máy sinh nên gửi lại không ghi hai lần), audit `order.reprint`, `cash_drawer.open`. POS: bill tự in và "In tạm tính" cần `order.print_bill` và ghi `order.print` (tạm tính gửi đơn lên outbox trước), "In lại" ở màn Thanh toán xong và chi tiết đơn qua `useReprint` (thiếu `order.reprint` thì `ApprovalDialog`), nút "Mở két" có lý do ở màn Ca. `printer.manage` để tới M3-29 vì script đòi một endpoint dùng nó; màn Máy in của POS vẫn tạm dùng `device.manage` tới lúc đó. |
| 2026-12-02 | Xong M3-37 (D-54): màn thanh toán có nút "Thêm tip" và ô "Tiền tip" (số gợi ý), tip cộng vào số khách trả và trừ vào tiền thừa, không vào tổng đơn; `payment.create` mang `tipAmount`; `pos-core` in dòng Tip trên bill (`BillData.tipAmount`) và "Tip tiền mặt" trên báo cáo ca (`cashTips`); xem nhanh ca hiện tip, tiền mặt dự kiến cộng tip tiền mặt cho khớp sổ quỹ của server. Mockup `pos-payment` vẽ thêm ô tip trong repo. |
| 2026-12-02 | Xong M3-38 (D-55): bảng `note_presets` (tên vi/en tối đa 40 ký tự, thứ tự, ẩn khỏi POS, xoá mềm, trigger tăng phiên bản thực đơn mọi chi nhánh), API `/note-presets` (xem: `menu.view`; sửa: `menu.manage`; audit `note_preset.*`), snapshot thực đơn kèm `notePresets`, bước seed 6 ghi chú mặc định. Admin: màn "Ghi chú mẫu" (kéo thả, thêm/sửa, ẩn, xoá có xác nhận). POS: `ChipGroup` "Ghi chú nhanh" trong hộp chọn món và hộp ghi chú của dòng giỏ; chạm chip ghép chữ tiếng Việt của mẫu vào ghi chú, không vượt 200 ký tự. Mockup: `pos-modifier` thêm ô ghi chú tự do, `spec-pos` thêm `ChipGroup`, màn mới `admin-note-presets` (chỉ trong repo). |
| 2026-12-02 | Xong M3-27: Admin có nhóm menu "Bán hàng" với màn Đơn hàng (bốn thẻ số liệu của ngày kinh doanh, lọc theo ngày, loại đơn, thanh toán, chế biến, tìm số TT/mã đơn/SĐT, bảng có tên người tạo và mã máy) và Chi tiết đơn (chỉ xem: món, tiền gồm tip và làm tròn, thông tin, cờ cần kiểm tra, các lần thu, hoàn, lịch sử có người duyệt). API: `GET /orders/day-summary`, `GET /orders/:id/events`, `GET /orders` thêm `createdByName`, `deviceCode` và tìm theo SĐT. Namespace i18n mới `sales`. Lệch mockup (ghi ở README): chưa xuất Excel, không có hoàn tiền và in lại trên Admin, chưa có phiếu chế biến. |
| 2026-12-02 | Xong M3-28: Admin "Ca thu ngân" (lọc chờ duyệt/đang đồng bộ/đang mở/đã duyệt và ngày, bảng có doanh thu và chênh lệch, panel báo cáo ca với đếm theo mệnh giá, ghi chú đóng ca, duyệt và khoá ca có ghi chú) và "Sổ quỹ" (thẻ quỹ, sổ theo ngày có tồn đầu/thu/chi/tồn cuối và số dư luỹ kế, phiếu thu/chi/chuyển quỹ, huỷ phiếu bằng bút toán đảo có lý do, tab quỹ và loại thu chi). API: `GET /cash-sessions` thêm mã máy, tên người mở/đóng/duyệt, doanh thu; `GET /cash-book` thêm tên người ghi. Lệch mockup ghi ở README. |
| 2026-12-02 | Xong M3-29: quyền mới `order.manage_reasons` (DN), `payment.manage_methods` (DN, N) và `printer.manage` (QL; D-53). API: CRUD `/order-reasons`, `GET/PUT /payment-methods`, CRUD `/printers` (bảng `printers`, migration 0019) và snapshot POS có `printers`. Admin: màn "Lý do" (theo loại, dùng chung hoặc riêng chi nhánh), "Thanh toán" (bật/tắt phương thức, quỹ ghi sổ), khối "Máy in" trong màn Thiết bị, ô "Bước làm tròn tiền mặt" ở cấu hình chi nhánh (phí dịch vụ đã có từ M1). POS: màn Máy in cần `printer.manage` và điền sẵn từ máy in của chi nhánh. Chưa làm: đồng bộ máy POS nào gắn máy in nào (`device_printers`), để cùng phần còn lại của M3-31. |
| 2026-12-02 | Xong M3-32: mẫu "Bill thanh toán và tạm tính" theo chi nhánh (bảng `print_templates`, `GET/PUT /print-templates/receipt` với `printer.manage`, audit, snapshot `receiptTemplate`). Admin "Mẫu in": công tắc 8 khối, lời chào vi/en, wifi, cỡ chữ, số bản, ngôn ngữ, xem trước K57/K80 bằng `buildBillDocument` của `pos-core` với bill mẫu. POS: bill và tạm tính in theo mẫu của chi nhánh, màn Máy in có "Xem trước mẫu in". `pos-core`: `fontSize` lớn (PRINT-22), `sampleBillData`, `printLabelsFrom(t)` dùng chung cho POS và Admin; Admin phụ thuộc `@fnb/pos-core`. |
| 2026-12-02 | M3-30 làm phần tự động (giữ `[~]`): test tích hợp `pos-flows.int.test.ts` cho tính tiền (phí dịch vụ 5%, giảm giá món và đơn, phụ thu; sai tổng online bị từ chối, offline gắn cờ), idempotency (một ca offline đẩy hai lần) và đối soát ca (tiền dự kiến gồm làm tròn và tip khớp sổ quỹ, đếm đúng thì chênh lệch 0, duyệt được). Thử offline thủ công và in thử K57/K80 trên máy in thật chờ bạn (thêm vào "Việc đang chờ bạn"). |
| 2026-12-02 | Xong M3-41 (D-58, trả lời câu hỏi số phiếu ở M3-28): mã chứng từ `<tiền tố>-<mã chi nhánh>-<số>` đánh số riêng theo chi nhánh và loại (`PT`, `PC`, `CQ`, `NT`, `RT`, `CA`, `HT`) từ bảng `document_counters` (upsert khoá dòng trong transaction ghi chứng từ). Phiếu sổ quỹ giữ mã ở bảng mới `cash_vouchers` (sổ quỹ chỉ ghi thêm), ca và phiếu hoàn ở cột `code`; migration 0021 đánh số dữ liệu cũ theo thời gian (đã chạy trên DB dev: 3 ca, 2 phiếu hoàn, 1 phiếu thu, 1 lần nộp). `/sync/push` trả `documentCode` (lưu ở `sync_commands.document_code`), server giữ mã tạm của máy ở `provisional_code`. Admin: cột và panel ca hiện `CA-…`, sổ quỹ hiện mã chứng từ (mã phiếu, mã phiếu hoàn, số hoá đơn của dòng bán), hộp huỷ phiếu theo mã, chi tiết đơn hiện mã phiếu hoàn; ô tìm đơn nhận mã phiếu hoàn. POS: ca và phiếu nộp/rút có mã tạm `<tiền tố>-<mã máy>-<seq>` gắn nhãn "Số tạm" (`DocumentCode`) tới khi đồng bộ; báo cáo ca và phiếu nộp/rút in mã. Số hoá đơn giữ dạng M3-15. Mockup `admin-cashbook` đổi mã mẫu sang `PC-Q1-0033`. |
| 2026-12-02 | Xong M3-39 (D-56, trả lời câu hỏi hoàn tiền trên POS): chi tiết đơn của máy có nút "Hoàn tiền" mở `RefundDialog` (cả đơn hoặc chọn món và số lượng; tiền hoàn từ `planRefund` mới của `pos-core`, cùng cách tính với server), cần ca đang mở, `ConfirmDialog` nguy hiểm bắt buộc lý do (chip lý do loại hoàn tiền), thiếu `order.refund` hoặc vượt `maxRefundAmount` thì `ApprovalDialog` chạy offline. Lệnh `order.refund` qua outbox (đã có ở `/sync/push` từ M3-14, idempotent theo id phiếu hoàn); lần hoàn lưu trên đơn của máy với mã tạm `HT-<mã máy>-<seq>`, có mạng thì đẩy ngay để in mã thật. `pos-core`: `buildRefundSlipDocument` + snapshot K57/K80, nhãn in mới. Xem nhanh và báo cáo ca trừ hoàn tiền mặt. Admin: test khối hoàn tiền của chi tiết đơn. Mockup `pos-order-detail`, `spec-pos` sửa trong repo; theo yêu cầu ngày 2026-12-02 **chưa cần đưa mockup lên canvas** (bỏ việc này khỏi "Việc đang chờ bạn", ghi ở `ui-mockup/README.md`). Chưa làm: hoàn kho (M6), hoàn đơn của máy khác. |
| 2026-12-02 | Xong M3-40 (D-57, trả lời câu hỏi lý do của chi nhánh): `order.manage_reasons` đổi từ cấp doanh nghiệp sang cấp chi nhánh, thêm vào nhóm Quản lý (`defaultRoles`; migration 0022 cấp cho nhóm Quản lý của CSDL đã cài và tăng `version`). Thêm/sửa/xoá lý do khai báo `{ branch: 'any' }`; service kiểm phạm vi của lý do: riêng chi nhánh cần quyền ở chi nhánh đó, dùng chung cần quyền ở bản gán tất cả chi nhánh. Admin "Lý do": lọc Tất cả/Mọi chi nhánh/Riêng chi nhánh, ô chọn phạm vi khi thêm (mọi chi nhánh nếu được, các chi nhánh người dùng quản lý), nút sửa/xoá chỉ trên lý do được quản lý. Snapshot POS đã gồm lý do dùng chung và của chi nhánh (test mới). Bảng quyền 06 mục 4.3 sửa theo. |
| 2026-12-04 | Sửa lỗi của M3-41: lần đẩy outbox đang chạy có thể trả mã thật trước khi máy lưu ca, phiếu nộp/rút hay phiếu hoàn vừa tạo, làm phiếu nộp/rút (và phiếu hoàn) giữ mã tạm mãi. `applyDocumentCodes` nhớ mã theo id chứng từ (`received-codes.ts`) trong cùng transaction Dexie với việc gắn mã; `openShiftOnDevice`, `recordMovement`, `giveRefund` lưu chứng từ trong transaction và lấy mã đã nhận trước mã tạm; `recordMovement` đọc ca mới nhất trong transaction nên không ghi đè mã ca. Test `document-codes-race.test.ts` dựng đúng thứ tự lỗi. Ghi ở 12 mục "Mã chứng từ". |
| 2026-12-04 | Chủ quán trả lời ba câu hỏi còn lại của M3: hoàn kho khi hoàn tiền do quản lý quyết định trên Admin ở M6, POS giữ `returnToStock = false` (D-59; sửa M6-09, 16 INV-31 và mục quy tắc, 12 POS-23, 15); POS hoàn được đơn của máy khác cùng chi nhánh khi có mạng (D-60, task mới M3-42); chứng từ kho dùng mã theo chi nhánh `PN`/`XH`/`DC`/`KK-<chi nhánh>-<số>` (D-61, bổ sung D-58; 16 mục "Mã chứng từ kho", 12 mục "Mã chứng từ"; mockup `admin-stock-docs`, `admin-stock-in`, `admin-stocktake`, `admin-stock-card` đổi mã mẫu trong repo). Bỏ ba câu hỏi khỏi "Việc đang chờ bạn", thêm câu hỏi quyền của hoàn kho. |
| 2026-12-04 | Xong M3-42 (D-60): "Cả chi nhánh" của màn Đơn hàng POS có nút "Xem"; đơn của máy khác mở `BranchOrderDetailDialog` tải `GET /orders/:id` và các lần hoàn từ server. `RefundDialog` nhận `RefundTarget` (đơn của máy: `refundTargetOfLocal`; đơn của server: `refundTargetOfServer`) và hàm ghi lần hoàn, nên dùng chung `planRefund`, `ApprovalDialog`, hạn mức, `ConfirmDialog` nguy hiểm và phiếu hoàn. Đơn của máy khác chỉ hoàn khi có mạng (offline nút vô hiệu kèm lời giải thích); lệnh `order.refund` mang ca đang mở của máy này, lần hoàn lưu ở `kv` `branch-refunds` để xem nhanh và báo cáo ca trừ tiền mặt; server không trả mã thì bỏ lần hoàn và báo lỗi. Server đã nhận lệnh của máy khác (két và ca theo máy gửi lệnh): thêm test tích hợp trong `refunds.int.test.ts`; test màn POS cho hoàn online và khoá khi offline. Mockup `pos-order-detail`, `spec-pos` sửa chữ trong repo, chưa đưa lên canvas (D-56). |
| 2026-12-04 | Chủ quán trả lời câu hỏi quyền của hoàn kho (D-59): "Hoàn kho" trên Admin ở M6 dùng mã có sẵn `inventory.adjust`, không thêm mã mới. Sửa D-59, 16 (mục quy tắc hoàn kho), 06 (dòng `inventory.adjust`); bỏ câu hỏi khỏi "Việc đang chờ bạn". |
| 2026-12-04 | Sửa lỗi của M3-42 theo trả lời của chủ quán (D-62): máy A không thấy lần hoàn máy B đã làm trên đơn của A và vẫn cho hoàn tiếp. Có mạng, POS đọc lại đơn và các lần hoàn từ server trước khi mở và trước khi xác nhận hoàn (cả đơn của máy), chỉ cho hoàn phần còn lại (`refundTargetOfOwn`, `isSamePlan`, dòng "Còn hoàn được"). Lệnh `order.refund` mang `amount` và `isOnline`; server từ chối hẳn lệnh online vượt số còn lại (`rejected`, request trực tiếp `409`), POS bỏ lần hoàn cục bộ, không in phiếu, tiền dự kiến không trừ; lệnh offline vượt số còn lại vẫn ghi theo số máy đã đưa và gắn cờ `REFUND_EXCEEDS_PAID` (Admin thấy ở chi tiết đơn; chưa có màn lệnh bị gắn cờ, chờ RPT-34 ở M7-05). Test: `refunds.int.test.ts` (online vượt → từ chối, offline vượt → ghi và gắn cờ, online hợp lệ vẫn nhận), `refund-settle.test.ts`, `order-list-page.test.tsx`, Admin `orders-pages.test.tsx`. Sửa 04, 05, 12, 15, mockup `pos-order-detail`; bỏ câu hỏi khỏi "Việc đang chờ bạn". |
| 2026-12-04 | Chủ quán trả lời câu hỏi mở của 13 (D-63): bếp dùng cả phiếu in và màn hình bếp, mỗi trạm chọn máy in, màn hình hoặc cả hai (KDS-03); phiếu in làm trước. Thứ tự M4: M4-01 → 07 → 08 → 11 → 14 → 09 → 15 → 16 → 17. Phiếu in ra từ máy POS thu tiền qua hàng đợi in, kể cả offline; màn hình bếp là route `/kitchen` của `apps/pos`. Đóng câu hỏi mở của 13. |
| 2026-12-04 | Xong M4-01: schema module `kitchen` (migration `0023_kitchen`): trạm theo chi nhánh có cách nhận phiếu và hai ngưỡng giờ, định tuyến nhóm món/món về trạm (`kitchen_routes`, thay tên `product_stations`), phiếu chế biến và phiếu huỷ với dòng món chép tên lúc bán, số lượng đã huỷ. Test ràng buộc CSDL `kitchen/schema.int.test.ts`. |
| 2026-12-04 | Xong M4-07: API trạm chế biến và định tuyến (`/kitchen/routing`, `/kitchen/stations`, `PUT /kitchen/routes`), quyền `kitchen.view` và `kitchen.manage_stations` (cần `view`); `pos-core` có `createKitchenRouter`/`splitByStation` (món → nhóm món → nhóm cha; món không định tuyến không xuống bếp); snapshot POS mang `kitchen` để in phiếu khi offline. Test `kitchen-stations.int.test.ts`, `routing.test.ts`. |
| 2026-12-04 | Xong M4-08: đơn trả đủ tiền được chia phiếu chế biến theo trạm trong cùng transaction thanh toán (`OrderKitchenRelay` để `orders` không phụ thuộc `kitchen`); server giữ cách chia và id phiếu mà POS thu tiền đã in (`kitchenTickets` trong thanh toán, cả qua `/sync/push`), không dùng được thì tự chia bằng định tuyến; hoàn tiền món bếp chưa xong huỷ phần đó và sinh phiếu huỷ; đánh dấu gọi gấp/ra món sau; sự kiện realtime gửi sau commit (`afterCommit`). Test `kitchen-tickets.int.test.ts`. |
| 2026-12-04 | Xong M4-11: màn Admin "Trạm chế biến" (`/kitchen-stations`): thêm/sửa/xoá trạm, đổi cách nhận phiếu ngay trên thẻ, cảnh báo trạm chỉ dùng màn hình, bảng định tuyến nhóm món → món với kết quả tính bằng `pos-core`. Khác mockup (không có tab chi nhánh, không có máy in của trạm, mốc phút trong hộp thoại) ghi ở 13 và `ui-mockup/README.md`, chưa vẽ lại canvas. Test màn hình `kitchen-stations-page.test.tsx`. |
| 2026-12-04 | Xong M4-14 (phần không cần máy in thật): mẫu phiếu chế biến và phiếu huỷ trong `pos-core` có snapshot K57/K80; POS thu tiền chia đơn theo trạm bằng snapshot, gửi cách chia kèm `payment.create`, in phiếu qua hàng đợi kể cả offline (trạm chỉ dùng màn hình in ra máy dự phòng khi offline), in phiếu huỷ khi hoàn món, "In lại phiếu bếp" ở chi tiết đơn; máy in của thiết bị gán trạm chính/dự phòng, phiếu bếp lỗi hẳn tự chuyển sang máy dự phòng, dải cảnh báo khi phiếu bếp lỗi. In LAN/Bluetooth thật vẫn chờ M3-00. Khác mockup ghi ở `ui-mockup/README.md`. |
| 2026-12-04 | Xong M4-09: bếp đổi trạng thái phiếu và từng món (`kitchen.update`), món của đơn đi theo; mọi phiếu ở trạm có màn hình xong thì phát `order.ready` kèm số thứ tự; bảng quầy `GET /kitchen/pickup` và giao đơn `POST /orders/:id/hand-over` (đơn trả đủ thành `completed`, phiếu còn mở đóng lại); POS có màn "Gọi số" `/pickup` với âm báo, gọi gấp/ra món sau, mở socket khi phiên online và hỏi lại mỗi 10 giây khi mất socket. Test `kitchen-serving.int.test.ts`, `pickup-page.test.tsx`. |
| 2026-12-04 | Xong M4-15: màn hình bếp `/kitchen` trong `apps/pos` với theme `kds` (thiết bị loại `kds` mở thẳng vào đây): tab các trạm dùng màn hình, phiếu tô màu theo trạng thái và mốc quá giờ của trạm, chạm món để đổi trạng thái, nút bắt đầu/xong báo quầy; chuông khi có phiếu mới, cảnh báo và chuông khi mất kết nối, tự hỏi lại mỗi 10 giây. `ui-pos` có `KdsShell`, `TicketCard`, `ItemTotals`. Test `kitchen-board-page.test.tsx`, `kds-components.test.tsx`. |
| 2026-12-04 | Xong M4-16: cột "Tổng món cần làm" trên màn hình bếp; màn "Phiếu đã xong" `/kitchen/history` (15 phút/1 giờ/24 giờ) với hoàn tác `POST /kitchen/tickets/:id/undo` (ghi audit, quầy bỏ số khỏi cột món xong); bếp báo tạm hết/mở bán lại món của trạm mình bằng API sold-out có sẵn. Test `kitchen-history-page.test.tsx`, ca hoàn tác trong `kitchen-serving.int.test.ts`. |
| 2026-12-04 | Xong M4-17 và mốc M4 (phần bếp): test tích hợp `kitchen-flows.int.test.ts` chạy máy POS và màn hình bếp cùng lúc trên socket thật, thanh toán offline giữ cách chia của máy khi định tuyến đổi trước lúc đồng bộ, hoàn tiền sinh phiếu huỷ. Chạy thật với `pnpm dev`: Admin cấu hình trạm, POS bán, màn hình bếp nhận phiếu tức thời, quầy nhận báo xong, hoàn tác, giao đơn. Sửa `ThemeProvider` của `ui-pos` để đọc lại chế độ sáng/tối khi theme đổi lúc chạy (máy vừa đăng ký thành `kds`). Còn chờ phần cứng: in LAN/Bluetooth thật (M3-00). |
| 2026-12-04 | Ghi các câu hỏi phát sinh khi làm M4 vào "Việc đang chờ bạn": tuỳ chọn mẫu phiếu bếp theo trạm, khi nào in phiếu huỷ, đơn chỉ có trạm in giấy ở màn Gọi số, quyền đánh dấu gọi gấp, đồng bộ máy in của trạm; thêm việc in thử phiếu bếp trên máy in thật. |
| 2026-12-04 | Chủ quán trả lời các câu hỏi tiếp theo của D-62: xác nhận lệnh hoàn offline vượt số còn lại ghi theo số máy đã đưa và gắn cờ (D-64, đúng như code hiện tại); chọn phương án B, tiền đã ra khỏi két thì server luôn ghi lần hoàn kể cả khi đã từ chối lần gửi online mà máy không nhận được trả lời (D-65, task mới M3-43); chọn phương án C, báo realtime cho người có `cash.approve_session` ở chi nhánh, badge ở danh sách ca, cảnh báo và ghi chú bắt buộc khi duyệt ca (D-66, task mới M3-44), Discord và thông báo đẩy nối sau ở M7-15. Sửa 04, 06, 12, 14, 15. Các câu hỏi này được hỏi trực tiếp, không có dòng nào trong "Việc đang chờ bạn" cần bỏ. |
