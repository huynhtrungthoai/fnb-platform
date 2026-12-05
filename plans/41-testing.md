# 41. Kiểm thử

Cách kiểm thử của repo: loại test, chạy ở đâu, lệnh nào. Viết ở M7-08 (E2E); phần giám sát lỗi và log trên môi trường thật thêm ở M7-11.

## 1. Các tầng test

| Tầng | Công cụ | Ở đâu | Chạy trong `pnpm verify` |
|---|---|---|---|
| Unit | Vitest | Cạnh file nguồn, `*.test.ts(x)`; `pos-core`, `utils`, `i18n`, component `ui-*`, màn hình app (jsdom + Testing Library) | Có |
| Tích hợp API | Vitest + Postgres, Redis thật | `apps/api/src/**/*.int.test.ts`, CSDL `<tên>_test`, Redis db 15 (02 mục 3.4) | Có (cần `pnpm infra:up`) |
| Script kiểm tra | `node --test` | `scripts/*.test.mjs` | Có |
| Quyền | `route-permissions.int.test.ts`, `scripts/check-permissions.mjs` | Mọi endpoint khai báo quyền; bảng 06 mục 4 khớp code; màn Admin/POS có lớp quyền, menu cùng quyền với màn (M7-09) | Có |
| E2E | Playwright | `apps/e2e/tests/*.e2e.ts` | **Không**, lệnh riêng `pnpm e2e` |
| Thủ công | Máy thật | Offline, máy in K57/K80, màn bếp trên TV | Không (90 "Việc đang chờ bạn") |

Test không bao giờ gọi dịch vụ thật: Discord dùng `RecordingDiscordTransport` khi `NODE_ENV=test` (cả API của E2E), máy in dùng kết nối `preview`.

## 2. E2E (M7-08)

### Vì sao tách khỏi `pnpm verify`

E2E cần Docker (Postgres, Redis), dựng ba server và mở trình duyệt; mất khoảng 30 giây đến vài phút và dễ bị ảnh hưởng bởi máy đang bận. `pnpm verify` phải nhanh và chạy được trước mỗi commit, nên E2E là lệnh riêng: chạy trước khi gộp một thay đổi lớn ở luồng bán hàng, trước khi phát hành và trong CI (khi có, M7-10). `pnpm typecheck` và `pnpm lint` vẫn kiểm tra code của `apps/e2e`.

### Cách chạy

```bash
pnpm infra:up      # Postgres 5433, Redis 6379
pnpm e2e           # build API và các package, chuẩn bị CSDL, chạy Playwright
```

| Bước | Chi tiết |
|---|---|
| Build | `turbo run build` cho `@fnb/api` và các package mà admin, pos dùng |
| Chuẩn bị (`apps/e2e/scripts/prepare-e2e.ts`) | Xoá và tạo lại CSDL `<tên>_e2e` (từ chối tên không đuôi `_e2e`), xoá Redis db 14, chạy `migrate` và `seed` của API (owner, chi nhánh Q1, thực đơn mẫu). CSDL dev và Redis db 0 không bị đụng |
| Server (`playwright.config.ts`, `webServer`) | API `node dist/main.js` cổng **4100** (`NODE_ENV=test`), Admin Vite **5183**, POS Vite **5184** với `VITE_API_URL=http://localhost:4100`. Không dùng lại server đang chạy (`reuseExistingServer: false`), nên `pnpm dev` (4000/5173/5174) chạy song song được. Playwright tắt cả ba khi xong |
| Khởi động nóng (`tests/warm-up.ts`) | Mở Admin và POS một lần để Vite tối ưu phụ thuộc trước khi test bắt đầu |
| Trình duyệt | Chrome đã cài trên máy (`channel: 'chrome'`). Máy không có Chrome: `pnpm --filter @fnb/e2e exec playwright install chromium` rồi chạy với `E2E_BROWSER_CHANNEL=chromium` |
| Kết quả | `apps/e2e/playwright-report/` (HTML), `apps/e2e/test-results/` (ảnh, trace khi lỗi; `pnpm --filter @fnb/e2e exec playwright show-trace <file>`). Hai thư mục bị gitignore |

### Luồng được kiểm tra (`tests/sale-flow.e2e.ts`)

Một test, các bước phụ thuộc nhau, một worker:

| # | Bước | Qua giao diện hay API |
|---|---|---|
| 0 | Trạm bếp hiện trên màn hình (`receiveMode: screen`), định tuyến nhóm "Món thêm" về trạm, nguyên liệu "Bơ", phiếu nhập 1.000 g | API (dữ liệu nền, không thuộc luồng) |
| 1 | Admin tạo món "Bánh mì E2E" 30.000 ₫ trong nhóm "Món thêm" | Giao diện Admin; công thức 20 g bơ gán qua API |
| 2 | Đăng ký máy POS quầy, owner mở khoá bằng PIN, mở ca với 500.000 ₫ | Giao diện POS |
| 3–4 | Bán món tại quầy, thu tiền mặt 30.000 ₫, nhận số thứ tự 001, "Đã gửi bếp: Bếp chính 1 món" | Giao diện POS |
| 5 | Đăng ký máy KDS, phiếu #001 hiện ra, "Bắt đầu làm", "Xong · báo quầy gọi số" | Giao diện màn bếp |
| 6 | Màn Gọi số ở quầy có #001 trong "Món xong · gọi số", "Đã giao cho khách" | Giao diện POS |
| 7 | Tồn bơ còn 980 g (job trừ kho chạy nền, chờ tối đa 20 giây) | API |
| 8 | Báo cáo doanh thu: 1 đơn, doanh thu thuần 30.000 ₫; báo cáo món: 1 phần, 30.000 ₫; màn Báo cáo của Admin hiện 30.000 ₫ | API và giao diện Admin |

Ngoài phạm vi E2E này: in thật (dùng `preview`, không cấu hình máy in), offline (test tích hợp `pos-flows.int.test.ts` và thử thủ công M3-30), thanh toán QR (M5).

## 3. Giám sát lỗi và log trên môi trường thật

Làm ở M7-11, sau khi triển khai (M7-10).
