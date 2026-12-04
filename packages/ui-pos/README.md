# @fnb/ui-pos

Bộ component của **nền tảng POS**: màn bán hàng và màn bếp (KDS) trong `apps/pos`, theme `pos` (và `kds` từ M4). Dựng kiểu shadcn trên Radix và Tailwind 4 với mật độ cảm ứng, chỉ dùng token của `@fnb/design-tokens`.

Đặc tả: `plans/03-design-system.md` mục 7 và mockup `ui-mockup/spec-pos.dc.html`. Quy tắc: `docs/ui-rules.md` (mục 7: POS và cảm ứng).

## Quy tắc của package

- Nơi duy nhất của nền tảng POS được import Radix, `lucide-react`, `class-variance-authority`. Không import `@fnb/ui-web`: primitive giống nhau được viết riêng theo mật độ của POS.
- Vùng chạm tối thiểu 44 px; nút mặc định 56 px. Không dựa vào hover: trạng thái nhấn (`active:`) phải rõ.
- Không mã màu, không số pixel tuỳ ý, không điều kiện theo tên theme.
- Không gọi API, không chứa nghiệp vụ, không import `@fnb/pos-core`. Nhãn của màn hình vào qua props; nhãn mặc định chung lấy từ i18n namespace `common`.
- Thêm component: đặt đúng tên chuẩn (03 mục 7.3), export ở `src/index.ts`, thêm một dòng vào bảng dưới và một mục trong trang mẫu `/dev/components` của app POS. Bản native của POS Android viết riêng trong `apps/pos-mobile`, cùng tên (D-03).

## Cách dùng trong app

```css
/* apps/pos/src/styles.css */
@import 'tailwindcss';
@import '@fnb/design-tokens/theme.css';
@import '@fnb/ui-pos/styles.css';
@source '../../../packages/ui-pos/src';
```

## Component (M0)

| Component                              | Việc                                                                                      | Props chính                                                                                                                                                                    |
| -------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Button`                               | Nút cảm ứng                                                                               | `variant: 'primary' \| 'secondary' \| 'ghost'`, `size?: 'lg'` (56 px, mặc định) `\| 'md'` (48 px), `icon?`, `loading?`, `disabled?`, `fullWidth?`, `trailing?` (ví dụ số tiền) |
| `Input`                                | Ô nhập một dòng cao 56 px                                                                 | `label`, `value`, `onChange(value)`, `hint?`, `error?`, `prefix?`, `suffix?`, `disabled?`                                                                                      |
| `Card`                                 | Thẻ nội dung                                                                              | `title?`, `actions?`                                                                                                                                                           |
| `Dialog`                               | Hộp thoại, giữ focus, nút đóng 44 px                                                      | `open`, `onClose`, `title`, `description?`, `size?: 'sm' \| 'md' \| 'lg'`, `footer?`                                                                                           |
| `Toaster`, `toast()`, `dismissToast()` | Phản hồi sau hành động; hiện ở trên để không che `ActionBar`                              | `toast({ tone?: 'success' \| 'danger' \| 'info', message, action? })`                                                                                                          |
| `Spinner`                              | Hành động đang chạy                                                                       | `size?: 'sm' \| 'md' \| 'lg'`, `label?`                                                                                                                                        |
| `Skeleton`                             | Nội dung đang tải                                                                         | `shape?: 'line' \| 'rect' \| 'row'`                                                                                                                                            |
| `EmptyState`                           | Vùng dữ liệu rỗng, không hoạ tiết                                                         | `title?`, `description?`, `action?`                                                                                                                                            |
| `ErrorState`                           | Vùng dữ liệu lỗi                                                                          | `message?`, `onRetry?`, `retryLabel?`                                                                                                                                          |
| `Icon`                                 | Icon lucide theo tên                                                                      | `name: IconName`, `size?: 16 \| 20 \| 24` (mặc định 24), `label?`                                                                                                              |
| `LanguageSwitcher`                     | Chọn vi/en trên thiết bị                                                                  | `value: 'vi' \| 'en'`, `onChange`                                                                                                                                              |
| `ThemeSwitcher`                        | Chọn Theo hệ thống / Sáng / Tối                                                           | `value: 'system' \| 'light' \| 'dark'`, `onChange`                                                                                                                             |
| `ThemeProvider`, `useThemeMode()`      | Gắn `data-theme`, `data-mode` lên `<html>`, lưu lựa chọn trên thiết bị; POS mặc định sáng | `theme: 'pos'`, `storageKey?`                                                                                                                                                  |

## Component POS (M3)

| Component                                                        | Việc                                                                                                     | Props chính                                                                                                |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `SegmentedControl`                                               | Hàng lựa chọn loại trừ nhau, vùng chạm 44 px                                                             | `label`, `value`, `options: { value, label, icon? }[]`, `onChange`                                         |
| `PosShell`                                                       | Khung màn POS: thanh trạng thái (chi nhánh, nhân viên, ca, mạng, đồng bộ, máy in), nội dung, `ActionBar` | `branch`, `staff?`, `shift?`, `network`, `sync`, `printer?`, `on…Click?`, `end?`, `actionBar?`             |
| `ActionBar`                                                      | Thanh dưới: hành động phụ bên trái, một nút chính bên phải                                               | `start?`, `end`                                                                                            |
| `Badge`                                                          | Nhãn trạng thái có icon                                                                                  | `tone?`, `icon?`                                                                                           |
| `IconButton`, `DangerButton`                                     | Nút chỉ icon (cần `label`); nút nguy hiểm kiểu viền                                                      | `icon`, `label` / `icon`, `variant?`                                                                       |
| `ConfirmDialog`                                                  | Xác nhận, kiểu `danger` cho thao tác khó hoàn tác, có lý do                                              | `open`, `tone?`, `title`, `confirmLabel`, `reasons?`, `reasonRequired?`, `onConfirm({ reason, reasonId })` |
| `ApprovalDialog`                                                 | Quản lý duyệt tại chỗ bằng PIN, chạy offline                                                             | `open`, `action`, `approvers`, `onApprove(id, pin) → lỗi \| null`                                          |
| `StaffPicker`, `PinInput`, `NumPad`                              | Chọn nhân viên rồi nhập PIN 6 số; bàn phím số 56 px                                                      | `staff`, `selectedId`, `onSelect` / `value`, `onComplete` / `mode`, `onKey`                                |
| `MoneyInput`, `QuantityStepper`, `CashCountInput`                | Nhập tiền bằng bàn phím số có số gợi ý; +/−; đếm theo mệnh giá                                           | `value`, `onChange`, `quickAmounts?` / `value`, `min?`, `max?` / `denominations`, `counts`                 |
| `ProductTile`, `CategoryTabs`, `CartLine`, `ModifierGroupPicker` | Ô món, tab nhóm món, dòng giỏ, nhóm tuỳ chọn theo tối thiểu/tối đa                                       | `product`, `qty?`, `onTap` / `items`, `value` / `line`, `onQty`… / `groups`, `onToggle`                    |
| `PaymentMethodTile`, `QueueNumber`, `ReceiptPreview`             | Ô phương thức thanh toán; số thứ tự lớn; xem trước bill dạng chữ                                         | `label`, `icon`, `selected`, `disabledReason?` / `value`, `label` / `text`, `paper`                        |
| `ChipGroup` | Chip bật/tắt độc lập, vùng chạm 44 px; ghi chú mẫu trong hộp chọn món (M3-38) | `label`, `options: ChipOption[]` (`value`, `label`), `selected`, `onToggle(value)`, `disabled?` |
| `KdsShell` | Khung màn hình bếp (theme `kds`): tab trạm có số phiếu, đếm chờ/đang làm/quá giờ, trạng thái mạng và dải "mất kết nối", đồng hồ, cột phải tuỳ chọn (M4-15) | `title`, `subtitle?`, `stations: KdsStation[]`, `activeStation`, `onStation`, `stationsLabel`, `counts?`, `isOnline`, `offlineMessage?`, `clock`, `end?`, `aside?` |
| `TicketCard` | Phiếu chế biến: đầu phiếu tô theo trạng thái (chờ vàng, đang làm cam, quá giờ đỏ) kèm nhãn, cờ mới/gọi gấp/ra món sau/sắp quá giờ, dòng món chữ lớn bấm để chuyển trạng thái, ghi chú đậm, dòng huỷ, nút lớn bắt đầu/xong/hoàn tác (M4-15) | `number`, `meta`, `elapsed`, `tone`, `stateLabel`, `flag?`, `items: TicketCardItem[]`, `noteLabel`, `cancelledLabel`, `onItemToggle?`, `action?`, `busy?`, `label` |
| `ItemTotals` | Cột "Tổng món cần làm" của màn hình bếp (KDS-23) | `title`, `description?`, `items` (`name`, `quantity`), `emptyLabel`, `footer?` |
| `OfflineBanner`, `SyncStatus`, `PrinterStatus`                   | Trạng thái mất mạng, đồng bộ, máy in                                                                     | `pendingCount?` / `pending`, `failed` / `state`, `queued?`                                                 |
| `Money`, `DateTime`                                              | Tiền và ngày giờ theo ngôn ngữ                                                                           | `amount` / `value`, `format?`, `timeZone?`                                                                 |
| `Menu`                                                           | Menu thả xuống của thanh trên                                                                            | `trigger`, `items`, `footer?`                                                                              |
| `Can`, `PermissionProvider`, `usePermission`                     | Ẩn hành động khi thiếu quyền                                                                             | `permission`, `fallback?`                                                                                  |
| `NoPermission`                                                   | Vùng không có quyền                                                                                      | `message?`                                                                                                 |

Chưa có: `KdsShell`, `TicketCard`, theme `kds` (M4); `QrDisplay` (M5).
